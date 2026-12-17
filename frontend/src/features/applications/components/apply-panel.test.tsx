import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { ApplyPanel } from "./apply-panel";

const { requestApplyRun, cancelApplyRun } = vi.hoisted(() => ({ requestApplyRun: vi.fn(), cancelApplyRun: vi.fn() }));
vi.mock("../actions", () => ({ requestApplyRun, cancelApplyRun }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

const finished = { status: "succeeded", startedAt: "2026-12-17T10:00:00Z", finishedAt: "2026-12-17T11:00:00Z", summary: "Sent 4: 1 by email, 3 by form." };

beforeEach(() => {
  requestApplyRun.mockReset();
  cancelApplyRun.mockReset();
});

describe("ApplyPanel", () => {
  test("Go asks for a run", async () => {
    requestApplyRun.mockResolvedValue({ ok: true, data: null });
    render(<ApplyPanel panel={{ waiting: 5, needsYou: [], lastRun: finished }} />);

    expect(screen.getByText(/5 jobs not applied to yet, scored 75 or more/)).toBeInTheDocument();
    expect(screen.getByText(finished.summary)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Go" }));

    expect(requestApplyRun).toHaveBeenCalledOnce();
  });

  test("Go is off while a run waits or works, and on with no jobs waiting, as the run searches LinkedIn first", () => {
    const { rerender } = render(<ApplyPanel panel={{ waiting: 5, needsYou: [], lastRun: { ...finished, status: "running", finishedAt: null } }} />);
    expect(screen.getByRole("button", { name: "Go" })).toBeDisabled();

    rerender(<ApplyPanel panel={{ waiting: 0, needsYou: [], lastRun: null }} />);
    expect(screen.getByRole("button", { name: "Go" })).toBeEnabled();
  });

  test("lists the forms left at a CAPTCHA for the owner", () => {
    const job = { id: "l1", title: "AI Engineer", company: "Acme", url: "https://jobs.example/l1", reason: "CAPTCHA before submit" };
    render(<ApplyPanel panel={{ waiting: 0, needsYou: [job], lastRun: null }} />);

    expect(screen.getByRole("heading", { name: "Needs you (1)" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "AI Engineer at Acme" })).toHaveAttribute("href", job.url);
  });

  test("shows why Go failed", async () => {
    requestApplyRun.mockResolvedValue({ ok: false, error: { code: "conflict", message: "An apply run is already waiting or running." } });
    render(<ApplyPanel panel={{ waiting: 2, needsYou: [], lastRun: null }} />);

    await userEvent.click(screen.getByRole("button", { name: "Go" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("already waiting or running");
  });

  test("a run the Mac has not picked up can be cancelled", async () => {
    cancelApplyRun.mockResolvedValue({ ok: true, data: null });
    render(<ApplyPanel panel={{ waiting: 5, needsYou: [], lastRun: { ...finished, status: "requested", finishedAt: null, summary: null } }} />);

    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));

    expect(cancelApplyRun).toHaveBeenCalledOnce();
  });
});
