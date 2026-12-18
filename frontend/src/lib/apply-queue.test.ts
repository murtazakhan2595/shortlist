import { describe, expect, test } from "vitest";
import { applicationsLeft, handedOffJobs, type ListingRow, NEEDS_YOU, waitingJobs } from "./apply-queue";

function listing(id: string, overrides: Partial<ListingRow> = {}) {
  return {
    id,
    source: "ashby",
    url: `https://jobs.example/${id}`,
    title: "Engineer",
    company: "Acme",
    location: "Remote",
    contact_email: null,
    posted_at: "2026-12-01T00:00:00Z",
    scores: { score: 80, cv_variant: "full_stack" },
    applications: [],
    ...overrides,
  };
}

describe("waitingJobs", () => {
  test("leaves out jobs already sent, blocked or skipped, but keeps prepared ones", () => {
    const jobs = waitingJobs(
      [
        listing("sent", { applications: [{ status: "sent", blocked_reason: null }] }),
        listing("blocked", { applications: [{ status: "blocked", blocked_reason: null }] }),
        listing("ready", { applications: [{ status: "ready", blocked_reason: null }] }),
        listing("new"),
      ],
      10,
    );

    expect(jobs.map((job) => job.id)).toEqual(["ready", "new"]);
  });

  test("offers the newest posts first, up to the limit", () => {
    const jobs = waitingJobs(
      [
        listing("old", { posted_at: "2026-10-01T00:00:00Z" }),
        listing("newest", { posted_at: "2026-12-10T00:00:00Z" }),
        listing("mid"),
      ],
      2,
    );

    expect(jobs.map((job) => job.id)).toEqual(["newest", "mid"]);
  });

  test("a job whose post gives an address is applied to by email", () => {
    const [byEmail, byForm] = waitingJobs([listing("a", { contact_email: "jobs@acme.example" }), listing("b")], 10);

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

describe("handedOffJobs", () => {
  test("a job stopped at a CAPTCHA waits for the owner, not for the bot", () => {
    const listings = [
      listing("captcha", { applications: [{ status: "ready", blocked_reason: `${NEEDS_YOU}CAPTCHA before submit` }] }),
      listing("submitted", {
        applications: [
          { status: "ready", blocked_reason: `${NEEDS_YOU}CAPTCHA before submit` },
          { status: "sent", blocked_reason: null },
        ],
      }),
      listing("being-read", { applications: [{ status: "preparing", blocked_reason: `${NEEDS_YOU}CAPTCHA before submit` }] }),
      listing("new"),
    ];

    expect(waitingJobs(listings, 10).map((job) => job.id)).toEqual(["new"]);
    expect(handedOffJobs(listings)).toEqual([
      { id: "captcha", title: "Engineer", company: "Acme", url: "https://jobs.example/captcha", reason: "CAPTCHA before submit" },
      {
        id: "being-read",
        title: "Engineer",
        company: "Acme",
        url: "https://jobs.example/being-read",
        reason: "CAPTCHA before submit",
      },
    ]);
  });
});

describe("applicationsLeft", () => {
  const now = new Date(2026, 11, 18, 15);
  const daysAgo = (days: number) => new Date(2026, 11, 18 - days, 10);

  test("LinkedIn takes 15 a day", () => {
    expect(applicationsLeft("linkedin", [daysAgo(0), daysAgo(0), daysAgo(1)], now)).toBe(13);
  });

  test("Work at a Startup takes 5 in any seven days", () => {
    expect(applicationsLeft("workatastartup", [daysAgo(0), daysAgo(3), daysAgo(8)], now)).toBe(3);
    expect(applicationsLeft("workatastartup", Array(6).fill(daysAgo(1)), now)).toBe(0);
  });
});
