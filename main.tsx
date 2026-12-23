import { frame } from "./camera";
import { directory } from "./search";
import { applyTerrain } from "./terrain";
import { guidance } from "./guidance";
import { effort, step as detourStep, MAX_DETOUR } from "./route";
import { plannerClient, type Planner } from "./plannerClient";
import { gentler, type Choices } from "./planner";
import {
  Comparison,
  Modes,
  Stats,
  Summary,
  km,
  meters,
  modeLabel,
  pct,
} from "./RoutePanel";
import {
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
function App({ db, plan }: { db: Data; plan: Planner }) {
  const [stops, set] = state([landmarks[0], landmarks[5]]),
    [mode, select] = state(2),
    [preference, cap] = saved("limit", 30),
    [zoomed, zoom] = state(false),
    [compare, overlay] = state(true),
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
  const limit = Number.isFinite(preference)
    ? Math.max(
        0,
        Math.min(MAX_DETOUR, Math.round(preference / detourStep) * detourStep),
      )
    : 30;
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
  const [choices, updateChoices] = state<Choices>();
  const [retry, requestAgain] = state(0);
  const [failed, reportFailure] = state(false);
  const live = ref<Route | undefined>(undefined);
  const [active, setActive] = state<Route>();
  const planning = ref(false);
  const routes = choices?.[limit / detourStep] ?? [];
  const r = (guide ? active : undefined) ?? routes[mode];
  const base = routes[0];
  const offer =
    mode === 2 && !guide && choices ? gentler(choices, limit) : undefined;
  const altMode =
    r === base ? ([2, 5, 6, 1, 3, 4].find((i) => routes[i] !== r) ?? 0) : 0;
  const alt = !guide && routes[altMode] !== r ? routes[altMode] : undefined;
  const metrics = memo(() => r && effort(r, mass, watts), [r, mass, watts]);
  function choose(index: number) {
    zoom(false);
    select(index);
  }
  effect(() => {
    if (guide) return;
    // Never let an obsolete search replace newer stops or GPS guidance.
    let valid = true;
    zoom(false);
    updateChoices(undefined);
    reportFailure(false);
    const timer = window.setTimeout(
      () => {
        plan({
          from: stops[0].p,
          to: stops[1].p,
          grade,
          mass,
          watts,
          fatigue,
        }).then(
          (result) => {
            if (valid) updateChoices(result);
          },
          () => {
            if (valid) reportFailure(true);
          },
        );
      },
      settings ? 180 : 0,
    );
    return () => {
      valid = false;
      window.clearTimeout(timer);
    };
  }, [stops, grade, mass, watts, guide, fatigue, retry]);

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
    live.current = undefined;
    planning.current = false;
    setActive(undefined);
    zoom(false);
    say("");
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
    pick(undefined);
    edit(-1);
    type("");
    set((old) => old.map((v, j) => (j === i ? s : v)));
  }
  effect(() => {
    try {
      view.current = scene(
        db,
        (p) => {
          if (watch.current == null) pick(p);
        },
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
          const trackUpdate = () =>
            reg.installing?.addEventListener("statechange", check);
          trackUpdate();
          reg.onupdatefound = trackUpdate;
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
    view.current?.draw(
      r,
      heat,
      !guide,
      grade,
      compare ? alt : undefined,
      zoomed,
    );
  }, [r, heat, guide, grade, alt, compare, zoomed, !!offer, mode, !!msg]);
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
    const update = async ({ coords: c }: GeolocationPosition) => {
      if (session !== token.current || planning.current) return;
      if (c.accuracy > 65) {
        say("Sinal GPS fraco");
        return;
      }
      const p = local(c.longitude, c.latitude);
      if (p[0] < -3080 || p[0] > 3980 || p[1] < -3180 || p[1] > 2380) {
        end();
        say("GPS fora da área coberta");
        return;
      }
      say("");
      if (!follow) {
        view.current?.locate(p);
        change(0, { name: "Minha localização", p });
        return;
      }
      if (dist(p, stops[1].p) < 40) {
        end();
        say("Você está perto do destino");
        return;
      }

      if (live.current && dist(p, db.nodes[live.current.ids.at(-1)!]) < 22) {
        end();
        say(
          "Fim da rota. Confira o acesso ao destino a " +
            meters(dist(p, stops[1].p)) +
            ".",
        );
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
        planning.current = true;
        say(live.current ? "Recalculando…" : "Conferindo o trajeto…");
        let next: Route | undefined;
        try {
          // Keep the preview when the first fix is already on its first street.
          if (!live.current && r) {
            const here = guidance(p, r, db, grade);
            if (here.offset <= 22 && here.progress < 80) next = r;
          }
          if (!next) {
            const current = await plan({
              from: p,
              to: stops[1].p,
              grade,
              mass,
              watts,
              fatigue,
            });
            next = current[limit / detourStep]?.[mode];
          }
        } catch {
          next = undefined;
        }
        if (session !== token.current) return;
        planning.current = false;
        say("");
        if (!next) {
          end();
          say("Não foi possível recalcular");
          return;
        }
        live.current = next;
        setActive(next);
        lastPoint.current = undefined;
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
      ride(true);
      hint("Buscando GPS…");
      travel(r?.len ?? 0);
      watch.current = navigator.geolocation.watchPosition(update, fail, opts);
    } else navigator.geolocation.getCurrentPosition(update, fail, opts);
  }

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
          aria-pressed={heat}
          aria-label="Inclinação"
          onClick={() => {
            tint(!heat);
            zoom(false);
          }}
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
          <b>● até {grade}%</b>{" "}
          <b>
            ● {grade}–{grade + 2}%
          </b>{" "}
          <b>● &gt;{grade + 2}%</b>
        </div>
      )}
      {alt && !pin && !zoomed && (
        <button
          className="overlay"
          aria-pressed={compare}
          aria-label={"Comparar no mapa com " + modeLabel(altMode)}
          onClick={() => overlay(!compare)}
        >
          <span />
          {compare
            ? modeLabel(altMode)
            : "Mostrar " + modeLabel(altMode)} · {pct(alt.peak)}
        </button>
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
            <button
              title="Inverter"
              aria-label="Inverter"
              onClick={() => {
                end();
                pick(undefined);
                set([...stops].reverse());
              }}
            >
              <ArrowUpDown />
            </button>
          </div>
        )}
        {r ? (
          <>
            {!guide && <Modes routes={routes} mode={mode} choose={choose} />}
            <Stats
              r={r}
              zoomed={zoomed}
              inspect={
                !guide
                  ? () => {
                      if (!zoomed) tint(true);
                      zoom(!zoomed);
                    }
                  : undefined
              }
            />
            {!guide && (
              <Summary
                db={db}
                r={r}
                routes={routes}
                mode={mode}
                limit={limit}
                grade={grade}
                mass={mass}
                watts={watts}
                offer={offer}
                accept={(v) => {
                  zoom(false);
                  cap(v);
                }}
                compare={() => show(true)}
                settings={() => open(true)}
              />
            )}
            <button className="go" onClick={() => (guide ? end() : gps(true))}>
              <Navigation size={18} />
              {guide ? "Encerrar" : "Acompanhar com GPS"}
            </button>
            <footer>
              LiDAR municipal · Estimativas · Mantenha a tela ativa
            </footer>
          </>
        ) : failed ? (
          <button className="go" onClick={() => requestAgain(retry + 1)}>
            Falha no cálculo · Tentar novamente
          </button>
        ) : !choices ? (
          <p role="status" className="calculating">
            Comparando trajetos e subidas…
          </p>
        ) : (
          <p role="status">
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
            <button aria-label="Fechar comparação" onClick={() => show(false)}>
              <X />
            </button>
          </div>
          <p>
            Desvio de até {limit}% · Rampas acima de {grade}%
          </p>
          <Comparison
            db={db}
            routes={routes}
            mode={mode}
            grade={grade}
            mass={mass}
            watts={watts}
            choose={(i) => {
              choose(i);
              show(false);
            }}
          />
          <p>
            Os trechos tracejados mostram a outra rota. Toque na porcentagem do
            pico para localizar a subida mais íngreme.
          </p>
          <p>
            Distância entre o ponto e a via usada · A{" "}
            {meters(dist(stops[0].p, db.nodes[r.ids[0]]))} · B{" "}
            {meters(dist(stops[1].p, db.nodes[r.ids.at(-1)!]))}
          </p>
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
            <button
              aria-label="Fechar preferências"
              onClick={() => open(false)}
            >
              <X />
            </button>
          </div>
          <p>
            Hoje · {km(today.meters)} · {meters(today.rise)} de subida
          </p>
          <h3>Inclinação preferida · até {grade}%</h3>
          <input
            type="range"
            min="2"
            max="12"
            disabled={guide}
            aria-label="Inclinação preferida"
            value={grade}
            onChange={(e) => prefer(+e.target.value)}
          />
          <h3>Desvio máximo · {limit}%</h3>
          <input
            type="range"
            min="0"
            max="70"
            step="5"
            aria-label="Desvio máximo"
            value={limit}
            disabled={guide}
            onChange={(e) => {
              zoom(false);
              cap(+e.target.value);
            }}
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
            Em Suave, escolha o menor pico de inclinação em 60 m, a menor
            distância acima da sua meta ou a menor subida total. As três
            prioridades podem usar ruas diferentes. A meta pode ser
            ultrapassada.
          </p>
          <p>
            A montanha colore as rampas. O pico mostra a média na subida mais
            íngreme de 60 m ou no trajeto inteiro se ele for mais curto. Trechos
            curtos podem ser mais inclinados. O traço laranja no perfil indica o
            centro do pico.
          </p>
          <p>
            O desvio é calculado sobre a distância da Curta. Com 0%, todos os
            modos seguem a Curta. Toque nos minutos para comparar ou na linha
            tracejada da legenda para ocultar a referência.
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
            Flatway 0.9.0 ·{" "}
            <a href="/terrain-source.txt">Fonte e processamento do relevo</a>
          </p>
        </dialog>
      )}
    </main>
  );
}
async function boot() {
  const [res, terrain] = await Promise.all([
    fetch("/sp.gz"),
    fetch("/terrain.gz"),
  ]);
  if (!res.ok) throw Error();
  const bytes = await res.arrayBuffer();
  const db = await new Response(
    new Uint8Array(bytes)[0] === 31
      ? new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"))
      : bytes,
  ).json();
  if (!terrain.ok) throw Error();
  const raw = await terrain.arrayBuffer();
  const grid =
    new Uint8Array(raw)[0] === 31
      ? await new Response(
          new Blob([raw]).stream().pipeThrough(new DecompressionStream("gzip")),
        ).arrayBuffer()
      : raw;
  applyTerrain(db, new Uint16Array(grid));
  root.render(<App db={db} plan={plannerClient(db)} />);
}
boot().catch(() =>
  root.render(
    <button onClick={() => location.reload()}>
      Falha ao abrir o mapa. Tentar novamente
    </button>,
  ),
);
