// Testy rozgrywają rozwój obu rodzajów osad na przyspieszonym zegarze.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  costs, develop, funding, goods, harvestInterval, maximum, newSettlement, produce,
  rates, sites, storage,
} from "../src/development.ts";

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
