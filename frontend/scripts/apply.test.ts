import { describe, expect, test, vi } from "vitest";
import { botPrompt } from "./apply";

vi.mock("@/server/supabase/admin", () => ({ getAdminClient: () => ({}) }));

describe("botPrompt", () => {
  test("starts the skill, names the run and the owner's chosen browser", () => {
    const prompt = botPrompt("run-1", "device-1");

    expect(prompt.startsWith("/apply-run")).toBe(true);
    expect(prompt).toContain("run-1");
    expect(prompt).toContain("deviceId device-1");
  });
});
