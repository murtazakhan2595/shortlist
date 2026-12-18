import { expect, test } from "vitest";
import { isNightlySource, NIGHTLY_SOURCES, sourceName } from "./source-names";

test("names a known source, and shows any other as it is stored", () => {
  expect(sourceName("himalayas")).toBe("Himalayas");
  expect(sourceName("hackernews")).toBe("Hacker News");
  expect(sourceName("somewhere")).toBe("somewhere");
});

test("lists the sources read each night with their name and site, for the tabs and the credit on the Jobs page", () => {
  expect(NIGHTLY_SOURCES).toEqual([
    { id: "himalayas", name: "Himalayas", site: "https://himalayas.app" },
    { id: "hackernews", name: "Hacker News", site: "https://news.ycombinator.com" },
    { id: "greenhouse", name: "Greenhouse", site: "https://www.greenhouse.com" },
    { id: "lever", name: "Lever", site: "https://www.lever.co" },
    { id: "ashby", name: "Ashby", site: "https://www.ashbyhq.com" },
  ]);
});

test("a source the apply bot finds keeps its name but is not read at night", () => {
  expect(sourceName("wellfound")).toBe("Wellfound");
  for (const notNightly of ["linkedin", "wellfound", "workatastartup"]) expect(isNightlySource(notNightly)).toBe(false);
  expect(isNightlySource("hackernews")).toBe(true);
});
