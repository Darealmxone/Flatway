import { dist, landmarks, local, type Stop, type Data } from "./route.ts";
// OSM entrance coordinates where available; otherwise station centres.
const stations: [string, number, number, string?][] = [
  ["Vergueiro", -46.6400988, -23.5688235, "sebrae linha azul"],
  ["São Joaquim", -46.6386573, -23.5618155, "linha azul"],
  ["Japão–Liberdade", -46.6358624, -23.5552289, "linha azul"],
  ["Sé", -46.6334463, -23.5504428, "linha azul vermelha"],
  ["Paraíso", -46.6409603, -23.5753859, "linha azul verde"],
  ["Brigadeiro", -46.6477629, -23.568589, "linha verde"],
  ["Trianon–MASP", -46.6542028, -23.5633121, "linha verde"],
  ["Consolação", -46.6605712, -23.5580459, "linha verde"],
  ["Paulista", -46.6620835, -23.5552209, "pernambucanas linha amarela"],
  ["Clínicas", -46.6708841, -23.554051],
  ["Oscar Freire", -46.6721829, -23.5603623],
  ["Ana Rosa", -46.638379, -23.5814424],
  ["Vila Mariana", -46.6346643, -23.5891527],
  ["São Bento", -46.6343167, -23.5440359],
  ["Anhangabaú", -46.6393458, -23.547744],
  ["Santa Cecília", -46.6489566, -23.5393238],
  ["Pedro II", -46.6259819, -23.5496994],
  ["Brás", -46.6159196, -23.5478581],
  ["Sumaré", -46.6775867, -23.5510281],
  ["República", -46.64265, -23.5441],
  ["Higienópolis–Mackenzie", -46.6521564, -23.5491309],
];
export const metro = stations.map(([name, x, y, extra]) => ({
  name: "Metrô " + name,
  p: local(x, y),
  extra: extra || "",
}));
const norm = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(
      /\b(estacao do metro|estacao de metro|estacao metro|estacao|subway|station)\b/g,
      "metro",
    )
    .replace(/\bav\b/g, "avenida")
    .replace(/\br\b/g, "rua")
    .replace(/\bpca\b/g, "praca")
    .replace(/\b(de|da|do|das|dos)\b/g, "")
    .replace(/ +/g, " ")
    .trim();
function close(a: string, b: string) {
  if (a.length < 4 || Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  if (a.length !== b.length)
    return a.length > b.length
      ? a.slice(i + 1) === b.slice(i)
      : a.slice(i) === b.slice(i + 1);
  return (
    a.slice(i + 1) === b.slice(i + 1) ||
    (a[i] === b[i + 1] &&
      a[i + 1] === b[i] &&
      a.slice(i + 2) === b.slice(i + 2))
  );
}
export function directory(db: Data) {
  const streets = new Map<string, Stop>();
  for (const [name, , d, , ids] of db.ways)
    if (name && d && !streets.has(name))
      streets.set(name, { name, p: db.nodes[ids[ids.length >> 1]] });
  const aliases: Record<string, string> = {
    "shopping cidade sao paulo": "shopping cidade sp",
    "hospital clinicas": "hc fmusp",
    "hospital sirio libanes": "hsl",
    "hospital beneficencia portuguesa": "bp hospital",
    "edificio copan": "copan",
    "conjunto nacional": "conjunto nacional paulista",
    "parque aclimacao": "aclimacao",
    "itau cultural": "instituto itau cultural",
    "praca roosevelt": "roosevelt",
    "casa rosas": "casa rosas",
  };
  const featured = [
    ...db.places
      .filter(([name]) => Object.hasOwn(aliases, norm(name)))
      .map(([name, x, y]) => ({ name, p: [x, y], extra: aliases[norm(name)] })),
    ...metro,
    ...landmarks
      .filter((l) => !l.name.startsWith("Metrô"))
      .map((l) => ({
        ...l,
        extra:
          l.name === "MASP" ? "museu arte sao paulo assis chateaubriand" : "",
      })),
    {
      name: "Centro Cultural São Paulo",
      p: local(-46.6401, -23.5701),
      extra: "ccsp vergueiro",
    },
  ];
  const rows = [
    ...featured,
    ...streets.values(),
    ...db.places.map(([name, x, y]) => ({ name, p: [x, y] })),
  ].map((place, i) => {
    const key = norm(place.name),
      full = key + " " + (featured[i]?.extra || "");
    return { place, key, full, boost: i < featured.length ? 15 : 0 };
  });
  return (raw: string, near?: number[]) => {
    const q = norm(raw).replace(
      /^(metro )?vergueiro sebrae$/,
      "metro vergueiro",
    );
    if (!q) return [metro[0], ...landmarks, ...metro.slice(1, 5)];
    const terms = q.split(" ");
    const hits: { s: Stop; score: number }[] = [];
    const numeric = terms.some((t) => /^\d+$/.test(t));
    const station = terms.includes("metro");

    for (const { place, key, full, boost } of rows) {
      if (station && !key.includes("metro")) continue;
      if (!full.includes(terms[0])) continue;
      if (
        !terms.every((t) =>
          /^\d+$/.test(t) ? full.split(" ").includes(t) : full.includes(t),
        )
      )
        continue;
      const score =
        (key === "metro " + q ? 155 : 0) +
        (key === q ? 100 : 0) +
        (key.startsWith(q) ? 25 : 0) +
        boost +
        (terms.every((t) => key.split(" ").includes(t)) ? 20 : 0) -
        key.length * 0.06 -
        (near ? dist(near, place.p) / 1200 : 0);
      hits.push({ s: place, score });
    }
    for (const s of featured) {
      const words = norm(s.name).split(" ");
      if (
        !numeric &&
        terms.every((t) => words.some((w) => w === t || close(t, w)))
      )
        hits.push({ s, score: 27 });
    }
    const unique: Stop[] = [];
    for (const { s } of hits.sort((a, b) => b.score - a.score)) {
      if (
        !unique.some(
          (x) => norm(x.name) === norm(s.name) && dist(x.p, s.p) < 100,
        )
      )
        unique.push(s);
      if (unique.length === 18) break;
    }
    return unique;
  };
}
