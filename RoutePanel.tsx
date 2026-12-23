import {
  ArrowUpRight,
  ChevronRight,
  Mountain,
  SlidersHorizontal,
} from "lucide-react";
import {
  effort,
  steep,
  hillMode,
  modeNames,
  type Data,
  type Route,
} from "./route";
import { WINDOW } from "./profile";

export const meters = (v: number) => Math.round(v) + " m";
export const km = (v: number) =>
  (v / 1000).toFixed(2).replace(".", ",") + " km";
export const pct = (v: number) => v.toFixed(1).replace(".", ",") + "%";
const offset = (v: number) => (v < -0.5 ? "−" : "+") + meters(Math.abs(v));
export const modeLabel = (i: number) => (i === 2 ? "Menor pico" : modeNames[i]);

type Selection = {
  routes: Route[];
  mode: number;
  choose: (mode: number) => void;
};
export function Modes({ routes, mode, choose }: Selection) {
  const smooth = hillMode(mode);
  return (
    <>
      <nav aria-label="Tipo de trajeto">
        {modeNames.slice(0, 5).map((name, i) => {
          const index = i === 2 && smooth ? mode : i;
          return (
            <button
              key={name}
              className={index === mode ? "on" : ""}
              aria-pressed={index === mode}
              onClick={() => choose(i)}
            >
              {name}
              <small>{pct(routes[index].peak)}</small>
            </button>
          );
        })}
      </nav>
      {smooth && (
        <div
          className="objective"
          role="group"
          aria-label="Prioridade da rota suave"
        >
          {[2, 5, 6].map((i) => (
            <button key={i} aria-pressed={mode === i} onClick={() => choose(i)}>
              {modeLabel(i)}
            </button>
          ))}
        </div>
      )}
    </>
  );
}

export function Stats({
  r,
  inspect,
  zoomed,
}: {
  r: Route;
  inspect?: () => void;
  zoomed: boolean;
}) {
  return (
    <div className="stats" aria-live="polite">
      <div>
        {km(r.len)}
        <small>Distância</small>
      </div>
      <div>
        <ArrowUpRight />
        {meters(r.up)}
        <small>Subida total</small>
      </div>
      <div>
        {inspect && r.peak > 0.05 ? (
          <button
            className="peak-button"
            onClick={inspect}
            aria-pressed={zoomed}
            aria-label={zoomed ? "Ver rota inteira" : "Ver pico no mapa"}
          >
            {pct(r.peak)}
            <Mountain size={16} />
          </button>
        ) : (
          pct(r.peak)
        )}
        <small>
          {zoomed
            ? "Ver rota inteira"
            : "Pico em " + meters(Math.min(WINDOW, r.len))}
        </small>
      </div>
    </div>
  );
}

function Profile({ r, db }: { r: Route; db: Data }) {
  const h = r.ids.map((i) => db.nodes[i][2] / 10),
    lo = Math.min(...h),
    hi = Math.max(...h);
  let x = 0;
  const line = h
    .map((v, i) => {
      if (i) x += r.edges[i - 1].len;
      return (
        (i ? "L" : "M") +
        (x / r.len) * 300 +
        "," +
        (35 - (31 * (v - lo)) / Math.max(1, hi - lo))
      );
    })
    .join(" ");
  return (
    <div className="profile">
      <small>{meters(h[0])}</small>
      <svg
        viewBox="0 0 300 40"
        preserveAspectRatio="none"
        role="img"
        aria-label="Perfil de elevação"
      >
        <path d={line + " L300,40 H0 Z"} fill="#eeecff" />
        <path d={line} fill="none" stroke="#6154dc" strokeWidth="2" />
        {r.peak > 0.05 && (
          <line
            x1={(r.peakAt / r.len) * 300}
            x2={(r.peakAt / r.len) * 300}
            y1="1"
            y2="39"
            stroke="#df783e"
            strokeWidth="2"
          />
        )}
      </svg>
      <small>{meters(h.at(-1)!)}</small>
    </div>
  );
}

type SummaryProps = {
  db: Data;
  r: Route;
  routes: Route[];
  mode: number;
  limit: number;
  grade: number;
  mass: number;
  watts: number;
  offer?: { route: Route; limit: number };
  accept: (limit: number) => void;
  compare: () => void;
  settings: () => void;
};
export function Summary({
  db,
  r,
  routes,
  mode,
  limit,
  grade,
  mass,
  watts,
  offer,
  accept,
  compare,
  settings,
}: SummaryProps) {
  const base = routes[0],
    metrics = effort(r, mass, watts);
  const saved = Math.round(steep(base, grade) - steep(r, grade));
  const same = r === base;
  const rampChange =
    meters(Math.abs(saved)) +
    (saved >= 0 ? " a menos" : " a mais") +
    " em rampas";
  const climbChange = "subida " + meters(base.up) + " → " + meters(r.up);
  const vs = same
    ? mode === 0
      ? "Trajeto mais curto"
      : limit === 0
        ? "Desvio desativado"
        : mode === 2
          ? "Sem pico menor neste limite"
          : "Mesmo trajeto da Curta"
    : offset(r.len - base.len) +
      " · " +
      (mode === 5
        ? rampChange
        : mode === 6
          ? climbChange
          : pct(base.peak) !== pct(r.peak)
            ? "pico " + pct(base.peak) + " → " + pct(r.peak)
            : saved
              ? rampChange
              : climbChange);
  return (
    <>
      <Profile r={r} db={db} />
      <button
        className="details"
        onClick={compare}
        aria-label="Comparar trajetos"
      >
        {Math.ceil(metrics.minutes)} min · {Math.round(metrics.kcal)} kcal ·{" "}
        {meters(steep(r, grade))} acima de {grade}% <ChevronRight />
      </button>
      <div className="compare">
        <span>{vs}</span>
        <button onClick={settings} aria-label="Ajustar desvio máximo">
          <SlidersHorizontal /> {limit}%
        </button>
      </div>
      {offer && (
        <button className="offer" onClick={() => accept(offer.limit)}>
          Permitir {offer.limit}% · {offset(offer.route.len - r.len)} · pico{" "}
          {pct(offer.route.peak)} <ChevronRight />
        </button>
      )}
    </>
  );
}

// Prefer a street that distinguishes the alternative from the shortest path.
function mainStreet(db: Data, r: Route, common: Set<string>) {
  const lengths = new Map<string, number>();
  for (const e of r.edges) {
    const street = db.ways[e.w][0];
    if (street) lengths.set(street, (lengths.get(street) ?? 0) + e.len);
  }
  const streets = [...lengths].sort((a, b) => b[1] - a[1]);
  return (streets.find(([name, len]) => !common.has(name) && len >= 40) ??
    streets[0])?.[0];
}
export function Comparison({
  db,
  routes,
  mode,
  choose,
  grade,
  mass,
  watts,
}: Selection & { db: Data; grade: number; mass: number; watts: number }) {
  const common = new Set(routes[0].edges.map((e) => db.ways[e.w][0]));
  const groups = new Map<Route, number[]>();
  routes.forEach((r, i) => groups.set(r, [...(groups.get(r) ?? []), i]));
  return (
    <>
      <p>
        {groups.size === 1
          ? "As prioridades levam ao mesmo trajeto dentro deste limite."
          : groups.size +
            " trajetos diferentes. As prioridades que usam as mesmas ruas aparecem juntas."}
      </p>
      {[...groups].map(([v, indices]) => {
        const metrics = effort(v, mass, watts);
        const selected = indices.includes(mode);
        const street = mainStreet(db, v, common);
        return (
          <button
            key={indices[0]}
            className={"option " + (selected ? "active" : "")}
            aria-pressed={selected}
            onClick={() => choose(selected ? mode : indices[0])}
          >
            <span>
              <b>{indices.map(modeLabel).join(" · ")}</b>
              {street && <small className="via">Via {street}</small>}
              {km(v.len)} · {Math.ceil(metrics.minutes)} min · {meters(v.up)} de
              subida
              <small>
                Pico {pct(v.peak)} · {meters(steep(v, grade))} acima de {grade}%
                · {Math.round(metrics.kcal)} kcal
              </small>
            </span>
            <ChevronRight size={16} />
          </button>
        );
      })}
    </>
  );
}
