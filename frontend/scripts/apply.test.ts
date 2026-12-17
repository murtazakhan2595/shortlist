import { describe, expect, test, vi } from "vitest";
import { botPrompt, profileParts } from "./apply";

vi.mock("@/server/supabase/admin", () => ({ getAdminClient: () => ({}) }));

describe("botPrompt", () => {
  test("starts the skill, names the run and the owner's chosen browser", () => {
    const prompt = botPrompt("run-1", "device-1");

    expect(prompt.startsWith("/apply-run")).toBe(true);
    expect(prompt).toContain("run-1");
    expect(prompt).toContain("deviceId device-1");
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
