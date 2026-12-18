import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/server/supabase/database.types";

// Which jobs the apply bot takes next. Shared by the bot's command line and the Go button, so they agree.
// A job marked Apply is one the owner already applied to; the bot marks a job Apply once it has applied.

export const APPLY_MIN_SCORE = 65;
// At most this many applications a day on each site the bot uses signed in as the owner (LinkedIn and the like).
const SIGNED_IN_DAILY_CAP = 15;
// Work at a Startup's own limit, over any seven days.
const WORK_AT_A_STARTUP_WEEKLY_CAP = 5;
// A job with one of these is never offered again.
export const FINISHED_STATUSES = ["sent", "replied", "interview", "rejected", "blocked", "skipped"];
// A job the bot filled in up to a CAPTCHA waits for the owner to solve it and submit: an application
// "ready" whose note starts with this. The bot records it sent once the company's receipt is in Gmail.
export const NEEDS_YOU = "Needs you: ";
// Hacker News puts a whole paragraph in the location.
const LOCATION_SHOWN = 120;

/** Unmarked, open jobs scored at least APPLY_MIN_SCORE, for waitingJobs. */
export function selectWaitingListings(db: SupabaseClient<Database>, now: Date) {
  return db
    .from("listings")
    .select(
      "id, source, url, title, company, location, contact_email, posted_at, scores!inner (score, cv_variant), applications (status, blocked_reason)",
    )
    .is("label", null)
    .neq("eligibility", "excluded")
    .gte("scores.score", APPLY_MIN_SCORE)
    .or(`expires_at.is.null,expires_at.gt.${now.toISOString()}`);
}

export type ListingRow = {
  id: string;
  source: string;
  url: string;
  title: string;
  company: string;
  location: string | null;
  contact_email: string | null;
  posted_at: string | null;
  scores: { score: number; cv_variant: string | null } | null;
  applications: { status: string; blocked_reason: string | null }[];
};

export type WaitingJob = {
  id: string;
  source: string;
  url: string;
  title: string;
  company: string;
  location: string | null;
  route: "email" | "form";
  emailTo: string | null;
  score: number | null;
  cv: string | null;
};

/** How many more applications the bot may send on a signed-in site now, given when it sent the last week's. */
export function applicationsLeft(source: string, sentAt: Date[], now: Date): number {
  const weekly = source === "workatastartup";
  const since = new Date(now);
  if (weekly) since.setDate(since.getDate() - 7);
  else since.setHours(0, 0, 0, 0);
  const sent = sentAt.filter((time) => time >= since).length;
  return Math.max(0, (weekly ? WORK_AT_A_STARTUP_WEEKLY_CAP : SIGNED_IN_DAILY_CAP) - sent);
}

function needsYou(listing: Pick<ListingRow, "applications">): string | null {
  const handedOff = listing.applications.find((application) => application.blocked_reason?.startsWith(NEEDS_YOU));
  return handedOff?.blocked_reason?.slice(NEEDS_YOU.length) ?? null;
}

function isFinished(listing: Pick<ListingRow, "applications">): boolean {
  return listing.applications.some((application) => FINISHED_STATUSES.includes(application.status));
}

/** Unmarked jobs handed to the owner, expired or not: a form the owner submitted must still be recorded. */
export function selectHandedOffListings(db: SupabaseClient<Database>) {
  return db
    .from("listings")
    .select("id, title, company, url, applications!inner (status, blocked_reason)")
    .is("label", null)
    .like("applications.blocked_reason", `${NEEDS_YOU}%`);
}

export type HandedOffJob = { id: string; title: string; company: string; url: string; reason: string };

/** Jobs filled in up to a CAPTCHA, waiting for the owner. */
export function handedOffJobs(listings: Pick<ListingRow, "id" | "title" | "company" | "url" | "applications">[]): HandedOffJob[] {
  return listings.flatMap((listing) => {
    const reason = needsYou(listing);
    if (reason === null || isFinished(listing)) return [];
    return [{ id: listing.id, title: listing.title, company: listing.company, url: listing.url, reason }];
  });
}

/** Newest posts first: an old post is more likely closed. Jobs handed to the owner are left out. */
export function waitingJobs(listings: ListingRow[], limit: number): WaitingJob[] {
  return listings
    .filter((listing) => !isFinished(listing) && needsYou(listing) === null)
    .sort((a, b) => (b.posted_at ?? "").localeCompare(a.posted_at ?? ""))
    .slice(0, limit)
    .map((listing) => ({
      id: listing.id,
      source: listing.source,
      url: listing.url,
      title: listing.title,
      company: listing.company,
      location: listing.location?.slice(0, LOCATION_SHOWN) ?? null,
      route: listing.contact_email ? "email" : "form",
      emailTo: listing.contact_email,
      score: listing.scores?.score ?? null,
      cv: listing.scores?.cv_variant ?? null,
    }));
}
