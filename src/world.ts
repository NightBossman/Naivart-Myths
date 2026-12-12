// Moduł łączy mapy osady i pól ze wspólnym paskiem zapasów i oknami rozbudowy.
import { ArrowDownToLine, ChevronDown, Clock, createElement, Crown, Flag, Hammer, Landmark, Tent, Wheat } from "lucide";
import { button, node } from "./controls";
import { words as t } from "./text";
import settlement from "./settlement.webp";
import fields from "./fields.webp";

import { gameTime } from "./clock";
import {
  costs, develop, effect, expansion, funding, type Good, goods, harvest, isField, limits,
  advance, maximum, newSettlement, output, type Progress, rank, rates, reportAfter, resume, sites, storage, type Village,
} from "./development";

type Panel = (title: string, ...content: HTMLElement[]) => void;
const mapWidth = 1672;
const mapHeight = 941;

// Indeks jest stały w zapisie. Współrzędne w pikselach ilustracji wyznaczają obszar i środek odznaki.
type Area = [left: number, top: number, right: number, bottom: number, x: number, y: number, shape?: string];
const areas: Area[] = [
  [615, 146, 1070, 575, 848, 535],
  [335, 83, 636, 320, 485, 279],
  [1050, 80, 1365, 314, 1206, 271],
  [172, 320, 495, 539, 334, 496],
  [1200, 312, 1532, 539, 1370, 498],
  [333, 528, 580, 774, 459, 734],
  [1060, 526, 1424, 773, 1232, 732],
  [204, 185, 684, 465, 433, 421, "0 90%, 8% 50%, 46% 0, 100% 69%, 86% 100%"],
  [446, 97, 834, 365, 652, 286, "0 30%, 37% 2%, 90% 0, 100% 34%, 96% 78%, 64% 100%"],
  [832, 94, 1241, 368, 1031, 295, "0 0, 44% 4%, 100% 36%, 31% 100%, 0 78%"],
  [977, 211, 1459, 475, 1253, 425, "0 65%, 57% 0, 91% 40%, 100% 88%, 44% 100%, 10% 94%"],
  [980, 467, 1459, 704, 1254, 631, "0 30%, 10% 2%, 100% 0, 92% 51%, 68% 100%"],
  [826, 546, 1281, 830, 1019, 770, "0 10%, 30% 0, 100% 61%, 62% 89%, 0 100%"],
  [373, 546, 820, 830, 604, 765, "0 58%, 68% 0, 100% 10%, 100% 100%, 42% 88%"],
  [209, 452, 671, 696, 370, 613, "0 0, 87% 8%, 100% 35%, 32% 100%, 6% 52%"],
  [85, 314, 675, 885, 490, 833, "0 30%, 6% 0, 15% 0, 9% 29%, 13% 51%, 29% 69%, 62% 84%, 100% 89%, 100% 100%, 57% 94%, 21% 76%, 5% 55%"],
];

function amount(good: Good, value: number, total = false) {
  const item = node("span", "", "amount");
  const icon = node("i", "", good);
  if (total) {
    item.append(node("small", t.goods[good]));
    icon.setAttribute("aria-hidden", "true");
  } else {
    icon.setAttribute("role", "img");
    icon.setAttribute("aria-label", t.goods[good]);
  }
  item.append(icon, node("b", total ? t.received(value) : t.count(value)));
  return item;
}

function inspect(index: number, village: Village, capital: boolean, panel: Panel,
  act: (action: "upgrade" | "gather") => void, visit: (index: number) => void, manage: () => void) {
  const place = sites[index];
  const level = village.levels[index];
  const limit = maximum(place, capital);
  const maxed = level >= limit;
  const field = isField(place);
  const portrait = node("div", "", field ? "portrait fields" : "portrait");
  const [left, top, right, bottom] = place === "wall" ? [349, 729, 598, 927] : areas[index];
  const crop = Math.max(right - left, bottom - top);
  portrait.style.backgroundSize = `${mapWidth / crop * 100}% auto`;
  const x = (left + right - crop) * 50 / (mapWidth - crop);
  const y = (top + bottom - crop) * 50 / (mapHeight - crop);
  portrait.style.backgroundPosition = `${x}% ${y}%`;

  function benefit(n: number) {
    if (isField(place)) return t.hourly(output(village, n));
    const value = effect(place, n);
    return place === "granary" || place === "warehouse" ? t.count(value) : t.percent(value);
  }
  const summary = node("div", "", "summary");
  const details = node("div");
  details.append(node("p", `${capital ? t.capital : t.settlement} · ${t.level(level)} / ${limit}`, "rank"),
    node("p", t.effect[field ? "field" : place]),
    node("strong", maxed ? benefit(level) : `${benefit(level)} → ${benefit(level + 1)}`));
  summary.append(portrait, details);
  const content: HTMLElement[] = [summary];
  const refresh: (() => void)[] = [];
  if (field) {
    const space = node("p", "", "space");
    const gather = button(t.gather, ArrowDownToLine, () => act("gather"));
    content.push(space, gather);
    refresh.push(() => {
      const current = village.stock[goods.indexOf(place)];
      const crop = harvest(village, index);
      if (!crop) return;
      space.textContent = t.space(current, storage(village, place));
      const label = !crop.amount ? t.fullStock : crop.wait ? t.nextHarvest(t.duration(crop.wait))
        : `${t.gather} · ${t.goods[place]} +${t.count(crop.amount)}`;
      gather.disabled = !crop.amount || !!crop.wait;
      gather.ariaLabel = label;
      const caption = gather.querySelector("span");
      if (caption) caption.textContent = label;
    });
  }
  if (maxed) {
    content.push(node("p", t.maximum, "rank"));
  } else {
    const price = costs(village, place, level + 1);
    const row = node("div", "", "costs");
    const items = goods.map((good, i) => amount(good, price[i]));
    row.append(...items);
    const upgrade = button(t.upgrade, Hammer, () => act("upgrade"), "primary");
    content.push(node("p", `${t.cost} · ${t.level(level + 1)}`, "cost-title"), row, upgrade);
    const { required } = funding(village, price);
    const hint = required
      ? button(t.needSpace(t.places[required]), Landmark, () => visit(sites.indexOf(required)))
      : node("p", "", "space");
    content.push(hint);
    refresh.push(() => {
      items.forEach((item, i) => {
        item.classList.toggle("error", village.stock[i] < price[i]);
      });
      const { wait } = funding(village, price);
      upgrade.disabled = wait > 0;
      hint.hidden = !wait;
      if (!required && wait) hint.textContent = t.available(t.duration(wait));
    });
  }
  if (place === "villa" && capital) content.push(button(t.settlements, Tent, manage));
  const update = () => { for (const fn of refresh) fn(); };
  update();
  panel(t.places[place], ...content);
  return () => {
    if (!summary.closest("dialog[open]")) return false;
    update();
    return true;
  };
}

function marker(area: Area, label: string, action: () => void) {
  const [left, top, right, bottom, x, y, shape] = area;
  const target = button(label, null, action, "site");
  target.style.left = `${left / mapWidth * 100}%`;
  target.style.top = `${top / mapHeight * 100}%`;
  target.style.width = `${(right - left) / mapWidth * 100}%`;
  target.style.height = `${(bottom - top) / mapHeight * 100}%`;
  if (shape) target.style.setProperty("--shape", `polygon(${shape})`);
  const badge = node("b");
  badge.style.left = `${(x - left) / (right - left) * 100}%`;
  badge.style.top = `${(y - top) / (bottom - top) * 100}%`;
  const medal = node("strong");
  badge.append(medal, node("em", label));
  target.replaceChildren(badge);
  return { target, medal };
}

function highlight(element: HTMLElement) {
  element.classList.add("changed");
  element.onanimationend = () => element.classList.remove("changed");
}

function scene(url: string) {
  const layer = node("div", "", "scene");
  const picture = node("img");
  picture.alt = "";
  picture.draggable = false;
  picture.src = url;
  layer.append(picture);
  return layer;
}

export type Report = ReturnType<typeof resume>;

export function reportContent(result: Report, names: string[]) {
  const time = node("p", t.absence(t.absenceTime(result.elapsed)), "absence");
  time.prepend(createElement(Clock, { "aria-hidden": "true" }));
  const content: HTMLElement[] = [time];
  if (result.credited < result.elapsed) {
    content.push(node("p", t.credited(t.absenceTime(result.credited))));
    if (result.rollback) content.push(node("p", t.rollback, "limits"));
    if (result.limited) content.push(node("p", t.offlineLimit, "limits"));
  }
  const totals = node("div", "", "totals");
  totals.setAttribute("role", "group");
  totals.ariaLabel = t.deliveries;
  totals.append(...goods.map((good, i) => amount(good, result.total[i], true)));
  content.push(totals);
  result.deliveries.forEach(({ received, full }, i) => {
    const row = node("div", "", "delivery");
    const title = node("strong", names[i]);
    title.prepend(createElement(i ? Tent : Crown, { "aria-label": i ? t.settlement : t.capital }));
    row.append(title);
    if (names.length > 1) {
      const amounts = node("div", "", "breakdown");
      amounts.append(...goods.map((good, j) => amount(good, received[j])));
      row.append(amounts);
    }
    if (full.length) {
      const notice = full.length === goods.length ? t.allFull : t.noRoom(full.map(good => t.goods[good]));
      row.append(node("p", notice, "limits"));
    }
    content.push(row);
  });
  return content;
}

export function createWorld(name: string, panel: Panel, close: () => void, save: (next: Progress) => void,
  checkpoint: () => void, report: (result: Report) => void) {
  const root = node("div", "", "world");
  const village = scene(settlement);
  const countryside = scene(fields);
  const bar = node("header");
  const title = button(t.settlements, ChevronDown, manage, "village-name");
  const caption = node("span");
  const role = node("small");
  title.replaceChildren(caption, role, ...title.querySelectorAll("svg"));
  const tools = node("div", "", "tools");
  const stock = node("div", "", "stock");

  const home = button(t.themes.village, Landmark, () => switchTo(false), "route");
  const outside = button(t.fields, Wheat, () => switchTo(true), "route");
  bar.append(title, home, outside, stock, tools);
  root.append(village, countryside, bar);

  let progress: Progress;
  let paused = false;
  let lastSave = gameTime();
  let onFields = false;
  let selected = 0;
  let active: Village;
  let refresh: (() => boolean) | undefined;
  const markers = sites.map((place, index) => {
    const site = marker(areas[index], t.places[place], () => visit(index));
    (isField(place) ? countryside : village).append(site.target);
    return site;
  });

  function passage(layer: HTMLElement, area: Area, label: string, destination: boolean) {
    const { target, medal } = marker(area, label, () => switchTo(destination));
    target.classList.add("passage");
    medal.append(createElement(destination ? Wheat : Landmark, { "aria-hidden": "true" }));
    layer.append(target);
  }
  passage(village, [680, 720, 980, 931, 834, 876], t.fields, true);
  passage(countryside, [650, 310, 991, 582, 826, 542], t.themes.village, false);

  function switchTo(showFields: boolean) {
    onFields = showFields;
    root.classList.toggle("outside", onFields);
    home.ariaPressed = String(!onFields);
    outside.ariaPressed = String(onFields);
    village.inert = onFields;
    countryside.inert = !onFields;
  }

  function visit(index: number) {
    tick();
    refresh = inspect(index, active, selected === 0, panel, action => {
      tick();
      const next = structuredClone(progress);
      if (develop(next.settlements[selected - 1] ?? next, selected === 0, index, action)) save(next);
    }, visit, manage);
  }

  function manage() {
    const entries: HTMLElement[] = [name, ...progress.settlements.map(s => s.name)].map((label, i) => {
      const entry = button(label, i ? Tent : Crown, () => {
        select(i);
        close();
      }, selected === i ? "primary" : "");
      const { building, field, wall } = i ? limits.settlement : limits.capital;
      const line = node("div");
      line.append(entry, node("p", t.limits(building, field, wall), "limits"));
      return line;
    });
    const requirement = expansion[progress.settlements.length];
    if (requirement && rank(progress, "villa") >= requirement) {
      entries.push(button(t.newSettlement, Flag, found));
    } else if (requirement) {
      entries.push(node("p", t.expansion(requirement)));
    }
    panel(t.settlements, ...entries);
  }

  function found() {
    const form = node("form");
    const label = node("label", t.name);
    const input = node("input");
    input.maxLength = 24;
    input.required = true;
    label.append(input);
    const submit = button(t.found, Flag, () => {}, "primary");
    submit.type = "submit";
    form.append(label, submit, button(t.back, null, manage));
    form.onsubmit = event => {
      event.preventDefault();
      tick();
      const next = structuredClone(progress);
      next.settlements.push(newSettlement(input.value.trim(), next.updated));
      save(next);
    };
    panel(t.newSettlement, form);
  }

  function paintStock(reward = false) {
    const income = rates(active);
    goods.forEach((good, i) => {
      const value = active.stock[i];
      const full = value >= storage(active, good);
      const old = stock.children[i];
      const changed = old?.querySelector("b")?.textContent !== t.count(value);
      const rate = full ? t.fullStock : t.hourly(income[i]);
      if (!changed && old.querySelector("small")?.textContent === rate) return;
      const item = amount(good, value);
      item.append(node("small", rate));
      if (old) old.replaceWith(item);
      else stock.append(item);
      if (reward && changed) highlight(item);
    });
  }

  function tick(returned = false) {
    if (paused) return;
    const now = gameTime();
    if (returned || now - progress.updated >= reportAfter) {
      const result = resume(progress, now, true);
      checkpoint();
      if (result.elapsed >= reportAfter) report(result);
    } else {
      advance(progress, now);
    }
    paintStock();
    if (refresh && !refresh()) refresh = undefined;
  }

  function setAway(away: boolean) {
    if (paused === away) return;
    if (away) {
      tick();
      paused = true;
      checkpoint();
    } else {
      paused = false;
      tick(true);
    }
  }

  function snapshot() {
    lastSave = progress.updated;
    return structuredClone(progress);
  }

  function select(index: number) {
    const previous = active;
    const same = previous && selected === index;
    selected = index;
    active = progress.settlements[index - 1] ?? progress;
    caption.textContent = progress.settlements[index - 1]?.name ?? name;
    role.textContent = index ? t.settlement : t.capital;
    title.ariaLabel = `${t.settlements} · ${role.textContent} · ${caption.textContent}`;
    paintStock(same);
    markers.forEach(({ target, medal }, i) => {
      const level = active.levels[i];
      const limit = maximum(sites[i], !index);
      target.ariaLabel = `${t.places[sites[i]]} · ${t.level(level)}`;
      medal.textContent = t.count(level);
      if (same && previous.levels[i] !== level) highlight(medal);
      target.classList.toggle("advanced", level > 1);
      target.classList.toggle("complete", level === limit);
    });
  }

  function update(next: Progress, scenic: boolean, buttons: HTMLButtonElement[]) {
    const added = progress && next.settlements.length > progress.settlements.length;
    progress = next;
    root.classList.toggle("scenic", scenic);
    switchTo(onFields);
    if (scenic) village.inert = countryside.inert = true;
    tools.replaceChildren(...buttons);
    select(added ? progress.settlements.length : selected);
  }
  const timer = window.setInterval(() => {
    if (paused) return;
    tick();
    if (progress.updated - lastSave >= 30) checkpoint();
  }, 1000);
  return { root, update, setAway, snapshot, tick, dispose: () => window.clearInterval(timer) };
}
