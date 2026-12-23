import { frame } from "./camera";
import { directory } from "./search";
import { applyTerrain } from "./terrain";
import { guidance } from "./guidance";
import { effort, steep } from "./route";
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
function saved<T>(key: string, initial: T) {
  const [value, update] = state<T>(() => {
    try {
      return JSON.parse(localStorage.getItem("fw:" + key) ?? "null") ?? initial;
    } catch {
      return initial;
    }
  });
  function save(v: T) {
    update(v);
    try {
      localStorage.setItem("fw:" + key, JSON.stringify(v));
    } catch {}
  }
  return [value, save] as const;
}
const meters = (v: number) => Math.round(v) + " m";
const km = (v: number) => (v / 1000).toFixed(2).replace(".", ",") + " km";
const modes = ["Curta", "Mista", "Suave", "Entrega", "Eco"];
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
    [limit, cap] = saved("limit", 30),
    [heat, tint] = state(false),
    [search, edit] = state(-1),
    [query, type] = state(""),
    [settings, open] = state(false),
    [msg, say] = state(""),
    [offline, ready] = state(false),
    [pin, pick] = state<Point>(),
    [guide, ride] = state(false),
    [cue, hint] = state(""),
    [voice, speak] = saved("voice", false),
    [grade, prefer] = saved("grade", 5),
    [mass, weigh] = saved("weight", 104),
    [watts, power] = saved("watts", 130),
    [battery, savePower] = saved("battery", false),
    [favorites, fav] = saved<Stop[]>("favorites", []),
    [fare, price] = state(""),
    [daily, record] = saved("day", { date: "", meters: 0, rise: 0 }),
    [more, show] = state(false),
    [distance, travel] = state(0);
  const date = new Date().toLocaleDateString("pt-BR");
  const today = daily.date === date ? daily : { date, meters: 0, rise: 0 };
  const fatigue = Math.min(1, today.meters / 90000 + today.rise / 1200);
  const lastPoint = ref<Point | undefined>(undefined),
    tracked = ref(today),
    progress = ref(0),
    outside = ref(0),
    token = ref(0);
  const [waiting, refresh] = state<ServiceWorker>();
  const [browsing, browse] = state(false);
  const [notice, alert] = state(false);

  const view = ref<ReturnType<typeof scene> | null>(null),
    last = ref(""),
    watch = ref<number | undefined>(undefined);
  const all = memo(
    () => net.plan(stops[0].p, stops[1].p, grade, limit),
    [stops, grade, limit],
  );
  const routes = memo(
    () => options(all, limit, grade, guide ? 0 : fatigue, mass, watts),
    [all, limit, grade, fatigue, mass, watts, guide],
  );
  const live = ref<Route | undefined>(undefined);
  const r = (guide ? live.current : undefined) ?? routes[mode],
    base = routes[0];
  const offer =
    mode === 2 && r && !guide
      ? all
          .filter(
            (v) =>
              v.len > base.len * (1 + limit / 100) &&
              v.len <= base.len * 1.7 &&
              v.peak < r.peak - 0.5,
          )
          .sort((x, y) => x.len - y.len)[0]
      : undefined;
  const metrics = r && effort(r, mass, watts);
  const find = memo(() => directory(db), []);
  const results = memo(
    () => (query ? find(query, stops[0].p) : [...favorites, ...find("")]),
    [query, stops, favorites],
  );
  const isSaved = (s: Stop) =>
    favorites.some((f) => f.name === s.name && dist(f.p, s.p) < 20);
  function end() {
    view.current?.stop();
    token.current++;
    progress.current = 0;
    outside.current = 0;
    lastPoint.current = undefined;
    alert(false);

    if (watch.current != null) navigator.geolocation.clearWatch(watch.current);
    watch.current = undefined;
    ride(false);
    window.speechSynthesis?.cancel();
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
        browse,
      );
    } catch (err) {
      say("Ative WebGL para ver o mapa.");
      console.error(err);
    }
    if ("serviceWorker" in navigator && import.meta.env.PROD)
      navigator.serviceWorker
        .register("/sw.js", { updateViaCache: "none" })
        .then((reg) => {
          const check = () => {
            if (reg.waiting && navigator.serviceWorker.controller)
              refresh(reg.waiting);
          };
          check();
          reg.onupdatefound = () => {
            reg.installing?.addEventListener("statechange", check);
          };
          return navigator.serviceWorker.ready;
        })
        .then((registration) => {
          navigator.serviceWorker.addEventListener("message", ({ data }) => {
            if (data === "cached") ready(true);
            if (data === "online-only")
              say("Mapa online. Abra novamente para salvar o mapa offline.");
          });
          registration.active?.postMessage("prepare");
        })
        .catch(() => say("Sem cache offline. Verifique o armazenamento."));
  }, []);
  effect(() => {
    view.current?.map.resize();
    view.current?.draw(r, heat, !guide);
  }, [r, heat, guide, !!offer]);
  effect(() => {
    if (!guide || battery || !navigator.wakeLock) return;
    let released = false,
      lock: WakeLockSentinel | undefined;
    const request = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        lock = await navigator.wakeLock.request("screen");
        if (released) await lock.release();
      } catch {}
    };
    request();
    document.addEventListener("visibilitychange", request);
    return () => {
      released = true;
      document.removeEventListener("visibilitychange", request);
      lock?.release();
    };
  }, [guide, battery]);
  function gps(follow: boolean) {
    pick(undefined);
    end();
    if (follow && voice && window.speechSynthesis) {
      const u = new SpeechSynthesisUtterance("Buscando localização");
      u.lang = "pt-BR";
      window.speechSynthesis.speak(u);
    }
    const session = token.current;
    tracked.current = today;
    say("Buscando GPS…");
    if (!navigator.geolocation) {
      say("GPS indisponível");
      return;
    }
    const fail = (error: GeolocationPositionError) => {
      if (session !== token.current) return;
      if (follow && live.current && error.code !== 1) {
        say("GPS temporariamente indisponível. Aguardando sinal…");
        return;
      }
      end();
      say("GPS indisponível. Confira a permissão de localização.");
    };
    const update = ({ coords: c }: GeolocationPosition) => {
      if (session !== token.current) return;
      if (c.accuracy > 65) {
        say("Sinal GPS fraco");
        return;
      }
      const p = local(c.longitude, c.latitude);
      if (!follow) view.current?.locate(p);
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

      let step =
        live.current && guidance(p, live.current, db, grade, progress.current);
      if (step && step.offset > Math.max(42, c.accuracy * 1.4)) {
        if (++outside.current < 2) {
          say("Conferindo posição…");
          return;
        }
        step = undefined;
      } else outside.current = 0;
      if (!step) {
        const next = options(
          net.plan(p, stops[1].p, grade, limit),
          limit,
          grade,
          fatigue,
          mass,
          watts,
        )[mode];
        if (!next) {
          end();
          say("Não foi possível recalcular");
          return;
        }
        live.current = next;
        progress.current = 0;
        outside.current = 0;
        last.current = "";
        step = guidance(p, next, db, grade);
        set([{ name: "Minha localização", p }, stops[1]]);
      }
      const current = step;
      if (lastPoint.current) {
        const move = dist(lastPoint.current, p);
        if (
          move > Math.max(5, c.accuracy * 0.45) &&
          move < 160 &&
          current.progress > progress.current
        ) {
          const delta = Math.min(
            move * 1.25,
            current.progress - progress.current,
          );
          let offset = 0,
            rise = 0;
          for (const e of live.current!.edges) {
            const part = Math.max(
              0,
              Math.min(offset + e.len, current.progress) -
                Math.max(offset, current.progress - delta),
            );
            rise += (part * Math.max(0, e.rise)) / e.len;
            offset += e.len;
          }
          const day = new Date().toLocaleDateString("pt-BR");
          if (tracked.current.date !== day)
            tracked.current = { date: day, meters: 0, rise: 0 };
          tracked.current = {
            date: day,
            meters: tracked.current.meters + delta,
            rise: tracked.current.rise + rise,
          };
          record(tracked.current);
          lastPoint.current = p;
          progress.current = current.progress;
        } else if (move >= 160) {
          lastPoint.current = p;
          progress.current = current.progress;
        }
      } else {
        lastPoint.current = p;
        progress.current = current.progress;
      }
      view.current?.follow(
        frame(db, live.current!, current, p, c.speed, c.heading),
        battery,
      );
      travel(current.remaining);
      alert(current.climb);
      const metersToTurn = Math.max(0, Math.round(current.m / 5) * 5);
      hint(
        (metersToTurn <= 5 ? "Agora" : "Em " + metersToTurn + " m") +
          " · " +
          current.action,
      );
      const key = current.j + "-" + (metersToTurn <= 25 ? "now" : "soon");
      if (
        voice &&
        metersToTurn <= 100 &&
        last.current !== key &&
        window.speechSynthesis
      ) {
        const u = new SpeechSynthesisUtterance(
          (metersToTurn <= 5 ? "Agora, " : "Em " + metersToTurn + " metros, ") +
            current.action,
        );
        u.lang = "pt-BR";
        window.speechSynthesis.cancel();
        window.speechSynthesis.speak(u);
        last.current = key;
      }
    };
    const opts = {
      enableHighAccuracy: !battery,
      maximumAge: battery ? 8000 : 1500,
      timeout: 22000,
    };
    if (follow) {
      live.current = undefined;
      watch.current = navigator.geolocation.watchPosition(update, fail, opts);
    } else navigator.geolocation.getCurrentPosition(update, fail, opts);
  }

  const saving =
    r && base ? Math.round(steep(base, grade) - steep(r, grade)) : 0;
  return (
    <main>
      <div id="map" />
      <header>
        <strong>
          <img src="/icon.png" />
          Flatway
        </strong>
        {waiting && !guide ? (
          <button
            className="update"
            onClick={() => {
              navigator.serviceWorker.addEventListener(
                "controllerchange",
                () => location.reload(),
                { once: true },
              );
              waiting.postMessage("activate");
            }}
          >
            Atualizar
          </button>
        ) : (
          <span>{offline ? "● Offline pronto" : "São Paulo"}</span>
        )}
        <button aria-label="Preferências" onClick={() => open(true)}>
          <SlidersHorizontal />
        </button>
      </header>
      {guide && browsing && (
        <button className="resume" onClick={() => view.current?.recenter()}>
          <Navigation size={17} />
          Recentralizar
        </button>
      )}
      <aside>
        <button
          title="Inclinação"
          className={heat ? "on" : ""}
          onClick={() => tint(!heat)}
        >
          <Mountain />
        </button>
        <button
          title={guide ? "Seguir trajeto" : "Minha localização"}
          onClick={() => (guide ? view.current?.recenter() : gps(false))}
        >
          <LocateFixed />
        </button>
      </aside>
      <div className="credits">
        <a href="https://www.openstreetmap.org/copyright">© OpenStreetMap</a> ·
        PMSP LiDAR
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
      <section className={guide ? "riding" : ""}>
        {msg && (
          <div className="msg" onClick={() => say("")}>
            {msg}
          </div>
        )}
        {guide ? (
          <div className="cue">
            <small>
              {km(distance)} restantes {notice ? " · Subida à frente" : ""}
            </small>
            <h3>{cue}</h3>
          </div>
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
                    <small>
                      {routes[i].peak.toFixed(1).replace(".", ",")}%
                    </small>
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
            {!guide && (
              <>
                <Profile r={r} db={db} />
                <button className="details" onClick={() => show(true)}>
                  {Math.ceil(metrics.minutes)} min · {Math.round(metrics.kcal)}{" "}
                  kcal · {meters(steep(r, grade))} acima de {grade}%{" "}
                  <ChevronRight />
                </button>
                {offer ? (
                  <button
                    className="offer"
                    onClick={() =>
                      cap(
                        Math.min(
                          70,
                          Math.ceil((offer.len / base.len - 1) * 20) * 5,
                        ),
                      )
                    }
                  >
                    Permitir +{meters(offer.len - base.len)} · pico{" "}
                    {r.peak.toFixed(1).replace(".", ",")}% →{" "}
                    {offer.peak.toFixed(1).replace(".", ",")}% <ChevronRight />
                  </button>
                ) : (
                  <p className="compare">
                    {r === base
                      ? mode === 0
                        ? "Trajeto mais curto"
                        : "Sem desvio nesta opção"
                      : "+" +
                        meters(r.len - base.len) +
                        " de desvio · " +
                        (saving === 0
                          ? "pico de " + r.peak.toFixed(1) + "%"
                          : meters(Math.abs(saving)) +
                            (saving > 0 ? " a menos" : " a mais") +
                            " em rampas")}
                  </p>
                )}
              </>
            )}
            <button className="go" onClick={() => (guide ? end() : gps(true))}>
              <Navigation size={18} />
              {guide ? "Encerrar" : "Acompanhar com GPS"}
            </button>
            <footer>
              LiDAR municipal · Estimativas · Mantenha a tela ativa
            </footer>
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
            <div key={i} className="result">
              <button onClick={() => change(search, s)}>
                <MapPin />
                <span>
                  {s.name}
                  <small>
                    {km(dist(s.p, stops[search ? 0 : 1].p))}{" "}
                    {search ? "da origem" : "do destino"}
                  </small>
                </span>
              </button>
              <button
                aria-label="Favorito"
                onClick={() =>
                  fav(
                    isSaved(s)
                      ? favorites.filter(
                          (f) => f.name !== s.name || dist(f.p, s.p) >= 20,
                        )
                      : [{ name: s.name, p: s.p }, ...favorites].slice(0, 25),
                  )
                }
              >
                {isSaved(s) ? "★" : "☆"}
              </button>
            </div>
          ))}
          {!results.length && <p>Sem resultados locais. Tente só a rua.</p>}
        </dialog>
      )}
      {more && r && (
        <dialog open>
          <div className="row">
            <h2>Comparar trajetos</h2>
            <button onClick={() => show(false)}>
              <X />
            </button>
          </div>
          <p>
            Desvio de até {limit}% · Rampas acima de {grade}%
          </p>
          {routes.map((v, i) => (
            <button
              key={i}
              className={"option " + (mode === i ? "active" : "")}
              onClick={() => {
                choose(i);
                show(false);
              }}
            >
              <b>{modes[i]}</b>
              <span>
                {km(v.len)} · {Math.ceil(effort(v, mass, watts).minutes)} min ·
                ↗ {meters(v.up)}
                <small>
                  Pico {v.peak.toFixed(1)}% · {meters(steep(v, grade))} em
                  rampas
                </small>
              </span>
            </button>
          ))}
          <h3>Valor da entrega</h3>
          <input
            inputMode="decimal"
            placeholder="R$ 0,00"
            value={fare}
            onChange={(e) => price(e.target.value)}
          />
          {Number(fare.replace(",", ".")) > 0 && (
            <p>
              R${" "}
              {(
                (Number(fare.replace(",", ".")) * 60) /
                metrics.minutes
              ).toFixed(2)}{" "}
              por hora em movimento · sem espera ou retorno
            </p>
          )}
          <p>
            Hoje · {km(today.meters)} acompanhados · {meters(today.rise)} de
            subida
          </p>
          <p>
            Em Entrega e Mista, o esforço acumulado aumenta a preferência por
            trajetos leves. Eco prioriza economia de energia. Os tempos e as
            calorias são estimativas sem trânsito ou vento.
          </p>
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
          <p>
            Hoje · {km(today.meters)} · ↗ {meters(today.rise)}
          </p>
          <h3>Inclinação preferida · até {grade}%</h3>
          <input
            type="range"
            min="2"
            max="12"
            disabled={guide}
            value={grade}
            onChange={(e) => prefer(+e.target.value)}
          />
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
          <h3>Peso com bicicleta e carga · {mass} kg</h3>
          <input
            type="range"
            min="45"
            max="200"
            value={mass}
            disabled={guide}
            onChange={(e) => weigh(+e.target.value)}
          />
          <h3>Potência estimada · {watts} W</h3>
          <input
            type="range"
            min="60"
            max="300"
            step="10"
            disabled={guide}
            value={watts}
            onChange={(e) => power(+e.target.value)}
          />
          <button disabled={guide} onClick={() => savePower(!battery)}>
            Poupar bateria · {battery ? "Sim" : "Não"}
          </button>
          <button disabled={guide} onClick={() => speak(!voice)}>
            <AudioLines />
            Instruções por voz · {voice ? "Sim" : "Não"}
          </button>
          <h3>
            <Path /> Como funciona
          </h3>
          <p>
            Suave prioriza o menor pico em 60 m entre as opções encontradas. A
            meta de inclinação pode ser ultrapassada. Toque nos minutos para
            comparar trajetos. Compare os números. Toque na montanha para ver as
            inclinações.
          </p>
          <p>
            Os pontos A e B são ajustados à rede ciclável próxima (até 180 m).
            Confira os acessos. O GPS inicia na posição atual e pode recalcular
            o trajeto.
          </p>
          <p>
            Versão experimental. Relevo estimado com LiDAR PMSP de 2017. Túneis,
            pontes e prédios podem distorcer as rampas. As restrições viárias
            podem estar incompletas. Confira a sinalização.
          </p>
          <p>
            As conversões são estimadas pela geometria da rota. Mantenha o app
            visível. Localização processada no aparelho.
          </p>
          <p>
            © OpenStreetMap contributors · ODbL.{" "}
            <a href="https://registry.opendata.aws/pmsp-lidar/">PMSP LiDAR</a> ·
            2017 · AWS Open Data · <a href="/terrain-license.txt">GPLv3</a>.
          </p>
          <p>
            <a href="/terrain-source.txt">Fonte e processamento do relevo</a>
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
  const terrain = await fetch("/terrain.gz");
  if (!terrain.ok) throw Error();
  const raw = await terrain.arrayBuffer();
  const grid =
    new Uint8Array(raw)[0] === 31
      ? await new Response(
          new Blob([raw]).stream().pipeThrough(new DecompressionStream("gzip")),
        ).arrayBuffer()
      : raw;
  applyTerrain(db, new Uint16Array(grid));
  root.render(<App db={db} />);
}
boot().catch(() =>
  root.render(
    <button onClick={() => location.reload()}>
      Falha ao abrir o mapa. Tentar novamente
    </button>,
  ),
);
