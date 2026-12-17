import { describe, expect, test, vi } from "vitest";
import { botPrompt, waitingJobs } from "./apply";

vi.mock("@/server/supabase/admin", () => ({ getAdminClient: () => ({}) }));

function listing(
  id: string,
  overrides: Partial<Parameters<typeof waitingJobs>[0][number]> = {},
) {
  return {
    id,
    source: "ashby",
    url: `https://jobs.example/${id}`,
    title: "Engineer",
    company: "Acme",
    location: "Remote",
    contact_email: null,
    labelled_at: "2026-12-01T00:00:00Z",
    scores: { score: 80, cv_variant: "full_stack" },
    applications: [],
    ...overrides,
  };
}

describe("waitingJobs", () => {
  test("leaves out jobs already sent, blocked or skipped, but keeps prepared ones", () => {
    const jobs = waitingJobs(
      [
        listing("sent", { applications: [{ status: "sent" }] }),
        listing("blocked", { applications: [{ status: "blocked" }] }),
        listing("ready", { applications: [{ status: "ready" }] }),
        listing("new"),
      ],
      10,
    );

    expect(jobs.map((job) => job.id)).toEqual(["ready", "new"]);
  });

  test("offers the newest marks first, up to the limit", () => {
    const jobs = waitingJobs(
      [
        listing("old", { labelled_at: "2026-10-01T00:00:00Z" }),
        listing("newest", { labelled_at: "2026-12-10T00:00:00Z" }),
        listing("mid"),
      ],
      2,
    );

    expect(jobs.map((job) => job.id)).toEqual(["newest", "mid"]);
  });

  test("a job whose post gives an address is applied to by email", () => {
    const [byEmail, byForm] = waitingJobs(
      [listing("a", { contact_email: "jobs@acme.example" }), listing("b")],
      10,
    );

    expect(byEmail).toMatchObject({
      route: "email",
      emailTo: "jobs@acme.example",
    });
    expect(byForm).toMatchObject({ route: "form", emailTo: null });
  });

  test("shows the score and CV, and cuts a long location", () => {
    const [job] = waitingJobs([listing("a", { location: "x".repeat(500) })], 1);

    expect(job).toMatchObject({ score: 80, cv: "full_stack" });
    expect(job.location).toHaveLength(120);
  });
});

describe("botPrompt", () => {
  test("starts the skill, names the run and the owner's chosen browser", () => {
    const prompt = botPrompt("run-1", "device-1");

    expect(prompt.startsWith("/apply-run")).toBe(true);
    expect(prompt).toContain("run-1");
    expect(prompt).toContain("deviceId device-1");
  });
});
