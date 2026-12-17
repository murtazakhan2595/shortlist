// A paused source is not read at night and has no Jobs page tab; its saved jobs stay in the database.
// Himalayas and the company boards are paused because applying through their links brought no replies.
// LinkedIn is never read at night: the apply bot saves its jobs while it searches in the owner's browser.
const SOURCES: Record<string, { name: string; site: string; paused?: true; foundByBot?: true }> = {
  himalayas: { name: "Himalayas", site: "https://himalayas.app", paused: true },
  hackernews: { name: "Hacker News", site: "https://news.ycombinator.com" },
  greenhouse: { name: "Greenhouse", site: "https://www.greenhouse.com", paused: true },
  lever: { name: "Lever", site: "https://www.lever.co", paused: true },
  ashby: { name: "Ashby", site: "https://www.ashbyhq.com", paused: true },
  linkedin: { name: "LinkedIn", site: "https://www.linkedin.com", foundByBot: true },
};

/** The sources read each night, in the nightly run's order. */
export const NIGHTLY_SOURCES = Object.entries(SOURCES)
  .filter(([, source]) => !source.paused && !source.foundByBot)
  .map(([id, { name, site }]) => ({ id, name, site }));

/** The Jobs page tabs: the nightly sources, then those the apply bot finds. */
export const JOBS_PAGE_SOURCES = Object.entries(SOURCES)
  .filter(([, source]) => !source.paused)
  .map(([id, { name, site, foundByBot }]) => ({ id, name, site, foundByBot: foundByBot === true }));

export function isNightlySource(source: string): boolean {
  return NIGHTLY_SOURCES.some(({ id }) => id === source);
}

export function sourceName(source: string): string {
  return SOURCES[source]?.name ?? source;
}
