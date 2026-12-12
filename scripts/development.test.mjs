// Testy rozgrywają rozwój obu rodzajów osad na przyspieszonym zegarze.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  costs, develop, funding, goods, harvestInterval, maximum, newSettlement, produce,
  advance, harvest, rates, reportAfter, resume, sites, storage,
} from "../src/development.ts";
import { gameTime } from "../src/clock.ts";

function empire(now) {
  const town = newSettlement("Las", now);
  town.levels[1] = 5;
  return { ...town, latest: now, settlements: [newSettlement("Bór", now)] };
}

test("Zmiana godziny systemowej podczas gry nie przestawia zegara osad", context => {
  const before = gameTime();
  context.mock.method(Date, "now", () => (before + 3600) * 1000);
  assert.ok(gameTime() < before + 3600);
});

test("Po pięciu minutach raport obejmuje tylko przyjęte dostawy ze wszystkich osad", () => {
  const progress = empire(100);
  progress.stock[0] = 798;
  progress.settlements[0].stock[3] = 800;
  progress.remainder[2] = 3599;
  const online = structuredClone(progress);
  for (let now = 101; now <= 400; now++) advance(online, now);
  const result = resume(progress, 400);
  assert.equal(result.elapsed, reportAfter);
  assert.equal(result.credited, 300);
  assert.deepEqual(result.deliveries, [
    { received: [2, 14, 14, 14], full: ["wood"] },
    { received: [13, 13, 13, 0], full: ["grain"] },
  ]);
  assert.deepEqual(result.total, [15, 27, 27, 14]);
  assert.deepEqual(progress, online);
  assert.deepEqual(resume(progress, 400).total, [0, 0, 0, 0]);
  const short = resume(progress, 699);
  assert.ok(short.elapsed < reportAfter);
  assert.ok(short.total[2] > 0);
});

test("Cofnięcie czasu nie odnawia zbiorów, nie blokuje gry i nie pozwala odebrać dostaw drugi raz", () => {
  const progress = empire(5000);
  assert.ok(develop(progress, true, 7, "gather"));
  const stock = [...progress.stock];
  assert.equal(resume(progress, 1000).credited, 0);
  assert.deepEqual(progress.stock, stock);
  assert.equal(harvest(progress, 7).wait, harvestInterval);
  advance(progress, 1100);
  assert.ok(progress.stock[0] > stock[0]);
  assert.equal(harvest(progress, 7).wait, harvestInterval - 100);
  assert.equal(resume(progress, 1400, true).credited, 300);
  assert.equal(progress.latest, 5000);
  const repeated = resume(progress, 5000);
  assert.ok(repeated.rollback);
  assert.equal(repeated.credited, 0);
  assert.equal(harvest(progress, 7).wait, harvestInterval - 400);
  assert.equal(resume(progress, 5300).credited, 300);
});

test("Długa przerwa daje dobę produkcji, a nadmiar czasu nie przechodzi na następne wczytanie", () => {
  const progress = empire(100);
  progress.levels[6] = 25;
  const result = resume(progress, 100 + 72 * 3600);
  assert.equal(result.elapsed, 72 * 3600);
  assert.equal(result.credited, 86400);
  assert.ok(result.limited);
  assert.equal(result.deliveries[0].received[0], rates(progress)[0] * 24);
  assert.equal(resume(progress, progress.updated).credited, 0);
});

test("Stare zapisy zachowują zaległe dostawy, ale raport zaczyna się od ostatniej aktywności", () => {
  const progress = empire(100);
  progress.latest = 0;
  progress.settlements[0].updated = 3700;
  const result = resume(progress, 4000);
  assert.equal(result.elapsed, 300);
  assert.equal(result.deliveries[0].received[0], 14);
  assert.equal(progress.stock[0], 80 + rates(progress)[0] + 14);
  const legacy = empire(0);
  assert.deepEqual(resume(legacy, 1000000).total, [0, 0, 0, 0]);
  assert.equal(legacy.updated, 1000000);
});

test("Dostawy zachowują ułamki, a pełne składy nie gromadzą zaległych zbiorów", () => {
  const town = newSettlement("Las", 1);
  const once = structuredClone(town);
  for (let i = 2; i <= 3601; i++) produce(town, i);
  produce(once, 3601);
  assert.deepEqual(town, once);
  assert.deepEqual(town.stock, rates(town).map((rate, i) => rate + newSettlement("Las", 1).stock[i]));
  produce(town, 3000);
  assert.deepEqual(town, once);
  town.stock[0] = 10000;
  produce(town, 1000000);
  assert.deepEqual(town.stock, [10000, 800, 800, 800]);
  assert.equal(develop(town, true, 7, "gather"), false);
  assert.equal(develop(town, true, 0, "upgrade"), true);
  const stock = [...town.stock];
  produce(town, town.updated + 1);
  assert.deepEqual(town.stock, stock);
});

test("Każdy poziom muru zwiększa dostawy nawet z pól pierwszego poziomu", () => {
  const town = newSettlement("Las", 1);
  while (town.levels[15] < maximum("wall", true)) {
    const before = rates(town);
    town.levels[15]++;
    assert.ok(rates(town).every((n, i) => n > before[i]));
  }
});

test("Mur chroni wyłącznie nowe dostawy, a każde pole ma osobny czas zbioru", () => {
  const town = newSettlement("Las", 1);
  const before = rates(town);
  assert.equal(develop(town, true, 15, "upgrade"), true);
  assert.ok(rates(town).every((n, i) => n > before[i]));
  assert.deepEqual(town.stock, [50, 5, 15, 85]);
  assert.equal(develop(town, true, 15, "gather"), false);
  assert.equal(develop(town, true, 7, "gather"), true);
  assert.equal(develop(town, true, 8, "gather"), true);
  produce(town, harvestInterval);
  assert.equal(develop(town, true, 7, "gather"), false);
  produce(town, harvestInterval + 1);
  assert.equal(develop(town, true, 7, "gather"), true);
});

for (const capital of [true, false]) {
  const kind = capital ? "Stolica" : "Osada";
  test(`${kind} osiąga każdy limit bez pomocy z zewnątrz`, () => {
    const town = newSettlement("Gród", 1);
    let steps = 0;
    let firstHour = 0;
    while (true) {
      const offers = sites.flatMap((place, i) => {
        const level = town.levels[i];
        if (level >= maximum(place, capital)) return [];
        const price = costs(town, place, level + 1);
        if (level > 1) {
          const last = costs(town, place, level);
          assert.ok(price.every((n, j) => n > last[j]));
        }
        const { wait } = funding(town, price);
        return [{ i, wait, total: price.reduce((a, b) => a + b) }];
      });
      if (!offers.length) break;
      const { i, wait } = offers.sort((a, b) => a.wait - b.wait || a.total - b.total)[0];
      assert.ok(Number.isFinite(wait), "Rozbudowę zablokowała pojemność składów");
      if (wait) {
        produce(town, town.updated + wait - 1);
        const snapshot = structuredClone(town);
        assert.equal(develop(town, capital, i, "upgrade"), false);
        assert.deepEqual(town, snapshot);
        produce(town, town.updated + 1);
      }
      assert.equal(develop(town, capital, i, "upgrade"), true);
      assert.ok(town.stock.every((v, j) => v >= 0 && v <= storage(town, goods[j])));
      if (town.updated <= 3601) firstHour++;
      steps++;
    }
    assert.equal(steps, capital ? 339 : 219);
    assert.ok(firstHour >= 5 && firstHour < steps / 4);
    const hours = (town.updated - 1) / 3600;
    assert.ok(hours > 24 && hours < 24 * 90);
    console.log(`${kind} · ${firstHour} rozbudów w pierwszej godzinie · ${steps} po ${hours.toFixed(1)} godz.`);
    sites.forEach((place, i) => {
      assert.equal(town.levels[i], maximum(place, capital));
      assert.equal(develop(town, capital, i, "upgrade"), false);
    });
  });
}
