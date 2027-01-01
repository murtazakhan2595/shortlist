import { describe, expect, test } from "vitest";
import type { Listing } from "../schemas";
import { eligibilityOf, isOpenRemoteLocation, monthlyPayUsd, titleLimitsRemote } from "./eligibility";

const SETTINGS = { payFloorUsdMonth: 3000, excludedCountries: ["India"], blockedCompanies: ["micro1", "KDCI"] };

const LISTING: Listing = {
  source: "himalayas",
  source_id: "job-1",
  url: "https://himalayas.app/companies/acme/jobs/job-1",
  title: "Full Stack Engineer",
  company: "Acme",
  location: "Worldwide",
  countries: [],
  salary_min: null,
  salary_max: null,
  salary_currency: null,
  salary_period: null,
  seniority: ["Mid-level"],
  employment_type: "Full Time",
  categories: ["Developer"],
  tags: ["remote"],
  description: "Build our web app with React and Node.",
  fingerprint: "acme_full-stack-engineer",
  posted_at: null,
  expires_at: null,
  run_id: null,
  contact_email: null,
};

function decide(changes: Partial<Listing>) {
  return eligibilityOf({ ...LISTING, ...changes }, SETTINGS);
}

test("a mid-level developer job open worldwide is eligible", () => {
  expect(decide({})).toEqual({ eligibility: "eligible", eligibility_reason: null });
});

describe("drops what clearly does not fit", () => {
  test.each([
    [{ company: "KDCI" }, "A company you blocked"],
    [{ company: "kdci." }, "A company you blocked"],
    [{ company: "Micro1" }, "A company you blocked"],
    [{ title: "Account Manager", categories: ["Sales", "Customer Service"] }, "Not a technical role"],
    [{ title: "Director of Engineering" }, "Above the seniority range"],
    [{ title: "Founding CTO" }, "Above the seniority range"],
    [{ title: "Engineering Manager", seniority: ["Manager"] }, "Above the seniority range"],
    [{ salary_max: 1500, salary_currency: "USD", salary_period: "month" }, "below the floor"],
    [{ salary_max: 10, salary_currency: "USD", salary_period: "hour" }, "below the floor"],
    [{ salary_max: 25_000, salary_currency: "PKR", salary_period: "month" }, "below the floor"],
    [{ description: "An active Secret security clearance is required." }, "security clearance or citizenship"],
    [{ description: "You must be a U.S. citizen." }, "security clearance or citizenship"],
    [{ description: "Client Requirements: applicants MUST BE US Citizens and be able to obtain Public Trust clearance." }, "security clearance or citizenship"],
    [{ countries: ["India"] }, "Open only to India"],
    [{ description: "We are a startup based in India, building fintech." }, "based in India"],
  ])("%o", (changes, reason) => {
    const decided = decide(changes);
    expect(decided.eligibility).toBe("excluded");
    expect(decided.eligibility_reason).toContain(reason);
  });
});

describe("keeps a listing when in doubt", () => {
  test.each([
    ["a company whose name only contains a blocked one", { company: "Microsoft" }],
    ["a technical title in a non-technical category", { title: "DevOps Engineer", categories: ["Operations"] }],
    ["an AI role filed under Product", { title: "AI Product Engineer", categories: ["Product"] }],
    ["no category at all", { title: "Specialist", categories: [] }],
    ["a mix of categories with one technical", { title: "Growth Hacker", categories: ["Marketing", "Developer"] }],
    ["more years than the owner has", { description: "You have 10+ years of professional software experience." }],
    ["a lead engineer", { title: "Lead Software Engineer" }],
    ["a staff or principal engineer", { title: "Staff / Principal Engineer" }],
    ["a placeholder instead of pay", { salary_max: 1, salary_currency: "USD", salary_period: "year" }],
    ["pay at the floor", { salary_max: 3000, salary_currency: "USD", salary_period: "month" }],
    ["pay in an unknown currency", { salary_max: 100_000, salary_currency: "JPY", salary_period: "month" }],
    ["open to India and Pakistan", { countries: ["India", "Pakistan"] }],
  ])("%s", (_, changes) => {
    expect(decide(changes).eligibility).not.toBe("excluded");
  });
});

describe("flags doubts, ranked lower", () => {
  test.each([
    [{ description: "You must be authorized to work in the United States." }, "work authorisation"],
    [{ description: "We cannot sponsor visas." }, "work authorisation"],
    [{ seniority: ["Entry-level"] }, "entry level"],
    [{ countries: ["Asia"] }, "Lists Asia, not Pakistan"],
  ])("%o", (changes, doubt) => {
    const decided = decide(changes);
    expect(decided.eligibility).toBe("unclear");
    expect(decided.eligibility_reason).toContain(doubt);
  });
});

test("an excluded country with brackets or dots in its name is matched as written", () => {
  const settings = { ...SETTINGS, excludedCountries: ["Congo (DRC)", "St. Kitts [and Nevis"] };

  expect(eligibilityOf({ ...LISTING, description: "We are based in Congo (DRC), hiring now." }, settings)).toEqual({
    eligibility: "excluded",
    eligibility_reason: "The employer is based in Congo (DRC)",
  });
  expect(eligibilityOf({ ...LISTING, description: "We are based in Congo xDRCx." }, settings).eligibility).toBe("eligible");
  expect(eligibilityOf({ ...LISTING, description: "Located in St. Kitts [and Nevis." }, settings).eligibility).toBe("excluded");
});

describe("a job or employer in an excluded country, with no list of countries", () => {
  function wellfound(location: string, description: string) {
    return decide({ source: "wellfound", countries: [], seniority: [], categories: [], location, description });
  }

  test.each([
    [
      "Remote (Everywhere)",
      "AI Engineer (posted by Acme, an AI and mobile-first consulting firm, Gurgaon). Remote only, hires everywhere. ₹10L-₹12L per year, no equity.",
      "Pays in the currency of India",
    ],
    ["Faridabad · Remote", "AI Engineer. Remote only, hires everywhere.", "The job or employer is in India"],
    [
      "Remote (Everywhere) or Pune",
      "Acme (network security startup, San Jose, 11-50 people) is building a runtime for AI agents. ₹5L-₹30L, onsite in Pune or remote everywhere, full-time.",
      "The job or employer is in India",
    ],
    [
      "Remote (Everywhere) or Gurugram",
      "Acme (trust infrastructure for India's wellness economy, 11-50 people, Gurugram). ₹7L-₹8L plus 0.1%-0.3% equity, remote everywhere or Gurugram, full-time.",
      "The job or employer is in India",
    ],
    ["Remote; India", "Build our platform.", "The job or employer is in India"],
    ["Remote", "Compensation: 18-24 LPA. Build our platform.", "Pays in the currency of India"],
    ["Remote", "We are a fintech headquartered in Bengaluru.", "The employer is based in India"],
  ])("%s: %s", (location, description, reason) => {
    expect(wellfound(location, description)).toEqual({ eligibility: "excluded", eligibility_reason: reason });
  });

  test("pay stated in rupees", () => {
    expect(decide({ salary_max: 1_200_000, salary_currency: "INR", salary_period: "year" }).eligibility_reason).toBe(
      "Pays in the currency of India",
    );
  });

  test.each([
    ["Remote (Everywhere)", "AI Engineer. Remote only, hires everywhere. $60k-$80k per year."],
    ["Remote (Everywhere)", "We sell to retailers and have customers in India, Brazil and the US."],
    ["Remote", "Our team spans London, Bengaluru and New York."],
    ["Remote (India or Pakistan)", "Build our platform. $3,000-$4,000 a month."],
    ["Indianapolis, Indiana · Remote", "Build our platform."],
    ["Remote", "Salary: 3-4 lakh PKR a month."],
  ])("kept: %s: %s", (location, description) => {
    expect(wellfound(location, description).eligibility).not.toBe("excluded");
  });
});

test("converts stated pay to US dollars a month", () => {
  expect(monthlyPayUsd({ ...LISTING, salary_min: 60_000, salary_max: 72_000, salary_currency: "USD", salary_period: "year" })).toBe(6000);
  expect(monthlyPayUsd({ ...LISTING, salary_max: 20, salary_currency: "USD", salary_period: "hour" })).toBe(3200);
  expect(monthlyPayUsd({ ...LISTING, salary_max: 3000, salary_currency: "EUR", salary_period: "month" })).toBeCloseTo(3300);
  expect(monthlyPayUsd({ ...LISTING, salary_max: 350_000, salary_currency: "PKR", salary_period: "month" })).toBeCloseTo(1250);
  expect(monthlyPayUsd(LISTING)).toBeNull();
});

test("a title naming several roles is dropped only when every one is above the range", () => {
  expect(decide({ title: "CTO, Senior Engineer" }).eligibility).toBe("eligible");
  expect(decide({ title: "CTO and VP of Engineering" }).eligibility_reason).toMatch("Above the seniority range");
});

describe("a Hacker News post: kept when it can be done from Pakistan", () => {
  // The first line of the description is the post's own first line.
  function decidePost(description: string) {
    return decide({ source: "hackernews", countries: [], seniority: [], categories: [], location: null, description });
  }

  test.each([
    "Acme | Engineer | REMOTE (Worldwide)\n\nDetails",
    "Acme | Engineer | Remote (Global)",
    "Acme | Engineer | REMOTE (EMEA/APAC)",
    "Acme | Engineer | Remote, anywhere in the world",
    // An employer that sponsors a visa or helps with relocation is open to the owner.
    "Acme | Engineer | ONSITE in London | Visa sponsorship",
    "Acme | Engineer | Berlin | HYBRID\n\nWe offer relocation support.",
    "Acme | Engineer | NYC | ONSITE\n\nWe sponsor H-1Bs.",
  ])("eligible: %s", (description) => {
    expect(decidePost(description)).toEqual({ eligibility: "eligible", eligibility_reason: null });
  });

  test.each([
    ["Acme | Engineer | San Francisco | ONSITE", "On-site or hybrid, with no visa sponsorship"],
    ["Acme | Engineer | NYC | HYBRID\n\nWe don’t offer visa sponsorship.", "On-site or hybrid, with no visa sponsorship"],
    ["Acme | Engineer | Remote, but not remote for this role: no remote", "On-site or hybrid, with no visa sponsorship"],
    // A "remote" in the body does not undo an office in the first line.
    ["SalesJack | Engineer | Toronto, ON | HYBRID (3 days/week in office)\n\nWe are a remote-friendly team.", "On-site or hybrid, with no visa sponsorship"],
    ["Acme | Engineer | London | 2 days a week in the office\n\nRemote days the rest of the week.", "On-site or hybrid, with no visa sponsorship"],
    ...[
      "REMOTE (US only, EST hours)",
      "REMOTE (Germany, CET timezone)",
      "REMOTE (US, overlap with EST)",
      "REMOTE (NY or anywhere within the US)",
      "NYC or anywhere US | Remote (US)",
    ].map((place) => [`Acme | Engineer | ${place}`, "Remote only within a region that leaves out Pakistan"]),
    ["Acme | Engineer | Remote (Germany)", "Remote only within a region that leaves out Pakistan"],
    ["Acme | Engineer | REMOTE [Europe / GMT+2]", "Remote only within a region that leaves out Pakistan"],
    ["Acme | Engineer | Remote US or Ontario, Canada", "Remote only within a region that leaves out Pakistan"],
    ["Acme | Engineer | US-based remote", "Remote only within a region that leaves out Pakistan"],
    // The first line decides: "worldwide" in the body is about the members, not the job.
    ["Acme | Engineer | Remote (North America / LatAm)\n\nOur members are worldwide.", "Remote only within a region that leaves out Pakistan"],
    // A visa that is ruled out does not count as offered.
    ["Acme | Engineer | Remote (US)\n\nWe are not able to sponsor visas.", "Remote only within a region that leaves out Pakistan"],
    ["Acme | Engineer | REMOTE (US/Canada)\n\nVisa: H-1B transfers supported; no new visa sponsorship", "Remote only within a region that leaves out Pakistan"],
    // Someone's own "who wants to be hired" post, put in the hiring thread.
    ["SEEKING WORK | Remote (CET / UTC+1) | Async-first", "Someone looking for work, not a job"],
    ["Location: Bangalore\n\nRemote: Yes\n\nWilling to relocate: No\n\nEmail: me@example.com", "Someone looking for work, not a job"],
  ])("excluded: %s", (description, reason) => {
    expect(decidePost(description)).toEqual({ eligibility: "excluded", eligibility_reason: reason });
  });

  test("the US or anywhere is open", () => {
    expect(decidePost("Acme | Engineer | REMOTE (US or anywhere)").eligibility).toBe("eligible");
    expect(decidePost("Acme | Engineer | Remote (US or anywhere in Europe)").eligibility).toBe("excluded");
  });

  test("a first line offering remote or hybrid is kept", () => {
    expect(decidePost("Acme | Engineer | Remote or hybrid in NYC | Full-time").eligibility).not.toBe("excluded");
  });

  test.each([
    "Acme | Engineer | REMOTE | Full-time",
    "Acme | Engineer | NYC or Remote",
    // A preference is not a limit.
    "Acme | Engineer | REMOTE (CET ±3 preferred)",
    // Hours are not a place.
    "Acme | Engineer | REMOTE (US Timezones)",
    "Acme | Engineer | REMOTE (2h CET overlap)",
    "Acme | Engineer | REMOTE (6+ hours overlap with CET)",
    "Acme | Engineer | REMOTE (AMER or EMEA time zones)",
    "Acme | Engineer | REMOTE (CET ±2h)",
    "Acme | Engineer | REMOTE (EST hours)",
    "Acme | Engineer | REMOTE (UTC-8 to UTC+2)",
    "Acme | Engineer | REMOTE (PST/MST/CST/EST)",
    "Acme | Engineer | REMOTE (contract)",
    "Acme | Engineer | Remote US TIMEZONES",
    "Acme | Engineer | REMOTE (all remote)",
    // "us" the word is not the country.
    "Acme | Engineer | Remote\n\nJoin us remote-first folks.",
  ])("unclear: %s", (description) => {
    expect(decidePost(description)).toEqual({ eligibility: "unclear", eligibility_reason: "Remote, but it does not say from where" });
  });

  test("the first line's silence lets the body decide", () => {
    expect(decidePost("Acme | Engineer | Remote\n\nThis role is open worldwide.").eligibility).toBe("eligible");
    expect(decidePost("Acme | Engineer | Remote\n\nUS only, sorry.").eligibility).toBe("excluded");
  });

  test("a Himalayas listing is not judged by these words: Himalayas already lists jobs open to Pakistan", () => {
    expect(decide({ description: "Work from our office in San Francisco." }).eligibility).toBe("eligible");
  });
});

describe("a job board's location field", () => {
  test.each(["Remote", "Distributed", "Anywhere", "Remote - Worldwide", "Remote (Global)", "Remote, APAC", "100% Remote", "Home based - Worldwide"])(
    "%s is open to Pakistan",
    (location) => expect(isOpenRemoteLocation(location)).toBe(true),
  );

  test.each([
    "Remote - United States",
    "United States - Remote",
    "Canada (Remote)",
    "Remote, US",
    "Remote - EMEA",
    "Boston, MA / Remote",
    "Remote; Remote - US",
    "Hybrid",
    "London",
    "Malaysia, Asia",
    "",
  ])("%s is not", (location) => expect(isOpenRemoteLocation(location)).toBe(false));
});

describe("a Greenhouse job: kept only when every place it names is open", () => {
  function decideBoardJob(location: string, description = "Build our API in TypeScript.") {
    return decide({ source: "greenhouse", countries: [], seniority: [], categories: [], location, description });
  }

  test("eligible when the location and offices name no region", () => {
    expect(decideBoardJob("Remote")).toEqual({ eligibility: "eligible", eligibility_reason: null });
  });

  test("dropped when an office limits it to a region", () => {
    expect(decideBoardJob("Remote; Remote US")).toEqual({
      eligibility: "excluded",
      eligibility_reason: "Remote only within a region that leaves out Pakistan",
    });
  });

  test("kept when the post offers a visa", () => {
    expect(decideBoardJob("Remote; Remote US", "We offer visa sponsorship.").eligibility).toBe("eligible");
  });

  test("unclear when the post itself names a region", () => {
    expect(decideBoardJob("Remote", "This role is remote within the EU.")).toEqual({
      eligibility: "unclear",
      eligibility_reason: "Remote, but the post may limit where you can work from",
    });
  });
});

describe("a board job whose location says Remote but whose post limits who may apply", () => {
  function decidePost(description: string) {
    return decide({ source: "ashby", countries: [], seniority: [], categories: [], location: "Remote", description });
  }

  // Wording from real posts.
  test.each([
    "Remote-First Policy: Work from anywhere in the US (with occasional team offsites)",
    "Position will be remote (residing anywhere in the United States and authorized to work in the U.S.)",
    "Candidates must be currently authorized to work in the United States on a full-time basis.",
    "All EdReports employees must reside in and be authorized to work in the United States.",
    "We're only hiring those authorized to work in the United States.",
    "This position requires candidates to be authorized to work in the US on an ongoing basis.",
    "Applicants must be currently authorized to work for any employer in the U.S.",
    "Location: Remote (United States only). Applicants must be physically based in the US.",
    "LOCATION: Remote within the United States, with the ability to work ET or CT hours.",
    "This role is open to candidates based in Europe (including UK) only with a valid right to work.",
    "You must live in Canada.",
    "You’re legally authorized to work in the United States and able to work US-hours",
    "Location: Remote (US). Bay Area is a plus, since much of our team is based there.",
    "Location: US - Remote",
    "Location: Remote, USA",
    "Due to contractual and security requirements, all work must be performed while physically present within the United States or its territories.",
    "Please only apply if you are able to live and work full-time in one of the states listed above.",
    "For all other positions, these roles can sit in any of the following 41 states: AL, AR, AZ, CA (exempt only), CO.",
    // It says no visa, though it names "sponsoring visas".
    "Candidates must be independently authorized to work in the United States without requiring employer-provided immigration sponsorship. Lean TECHniques is unable to provide employment-based immigration sponsorship, including sponsoring visas or filing employment-based immigration petitions or transfers, now or in the future.",
  ])("dropped: %s", (description) => {
    expect(decidePost(description)).toEqual({
      eligibility: "excluded",
      eligibility_reason: "Remote only within a region that leaves out Pakistan",
    });
  });

  test.each([
    // Where people work from, not who may apply.
    "This role is remote-first, so it can be executed from anywhere in Europe and the US East Coast.",
    "Remote-first: Work from anywhere in Latin America with a highly collaborative team.",
    "Fully remote: anywhere in the US or Europe.",
    // Look-alikes.
    "Benefits: (U.S. only) 100% coverage of medical, dental, and vision insurance.",
    "We confirm that you are authorized to work in the U.S. only after a job offer is accepted.",
    "For positions located in the United States, applicants must be authorized to work in the United States.",
    "Work from anywhere in the world.",
    "You're legally authorized to work in the US or your country of residence.",
    "If you're legally authorized to work in the United States, tell us.",
    "Location: Remote (US time zones)",
    "Located in Central or Eastern US time zones (CST or EST) strongly preferred.",
    "Lean TECHniques is a US-based employer with specific geographic and employment eligibility requirements.",
    "Founded in 2016, Kin is a remote-first employer with Kinfolk across more than 35 states.",
  ])("kept: %s", (description) => {
    expect(decidePost(description).eligibility).not.toBe("excluded");
  });

  test("kept when the post offers a visa", () => {
    expect(decidePost("You must be authorized to work in the US. We offer visa sponsorship.").eligibility).not.toBe("excluded");
  });

  test("kept when its places name Pakistan among other countries", () => {
    const description = "You must live in Canada. This position does not offer employment visa sponsorship.";
    const listing = { source: "greenhouse", countries: [], location: "Remote; Australia; Pakistan; United States", description };
    expect(decide(listing).eligibility).not.toBe("excluded");
  });

  test("a Himalayas listing is not judged by these words", () => {
    expect(decide({ description: "You must be authorized to work in the United States." }).eligibility).toBe("unclear");
  });
});

describe("a post that hires only US citizens and residents", () => {
  // Wording from real posts.
  test.each([
    "Accordingly, this role is restricted to individuals who qualify as “U.S. persons,” defined by federal law as U.S. citizens.",
    "We can only hire permanent US residents at this time.",
    "Due to ITAR, you must be a U.S. person.",
    "All applicants must be U.S. persons.",
    "Only US persons may apply.",
  ])("dropped: %s", (description) => {
    expect(decide({ source: "ashby", location: "Remote", description }).eligibility_reason).toBe("Open only to US citizens and residents");
  });

  test.each([
    "Access to some data is limited to U.S. persons.",
    "Certain projects are restricted to U.S. persons, but this role is not.",
    "This role is not restricted to U.S. persons.",
    "Our clients include US persons living abroad.",
    "We only hire people who care.",
  ])("kept: %s", (description) => {
    expect(decide({ description }).eligibility).not.toBe("excluded");
  });
});

describe("a Himalayas job marked Worldwide whose post hires in one region", () => {
  // Wording from real posts.
  test.each([
    "Location:LATAM 100% Remote",
    "Job Location: LATAM",
    "Location: 100% Remote (LATAM)",
    "Location: LATAM (US Eastern Time Zone required)",
    "We are looking for engineers based in Latin America.",
    "We’re looking to hire a Senior Frontend Engineer located within Africa to join our fast-growing, fully remote team.",
    "We need an English-fluent PART-TIME Junior Frontend Developer, based in Latin America, available to work remotely.",
  ])("dropped: %s", (description) => {
    expect(decide({ description }).eligibility_reason).toBe("Remote only within a region that leaves out Pakistan");
  });

  test.each([
    "We are a payments company based in Africa.",
    "We're hiring an engineer to join a remote-first company based in Europe.",
    "We are looking for a Senior Engineer to join our client, a fintech based in Europe.",
    "Location: Europe timezone overlap, remote",
    "Location: EMEA time zones",
    "Location: Europe preferred but open to all countries",
    "Location: Europe / Remote (any country)",
    "Location: Europe, North America, South America, Africa, Oceania",
    "Location: Europe. We offer visa sponsorship.",
    "Join our close-knit LATAM remote team.",
    "Location: Europe, Asia or Africa",
    "Location: LATAM or anywhere.",
  ])("kept: %s", (description) => {
    expect(decide({ description }).eligibility).not.toBe("excluded");
  });

  test("kept when Himalayas lists the countries itself", () => {
    expect(decide({ countries: ["Pakistan"], description: "Location: LATAM 100% Remote" }).eligibility).not.toBe("excluded");
  });
});

describe("a title can limit a remote job to a region", () => {
  test.each([
    "Senior Solutions Architect (Remote - Brazil)",
    "Software Engineer - Remote (US)",
    "Backend Developer, Remote, LATAM",
    "Full Stack Engineer | Remote | Europe",
    "Data Engineer (Remote, United Kingdom)",
  ])("%s is limited", (title) => expect(titleLimitsRemote(title)).toBe(true));

  test.each([
    "Full Stack Engineer, Integrations - Remote",
    "Machine Learning Researcher (MSc. or PhD), Remote- Contract",
    "Senior Engineer (Remote - Worldwide)",
    "AI Engineer (Remote, APAC)",
    "Backend Engineer - Remote (Pakistan or Brazil)",
    "Frontend Engineer - Brazil Payments",
    "Join us: Remote Platform Engineer",
  ])("%s is not", (title) => expect(titleLimitsRemote(title)).toBe(false));

  test("a Hacker News title is left to the post's own location rules, as it often names an office beside remote", () => {
    const post = { source: "hackernews", title: "Berlin, Germany (or remote, CET/CEST overlap)", countries: [], seniority: [], categories: [] };
    expect(decide({ ...post, description: "Acme | Engineer | Berlin, Germany (or remote, CET/CEST overlap)\nRemote worldwide welcome." }).eligibility).toBe("eligible");
  });

  test("a job whose title names such a region is dropped, even when its location just says Remote", () => {
    expect(decide({ source: "greenhouse", location: "Remote", countries: [], title: "Senior Solutions Architect (Remote - Brazil)" })).toEqual({
      eligibility: "excluded",
      eligibility_reason: "Remote only within a region that leaves out Pakistan",
    });
  });
});
