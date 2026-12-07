// A paused source is not read at night and has no Jobs page tab; its saved jobs stay in the database.
// Himalayas and the company boards are paused because applying through their links brought no replies.
const SOURCES: Record<string, { name: string; site: string; paused?: true }> = {
  himalayas: { name: "Himalayas", site: "https://himalayas.app", paused: true },
  hackernews: { name: "Hacker News", site: "https://news.ycombinator.com" },
  greenhouse: { name: "Greenhouse", site: "https://www.greenhouse.com", paused: true },
  lever: { name: "Lever", site: "https://www.lever.co", paused: true },
  ashby: { name: "Ashby", site: "https://www.ashbyhq.com", paused: true },
};

/** The sources read each night, in the nightly run's order. */
export const NIGHTLY_SOURCES = Object.entries(SOURCES)
  .filter(([, source]) => !source.paused)
  .map(([id, { name, site }]) => ({ id, name, site }));

export function isNightlySource(source: string): boolean {
  return NIGHTLY_SOURCES.some(({ id }) => id === source);
}

export function sourceName(source: string): string {
  return SOURCES[source]?.name ?? source;
}
