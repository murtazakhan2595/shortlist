import "server-only";
import { escapeRegExp } from "@/lib/regex";
import { ASHBY_SOURCE } from "@/server/ashby";
import { GREENHOUSE_SOURCE } from "@/server/greenhouse";
import { HACKER_NEWS_SOURCE } from "@/server/hacker-news";
import { HIMALAYAS_SOURCE } from "@/server/himalayas";
import { slugify } from "@/server/job-key";
import { LEVER_SOURCE } from "@/server/lever";
import { getAdminClient } from "@/server/supabase/admin";
import type { Eligibility, Listing } from "../schemas";

// Plain code that runs before any model call. An "excluded" listing clearly does not fit and is never
// scored; an "unclear" one is kept, scored and ranked lower. When in doubt, a rule keeps the listing:
// judging fit is the scoring step's job.

export type FilterSettings = { payFloorUsdMonth: number; excludedCountries: string[]; blockedCompanies: string[] };

const OWNER_COUNTRY = "Pakistan";

// Company boards, whose location names every place a job is open to.
const BOARD_SOURCES: string[] = [GREENHOUSE_SOURCE, LEVER_SOURCE, ASHBY_SOURCE];

export async function loadFilterSettings(): Promise<FilterSettings> {
  const { data, error } = await getAdminClient()
    .from("settings")
    .select("pay_floor_usd_month, excluded_countries, blocked_companies")
    .single();
  if (error) throw new Error(`Could not load the filter settings: ${error.message}`);
  return {
    payFloorUsdMonth: data.pay_floor_usd_month,
    excludedCountries: data.excluded_countries,
    blockedCompanies: data.blocked_companies,
  };
}

export function eligibilityOf(listing: Listing, settings: FilterSettings): Eligibility {
  const excludedBecause = exclusionReason(listing, settings);
  if (excludedBecause) return { eligibility: "excluded", eligibility_reason: excludedBecause };

  const doubts = unclearReasons(listing);
  if (doubts.length > 0) return { eligibility: "unclear", eligibility_reason: doubts.join("; ") };
  return { eligibility: "eligible", eligibility_reason: null };
}

function exclusionReason(listing: Listing, settings: FilterSettings): string | null {
  if (isBlockedCompany(listing.company, settings.blockedCompanies)) return BLOCKED_COMPANY_REASON;
  if (isNonTechnical(listing)) return "Not a technical role";
  if (isAboveSeniorityRange(listing)) return "Above the seniority range (management)";

  const pay = monthlyPayUsd(listing);
  if (pay !== null && pay < settings.payFloorUsdMonth) return `Pays about ${Math.round(pay)} USD a month, below the floor`;

  if (CLEARANCE_OR_CITIZENSHIP.test(listing.description)) return "Asks for a security clearance or citizenship";
  if (US_PERSONS_ONLY.test(listing.description)) return "Open only to US citizens and residents";
  if (listing.source === HACKER_NEWS_SOURCE) {
    if (JOB_SEEKER_POST.test(listing.description)) return "Someone looking for work, not a job";
    const place = checkLocation(listing);
    if (place.excluded) return place.excluded;
  }
  // Every place a board job names must be open: "Remote; Remote US" is limited to the US. A location of
  // just "Remote" can still hide the limit in the post: "Must be authorized to work in the United States".
  // A list of countries that names the owner's is open, whatever else it names.
  const boardPlaces = (listing.location ?? "").split(";").filter((place) => place.trim() !== "");
  if (
    BOARD_SOURCES.includes(listing.source) &&
    !offersVisa(listing.description) &&
    !boardPlaces.some((place) => place.trim() === OWNER_COUNTRY) &&
    (!boardPlaces.every(isOpenRemoteLocation) || postLimitsRemote(listing.description))
  ) {
    return `Remote only within a region that leaves out ${OWNER_COUNTRY}`;
  }
  // A Hacker News title is the post's first line, read above, where an office often sits beside "or remote".
  if (listing.source !== HACKER_NEWS_SOURCE && titleLimitsRemote(listing.title) && !offersVisa(listing.description)) {
    return `Remote only within a region that leaves out ${OWNER_COUNTRY}`;
  }
  // Himalayas can say "Worldwide" for a job whose post names the one region it hires in.
  if (listing.source === HIMALAYAS_SOURCE && listing.countries.length === 0 && hiresInOneRegion(listing.description)) {
    return `Remote only within a region that leaves out ${OWNER_COUNTRY}`;
  }
  return countryReason(listing, settings.excludedCountries);
}

// --- Blocked companies ---

export const BLOCKED_COMPANY_REASON = "A company you blocked";

// Slugified, so capitals and punctuation do not matter, but a part never matches a whole: blocking
// "micro1" does not block "Microsoft".
export function isBlockedCompany(company: string, blockedCompanies: string[]): boolean {
  const key = slugify(company);
  return key !== "" && blockedCompanies.some((blocked) => slugify(blocked) === key);
}

// --- Technical roles ---

// Categories that are clearly not engineering. A listing is dropped only when every category it has is one
// of these and its title has no technical word, so a "DevOps Engineer" filed under Operations is kept.
const NON_TECHNICAL_CATEGORIES = [
  "Sales",
  "Marketing",
  "Growth",
  "Human Resources",
  "Customer Service",
  "Finance",
  "Legal",
  "Logistics",
  "Operations",
  "Content Creator",
  "Design",
  "Product",
  "Education",
];
export const TECHNICAL_TITLE =
  /engineer|developer|programmer|software|full[- ]?stack|front[- ]?end|back[- ]?end|web|mobile|\bios\b|android|\bai\b|\bml\b|machine learning|\bllm|data|devops|cloud|platform|architect|automation|integration|technical|technology|\bit\b|\bqa\b|\bsre\b|python|java|react|node|typescript|javascript|\.net|php|laravel/i;

function isNonTechnical(listing: Listing): boolean {
  const onlyNonTechnical =
    listing.categories.length > 0 && listing.categories.every((category) => NON_TECHNICAL_CATEGORIES.includes(category));
  return onlyNonTechnical && !TECHNICAL_TITLE.test(listing.title);
}

// --- Seniority: engineers at any level, not management ---
// The years a post asks for never drop it: the owner applies to well-matched roles whatever the years.

const LEVELS_ABOVE_RANGE = ["Manager", "Director", "Executive"];
const TITLE_ABOVE_RANGE = /\b(head of|director|vp|vice president|chief|cto)\b/i;

function isAboveSeniorityRange(listing: Listing): boolean {
  const labelledAbove = listing.seniority.length > 0 && listing.seniority.every((level) => LEVELS_ABOVE_RANGE.includes(level));
  return labelledAbove || isTitleAboveRange(listing.title);
}

/** A title can name several roles ("CTO, Senior Engineer"): above only when every one is. */
export function isTitleAboveRange(title: string): boolean {
  const roles = title.split(/[,;/&]|\band\b/i).filter((role) => role.trim() !== "");
  return roles.length > 0 && roles.every((role) => TITLE_ABOVE_RANGE.test(role));
}

// --- Pay: dropped only when stated below the floor ---

// Rough rates: a few percent either way does not matter for a floor. Pay in another currency counts as unstated.
const USD_PER_UNIT: Record<string, number> = { USD: 1, EUR: 1.1, GBP: 1.3, CAD: 0.73, AUD: 0.66, PKR: 1 / 280 };
const MONTHS_PER_PERIOD: Record<string, number> = { hour: 1 / 160, month: 1, year: 12 };
// Boards sometimes hold a placeholder ("1 USD a year") or a price per task: less than this is no
// salary. Rupee pay can really be this low.
const LOWEST_REAL_PAY_USD_MONTH = 100;

export function monthlyPayUsd(listing: Listing): number | null {
  const pay = listing.salary_max ?? listing.salary_min;
  const rate = USD_PER_UNIT[listing.salary_currency ?? ""];
  const months = MONTHS_PER_PERIOD[listing.salary_period ?? ""];
  if (!pay || rate === undefined || months === undefined) return null;
  const monthly = (pay * rate) / months;
  return monthly < LOWEST_REAL_PAY_USD_MONTH && listing.salary_currency !== "PKR" ? null : monthly;
}

// --- Where candidates may be ---

const CLEARANCE_OR_CITIZENSHIP =
  /security clearance|clearance (is )?required|active (secret|top secret|ts\/sci)|must be (an? )?(u\.?s\.?|us|united states|eu|uk|canadian|australian) citizens?|(u\.?s\.?|us) citizens? only|citizenship (is )?required/i;
// "Restricted to individuals who qualify as “U.S. persons,”": citizens, green card holders and refugees only.
const US_PERSONS_ONLY =
  /\b(?:role|position|job|opening|opportunity|employment) is (?:restricted|limited|open only|only open) to [^.\n]{0,60}\bu\.?s\.? persons\b|\b(?:you|applicants|candidates) must (?:be|qualify as) (?:an? )?["“]?u\.?s\.? persons?\b|\bonly u\.?s\.? persons (?:may|can) apply\b|\bonly hire (?:permanent )?u\.?s\.? (?:permanent )?residents\b/i;

// Signs that a job is in a country when no list of countries says so: its cities, and pay in its currency.
// Wellfound and similar sites say "Remote (Everywhere) or Pune" with pay in rupees for a company in India.
// "Lakh" is left out: posts in Pakistan use it too.
const COUNTRY_SIGNS: Record<string, { cities: string[]; currency: string; pay: RegExp }> = {
  India: {
    cities: [
      "Bengaluru",
      "Bangalore",
      "Mumbai",
      "New Delhi",
      "Delhi",
      "Gurugram",
      "Gurgaon",
      "Noida",
      "Faridabad",
      "Pune",
      "Hyderabad",
      "Chennai",
      "Kolkata",
      "Ahmedabad",
      "Jaipur",
      "Kochi",
      "Chandigarh",
      "Indore",
    ],
    currency: "INR",
    pay: /₹|\bINR\b|\bLPA\b/,
  },
};

type CountryFields = Pick<Listing, "countries" | "location" | "description" | "salary_currency">;

/** Why a job is left out for being in an excluded country, or null. The bot's saved jobs are checked with it too. */
export function countryReason(listing: CountryFields, excludedCountries: string[]): string | null {
  const openOnlyToExcluded =
    listing.countries.length > 0 && listing.countries.every((country) => excludedCountries.includes(country));
  if (openOnlyToExcluded) return `Open only to ${listing.countries.join(", ")}`;

  const location = listing.location ?? "";
  for (const country of excludedCountries) {
    const signs = COUNTRY_SIGNS[country];
    const places = new RegExp(`(?<!\\w)(?:${[country, ...(signs?.cities ?? [])].map(escapeRegExp).join("|")})(?!\\w)`, "i");
    if (new RegExp(`\\b(based|headquartered|located) in ${places.source}`, "i").test(listing.description)) {
      return `The employer is based in ${country}`;
    }
    // A location that also names the owner's country is open to the owner.
    if (places.test(location) && !location.includes(OWNER_COUNTRY)) return `The job or employer is in ${country}`;
    if (signs && (listing.salary_currency === signs.currency || signs.pay.test(`${location}\n${listing.description}`))) {
      return `Pays in the currency of ${country}`;
    }
  }
  return null;
}

// --- Where the work is done, for sources with no list of countries ---
// The post's first line decides when it says where; the body is read only when it does not, as a body's
// "worldwide" is often about something else.

export const REMOTE = /\bremote\b|work from anywhere/i;
// A "Who wants to be hired?" post put in the hiring thread by mistake ("Location: ... Willing to relocate: ...").
const JOB_SEEKER_POST = /^location:[\s\S]*\bwilling to relocate:|^seeking work\b(?!-)/i;
const NOT_REMOTE = /\b(no|not|non)[\s-]remote\b|\b(on-?site|in[- ]office) only\b/i;
// A first line naming office work and not remote: "Toronto, ON | HYBRID (3 days/week in office)". A "remote"
// further down the post is often about something else, such as remote-first tooling.
const OFFICE_WORK = /\b(hybrid|on-?site|in[- ]office|in[- ]person)\b|\bdays?\s*(?:\/|a|per)\s*week\b/i;
// Only phrases about where the work can be done: "a global company" says nothing about that.
// "Work from anywhere in the US" is not open: "from anywhere" and "US or anywhere" count only when no place
// follows.
const OPEN_TO_OWNER =
  /\b(worldwide|anywhere in the world|from anywhere(?!\s+in\b)|or anywhere(?=\s*(?:[)\],;|.]|$))|remote[\s(,:–—-]*(global|anywhere|international)|global(ly)? remote|any time ?zones?|all time ?zones|pakistan|asia|apac)\b/i;
// "Remote (Germany)", "REMOTE [Europe / GMT+2]": what the brackets name is where the job is open.
const REMOTE_WITH_PLACE = /remote\s*[([]\s*([^)\]]{1,60})[)\]]/gi;
// One part of such a bracket that names only hours ("2h CET overlap", "US time zones", "UTC-8 to UTC+2") or no
// place ("all remote", "contract"). The owner can work any team's hours, so these limit nothing.
const HOURS_OR_NO_PLACE =
  /\boverlap|\btime[ -]?zones?\b|\bhours\b|^(?:all|fully|100%)?\s*remote$|^(?:100%|full[ -]?time|part[ -]?time|contract|async)$|^(?:CES?T|GMT|UTC|[ECMP][SD]?T|hrs?|to|and|or|[\s\d+\-−–±/:h])+$/i;
const AREA_WORDS = "united states|north america|americas|canada|united kingdom|europe|latin america|latam";
const REMOTE_IN_AREA_WORDS = new RegExp(
  `remote\\s*[,:–—-]?\\s*(?:in |within )?(?:the )?(?:${AREA_WORDS})\\b(?! (?:time[ -]?zones?|hours)\\b)|\\b(?:${AREA_WORDS})[\\s-]*(?:only|based)\\b`,
  "i",
);
// Matched with capitals only, so the word "us" in "join us" is never read as the country.
const AREA_CODES = "US|USA|U\\.S\\.A?\\.?|UK|EU";
const REMOTE_IN_AREA_CODES = new RegExp(
  `(?:remote|Remote|REMOTE)\\s*[,:–—-]?\\s*(?:in |within )?(?:the )?(?:${AREA_CODES})(?!\\w| (?:[Tt]ime[ -]?[Zz]ones?|TIME[ -]?ZONES?|[Hh]ours|HOURS)\\b)|(?<!\\w)(?:${AREA_CODES})[\\s-]*(?:only|Only|ONLY|based|Based|remote|Remote|REMOTE)\\b`,
);

// An H-1B transfer is not sponsorship: only someone who already has the visa can use it.
const VISA_OFFERED =
  /\bvisa sponsorship\b|\bsponsor(s|ing)? (work )?(visas?|h-?1bs?)\b|\bwill sponsor\b|\brelocation (assistance|support|package|help|bonus|is provided|available)\b|\bhelp (you )?relocate\b/i;
// "Unable to provide employment-based immigration sponsorship, including sponsoring visas" offers none.
const NO_VISA =
  /\b(no|not|cannot|can['’]t|can ?not|unable to|won['’]t|will not|don['’]t|do not|doesn['’]t|does not)\s+(able to\s+|offer\s+|provide\s+|currently\s+|new\s+)*((visa|work|employment(-based)?|immigration)\s+){0,2}sponsor/i;

export function offersVisa(text: string): boolean {
  return VISA_OFFERED.test(text) && !NO_VISA.test(text);
}

function remoteScope(text: string): "open" | "limited" | "unsaid" {
  if (OPEN_TO_OWNER.test(text)) return "open";
  // A preference ("CET ±3 preferred") is not a limit.
  const places = [...text.matchAll(REMOTE_WITH_PLACE)]
    .map((match) => match[1].trim())
    .filter((place) => !/prefer/i.test(place) && !place.split(/[,;]/).every((part) => HOURS_OR_NO_PLACE.test(part.trim())));
  if (places.length > 0) return "limited";
  if (REMOTE_IN_AREA_WORDS.test(text) || REMOTE_IN_AREA_CODES.test(text)) return "limited";
  return "unsaid";
}

// A job board's location field: "Remote", "Remote - US", "Canada (Remote)", "Remote; London", "Home based - Worldwide".
const REMOTE_LOCATION = /\b(remote|distributed|anywhere|worldwide|home[\s-]based|work from home|wfh)\b/i;
const WORK_MODEL_WORDS = /\b(remote|distributed|anywhere|fully|home[\s-]based|work from home|wfh)\b|100%/gi;

/**
 * Open only when it says the job is remote and names no place, or a place that includes the owner's country.
 * A place alone is an office: "Malaysia, Asia" is not remote.
 */
export function isOpenRemoteLocation(location: string): boolean {
  if (!REMOTE_LOCATION.test(location)) return false;
  if (OPEN_TO_OWNER.test(location)) return true;
  return location.replace(WORK_MODEL_WORDS, "").replace(/[\s\p{P}]/gu, "") === "";
}

// "Solutions Architect (Remote - Brazil)": a title can limit a job whose location field just says "Remote".
// Country names come from the runtime's own list and are matched as written, so "chad" is never Chad.
const LETTERS = [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"];
const REGION_NAMES = new Intl.DisplayNames(["en"], { type: "region", fallback: "none" });
const COUNTRY_NAMES = LETTERS.flatMap((first) => LETTERS.map((second) => REGION_NAMES.of(first + second))).filter(
  (name): name is string => name !== undefined && !/Pseudo|Unknown|United Nations/.test(name),
);
const AREAS = ["Europe", "EMEA", "LATAM", "LatAm", "Latin America", "North America", "Americas", "US", "USA", "U.S.", "UK", "EU"];
const PLACE_IN_TITLE = new RegExp(`(?<![A-Za-z])(?:${[...COUNTRY_NAMES, ...AREAS].map(escapeRegExp).join("|")})(?![A-Za-z])`);

/** A title that says the job is remote and names a place, none of which includes the owner's country. */
export function titleLimitsRemote(title: string): boolean {
  return REMOTE_LOCATION.test(title) && !OPEN_TO_OWNER.test(title) && PLACE_IN_TITLE.test(title);
}

// Words in a board post that limit a job whose location field just says "Remote". Rules about who may
// apply drop a job, whatever the region. "Anywhere in Europe" is only about where people work from, so it is
// kept; "anywhere in the US" is dropped, as a US remote job needs US work authorisation.
// Look-alikes such as "(U.S. only) medical cover" are deliberately not matched.
const LIMIT_PLACE =
  "(?:the )?(?:US|USA|U\\.S\\.A?\\.?|United States|Canada|UK|United Kingdom|EU|Europe|European Union|EMEA|LATAM|Latin America|North America|Americas|Mexico|Brazil|Germany|France|Spain|Portugal|Poland|Netherlands|Ireland|India|Australia|Israel|Argentina|Colombia)(?![A-Za-z])";
// The US alone: a job open "anywhere in the US or Europe" is kept.
const US = `(?:the )?(?:US|USA|U\\.S\\.A?\\.?|United States)(?![A-Za-z])(?!\\s*(?:,|/|&|or|and)\\s*${LIMIT_PLACE})`;
const POST_LIMITS = [
  new RegExp(`\\bmust (?:currently )?(?:reside|live|be located|be based) (?:in|within) ${LIMIT_PLACE}`, "i"),
  new RegExp(`\\b(?:(?:be|only hiring those)(?: currently| legally| independently)?|(?<!\\bif )you(?:['’]| a)re legally) authori[sz]ed to work (?:in|for any employer in) ${LIMIT_PLACE}(?! or (?:in )?(?:your|the) country)`, "i"),
  new RegExp(`\\bremote\\W{0,3}${LIMIT_PLACE}[\\s-]*only\\b`, "i"),
  new RegExp(`\\b(?:open|available) (?:only )?to (?:candidates|applicants|residents)(?: (?:based|located|residing))? in ${LIMIT_PLACE}`, "i"),
  new RegExp(`\\b(?:anywhere in|remote (?:with)?in) ${US}`, "i"),
  // A line of its own: "Location: Remote (US)." but not "Location: Remote (US time zones)".
  new RegExp(`^\\W*(?:job )?location\\W{1,5}(?:(?:100% |fully )?remote\\W{1,4})?${US}\\W{0,3}(?:remote\\W{0,3})?(?:[.;]|$)`, "im"),
  new RegExp(`\\bwork must be (?:performed|done)(?: while)?(?: physically)?(?: present| located)? (?:in|within) ${US}`, "i"),
  // US states: "able to live and work full-time in one of the states listed above".
  new RegExp(`\\b(?:live|reside|work|sit)\\b[^.\\n]{0,30}\\bin (?:one|any) of the (?:following |listed )?(?:\\d+ )?(?:US |U\\.S\\. )?states\\b`, "i"),
];
// "For positions located in the United States, applicants must…" binds only the hires made there.
const ONLY_SOME_HIRES = /\bfor (?:positions|roles|candidates|applicants|employees|hires) (?:located|based) in\b/i;

function postLimitsRemote(description: string): boolean {
  return POST_LIMITS.some((pattern) => {
    const match = pattern.exec(description);
    if (!match) return false;
    return !ONLY_SOME_HIRES.test(description.slice(Math.max(0, match.index - 90), match.index));
  });
}

// The post says where the person hired must be: "Location: LATAM 100% Remote", "hire a Senior Frontend Engineer
// located within Africa". The role comes right before the place, so the address of the company ("join a startup
// based in Europe") does not match, and neither does a preference or a region that only names hours.
const HIRING_REGION = "(?:the )?(?:LATAM|Latin America|South America|Africa|EMEA|Europe)(?![A-Za-z])";
const ROLE = "(?:engineer|developer|lead|manager|architect|analyst|designer|programmer|consultant|specialist|scientist)s?";
const HIRES_IN_REGION = [
  new RegExp(
    `^\\W*(?:job )?location\\W{1,5}(?:(?:100% |fully )?remote\\W{1,4})?${HIRING_REGION}` +
      "(?!\\W{0,3}(?:time|hours|overlap))(?!.*(?:prefer|any countr|all countr|open to|oceania|or remote|/ ?remote))",
    "im",
  ),
  new RegExp(
    `\\b(?:hire|hiring|looking for|need|seeking) [^.\\n]{0,90}\\b${ROLE}(?: \\([^)\\n]*\\))?,? (?:located|based) (?:with)?in ${HIRING_REGION}`,
    "i",
  ),
];

function hiresInOneRegion(description: string): boolean {
  return !OPEN_TO_OWNER.test(description) && !offersVisa(description) && HIRES_IN_REGION.some((pattern) => pattern.test(description));
}

function checkLocation(listing: Listing): { excluded?: string; doubt?: string } {
  const text = listing.description;
  if (offersVisa(text)) return {};
  const [firstLine, ...body] = text.split("\n");
  const officeFirstLine = OFFICE_WORK.test(firstLine) && !REMOTE.test(firstLine);
  if (!REMOTE.test(text) || NOT_REMOTE.test(text) || officeFirstLine) return { excluded: "On-site or hybrid, with no visa sponsorship" };

  const firstLineSays = remoteScope(firstLine);
  const says = firstLineSays === "unsaid" ? remoteScope(body.join("\n")) : firstLineSays;
  if (says === "limited") return { excluded: `Remote only within a region that leaves out ${OWNER_COUNTRY}` };
  if (says === "unsaid") return { doubt: "Remote, but it does not say from where" };
  return {};
}

// --- Doubts: kept, scored, ranked lower ---

const WORK_AUTHORISATION =
  /authori[sz]ed to work in|right to work in|work authori[sz]ation|(no|not able to|unable to|cannot|can't|will not|won't) (offer |provide )?(visa )?sponsor|must (reside|live|be located|be based) in/i;

function unclearReasons(listing: Listing): string[] {
  const doubts: string[] = [];
  // Not dropped: a list can name a region, such as "Asia", that includes the owner's country.
  if (listing.countries.length > 0 && !listing.countries.includes(OWNER_COUNTRY)) {
    doubts.push(`Lists ${listing.countries.join(", ")}, not ${OWNER_COUNTRY}`);
  }
  if (listing.source === HACKER_NEWS_SOURCE) {
    const place = checkLocation(listing);
    if (place.doubt) doubts.push(place.doubt);
  }
  // The location said open; the post itself may still name a region.
  if (BOARD_SOURCES.includes(listing.source) && remoteScope(listing.description) === "limited") {
    doubts.push("Remote, but the post may limit where you can work from");
  }
  if (WORK_AUTHORISATION.test(listing.description)) doubts.push("Mentions work authorisation or where you must live");
  if (listing.seniority.length > 0 && listing.seniority.every((level) => level === "Entry-level")) doubts.push("Listed as entry level");
  return doubts;
}
