import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/server/supabase/database.types";

// Which jobs the apply bot takes next. Shared by the bot's command line and the Go button, so they agree.
// A job marked Apply is one the owner already applied to; the bot marks a job Apply once it has applied.

export const APPLY_MIN_SCORE = 75;
export const LINKEDIN_DAILY_CAP = 15;
// A job with one of these is never offered again.
export const FINISHED_STATUSES = ["sent", "replied", "interview", "blocked", "skipped"];
// Hacker News puts a whole paragraph in the location.
const LOCATION_SHOWN = 120;

/** Unmarked, open jobs scored at least APPLY_MIN_SCORE, for waitingJobs. */
export function selectWaitingListings(db: SupabaseClient<Database>, now: Date) {
  return db
    .from("listings")
    .select(
      "id, source, url, title, company, location, contact_email, posted_at, scores!inner (score, cv_variant), applications (status)",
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
  applications: { status: string }[];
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

/** Newest posts first: an old post is more likely closed. */
export function waitingJobs(listings: ListingRow[], limit: number): WaitingJob[] {
  return listings
    .filter((listing) => !listing.applications.some((application) => FINISHED_STATUSES.includes(application.status)))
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
