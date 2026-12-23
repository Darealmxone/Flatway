import React, {
  useState as state,
  useMemo as memo,
  useEffect as effect,
  useRef as ref,
} from "react";
import { createRoot } from "react-dom/client";
import {
  ArrowUpDown,
  LocateFixed,
  SlidersHorizontal,
  Mountain,
  ArrowUpRight,
  Navigation,
  X,
  MapPin,
  ChevronRight,
  AudioLines,
  Route as Path,
} from "lucide-react";
import "maplibre-gl/dist/maplibre-gl.css";
import "./style.css";
import { scene } from "./map";
import {
  type Data,
  type Stop,
  type Point,
  type Route,
  dist,
  local,
  landmarks,
  network,
  options,
} from "./route";
const root = createRoot(document.querySelector("#root")!);
const norm = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
const meters = (v: number) => Math.round(v) + " m";
const km = (v: number) => (v / 1000).toFixed(2).replace(".", ",") + " km";
const modes = ["Curta", "Equilibrada", "Suave"];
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
      <svg viewBox="0 0 300 40" preserveAspectRatio="none">
        <path d={line + " L300,40 H0 Z"} fill="#eeecff" />
        <path d={line} fill="none" stroke="#6154dc" strokeWidth="2" />
      </svg>
      <small>{meters(h.at(-1)!)}</small>
    </div>
  );
}
function App({ db }: { db: Data }) {
  const net = memo(() => network(db), []);
  const [stops, set] = state([landmarks[0], landmarks[5]]),
    [mode, choose] = state(2),
    [limit, cap] = state(30),
    [heat, tint] = state(false),
    [search, edit] = state(-1),
    [query, type] = state(""),
    [settings, open] = state(false),
    [msg, say] = state(""),
    [offline, ready] = state(false),
    [pin, pick] = state<Point>(),
    [guide, ride] = state(false),
    [cue, hint] = state(""),
    [voice, speak] = state(false);
  const view = ref<ReturnType<typeof scene> | null>(null),
    last = ref(""),
    watch = ref<number | undefined>(undefined);
  const all = memo(() => net.plan(stops[0].p, stops[1].p), [stops]);
  const routes = options(all, limit),
    r = routes[mode],
    base = routes[0];
  const index = memo(() => {
    const streets = new Map<string, Point>();
    for (const [name, , d, , ids] of db.ways)
      if (name && d && !streets.has(name))
        streets.set(name, db.nodes[ids[ids.length >> 1]]);
    return [
      ...landmarks,
      ...Array.from(streets, ([name, p]) => ({ name, p })),
      ...db.places.map(([name, x, y]) => ({ name, p: [x, y] })),
    ].map((s) => ({ ...s, key: norm(s.name) }));
  }, []);
  const results = memo(() => {
    const terms = norm(query).split(" ");
    return query
      ? index
          .filter((s) => terms.every((t) => s.key.includes(t)))
          .sort(
            (a, b) =>
              Number(b.key === norm(query)) - Number(a.key === norm(query)) ||
              a.key.length - b.key.length,
          )
          .slice(0, 18)
      : landmarks;
  }, [query]);
  function end() {
    if (watch.current != null) navigator.geolocation.clearWatch(watch.current);
    watch.current = undefined;
    ride(false);
    speechSynthesis?.cancel();
    last.current = "";
  }
  function change(i: number, s: Stop) {
    end();
    say("");
    pick(undefined);
    edit(-1);
    type("");
    set((old) => old.map((v, j) => (j === i ? s : v)));
  }
  effect(() => {
    try {
      view.current = scene(
        db,
        (p) => pick(p),
        () => say("Mapa indisponível. Reabra o app."),
      );
    } catch (err) {
      say("Ative WebGL para ver o mapa.");
      console.error(err);
    }
    if ("serviceWorker" in navigator && import.meta.env.PROD)
      navigator.serviceWorker
        .register("/sw.js")
        .then(() => navigator.serviceWorker.ready)
        .then(() => ready(true))
        .catch(() => say("Sem cache offline. Verifique o armazenamento."));
  }, []);
  effect(() => {
    view.current?.draw(r, heat, true);
  }, [r, heat]);
  function gps(follow: boolean) {
    end();
    say("Buscando GPS…");
    if (!navigator.geolocation) {
      say("GPS indisponível");
      return;
    }
    const fail = () => {
      end();
      say("GPS indisponível. Confira a permissão de localização.");
    };
    const update = ({ coords: c }: GeolocationPosition) => {
      if (c.accuracy > 80) {
        say("Sinal GPS fraco");
        return;
      }
      const p = local(c.longitude, c.latitude);
      view.current?.locate(p);
      if (net.snap(p) < 0) {
        end();
        say("GPS fora da área coberta");
        return;
      }
      say("");
      if (!follow) {
        change(0, { name: "Minha localização", p });
        return;
      }
      ride(true);
      if (dist(p, stops[1].p) < 40) {
        end();
        say("Você está perto do destino");
        return;
      }
      if (
        !live.current ||
        Math.min(...live.current.ids.map((i) => dist(p, db.nodes[i]))) > 65
      ) {
        const next = options(net.plan(p, stops[1].p), limit)[mode];
        if (!next) {
          end();
          say("Não foi possível recalcular");
          return;
        }
        live.current = next;
        set([{ name: "Minha localização", p }, stops[1]]);
      }
      const path = live.current;
      let best = Infinity,
        idx = 0;
      path.edges.forEach((e, i) => {
        const d = dist(p, db.nodes[path.ids[i]]);
        if (d < best) {
          best = d;
          idx = i;
        }
      });
      const street = (i: number) =>
        db.ways[path.edges[i].w][0] || "via sem nome";
      let j = idx,
        m = 0;
      while (j < path.edges.length && street(j) === street(idx))
        m += path.edges[j++].len;
      const next = j === path.edges.length ? "destino" : street(j);
      hint(street(idx) + " · " + meters(m) + " até " + next);
      if (voice && m < 100 && last.current !== next && window.speechSynthesis) {
        const u = new SpeechSynthesisUtterance(
          "Em " + Math.round(m) + " metros, " + next,
        );
        u.lang = "pt-BR";
        speechSynthesis.speak(u);
        last.current = next;
      }
    };
    const opts = { enableHighAccuracy: true, timeout: 18000 };
    if (follow) {
      live.current = undefined;
      watch.current = navigator.geolocation.watchPosition(update, fail, opts);
    } else navigator.geolocation.getCurrentPosition(update, fail, opts);
  }
  const live = ref<Route | undefined>(undefined);
  const diff = r && Math.round(base.up - r.up);
  return (
    <main>
      <div id="map" />
      <header>
        <strong>
          <img src="/icon.png" />
          Flatway
        </strong>
        <span>{offline ? "Offline pronto" : "São Paulo"}</span>
        <button aria-label="Preferências" onClick={() => open(true)}>
          <SlidersHorizontal />
        </button>
      </header>
      <aside>
        <button
          title="Inclinação"
          className={heat ? "on" : ""}
          onClick={() => tint(!heat)}
        >
          <Mountain />
        </button>
        <button title="Minha localização" onClick={() => gps(false)}>
          <LocateFixed />
        </button>
      </aside>
      <div className="credits">
        <a href="https://www.openstreetmap.org/copyright">© OpenStreetMap</a> ·
        AWS Terrain
      </div>
      {heat && (
        <div className="legend">
          <b>● até 4%</b> <b>● 4–7%</b> <b>● &gt;7%</b>
        </div>
      )}
      {pin && (
        <div className="pinmenu">
          <button onClick={() => change(0, { name: "Origem no mapa", p: pin })}>
            Sair daqui
          </button>
          <button
            onClick={() => change(1, { name: "Destino no mapa", p: pin })}
          >
            Ir até aqui
          </button>
          <button onClick={() => pick(undefined)}>
            <X />
          </button>
        </div>
      )}
      <section>
        {msg && (
          <div className="msg" onClick={() => say("")}>
            {msg}
          </div>
        )}
        {guide ? (
          <h3>{cue}</h3>
        ) : (
          <div className="stops">
            <div>
              {stops.map((s, i) => (
                <button key={i} onClick={() => edit(i)}>
                  <i>{i ? "B" : "A"}</i>
                  <span>{s.name}</span>
                  <ChevronRight size={16} />
                </button>
              ))}
            </div>
            <button title="Inverter" onClick={() => set([...stops].reverse())}>
              <ArrowUpDown />
            </button>
          </div>
        )}
        {r ? (
          <>
            {!guide && (
              <nav>
                {modes.map((n, i) => (
                  <button
                    key={n}
                    className={i === mode ? "on" : ""}
                    onClick={() => choose(i)}
                  >
                    {n}
                  </button>
                ))}
              </nav>
            )}
            <div className="stats">
              <div>
                {km(r.len)}
                <small>Distância</small>
              </div>
              <div>
                <ArrowUpRight />
                {meters(r.up)}
                <small>Subida est.</small>
              </div>
              <div>
                {r.peak.toFixed(1).replace(".", ",")}%
                <small>Pico em 60 m</small>
              </div>
            </div>
            <Profile r={r} db={db} />
            <p>
              {mode === 0
                ? "Menor distância entre as opções."
                : r === base
                  ? "A rota curta também vence neste limite."
                  : "+" +
                    meters(r.len - base.len) +
                    " de desvio · " +
                    (diff > 0
                      ? meters(diff) + " a menos de subida"
                      : meters(-diff) + " a mais de subida")}
            </p>
            <button className="go" onClick={() => (guide ? end() : gps(true))}>
              <Navigation size={18} />
              {guide ? "Encerrar" : "Acompanhar com GPS"}
            </button>
            <footer>Relevo aproximado · Beta · Use com a tela ativa</footer>
          </>
        ) : (
          <p>
            Sem rota. Escolha pontos distintos perto de vias cicláveis na área
            coberta.
          </p>
        )}
      </section>
      {search >= 0 && (
        <dialog open>
          <div className="row">
            <h2>{search ? "Destino" : "Origem"}</h2>
            <button
              onClick={() => {
                edit(-1);
                type("");
              }}
            >
              <X />
            </button>
          </div>
          <input
            autoFocus
            placeholder="Rua, número ou lugar"
            value={query}
            onChange={(e) => type(e.target.value)}
          />
          {!search && (
            <button
              onClick={() => {
                edit(-1);
                gps(false);
              }}
            >
              <LocateFixed />
              Minha localização
            </button>
          )}
          <p>Ou feche e toque em uma rua no mapa.</p>
          {results.map((s, i) => (
            <button key={i} onClick={() => change(search, s)}>
              <MapPin />
              {s.name}
            </button>
          ))}
          {!results.length && <p>Sem resultados locais. Tente só a rua.</p>}
        </dialog>
      )}
      {settings && (
        <dialog open>
          <div className="row">
            <h2>Preferências</h2>
            <button onClick={() => open(false)}>
              <X />
            </button>
          </div>
          <h3>Desvio máximo · {limit}%</h3>
          <input
            type="range"
            min="0"
            max="70"
            step="5"
            value={limit}
            disabled={guide}
            onChange={(e) => cap(+e.target.value)}
          />
          <button disabled={guide} onClick={() => speak(!voice)}>
            <AudioLines />
            Avisos de próxima rua · {voice ? "Sim" : "Não"}
          </button>
          <h3>
            <Path /> Como funciona
          </h3>
          <p>
            Suave prioriza rampas mais leves e pode aumentar a subida total.
            Compare os números. Toque na montanha para ver as inclinações.
          </p>
          <p>
            Os pontos A e B são ajustados à rede ciclável próxima (até 180 m).
            Confira os acessos. O GPS inicia na posição atual e pode recalcular
            o trajeto.
          </p>
          <p>
            Versão experimental. Altitude aproximada com dados de terreno de ~30
            m. Túneis, pontes e prédios podem distorcer as rampas. As restrições
            viárias podem estar incompletas. Confira a sinalização.
          </p>
          <p>
            O acompanhamento estima a próxima rua, sem instruções de conversão.
            Mantenha o app visível. Localização processada no aparelho.
          </p>
          <p>
            © OpenStreetMap contributors · ODbL. Terrain Tiles © Mapzen / AWS
            Open Data, fontes SRTM e outras.
          </p>
        </dialog>
      )}
    </main>
  );
}
async function boot() {
  const res = await fetch("/sp.gz");
  if (!res.ok) throw Error();
  const bytes = await res.arrayBuffer();
  const db = await new Response(
    new Uint8Array(bytes)[0] === 31
      ? new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"))
      : bytes,
  ).json();
  root.render(<App db={db} />);
}
boot().catch(() =>
  root.render(
    <button onClick={() => location.reload()}>
      Falha ao abrir o mapa. Tentar novamente
    </button>,
  ),
);
