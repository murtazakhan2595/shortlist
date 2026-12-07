import { expect, test } from "vitest";
import { isNightlySource, NIGHTLY_SOURCES, sourceName } from "./source-names";

test("names a known source, and shows any other as it is stored", () => {
  expect(sourceName("himalayas")).toBe("Himalayas");
  expect(sourceName("hackernews")).toBe("Hacker News");
  expect(sourceName("somewhere")).toBe("somewhere");
});

test("lists the sources read each night with their name and site, for the tabs and the credit on the Jobs page", () => {
  expect(NIGHTLY_SOURCES).toEqual([{ id: "hackernews", name: "Hacker News", site: "https://news.ycombinator.com" }]);
});

test("a paused source keeps its name but is not read at night", () => {
  expect(sourceName("greenhouse")).toBe("Greenhouse");
  for (const paused of ["himalayas", "greenhouse", "lever", "ashby"]) expect(isNightlySource(paused)).toBe(false);
  expect(isNightlySource("hackernews")).toBe(true);
});
