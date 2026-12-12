// Moduł rozlicza dostawy z pól i rozbudowę każdej osady według jej własnych poziomów.
import rules from "./development.json" with { type: "json" };

const base = {
  hall: [40, 35, 20, 25], villa: [35, 30, 15, 40],
  granary: [35, 25, 10, 15], market: [40, 20, 25, 30],
  smithy: [25, 40, 40, 20], temple: [30, 45, 20, 35],
  warehouse: [40, 30, 15, 10], wall: [30, 55, 25, 15],
  rallyPoint: [110, 160, 90, 70], academy: [220, 160, 90, 40],
  barracks: [210, 140, 260, 120], stable: [260, 140, 220, 100],
  greatBarracks: [630, 420, 780, 360], greatStable: [780, 420, 660, 300],
  wood: [10, 35, 20, 25], clay: [35, 10, 15, 30],
  iron: [30, 35, 10, 35], grain: [25, 30, 15, 10],
};
export type Place = keyof typeof base;
export type Good = "wood" | "clay" | "iron" | "grain";
type Military = keyof typeof rules.military;
type Building = Exclude<Place, Good>;
const training = {
  barracks: { unitType: "infantry", costMultiplier: 1 },
  stable: { unitType: "cavalry", costMultiplier: 1 },
  greatBarracks: { unitType: "infantry", costMultiplier: 3 },
  greatStable: { unitType: "cavalry", costMultiplier: 3 },
} as const;
export const goods = rules.goods as Good[];
export const sites = rules.sites as Place[];
export const { expansion, limits, constructionLimits } = rules;
const offsets: Partial<Record<Place, number>> = rules.constructionOffset;

// Indeks na wspólnej skali czasu zależy od obecnego poziomu i rodzaju miejsca.
export function constructionSeconds(place: Place, level: number) {
  return rules.constructionSeconds[level + (offsets[place] ?? 0)];
}

export type Construction = { index: number; remaining: number };
export type Village = {
  levels: number[];
  stock: number[];
  updated: number;
  remainder: number[];
  ready: number[];
  construction: Construction[];
};
export type Progress = Village & { latest: number; settlements: (Village & { name: string })[] };

export function isField(place: Place): place is Good {
  return rules.goods.includes(place);
}

export function isMilitary(place: Place): place is Military {
  return Object.hasOwn(rules.military, place);
}

export function requirements(village: Village, place: Place) {
  if (!isMilitary(place)) return [];
  return Object.entries(rules.military[place]).map(([key, required]) => {
    const building = key as Building;
    const current = rank(village, building);
    return { building, current, required, met: current >= required };
  });
}

// Każda kolejka należy do jednego budynku w danej osadzie. Parametry dotyczą nowych zleceń.
export function trainingQueue(place: Place, level: number) {
  if (!Object.hasOwn(training, place) || !level) return;
  const queue = place as keyof typeof training;
  return {
    queue, ...training[queue],
    timeMultiplier: 0.9 ** (level - 1),
  };
}

export function trainingQuote(village: Village, place: keyof typeof training, seconds: number, price: number[]) {
  const line = trainingQueue(place, rank(village, place));
  if (!line) return;
  return {
    queue: line.queue, unitType: line.unitType,
    seconds: Math.max(1, Math.round(seconds * line.timeMultiplier)),
    price: price.map(value => value * line.costMultiplier),
  };
}

const fields = sites.filter(isField);
const firstField = sites.findIndex(isField);
const hour = 3600;
export const reportAfter = 5 * 60;
const offlineLimit = 24 * hour;
export const { harvestInterval } = rules;

export function newSettlement(name: string, now: number): Village & { name: string } {
  return {
    name, updated: now, levels: sites.map(place => isMilitary(place) ? 0 : 1), stock: [...rules.stock],
    remainder: goods.map(() => 0), ready: fields.map(() => 0), construction: [],
  };
}

export function maximum(place: Place, capital: boolean) {
  if (capital && rules.outsideCapital.includes(place)) return 0;
  if (isMilitary(place)) return rules.militaryLimit;
  const group = capital ? limits.capital : limits.settlement;
  return group[place === "wall" ? "wall" : isField(place) ? "field" : "building"];
}

export function rank(village: Village, place: Exclude<Place, Good>) {
  return village.levels[sites.indexOf(place)];
}

export function capacity(level: number) {
  return Math.round(800 * 1.27 ** (level - 1));
}

export function storage(village: Village, good: Good) {
  return capacity(rank(village, good === "grain" ? "granary" : "warehouse"));
}

export function effect(place: Exclude<Building, Military>, level: number) {
  if (place === "wall") return 80 + level;
  if (place === "warehouse" || place === "granary") return capacity(level);
  return (level - 1) * (place === "temple" ? 4 : 1);
}

function percentage(village: Village, place: Exclude<Building, Military>) {
  return effect(place, rank(village, place)) / 100;
}

function fieldGrowth(level: number) {
  return 1.21 ** (level - 1);
}

export function output(village: Village, level: number) {
  const gross = 100 * fieldGrowth(level) * (1 + percentage(village, "villa"));
  return Math.round(gross * percentage(village, "wall"));
}

export function rates(village: Village) {
  const totals = goods.map(() => 0);
  fields.forEach((place, i) => {
    totals[goods.indexOf(place)] += output(village, village.levels[firstField + i]);
  });
  return totals;
}

// Zachowujemy ułamki między zakupami. Nadwyżka ze starego zapisu zostaje do wydania.
function deliver(village: Village, elapsed: number) {
  if (!elapsed) return;
  rates(village).forEach((rate, i) => {
    const room = storage(village, goods[i]) - village.stock[i];
    const units = elapsed * rate + village.remainder[i];
    village.stock[i] += Math.max(0, Math.min(room, Math.floor(units / hour)));
    village.remainder[i] = units >= room * hour ? 0 : units % hour;
  });
}

// Do chwili ukończenia prac obowiązują stare stawki i pojemności, również po wczytaniu.
export function produce(village: Village, now: number) {
  const completed: { index: number; level: number }[] = [];
  if (now <= village.updated) return completed;
  let elapsed = village.updated || village.construction.length ? Math.min(now - village.updated, 365 * 24 * hour) : 0;
  village.updated = now;
  while (elapsed && village.construction.length) {
    const step = Math.min(elapsed, ...village.construction.map(job => job.remaining));
    deliver(village, step);
    elapsed -= step;
    for (const job of village.construction) {
      job.remaining -= step;
      if (!job.remaining) completed.push({ index: job.index, level: ++village.levels[job.index] });
    }
    if (completed.length) village.construction = village.construction.filter(job => job.remaining);
  }
  deliver(village, elapsed);
  return completed;
}

export function advance(progress: Progress, now: number) {
  const completed = [progress, ...progress.settlements].map(village => produce(village, now));
  progress.latest = Math.max(progress.latest, now);
  return completed;
}

// Starsze zapisy rozliczały tylko oglądaną osadę. Wyrównujemy je przed liczeniem zysków.
export function resume(progress: Progress, now: number, sameSession = false) {
  const villages = [progress, ...progress.settlements];
  const last = Math.max(...villages.map(v => v.updated));
  const elapsed = last ? Math.max(0, now - last) : 0;
  const latest = Math.max(last, progress.latest);
  const eligible = sameSession ? elapsed : Math.min(elapsed, Math.max(0, now - latest));
  const credited = Math.min(eligible, offlineLimit);
  const total = goods.map(() => 0);
  const deliveries = villages.map(village => {
    produce(village, last);
    // Po cofnięciu zegara zachowujemy pozostały czas do zbiorów i pozwalamy grać od razu.
    const start = now - credited;
    village.ready = village.ready.map(time => time > last ? start + time - last : 0);
    village.updated = start;
    const before = [...village.stock];
    const completed = produce(village, now);
    const received = village.stock.map((value, i) => value - before[i]);
    received.forEach((value, i) => { total[i] += value; });
    const full = goods.filter((good, i) => village.stock[i] >= storage(village, good));
    return { received, full, completed };
  });
  progress.latest = Math.max(latest, now);
  return { elapsed, credited, total, deliveries, rollback: eligible < elapsed, limited: eligible > offlineLimit };
}

export function harvest(village: Village, index: number) {
  const place = sites[index];
  if (!isField(place)) return;
  const i = goods.indexOf(place);
  const wait = Math.max(0, village.ready[index - firstField] - village.updated);
  const yieldSize = Math.round(10 * fieldGrowth(village.levels[index])
    * (1 + percentage(village, "temple")));
  return { wait, amount: Math.max(0, Math.min(yieldSize, storage(village, place) - village.stock[i])) };
}

export function costs(village: Village, place: Place, target: number) {
  const growth = isField(place) ? 1.55 : place === "wall" ? 1.43 : 1.35;
  const military = isMilitary(place);
  const factor = military ? 1.28 ** (target - 1) : growth ** (target - 2);
  return base[place].map((price, i) => {
    const specialist = goods[i] === "iron" ? "smithy" : goods[i] === "grain" ? "market" : null;
    const discount = specialist ? percentage(village, specialist) : 0;
    const amount = military ? 5 * Math.round(price * factor / 5) : price * factor;
    return Math.round(amount * (1 - percentage(village, "hall")) * (1 - discount));
  });
}

export function funding(village: Village, price: number[]) {
  const income = rates(village);
  let wait = 0;
  for (const [i, value] of price.entries()) {
    const missing = value - village.stock[i];
    if (missing <= 0) continue;
    if (value > storage(village, goods[i])) {
      return { wait: Infinity, required: goods[i] === "grain" ? "granary" : "warehouse" } as const;
    }
    wait = Math.max(wait, Math.ceil((missing * hour - village.remainder[i]) / income[i]));
  }
  return { wait };
}

// Przy dwóch zajętych miejscach jednego rodzaju trzeba poczekać na zwolnienie właśnie takiego miejsca.
export function constructionBlock(village: Village, index: number) {
  const jobs = village.construction;
  const current = jobs.find(job => job.index === index);
  if (current) return { reason: "current", job: current } as const;
  const field = isField(sites[index]);
  const similar = jobs.filter(job => isField(sites[job.index]) === field);
  const sameKindFull = similar.length >= constructionLimits.perKind;
  if (!sameKindFull && jobs.length < constructionLimits.total) return;
  const reason = sameKindFull ? (field ? "fields" : "buildings") : "total";
  const job = (sameKindFull ? similar : jobs).reduce((a, b) => a.remaining <= b.remaining ? a : b);
  return { reason, job } as const;
}

export function develop(village: Village, capital: boolean, index: number, action: "upgrade" | "gather") {
  const place = sites[index];
  const level = village.levels[index];
  if (!place) return false;
  if (action === "gather") {
    const crop = harvest(village, index);
    if (!crop?.amount || crop.wait || !isField(place)) return false;
    village.stock[goods.indexOf(place)] += crop.amount;
    village.ready[index - firstField] = village.updated + harvestInterval;
  } else {
    if (constructionBlock(village, index) || level >= maximum(place, capital) || requirements(village, place).some(r => !r.met)) return false;
    const price = costs(village, place, level + 1);
    if (price.some((value, i) => village.stock[i] < value)) return false;
    village.stock = village.stock.map((value, i) => value - price[i]);
    village.construction.push({ index, remaining: constructionSeconds(place, level) });
  }
  return true;
}
