import { describe, expect, test, vi } from "vitest";
import { spawn } from "node:child_process";
import {
  applicationsNamed,
  botPrompt,
  botResult,
  earlierMailSearch,
  gmailSearchUrl,
  profileParts,
  replySearches,
  SEARCH_CHARS,
  SEARCH_TERMS,
  signedInJob,
  timeZoneMention,
} from "./apply";

vi.mock("@/server/supabase/admin", () => ({ getAdminClient: () => ({}) }));

describe("botPrompt", () => {
  test("starts the skill, names the run and the owner's chosen browser", () => {
    const prompt = botPrompt("run-1", "device-1", false);

    expect(prompt.startsWith("/apply-run")).toBe(true);
    expect(prompt).toContain("run-1");
    expect(prompt).toContain("deviceId device-1");
    expect(prompt).not.toContain("skip the search");
  });

  test("a run that continues the last one skips the search", () => {
    expect(botPrompt("run-2", "device-1", true)).toContain("skip the search");
  });
});

describe("botResult", () => {
  const run = (script: string) => botResult(spawn(process.execPath, ["-e", script]));

  test("the printed text when the bot ends well", async () => {
    expect(await run("console.log('sent 3')")).toEqual({ succeeded: true, output: "sent 3" });
  });

  test("the errors when it fails without printing", async () => {
    expect(await run("console.error('no login'); process.exit(1)")).toEqual({ succeeded: false, output: "no login" });
  });

  test("does not wait for a program the bot left running", async () => {
    const bot = spawn("sh", ["-c", "sleep 4 & echo done"]);
    const started = Date.now();

    expect(await botResult(bot, 50)).toEqual({ succeeded: true, output: "done" });
    expect(Date.now() - started).toBeLessThan(3000);
  });

  test("a program that cannot be started", async () => {
    expect((await botResult(spawn("no-such-program"))).succeeded).toBe(false);
  });
});

describe("profileParts", () => {
  test("keeps every line whole and every part within the size", () => {
    const text = Array.from({ length: 50 }, (_, line) => `line ${line} ${"x".repeat(30)}`).join("\n");

    const parts = profileParts(text, 200);

    expect(parts.join("\n")).toBe(text);
    expect(parts.every((part) => part.length <= 200)).toBe(true);
    expect(parts.length).toBeGreaterThan(1);
  });
});

describe("timeZoneMention", () => {
  test("finds a time zone, working hours in UTC or the country", () => {
    expect(timeZoneMention("I'm based in Pakistan (UTC+5), available 08:00–20:00 UTC")).toBe("Pakistan");
    expect(timeZoneMention("Happy to overlap with your team's hours (GMT+5)")).toBe("GMT");
    expect(timeZoneMention("Any time zone works for me")).toBe("time zone");
  });

  test("lets an email without one through", () => {
    expect(timeZoneMention("Flexible, and happy to overlap with the team's core hours. CV attached.")).toBeNull();
  });
});

describe("signedInJob", () => {
  test("reads the site and id from a job address, with or without a slug and tracking", () => {
    expect(signedInJob("https://www.linkedin.com/jobs/view/senior-engineer-at-acme-4123456789?trk=public")).toEqual({
      source: "linkedin",
      id: "4123456789",
      url: "https://www.linkedin.com/jobs/view/4123456789/",
    });
    expect(signedInJob("https://wellfound.com/jobs/3012345-senior-engineer")).toEqual({
      source: "wellfound",
      id: "3012345",
      url: "https://wellfound.com/jobs/3012345",
    });
    expect(signedInJob("https://wellfound.com/company/acme/jobs/3012345-senior-engineer")?.url).toBe(
      "https://wellfound.com/jobs/3012345",
    );
    expect(signedInJob("https://www.workatastartup.com/jobs/71234")).toEqual({
      source: "workatastartup",
      id: "71234",
      url: "https://www.workatastartup.com/jobs/71234",
    });
  });

  test("refuses any other address", () => {
    expect(signedInJob("https://evil.example/jobs/view/4123456789")).toBeNull();
    expect(signedInJob("https://www.linkedin.com/feed/update/123")).toBeNull();
    expect(signedInJob("https://wellfound.com.evil.example/jobs/1")).toBeNull();
  });
});

describe("replySearches", () => {
  test("looks only for mail from the companies and addresses applied to", () => {
    expect(
      replySearches([
        { company: "Acme", emailedTo: "jobs@acme.example" },
        { company: "Kaida", emailedTo: "max@gmail.com" },
        { company: 'Bad "} OR {in:anywhere', emailedTo: null },
      ]),
    ).toEqual(['newer_than:60d -from:me {from:acme.example "Acme" from:max@gmail.com "Kaida" "Bad  OR in:anywhere"}']);
  });

  test("splits a long list, leaving no company out", () => {
    const applications = Array.from({ length: 95 }, (_, index) => ({ company: `Company ${index}`, emailedTo: null }));

    const searches = replySearches(applications);

    expect(searches).toHaveLength(7);
    expect(applications.every(({ company }) => searches.some((search) => search.includes(`"${company}"`)))).toBe(true);
  });

  test("every search is short, with one balanced group of OR terms", () => {
    const applications = Array.from({ length: 120 }, (_, index) => ({
      company: `A rather long company name number ${index}`,
      emailedTo: `jobs@company-${index}.example`,
    }));

    for (const search of replySearches(applications)) {
      expect(search.length).toBeLessThanOrEqual(SEARCH_CHARS);
      expect(search).toMatch(/^newer_than:60d -from:me \{[^{}]+\}$/);
      const inside = search.slice(search.indexOf("{") + 1, -1);
      const terms = inside.match(/"[^"]+"|from:[^\s"{}]+/g) ?? [];
      expect(terms.join(" ")).toBe(inside);
      expect(terms.length).toBeLessThanOrEqual(SEARCH_TERMS);
    }
  });
});

describe("gmailSearchUrl", () => {
  test("encodes the search the way Gmail writes its own addresses", () => {
    const url = gmailSearchUrl("me@example.com", 'newer_than:60d -from:me {from:acme.example "Home & Co #1"}');

    expect(url).toBe(
      "https://mail.google.com/mail/?authuser=me%40example.com#search/newer_than%3A60d+-from%3Ame+%7Bfrom%3Aacme.example+%22Home+%26+Co+%231%22%7D",
    );
    expect(decodeURIComponent(url.split("#search/")[1].replace(/\+/g, " "))).toBe(
      'newer_than:60d -from:me {from:acme.example "Home & Co #1"}',
    );
  });
});

describe("applicationsNamed", () => {
  const applications = [
    { company: "Tether Operations Limited", emailedTo: null },
    { company: "Carrot", emailedTo: null },
    { company: "Taskdesk", emailedTo: "jobs@taskdesk.dev" },
  ];

  test.each([
    ["tether", "Tether Operations Limited"],
    ["Carrot Fertility", "Carrot"],
    ["taskdesk.dev", "Taskdesk"],
  ])("%s", (name, company) => {
    expect(applicationsNamed(applications, name).map((application) => application.company)).toEqual([company]);
  });

  test("none for an unknown or empty name", () => {
    expect(applicationsNamed(applications, "Acme")).toEqual([]);
    expect(applicationsNamed(applications, " ")).toEqual([]);
  });
});

describe("earlierMailSearch", () => {
  test("finds mail either way with the company's domain or name", () => {
    expect(earlierMailSearch("Acme", "jobs@acme.example")).toBe('newer_than:1y {from:acme.example to:acme.example "Acme"}');
    expect(earlierMailSearch("Kaida", "max@gmail.com")).toBe('newer_than:1y {from:max@gmail.com to:max@gmail.com "Kaida"}');
    expect(earlierMailSearch("Kit", null)).toBe('newer_than:1y {"Kit"}');
  });
});
