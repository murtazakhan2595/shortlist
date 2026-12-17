"use server";

import { fail, ok, type Result } from "@/lib/result";
import { requireOwner } from "@/server/auth/require-owner";
import { type UpdateApplicationStatusInput, UpdateApplicationStatusInputSchema } from "./schemas";

// Writes use the owner's client, so the database access rules apply too.

// Not allowed while still preparing: the writer would overwrite the mark. The first sent time is kept for reports.
export async function updateApplicationStatus(request: UpdateApplicationStatusInput): Promise<Result<UpdateApplicationStatusInput>> {
  const input = UpdateApplicationStatusInputSchema.safeParse(request);
  if (!input.success) return fail("invalid_input", input.error.issues[0].message);

  const { db } = await requireOwner();
  const { applicationId, status } = input.data;
  const { data, error } = await db
    .from("applications")
    .update({ status })
    .eq("id", applicationId)
    .neq("status", "preparing")
    .select("sent_at")
    .maybeSingle();
  if (error) return fail("internal", `Could not save the status: ${error.message}`);
  if (!data) return fail("conflict", "This application is still being prepared, or no longer exists.");

  if (status !== "skipped" && !data.sent_at) {
    // Replied or interview means it was sent, even if Sent was never tapped.
    const sent = await db.from("applications").update({ sent_at: new Date().toISOString() }).eq("id", applicationId).is("sent_at", null);
    if (sent.error) return fail("internal", `The status was saved, but not when it was sent: ${sent.error.message}`);
  }
  return ok(input.data);
}

/** Only a run the Mac has not picked up yet: a running bot is stopped on the Mac. */
export async function cancelApplyRun(): Promise<Result<null>> {
  const { db } = await requireOwner();
  const { error } = await db
    .from("runs")
    .update({ status: "failed", finished_at: new Date().toISOString(), summary: "Cancelled before it started." })
    .eq("kind", "apply")
    .eq("status", "requested");
  if (error) return fail("internal", `Could not cancel the apply run: ${error.message}`);
  return ok(null);
}

// The runner on the owner's Mac picks the run up within a minute. The database allows one open apply run.
export async function requestApplyRun(): Promise<Result<null>> {
  const { db } = await requireOwner();
  const { error } = await db.from("runs").insert({ kind: "apply", status: "requested" });
  if (error?.code === "23505") return fail("conflict", "An apply run is already waiting or running.");
  if (error) return fail("internal", `Could not start the apply run: ${error.message}`);
  return ok(null);
}
