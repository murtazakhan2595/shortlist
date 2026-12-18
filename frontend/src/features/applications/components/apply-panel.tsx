"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { AutoRefresh } from "@/components/ui/auto-refresh";
import { Button } from "@/components/ui/button";
import { APPLY_MIN_SCORE } from "@/lib/apply-queue";
import { cancelApplyRun, requestApplyRun } from "../actions";
import type { ApplyPanel as ApplyPanelData, ApplyRun } from "../data";

const TIME = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Asia/Karachi",
});

function runLine(run: ApplyRun): string {
  if (run.status === "requested") return "Waiting for your Mac to pick it up (it checks every minute; Chrome must be open).";
  if (run.status === "running") return `Applying since ${TIME.format(new Date(run.startedAt))}.`;
  const when = TIME.format(new Date(run.finishedAt ?? run.startedAt));
  return run.status === "succeeded" ? `Last run finished ${when}.` : `Last run stopped ${when}.`;
}

/** Go asks the runner on the owner's Mac to apply to the jobs not applied to yet. */
export function ApplyPanel({ panel }: { panel: ApplyPanelData }) {
  const router = useRouter();
  const [error, setError] = useState<string>();
  const [isPending, startTransition] = useTransition();
  const open = panel.lastRun?.status === "requested" || panel.lastRun?.status === "running";

  function act(action: typeof requestApplyRun) {
    setError(undefined);
    startTransition(async () => {
      const result = await action();
      if (!result.ok) setError(result.error.message);
      router.refresh();
    });
  }

  return (
    <section aria-labelledby="apply-heading" className="flex flex-col gap-3 rounded-md border border-rule p-4">
      {open && <AutoRefresh />}
      <div className="flex items-center justify-between gap-4">
        <h2 id="apply-heading" className="text-lg font-semibold">
          Apply bot
        </h2>
        <div className="w-32 shrink-0">
          {panel.lastRun?.status === "requested" ? (
            <Button type="button" variant="secondary" onClick={() => act(cancelApplyRun)} disabled={isPending}>
              Cancel
            </Button>
          ) : (
            <Button type="button" onClick={() => act(requestApplyRun)} disabled={isPending || open}>
              {isPending ? "Starting…" : "Go"}
            </Button>
          )}
        </div>
      </div>
      <p className="text-ink-muted">
        {panel.waiting === 1 ? "1 job" : `${panel.waiting} jobs`} not applied to yet, scored {APPLY_MIN_SCORE} or more. Go first
        searches LinkedIn for more, then takes 25 jobs a run, up to 4 runs. The bot marks each job Apply once it has applied.
      </p>
      {panel.needsYou.length > 0 && (
        <div className="flex flex-col gap-2">
          <h3 className="font-semibold">Needs you ({panel.needsYou.length})</h3>
          <p className="text-sm text-ink-muted">
            Filled in up to a CAPTCHA. Solve it and submit in the tab the bot left open, or open the job here. The next run records it
            sent once the company&apos;s receipt is in Gmail.
          </p>
          <ul className="flex flex-col gap-1">
            {panel.needsYou.map((job) => (
              <li key={job.id} className="text-sm">
                <a href={job.url} target="_blank" rel="noreferrer" className="underline">
                  {job.title} at {job.company}
                </a>
                <span className="text-ink-muted"> · {job.reason}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {panel.lastRun && (
        <div className="flex flex-col gap-1">
          <p className={panel.lastRun.status === "failed" ? "text-danger" : undefined}>{runLine(panel.lastRun)}</p>
          {panel.lastRun.summary && <p className="text-sm whitespace-pre-line text-ink-muted">{panel.lastRun.summary}</p>}
        </div>
      )}
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
    </section>
  );
}
