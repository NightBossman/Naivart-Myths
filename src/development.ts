// Moduł rozlicza dostawy z pól i rozbudowę każdej osady według jej własnych poziomów.
import rules from "./development.json" with { type: "json" };

const base = {
  hall: [40, 35, 20, 25], villa: [35, 30, 15, 40],
  granary: [35, 25, 10, 15], market: [40, 20, 25, 30],
  smithy: [25, 40, 40, 20], temple: [30, 45, 20, 35],
  warehouse: [40, 30, 15, 10], wall: [30, 55, 25, 15],
  wood: [10, 35, 20, 25], clay: [35, 10, 15, 30],
  iron: [30, 35, 10, 35], grain: [25, 30, 15, 10],
};
export type Place = keyof typeof base;
export type Good = "wood" | "clay" | "iron" | "grain";
export const goods = rules.goods as Good[];
export const sites = rules.sites as Place[];
export const { expansion, limits } = rules;
export type Village = {
  levels: number[];
  stock: number[];
  updated: number;
  remainder: number[];
  ready: number[];
};
export type Progress = Village & { latest: number; settlements: (Village & { name: string })[] };

export function isField(place: Place): place is Good {
  return rules.goods.includes(place);
}

const fields = sites.filter(isField);
const firstField = sites.findIndex(isField);
const hour = 3600;
export const reportAfter = 5 * 60;
const offlineLimit = 24 * hour;
export const { harvestInterval } = rules;

export function newSettlement(name: string, now: number) {
  return {
    name, updated: now, levels: sites.map(() => 1), stock: [...rules.stock],
    remainder: goods.map(() => 0), ready: fields.map(() => 0),
  };
}

export function maximum(place: Place, capital: boolean) {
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

export function effect(place: Exclude<Place, Good>, level: number) {
  if (place === "wall") return 80 + level;
  if (place === "warehouse" || place === "granary") return capacity(level);
  return (level - 1) * (place === "temple" ? 4 : 1);
}

function percentage(village: Village, place: Exclude<Place, Good>) {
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
export function produce(village: Village, now: number) {
  if (now <= village.updated) return;
  if (village.updated) {
    const elapsed = Math.min(now - village.updated, 365 * 24 * hour);
    rates(village).forEach((rate, i) => {
      const room = storage(village, goods[i]) - village.stock[i];
      const units = elapsed * rate + village.remainder[i];
      village.stock[i] += Math.max(0, Math.min(room, Math.floor(units / hour)));
      village.remainder[i] = units >= room * hour ? 0 : units % hour;
    });
  }
  village.updated = now;
}

export function advance(progress: Progress, now: number) {
  produce(progress, now);
  for (const settlement of progress.settlements) produce(settlement, now);
  progress.latest = Math.max(progress.latest, now);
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
    produce(village, now);
    const received = village.stock.map((value, i) => value - before[i]);
    received.forEach((value, i) => { total[i] += value; });
    const full = goods.filter((good, i) => village.stock[i] >= storage(village, good));
    return { received, full };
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
  const common = (1 - percentage(village, "hall")) * growth ** (target - 2);
  return base[place].map((price, i) => {
    const specialist = goods[i] === "iron" ? "smithy" : goods[i] === "grain" ? "market" : null;
    const discount = specialist ? percentage(village, specialist) : 0;
    return Math.round(price * common * (1 - discount));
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
    if (level >= maximum(place, capital)) return false;
    const price = costs(village, place, level + 1);
    if (price.some((value, i) => village.stock[i] < value)) return false;
    village.stock = village.stock.map((value, i) => value - price[i]);
    village.levels[index]++;
  }
  return true;
}
