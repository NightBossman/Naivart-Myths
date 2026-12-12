// Moduł łączy mapy osady i pól ze wspólnym paskiem zapasów i oknami rozbudowy.
import { ArrowDownToLine, createElement, Hammer, Landmark, Wheat } from "lucide";
import { button, node } from "./controls";
import { words as t } from "./text";
import settlement from "./settlement.webp";
import fields from "./fields.webp";

const goods = ["wood", "clay", "iron", "grain"] as const;
type Good = typeof goods[number];
type Place = keyof typeof t.places;
export type Progress = { stock: number[]; levels: number[] };
type Panel = (title: string, ...content: HTMLElement[]) => void;
const mapWidth = 1672;
const mapHeight = 941;

// Indeks jest stały w zapisie. Współrzędne w pikselach ilustracji wyznaczają obszar i środek odznaki.
type Area = [left: number, top: number, right: number, bottom: number, x: number, y: number, shape?: string];
const sites: [Place, Area][] = [
  ["hall", [615, 146, 1070, 575, 848, 535]],
  ["villa", [335, 83, 636, 320, 485, 279]],
  ["granary", [1050, 80, 1365, 314, 1206, 271]],
  ["market", [172, 320, 495, 539, 334, 496]],
  ["smithy", [1200, 312, 1532, 539, 1370, 498]],
  ["temple", [333, 528, 580, 774, 459, 734]],
  ["warehouse", [1060, 526, 1424, 773, 1232, 732]],
  ["wood", [204, 185, 684, 465, 433, 421, "0 90%, 8% 50%, 46% 0, 100% 69%, 86% 100%"]],
  ["wood", [446, 97, 834, 365, 652, 286, "0 30%, 37% 2%, 90% 0, 100% 34%, 96% 78%, 64% 100%"]],
  ["iron", [832, 94, 1241, 368, 1031, 295, "0 0, 44% 4%, 100% 36%, 31% 100%, 0 78%"]],
  ["iron", [977, 211, 1459, 475, 1253, 425, "0 65%, 57% 0, 91% 40%, 100% 88%, 44% 100%, 10% 94%"]],
  ["clay", [980, 467, 1459, 704, 1254, 631, "0 30%, 10% 2%, 100% 0, 92% 51%, 68% 100%"]],
  ["clay", [826, 546, 1281, 830, 1019, 770, "0 10%, 30% 0, 100% 61%, 62% 89%, 0 100%"]],
  ["grain", [373, 546, 820, 830, 604, 765, "0 58%, 68% 0, 100% 10%, 100% 100%, 42% 88%"]],
  ["grain", [209, 452, 671, 696, 370, 613, "0 0, 87% 8%, 100% 35%, 32% 100%, 6% 52%"]],
];

function isField(place: Place): place is Good {
  return Object.hasOwn(t.goods, place);
}

function amount(good: Good, value: number) {
  const item = node("span", "", "amount");
  const icon = node("i", "", good);
  icon.setAttribute("role", "img");
  icon.setAttribute("aria-label", t.goods[good]);
  item.append(icon, node("b", t.count(value)));
  return item;
}

function inspect(index: number, progress: Progress, panel: Panel, save: (next: Progress) => void) {
  const [place, [left, top, right, bottom]] = sites[index];
  const { levels, stock } = progress;
  const level = levels[index];
  const field = isField(place);
  const portrait = node("div", "", field ? "portrait fields" : "portrait");
  const crop = Math.max(right - left, bottom - top);
  portrait.style.backgroundSize = `${mapWidth / crop * 100}% auto`;
  const x = (left + right - crop) * 50 / (mapWidth - crop);
  const y = (top + bottom - crop) * 50 / (mapHeight - crop);
  portrait.style.backgroundPosition = `${x}% ${y}%`;
  const content: HTMLElement[] = [portrait, node("p", t.level(level), "rank")];
  const maxed = level >= 3;
  if (field) {
    const bonus = sites.reduce((sum, [kind], i) => sum + (isField(kind) ? 0 : levels[i] - 1), 0);
    const yieldSize = level * 10 + bonus;
    const gather = button(t.gather, ArrowDownToLine, () => {
      const next = structuredClone(progress);
      next.stock[goods.indexOf(place)] += yieldSize;
      save(next);
    }, "primary gather");
    gather.append(amount(place, yieldSize));
    gather.ariaLabel = `${t.gather} · ${t.goods[place]} +${yieldSize}`;
    content.push(gather);
  } else {
    content.push(node("p", `${t.bonus} +${level - 1}${maxed ? "" : ` → +${level}`}`));
  }
  if (maxed) {
    content.push(node("p", t.maximum));
  } else {
    const costs = [20, 15, 10, 25].map(value => value * level);
    const row = node("div", "", "costs");
    row.setAttribute("role", "group");
    row.ariaLabel = t.cost;
    goods.forEach((good, i) => {
      const cost = amount(good, costs[i]);
      if (stock[i] < costs[i]) cost.classList.add("error");
      row.append(cost);
    });
    const upgrade = button(t.upgrade, Hammer, () => {
      const next = structuredClone(progress);
      next.stock = stock.map((value, i) => value - costs[i]);
      next.levels[index]++;
      save(next);
    }, field ? "" : "primary");
    upgrade.disabled = costs.some((cost, i) => stock[i] < cost);
    content.push(row, upgrade);
    if (upgrade.disabled) content.push(node("p", t.shortage, "error"));
  }
  panel(t.places[place], ...content);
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

export function createWorld(name: string, panel: Panel, save: (next: Progress) => void) {
  const root = node("div", "", "world");
  const village = scene(settlement);
  const countryside = scene(fields);
  const bar = node("header");
  const title = node("div", name, "village-name");
  const tools = node("div", "", "tools");
  const stock = node("div", "", "stock");
  stock.setAttribute("aria-live", "polite");
  const home = button(t.themes.village, Landmark, () => switchTo(false), "route");
  const outside = button(t.fields, Wheat, () => switchTo(true), "route");
  bar.append(title, home, outside, stock, tools);
  root.append(village, countryside, bar);

  let progress: Progress;
  let onFields = false;
  const markers = sites.map(([place, area], index) => {
    const site = marker(area, t.places[place], () => inspect(index, progress, panel, save));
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

  function update(next: Progress, scenic: boolean, buttons: HTMLButtonElement[]) {
    const previous = progress;
    progress = next;
    root.classList.toggle("scenic", scenic);
    switchTo(onFields);
    if (scenic) village.inert = countryside.inert = true;
    tools.replaceChildren(...buttons);
    goods.forEach((good, i) => {
      const value = progress.stock[i];
      if (!previous) stock.append(amount(good, value));
      else if (previous.stock[i] !== value) {
        const item = amount(good, value);
        highlight(item);
        stock.children[i].replaceWith(item);
      }
    });
    markers.forEach(({ target, medal }, i) => {
      const level = progress.levels[i];
      if (previous?.levels[i] === level) return;
      target.ariaLabel = `${t.places[sites[i][0]]} · ${t.level(level)}`;
      medal.textContent = t.count(level);
      if (previous) highlight(medal);
      target.classList.toggle("advanced", level > 1);
    });
  }
  return { root, update };
}
