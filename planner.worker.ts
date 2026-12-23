import { router, type Job, type Answer } from "./planner.ts";
import type { Data } from "./route.ts";

let plan: ReturnType<typeof router>;
self.onmessage = ({ data }: MessageEvent<Job | { db: Data }>) => {
  if ("db" in data) {
    plan = router(data.db);
    return;
  }
  const { id, request } = data;
  try {
    self.postMessage({ id, choices: plan(request) } satisfies Answer);
  } catch {
    self.postMessage({ id } satisfies Answer);
  }
};
