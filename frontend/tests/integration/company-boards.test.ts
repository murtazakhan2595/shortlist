import { randomUUID } from "node:crypto";
import { afterAll, afterEach, expect, test, vi } from "vitest";
import {
  addBoardsFromListings,
  checkBoards,
  loadBoardLists,
  readWatchedBoards,
} from "@/features/discovery/steps/company-boards";
import { fetchGreenhouseBoard, fetchGreenhouseJob, type GreenhouseBoardJob } from "@/server/greenhouse";
import { getAdminClient } from "@/server/supabase/admin";

// The SQL rules are tested in supabase/tests/database/company-boards.test.sql.
vi.mock("@/server/greenhouse", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/server/greenhouse")>()),
  fetchGreenhouseBoard: vi.fn(),
  fetchGreenhouseJob: vi.fn(),
}));
const readBoard = vi.mocked(fetchGreenhouseBoard);
const readJob = vi.mocked(fetchGreenhouseJob);

// Board sources are paused for now; the lists are tested as if they were read, and once paused.
const boardsRead = vi.hoisted(() => ({ value: true }));
vi.mock("@/lib/source-names", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/source-names")>()),
  isNightlySource: () => boardsRead.value,
}));

const queued = vi.hoisted((): { step: string; payload: unknown }[] => []);
vi.mock("@/server/queue/queue", () => ({
  enqueueStep: async (step: string, payload: unknown) => queued.push({ step, payload }),
}));

const database = getAdminClient();
const prefix = `test-${randomUUID()}`;

afterEach(() => {
  vi.restoreAllMocks();
  readBoard.mockReset();
  readJob.mockReset();
  queued.length = 0;
  boardsRead.value = true;
});

afterAll(async () => {
  await database.from("company_boards").delete().like("slug", `${prefix}%`);
});

// The real boards waiting to be checked are never touched: the step is handed the test boards instead.
function checkOnly(slugs: string[]) {
  const testBoards = slugs.map((slug) => ({ provider: "greenhouse", slug, status: "unchecked", company: null, matched_at: null }));
  const realRpc = database.rpc.bind(database);
  const rpc = (name: string, args: unknown) =>
    name === "boards_to_check" ? Promise.resolve({ data: testBoards, error: null }) : realRpc(name as never, args as never);
  vi.spyOn(database, "rpc").mockImplementation(rpc as never);
}

async function boards(slugs: string[], provider = "greenhouse") {
  const { data } = await database
    .from("company_boards")
    .select("slug, status, company, next_check_at")
    .eq("provider", provider)
    .in("slug", slugs)
    .order("slug");
  return data;
}

test("sorts each board, and is safe to run twice", async () => {
  const [watched, idle, gone] = ["a-watched", "b-idle", "c-gone"].map((name) => `${prefix}-${name}`);
  checkOnly([watched, idle, gone]);
  readBoard.mockImplementation(async (slug) => {
    if (slug === gone) return null;
    const location = slug === watched ? "Remote" : "Remote - US";
    return [{ id: 1, title: "Backend Engineer", company_name: "Acme", location: { name: location } }];
  });

  await checkBoards({});
  await checkBoards({});

  expect(await boards([watched, idle, gone])).toMatchObject([
    { slug: watched, status: "watched", company: "Acme", next_check_at: null },
    { slug: idle, status: "idle", company: "Acme" },
    { slug: gone, status: "gone", next_check_at: null },
  ]);
  // Fewer than a full step's boards: nothing was left for another step.
  expect(queued).toEqual([]);
});

test("a full step queues the next one, counting the boards checked so far", async () => {
  checkOnly(Array.from({ length: 100 }, (_, index) => `${prefix}-full-${index}`));
  readBoard.mockResolvedValue([]);

  await checkBoards({ checked: 200 });

  expect(queued).toEqual([{ step: "check_boards", payload: { checked: 300 } }]);
});

test("adds new boards from the lists without changing those already checked", async () => {
  const listed = `${prefix}-listed`;
  const known = `${prefix}-known`;
  await database.from("company_boards").insert({ provider: "lever", slug: known, status: "idle", next_check_at: null });
  const realFetch = globalThis.fetch;
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) =>
    String(input).includes("Feashliaa") ? Response.json([listed.toUpperCase(), known]) : realFetch(input, init),
  );

  await loadBoardLists();

  expect(await boards([listed, known], "lever")).toMatchObject([
    { slug: known, status: "idle", next_check_at: null },
    { slug: listed, status: "unchecked" },
  ]);
  expect(queued).toEqual([{ step: "check_boards", payload: {} }]);
});

test("while every board source is paused, the lists are not loaded and no check is queued", async () => {
  boardsRead.value = false;
  const download = vi.spyOn(globalThis, "fetch");

  await loadBoardLists();

  expect(download).not.toHaveBeenCalled();
  expect(queued).toEqual([]);
});

test("adds the boards that kept listings link to", async () => {
  const linked = `${prefix}-linked`;

  await addBoardsFromListings([
    { url: "https://news.ycombinator.com/item?id=1", description: `Apply at https://jobs.ashbyhq.com/${linked}/123` },
  ]);

  expect(await boards([linked], "ashby")).toMatchObject([{ slug: linked, status: "unchecked" }]);
});

test("the nightly read: new remote developer jobs on watched boards, each read once, and boards kept up to date", async () => {
  const [hiring, quiet, blocked] = ["a-hiring", "b-quiet", "c-blocked"].map((name) => `${prefix}-${name}`);
  const longAgo = new Date(Date.now() - 40 * 24 * 60 * 60 * 1000).toISOString();
  await database.from("company_boards").insert([
    { provider: "greenhouse", slug: hiring, status: "watched", company: "Acme", next_check_at: null, matched_at: longAgo },
    { provider: "greenhouse", slug: quiet, status: "watched", company: "Quiet Co", next_check_at: null, matched_at: longAgo },
    { provider: "greenhouse", slug: blocked, status: "watched", company: "Blocked Co", next_check_at: null, matched_at: longAgo },
  ]);
  const today = new Date().toISOString();
  const job = (id: number, title: string, location: string, published = today): GreenhouseBoardJob => ({
    id,
    title: `${title} ${prefix}`,
    company_name: "Acme",
    location: { name: location },
    first_published: published,
  });
  // Any board not made by this test fails to read, so a real board is never changed.
  readBoard.mockImplementation(async (slug) => {
    if (slug === hiring) {
      return [
        job(1, "Backend Engineer", "Remote"),
        job(2, "Backend Engineer", "Remote"),
        job(3, "Frontend Engineer", "Remote", longAgo),
        job(4, "Data Engineer", "Remote - US"),
      ];
    }
    if (slug === quiet) return [job(5, "Account Executive", "Remote")];
    throw new Error("not a test board");
  });
  readJob.mockImplementation(async (_slug, id) => ({
    ...job(id, "Backend Engineer", "Remote"),
    absolute_url: `https://job-boards.greenhouse.io/acme/jobs/${id}`,
    content: "&lt;p&gt;Build things.&lt;/p&gt;",
    offices: [],
  }));

  // Starting at the prefix reads only this test's boards and those after them, which fail to read.
  const settings = { payFloorUsdMonth: 0, excludedCountries: [], blockedCompanies: ["Blocked Co"] };
  const read = await readWatchedBoards("greenhouse", prefix, settings, "run-1");

  expect(read.listings.map((listing) => [listing.source_id, listing.company])).toEqual([[`${hiring}/2`, "Acme"]]);
  expect(readJob).toHaveBeenCalledTimes(1);
  expect(readBoard).not.toHaveBeenCalledWith(blocked);
  expect(await boards([hiring, quiet, blocked])).toMatchObject([
    { slug: hiring, status: "watched" },
    { slug: quiet, status: "idle" },
    { slug: blocked, status: "watched" },
  ]);
});
