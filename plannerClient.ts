import { router, type Answer, type Choices, type Request } from "./planner.ts";
import type { Data } from "./route.ts";

// The app owns one worker for its lifetime. Keep a local fallback for browsers
// that do not support module workers, including older installed offline apps.
export function plannerClient(db: Data) {
  let worker: Worker | undefined,
    fallback: ReturnType<typeof router> | undefined;
  let id = 0;
  const pending = new Map<
    number,
    {
      request: Request;
      resolve: (c: Choices) => void;
      reject: (e: unknown) => void;
    }
  >();
  function runLocal(n: number) {
    const task = pending.get(n);
    if (!task) return;
    pending.delete(n);
    try {
      fallback ??= router(db);
      task.resolve(fallback(task.request));
    } catch (e) {
      task.reject(e);
    }
  }
  function fail() {
    worker?.terminate();
    worker = undefined;
    for (const n of pending.keys()) runLocal(n);
  }
  try {
    worker = new Worker(new URL("./planner.worker.ts", import.meta.url), {
      type: "module",
    });
    worker.onerror = fail;
    worker.onmessageerror = fail;
    worker.onmessage = ({ data }: MessageEvent<Answer>) => {
      if (!data.choices) return runLocal(data.id);
      pending.get(data.id)?.resolve(data.choices);
      pending.delete(data.id);
    };
    worker.postMessage({ db: { ...db, places: [] } });
  } catch {
    fail();
  }
  return (request: Request) =>
    new Promise<Choices>((resolve, reject) => {
      const n = ++id;
      pending.set(n, { request, resolve, reject });
      if (!worker) return runLocal(n);
      try {
        worker.postMessage({ id: n, request });
      } catch {
        fail();
      }
    });
}
export type Planner = ReturnType<typeof plannerClient>;
