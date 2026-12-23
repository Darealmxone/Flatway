import {
  MAX_DETOUR,
  network,
  rankRoutes,
  step,
  type Data,
  type Point,
  type Route,
} from "./route.ts";

export type Request = {
  from: Point;
  to: Point;
  grade: number;
  mass: number;
  watts: number;
  fatigue: number;
};
export type Choices = Route[][];
export type Job = { id: number; request: Request };
export type Answer = { id: number; choices?: Choices };

export function router(data: Data) {
  const net = network(data);
  return ({ from, to, grade, mass, watts, fatigue }: Request) => {
    const list = net.plan(from, to, grade, MAX_DETOUR, mass, watts);
    const choose = rankRoutes(list, grade, fatigue, mass, watts);
    // Send only routes which actually win at a supported limit to the UI.
    return Array.from({ length: MAX_DETOUR / step + 1 }, (_, i) =>
      choose(i * step),
    );
  };
}

export function gentler(choices: Choices, limit: number) {
  const current = choices[limit / step]?.[2];
  if (!current) return;
  for (let i = limit / step + 1; i < choices.length; i++) {
    const route = choices[i][2];
    if (Math.round(route.peak * 10) < Math.round(current.peak * 10)) {
      return { route, limit: i * step };
    }
  }
}
