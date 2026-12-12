// Ten moduł obsługuje menu, okna dialogowe i widok założonej osady.
import { invoke } from "@tauri-apps/api/core";
import {
  ArrowLeft, BookOpen, Check, createElement, DoorOpen, Eye, EyeOff, Flag,
  type IconNode, Info, Maximize, Minimize, Settings, Tent, X,
} from "lucide";
import { APP_NAME, words as t } from "./text";
import { version } from "../package.json";
import lucide from "lucide/LICENSE?raw";
import alegreya from "@fontsource/alegreya/LICENSE?raw";
import cinzel from "@fontsource/cinzel/LICENSE?raw";
import "./theme.css";

type Profile = {
  villages: (string | null)[];
  settings: { fullscreen: boolean; reduced: boolean };
};

const main = document.querySelector("main") as HTMLElement;
const dialog = document.querySelector("dialog") as HTMLDialogElement;
const keys = { back: "Escape", fullscreen: "F11" };
let profile: Profile;
let village: string | null = null;
let scenic = false;
let busy = false;
document.title = APP_NAME;

function node<K extends keyof HTMLElementTagNameMap>(tag: K, text = "", className = "") {
  const element = document.createElement(tag);
  element.className = className;
  element.textContent = text;
  return element;
}

function button(label: string, icon: IconNode, action: () => void, style = "") {
  const control = node("button", "", style);
  control.type = "button";
  control.title = label;
  control.setAttribute("aria-label", label);
  control.append(createElement(icon, { "aria-hidden": "true" }));
  if (style !== "round") control.append(node("span", label));
  control.onclick = () => { if (!busy) action(); };
  return control;
}

function close() {
  if (busy || !profile || !dialog.open) return;
  dialog.classList.add("leaving");
  Promise.allSettled(dialog.getAnimations().map(a => a.finished)).then(() => {
    dialog.close();
    dialog.classList.remove("leaving");
  });
}

function panel(title: string, ...content: HTMLElement[]) {
  const heading = node("h2", title);
  heading.id = "heading";
  dialog.replaceChildren(heading, ...content, button(t.close, X, close, "round"));
  if (!dialog.open) dialog.showModal();
  dialog.querySelector<HTMLElement>("input, button")?.focus();
}

function fail(error: unknown) {
  const key = String(error);
  const message = Object.hasOwn(t.errors, key)
    ? t.errors[key as keyof typeof t.errors] : t.errors.unknown;
  if (!dialog.open) {
    panel(APP_NAME, profile ? button(t.back, ArrowLeft, close) : button(t.quit, DoorOpen, quit));
    if (!profile) dialog.querySelector(".round")?.remove();
  }
  dialog.querySelector("p[role=alert]")?.remove();
  const alert = node("p", message, "error");
  alert.setAttribute("role", "alert");
  dialog.querySelector("h2")?.after(alert);
}

async function commit(command: string, data?: Record<string, unknown>, after?: () => void) {
  if (busy) return;
  busy = true;
  try {
    profile = await invoke<Profile>(command, data);
    document.body.classList.toggle("reduced", profile.settings.reduced);
    busy = false;
    after?.();
    close();
    render();
  } catch (error) {
    fail(error);
  } finally {
    busy = false;
  }
}

function nameVillage(slot: number, previous: string | null) {
  const form = node("form");
  const input = node("input");
  input.maxLength = 24;
  input.autocomplete = "off";
  input.required = true;
  const label = node("label", t.name);
  label.append(input);
  form.append(label);
  if (previous) form.append(node("p", t.replace(previous), "error"));
  const submit = button(t.found, Flag, () => {}, "primary");
  submit.type = "submit";
  form.append(submit, button(t.back, ArrowLeft, () => slots(true)));
  form.onsubmit = event => {
    event.preventDefault();
    void commit("found", { slot, previous, name: input.value }, () => {
      village = profile.villages[slot];
    });
  };
  panel(t.start, form);
}

function slots(create: boolean) {
  const entries = profile.villages.flatMap((name, slot) => {
    if (!name && !create) return [];
    return button(name ?? t.empty(slot + 1), name ? Tent : Flag, () => {
      if (create) nameVillage(slot, name);
      else {
        village = name;
        close();
        render();
      }
    });
  });
  panel(create ? t.start : t.load, ...entries);
}

function options() {
  function toggle(text: string, checked: boolean) {
    const row = node("label", text);
    const input = node("input");
    input.type = "checkbox";
    input.checked = checked;
    row.append(input);
    return { row, input };
  }
  const full = toggle(t.full, profile.settings.fullscreen);
  const reduced = toggle(t.reduced, profile.settings.reduced);
  panel(t.options, full.row, reduced.row, button(t.apply, Check, () => {
    const settings = { fullscreen: full.input.checked, reduced: reduced.input.checked };
    void commit("configure", { settings });
  }, "primary"));
}

function credits() {
  const details = node("details");
  details.append(node("summary", t.licenses), node("pre", [lucide, alegreya, cinzel].join("\n\n")));
  panel(t.credits, node("p", t.design), node("p", t.artwork), details);
}

function toggleScreen() {
  const settings = { ...profile.settings, fullscreen: !profile.settings.fullscreen };
  void commit("configure", { settings });
}

function toggleScenery() {
  scenic = !scenic;
  render();
}

function back() {
  scenic = false;
  village = null;
  render();
}

function quit() {
  void invoke("quit").catch(fail);
}

function render() {
  const full = profile.settings.fullscreen;
  const tools = node("aside");
  if (!scenic) tools.append(
    button(t.credits, Info, credits, "round"),
    button(full ? t.window : t.full, full ? Minimize : Maximize, toggleScreen, "round"),
  );
  tools.append(button(scenic ? t.show : t.view, scenic ? Eye : EyeOff, toggleScenery, "round"));
  document.body.classList.toggle("camp", !!village);
  main.replaceChildren(tools);
  if (scenic) return;

  const section = node("section");
  const title = node("h1");
  const nav = node("nav");
  if (village) {
    title.append(node("small", t.sunrise), node("strong", village));
    nav.append(button(t.menu, ArrowLeft, back, "primary"));
  } else {
    const [first, second] = APP_NAME.split(" ");
    title.append(node("i"), node("strong", first), node("small", second));
    nav.append(button(t.start, Flag, () => slots(true), "primary"));
    if (profile.villages.some(Boolean)) nav.append(button(t.load, BookOpen, () => slots(false)));
    nav.append(button(t.options, Settings, options), button(t.quit, DoorOpen, () =>
      panel(t.exitQuestion, button(t.quit, DoorOpen, quit, "primary"), button(t.cancel, ArrowLeft, close))
    ));
    main.append(node("footer", `v${version}`));
  }
  section.append(title, nav);
  main.append(section);
}

dialog.oncancel = event => { event.preventDefault(); close(); };
document.onkeydown = event => {
  if (event.key === keys.fullscreen) event.preventDefault();
  if (event.repeat || dialog.open || busy || !profile) return;
  if (event.key === keys.fullscreen) toggleScreen();
  if (event.key === keys.back) {
    if (scenic) toggleScenery();
    else if (village) back();
    else options();
  }
};
void commit("profile");
