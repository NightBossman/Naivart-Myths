// Moduł łączy mapy osady i pól ze wspólnym paskiem zapasów i oknami rozbudowy.
import { ArrowDownToLine, Check, ChevronDown, Clock, createElement, Crown, Flag, Hammer, Landmark, LockKeyhole, Shield, Tent, Wheat } from "lucide";
import { button, node } from "./controls";
import { words as t } from "./text";
import settlement from "./settlement.webp";
import fields from "./fields.webp";
import military from "./military.webp";

import { gameTime } from "./clock";
import {
  type Construction, constructionBlock, constructionLimits, constructionSeconds, costs, develop, effect, expansion,
  funding, type Good, goods, harvest, isField, limits,
  advance, maximum, newSettlement, output, type Progress, rank, rates, reportAfter, resume, sites, storage, type Village,
  isMilitary, requirements, trainingQueue,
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
  [650, 422, 1024, 755, 836, 709],
  [215, 149, 595, 425, 398, 371],
  [612, 65, 1095, 422, 850, 386],
  [1120, 155, 1500, 418, 1306, 371],
  [152, 432, 625, 755, 390, 688],
  [1046, 452, 1556, 733, 1306, 688],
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

function siteName(index: number) {
  const place = sites[index];
  if (!isField(place)) return t.places[place];
  const number = sites.slice(0, index + 1).filter(site => site === place).length;
  return t.numberedField(t.places[place], number);
}

function projectName(index: number, level: number) {
  return t.constructionTarget(siteName(index), level);
}

function progressBar() {
  const track = node("div", "", "work-track");
  const fill = node("div");
  track.append(fill);
  const update = (village: Village, job: Construction) => {
    const total = constructionSeconds(sites[job.index], village.levels[job.index]);
    fill.style.transform = `scaleX(${1 - job.remaining / total})`;
  };
  return { track, update };
}

function inspect(index: number, village: Village, capital: boolean, panel: Panel,
  act: (action: "upgrade" | "gather") => void, visit: (index: number) => void, manage: () => void) {
  const place = sites[index];
  const level = village.levels[index];
  const occupancy = constructionBlock(village, index);
  const job = occupancy?.reason === "current" ? occupancy.job : undefined;
  const ongoing = village.construction.length;
  const limit = maximum(place, capital);
  const maxed = level >= limit;
  const field = isField(place);
  const portrait = node("div", "", field ? "portrait fields" : isMilitary(place) ? "portrait military" : "portrait");
  const [left, top, right, bottom] = place === "wall" ? [349, 729, 598, 927] : areas[index];
  const crop = Math.max(right - left, bottom - top);
  portrait.style.backgroundSize = `${mapWidth / crop * 100}% auto`;
  const x = (left + right - crop) * 50 / (mapWidth - crop);
  const y = (top + bottom - crop) * 50 / (mapHeight - crop);
  portrait.style.backgroundPosition = `${x}% ${y}%`;

  function benefit(n: number) {
    if (isField(place)) return t.hourly(output(village, n));
    if (isMilitary(place)) {
      const line = trainingQueue(place, n);
      return line ? t.trainingTime(line.timeMultiplier) : "";
    }
    const value = effect(place, n);
    return place === "granary" || place === "warehouse" ? t.count(value) : t.percent(value);
  }
  const summary = node("div", "", "summary");
  const details = node("div");
  const line = trainingQueue(place, level || 1);
  const status = level ? `${t.level(level)} / ${limit}` : job ? t.construction : t.planned;
  details.append(node("p", `${capital ? t.capital : t.settlement} · ${status}`, "rank"));
  if (line) details.append(node("p", t.training[line.unitType]));
  else if (!isMilitary(place) || place === "academy" || place === "rallyPoint") {
    details.append(node("p", t.effect[field ? "field" : place]));
  }
  const preview = !level ? benefit(1) : maxed ? benefit(level) : `${benefit(level)} → ${benefit(level + 1)}`;
  if (line || !isMilitary(place)) details.append(node("strong", preview));
  summary.append(portrait, details);
  const content: HTMLElement[] = [summary];
  const refresh: (() => void)[] = [];
  if (line?.costMultiplier === 3) content.push(node("p", t.parallel, "space"));
  if (line && limit) content.push(node("p", t.inactive, "space"));
  const needs = requirements(village, place);
  const blocked = needs.some(r => !r.met);
  if (limit && !level && needs.length) {
    const list = node("div", "", "requirements");
    for (const { building, current, required, met } of needs) {
      const label = t.requiredLevel(t.places[building], current, required);
      list.append(button(label, met ? Check : LockKeyhole, () => visit(sites.indexOf(building)), met ? "primary" : ""));
    }
    content.push(node("p", t.requirements, "cost-title"), list);
  }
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
  if (!limit) {
    content.push(node("p", t.outsideCapital, "rank"));
    for (const { building, required } of needs) {
      content.push(node("p", t.settlementRequirement(t.places[building], required), "space"));
    }
    content.push(button(t.settlements, Tent, manage));
  } else if (maxed) {
    content.push(node("p", t.maximum, "rank"));
  } else if (job) {
    const meter = progressBar();
    const countdown = node("strong");
    content.push(node("p", `${t.construction} · ${t.level(level + 1)}`, "cost-title"),
      meter.track, countdown, node("p", t.offlineConstruction, "space"));
    refresh.push(() => {
      meter.update(village, job);
      countdown.textContent = t.remaining(t.duration(job.remaining));
    });
  } else {
    const price = costs(village, place, level + 1);
    const row = node("div", "", "costs");
    const items = goods.map((good, i) => amount(good, price[i]));
    row.append(...items);
    const upgrade = button(level ? t.upgrade : t.build, Hammer, () => act("upgrade"), "primary");
    const duration = node("p", t.constructionTime(t.interval(constructionSeconds(place, level))), "work-time");
    duration.prepend(createElement(Clock, { "aria-hidden": "true" }));
    content.push(node("p", `${level ? t.cost : t.buildingCost} · ${t.level(level + 1)}`, "cost-title"), row, duration, upgrade);
    if (occupancy && occupancy.reason !== "current") {
      const crew = button("", Clock, () => visit(occupancy.job.index), "crew");
      const caption = node("span");
      crew.replaceChildren(...crew.querySelectorAll("svg"), caption);
      content.push(node("p", t.constructionFull[occupancy.reason], "space"), crew);
      refresh.push(() => {
        const label = t.freeSlot(t.duration(occupancy.job.remaining));
        caption.textContent = label;
        crew.ariaLabel = label;
      });
    }
    const { required } = funding(village, price);
    const hint = required && rank(village, required) >= maximum(required, capital)
      ? button(t.lowerCost, Landmark, () => visit(sites.indexOf("hall")))
      : required
      ? button(t.needSpace(t.places[required]), Landmark, () => visit(sites.indexOf(required)))
      : node("p", "", "space");
    content.push(hint);
    refresh.push(() => {
      items.forEach((item, i) => {
        item.classList.toggle("error", village.stock[i] < price[i]);
      });
      const { wait } = funding(village, price);
      upgrade.disabled = !!occupancy || blocked || wait > 0;
      hint.hidden = !wait || blocked || !!occupancy;
      if (!required && wait) hint.textContent = t.available(t.duration(wait));
    });
  }
  if (place === "villa" && capital) content.push(button(t.settlements, Tent, manage));
  const update = () => { for (const fn of refresh) fn(); };
  update();
  panel(siteName(index), ...content);
  return (completed: boolean) => {
    if (!summary.closest("dialog[open]")) return false;
    if (completed && village.construction.length !== ongoing) {
      visit(index);
      return true;
    }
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
  const time = node("p", t.absence(t.interval(result.elapsed)), "absence");
  time.prepend(createElement(Clock, { "aria-hidden": "true" }));
  const content: HTMLElement[] = [time];
  if (result.credited < result.elapsed) {
    content.push(node("p", t.credited(t.interval(result.credited))));
    if (result.rollback) content.push(node("p", t.rollback, "limits"));
    if (result.limited) content.push(node("p", t.offlineLimit, "limits"));
  }
  const totals = node("div", "", "totals");
  totals.setAttribute("role", "group");
  totals.ariaLabel = t.deliveries;
  totals.append(...goods.map((good, i) => amount(good, result.total[i], true)));
  content.push(totals);
  result.deliveries.forEach(({ received, full, completed }, i) => {
    const row = node("div", "", "delivery");
    const title = node("strong", names[i]);
    title.prepend(createElement(i ? Tent : Crown, { "aria-label": i ? t.settlement : t.capital }));
    row.append(title);
    for (const { index, level } of completed) {
      row.append(node("p", t.completed(projectName(index, level)), "finished"));
    }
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
  checkpoint: () => void, report: (result: Report) => void, initial?: Report) {
  const root = node("div", "", "world");
  const village = scene(settlement);
  const countryside = scene(fields);
  const district = scene(military);
  const bar = node("header");
  const title = button(t.settlements, ChevronDown, manage, "village-name");
  const caption = node("span");
  const role = node("small");
  title.replaceChildren(caption, role, ...title.querySelectorAll("svg"));
  const tools = node("div", "", "tools");
  const stock = node("div", "", "stock");
  const work = node("div", "", "projects");
  const timers: (() => void)[] = [];

  const routes = new Map([
    [village, button(t.themes.village, Landmark, () => switchTo(village), "route")],
    [countryside, button(t.fields, Wheat, () => switchTo(countryside), "route")],
    [district, button(t.military, Shield, () => switchTo(district), "route")],
  ]);
  bar.append(title, ...routes.values(), stock, tools);
  root.append(...routes.keys(), bar, work);

  let progress: Progress;
  let paused = false;
  let lastSave = gameTime();
  let current: HTMLElement = village;
  let selected = 0;
  let active: Village;
  const finished = initial?.deliveries.map(row => row.completed) ?? [];
  let refresh: ((completed: boolean) => boolean) | undefined;
  const markers = sites.map((place, index) => {
    const site = marker(areas[index], siteName(index), () => visit(index));
    (isField(place) ? countryside : isMilitary(place) ? district : village).append(site.target);
    if (isMilitary(place)) site.target.classList.add("military-site");
    return site;
  });

  function passage(layer: HTMLElement, area: Area, label: string, destination: HTMLElement) {
    const { target, medal } = marker(area, label, () => switchTo(destination));
    target.classList.add("passage");
    medal.append(createElement(destination === countryside ? Wheat : Landmark, { "aria-hidden": "true" }));
    layer.append(target);
  }
  passage(village, [680, 720, 980, 931, 834, 876], t.fields, countryside);
  passage(countryside, [650, 310, 991, 582, 826, 542], t.themes.village, village);
  passage(district, [680, 760, 980, 931, 834, 876], t.themes.village, village);

  function switchTo(destination: HTMLElement) {
    current = destination;
    for (const [layer, route] of routes) {
      route.ariaPressed = String(layer === current);
      layer.classList.toggle("active", layer === current);
      layer.inert = layer !== current || root.classList.contains("scenic");
    }
  }

  function visit(index: number) {
    tick();
    if (finished[selected]?.some(done => done.index === index)) {
      finished[selected] = finished[selected].filter(done => done.index !== index);
      paintWork();
    }
    refresh = inspect(index, active, selected === 0, panel, action => {
      tick();
      const next = structuredClone(progress);
      if (develop(next.settlements[selected - 1] ?? next, selected === 0, index, action)) save(next);
    }, visit, manage);
  }

  function manage() {
    const crews: (() => void)[] = [];
    const entries: HTMLElement[] = [name, ...progress.settlements.map(s => s.name)].map((label, i) => {
      const entry = button(label, i ? Tent : Crown, () => {
        select(i);
        close();
      }, selected === i ? "primary" : "");
      const { building, field, wall } = i ? limits.settlement : limits.capital;
      const line = node("div");
      line.append(entry, node("p", t.limits(building, field, wall, maximum("barracks", !i)), "limits"));
      const town = progress.settlements[i - 1] ?? progress;
      for (const job of town.construction) {
        const status = node("p", "", "limits");
        line.append(status);
        const target = projectName(job.index, town.levels[job.index] + 1);
        crews.push(() => { status.textContent = t.crew(target, t.duration(job.remaining)); });
      }
      for (const done of finished[i] ?? []) {
        line.append(node("p", t.completed(projectName(done.index, done.level)), "finished"));
      }
      return line;
    });
    const requirement = expansion[progress.settlements.length];
    if (requirement && rank(progress, "villa") >= requirement) {
      entries.push(button(t.newSettlement, Flag, found));
    } else if (requirement) {
      entries.push(node("p", t.expansion(requirement)));
    }
    panel(t.settlements, node("p", t.constructionRule, "limits"), ...entries);
    for (const update of crews) update();
    refresh = completed => {
      if (!entries[0].closest("dialog[open]")) return false;
      if (completed) manage();
      else for (const update of crews) update();
      return true;
    };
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

  function paintWork() {
    const jobs = active.construction;
    const room = constructionLimits.total - jobs.length;
    const recent = finished[selected] ?? [];
    finished[selected] = recent.slice(Math.max(0, recent.length - room));
    timers.length = 0;
    work.inert = root.classList.contains("scenic");
    work.replaceChildren();
    for (const entry of [...jobs, ...finished[selected]]) {
      const { index } = entry;
      const place = sites[index];
      const target = projectName(index, "level" in entry ? entry.level : active.levels[index] + 1);
      const row = button("", "level" in entry ? Check : isField(place) ? Wheat : Hammer, () => {
        switchTo(isField(place) ? countryside : isMilitary(place) ? district : village);
        visit(index);
      }, "work");
      const countdown = node("small");
      row.replaceChildren(...row.querySelectorAll("svg"), node("strong", target), countdown);
      if ("remaining" in entry) {
        const meter = progressBar();
        row.append(meter.track);
        timers.push(() => {
          countdown.textContent = t.duration(entry.remaining);
          row.ariaLabel = t.crew(target, countdown.textContent);
          meter.update(active, entry);
        });
      } else {
        row.classList.add("done");
        countdown.textContent = t.done;
        row.ariaLabel = t.completed(target);
      }
      work.append(row);
    }
    for (const update of timers) update();
  }

  function tick(returned = false) {
    if (paused) return;
    const now = gameTime();
    let completed: ReturnType<typeof advance>;
    if (returned || now - progress.updated >= reportAfter) {
      const result = resume(progress, now, true);
      completed = result.deliveries.map(row => row.completed);
      checkpoint();
      if (result.elapsed >= reportAfter) report(result);
    } else {
      completed = advance(progress, now);
      if (completed.some(list => list.length)) checkpoint();
    }
    completed.forEach((list, i) => {
      if (list.length) finished[i] = [...(finished[i] ?? []), ...list];
    });
    const local = completed[selected];
    if (local.length) {
      paintSites();
      paintWork();
      for (const job of local) highlight(markers[job.index].medal);
    } else for (const update of timers) update();
    paintStock();
    if (refresh && !refresh(completed.some(list => list.length))) refresh = undefined;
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
    const same = active && selected === index;
    selected = index;
    active = progress.settlements[index - 1] ?? progress;
    caption.textContent = progress.settlements[index - 1]?.name ?? name;
    role.textContent = index ? t.settlement : t.capital;
    title.ariaLabel = `${t.settlements} · ${role.textContent} · ${caption.textContent}`;
    paintStock(same);
    paintWork();
    paintSites();
  }

  function paintSites() {
    markers.forEach(({ target, medal }, i) => {
      const level = active.levels[i];
      const limit = maximum(sites[i], !selected);
      const locked = !limit || requirements(active, sites[i]).some(r => !r.met);
      const building = active.construction.some(job => job.index === i);
      const status = building ? t.construction : !limit ? t.outsideCapital : locked ? t.blocked : level ? t.level(level) : t.build;
      target.ariaLabel = `${siteName(i)} · ${status}`;
      if (building) medal.replaceChildren(createElement(Clock, { "aria-hidden": "true" }));
      else if (level) medal.textContent = t.count(level);
      else medal.replaceChildren(createElement(locked ? LockKeyhole : Hammer, { "aria-hidden": "true" }));
      target.classList.toggle("available", building || (!level && !locked));
      target.classList.toggle("advanced", level > 1);
      target.classList.toggle("complete", !!limit && level === limit);
    });
  }

  function update(next: Progress, scenic: boolean, buttons: HTMLButtonElement[]) {
    const added = progress && next.settlements.length > progress.settlements.length;
    progress = next;
    root.classList.toggle("scenic", scenic);
    switchTo(current);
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
