/** Choose which saved run the studio opens when no run was linked directly. */
export function selectInitialRun(runs, requestedId = null) {
  if (requestedId && runs.some((run) => run.id === requestedId)) return requestedId;
  const usable = runs.filter((run) => !["interrupted", "error", "cancelled"].includes(run.status));
  const real = runs.filter((run) => !run.fixture && !run.demo);
  return real.find((run) => run.status === "running")?.id
    || real.find((run) => !run.legacy)?.id
    || real[0]?.id
    || runs.find((run) => run.fixture)?.id
    || usable.find((run) => !run.legacy)?.id
    || usable[0]?.id
    || runs[0]?.id
    || null;
}

/** Keep a completed view behind the stopped-run dialog on a cold start. */
export function selectCompletedFallback(runs, excludedId = null) {
  const complete = runs.filter((run) => run.status === "complete" && run.id !== excludedId);
  return complete.find((run) => !run.fixture && !run.demo && !run.legacy)?.id
    || complete.find((run) => !run.fixture && !run.demo)?.id
    || complete[0]?.id
    || null;
}
