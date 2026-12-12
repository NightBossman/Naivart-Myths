// Ten moduł obsługuje menu, okna dialogowe i widok założonej osady.
import { invoke } from "@tauri-apps/api/core";
import {
  ArrowLeft, BookOpen, Check, createElement, DoorOpen, Eye, EyeOff, Flag,
  type IconNode, Info, Maximize, Minimize, Play, Settings, Tent, Volume2, X,
} from "lucide";
import { type Mix, type Theme, play, setMix, setTheme, wake } from "./audio/player";
import { APP_NAME, words as t } from "./text";
import { version } from "../package.json";
import lucide from "lucide/LICENSE?raw";
import alegreya from "@fontsource/alegreya/LICENSE?raw";
import cinzel from "@fontsource/cinzel/LICENSE?raw";
import "./theme.css";

type Profile = {
  villages: (string | null)[];
  settings: { fullscreen: boolean; reduced: boolean; rtss: boolean; audio: Mix };
};

const main = document.querySelector("main") as HTMLElement;
const dialog = document.querySelector("dialog") as HTMLDialogElement;
const keys = { back: "Escape", fullscreen: "F11" };
let profile: Profile;
let village: string | null = null;
let scenic = false;
document.title = APP_NAME;

function busy() {
  return document.body.ariaBusy === "true";
}

function node<K extends keyof HTMLElementTagNameMap>(tag: K, text = "", className = "") {
  const element = document.createElement(tag);
  element.className = className;
  element.textContent = text;
  return element;
}

function button(label: string, icon: IconNode, action: () => void, style = "") {
  const control = node("button", "", style);
  control.type = "button";
  control.setAttribute("aria-label", label);
  control.append(createElement(icon, { "aria-hidden": "true" }));
  if (style !== "round") control.append(node("span", label));
  control.onclick = () => { if (!busy()) action(); };
  return control;
}

function currentTheme(): Theme {
  return village ? "village" : "menu";
}

function close() {
  if (busy() || !profile || !dialog.open || dialog.classList.contains("leaving")) return;
  setMix(profile.settings.audio);
  setTheme(currentTheme());
  dialog.classList.add("leaving");
  Promise.allSettled(dialog.getAnimations().map(a => a.finished)).then(() => {
    dialog.close();
    dialog.classList.remove("leaving");
  });
}

function panel(title: string, ...content: HTMLElement[]) {
  const heading = node("h2", title);
  heading.id = "heading";
  heading.tabIndex = -1;
  dialog.replaceChildren(heading, ...content, button(t.close, X, close, "round"));
  if (!dialog.open) dialog.showModal();
  const first = dialog.querySelector<HTMLElement>("input, button, summary");
  (first?.matches('input[type="checkbox"]') ? heading : first)?.focus();
}

function fail(error: unknown) {
  play("error");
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
  if (busy()) return;
  document.body.ariaBusy = "true";
  try {
    profile = await invoke<Profile>(command, data);
    document.body.ariaBusy = "false";
    setMix(profile.settings.audio);
    document.body.classList.toggle("reduced", profile.settings.reduced);
    after?.();
    close();
    if (command === "configure") play("confirm");
    render();
  } catch (error) {
    document.body.ariaBusy = "false";
    fail(error);
  }
}

function nameVillage(slot: number, previous: string | null) {
  if (previous) play("warning");
  const form = node("form");
  const input = node("input");
  input.maxLength = 24;
  input.autocomplete = "off";
  input.setAttribute("aria-required", "true");
  const label = node("label", t.name);
  label.append(input);
  form.append(label);
  if (previous) form.append(node("p", t.replace(previous), "error"));
  const submit = button(t.found, Flag, () => {}, "primary");
  submit.type = "submit";
  form.append(submit, button(t.back, ArrowLeft, () => slots(true)));
  form.onsubmit = event => {
    event.preventDefault();
    if (!input.value.trim()) {
      input.focus();
      fail("name");
      return;
    }
    void commit("found", { slot, previous, name: input.value }, () => {
      village = profile.villages[slot];
      play("found");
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
        play("load");
        close();
        render();
      }
    });
  });
  panel(create ? t.start : t.load, ...entries);
}

function options() {
  const audio = { ...profile.settings.audio };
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
  const rtss = toggle(t.rtss, profile.settings.rtss);
  const overlay = node("div", "", "overlay-setting");
  const hint = node("small", t.rtssHint);
  hint.id = "rtss-hint";
  rtss.input.setAttribute("aria-describedby", hint.id);
  overlay.append(rtss.row, hint);
  const mute = toggle(t.mute, audio.muted);
  mute.input.onchange = () => {
    audio.muted = mute.input.checked;
    setMix(audio);
    if (!audio.muted) play("on");
  };
  function volume(key: "master" | "music" | "effects") {
    const row = node("label", t[key], "volume");
    const input = node("input");
    input.type = "range";
    input.value = String(audio[key]);
    const value = node("span");
    value.setAttribute("aria-hidden", "true");
    function display() {
      value.textContent = t.percent(audio[key]);
      input.setAttribute("aria-valuetext", value.textContent);
    }
    display();
    input.oninput = () => {
      audio[key] = input.valueAsNumber;
      display();
      setMix(audio);
    };
    if (key === "effects") input.onchange = () => play("on");
    row.append(input, value);
    return row;
  }
  const sound = node("fieldset");
  const preview = node("div", "", "preview");
  preview.setAttribute("role", "group");
  preview.setAttribute("aria-label", t.listen);
  const themes = Object.keys(t.themes) as Theme[];
  function select(selected: Theme) {
    themes.forEach((theme, i) => {
      const control = preview.children[i];
      const active = selected === theme;
      control.setAttribute("aria-pressed", String(active));
      control.querySelector("svg")?.replaceWith(createElement(active ? Volume2 : Play, { "aria-hidden": "true" }));
    });
  }
  for (const theme of themes) {
    preview.append(button(t.themes[theme], Play, () => {
      setTheme(theme);
      select(theme);
    }));
  }
  select(currentTheme());
  sound.append(node("legend", t.sound), mute.row, volume("master"), volume("music"),
    volume("effects"), node("p", t.listen), preview);
  panel(t.options, full.row, reduced.row, overlay, sound, button(t.apply, Check, () => {
    const settings = {
      fullscreen: full.input.checked, reduced: reduced.input.checked, rtss: rtss.input.checked, audio,
    };
    void commit("configure", { settings });
  }, "primary"));
}

function credits() {
  const details = node("details");
  const frame = node("div", "", "licenses");
  const licenses = [lucide, alegreya, cinzel].map(license =>
    license.trim().replaceAll("\r\n", "\n").replace(/([^\n])\n(?!\n)/g, "$1 ")
  );
  const text = node("pre", licenses.join("\n\n"));
  text.tabIndex = 0;
  text.setAttribute("role", "region");
  text.setAttribute("aria-label", t.licenses);
  frame.append(text);
  details.append(node("summary", t.licenses), frame);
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
  setTheme(currentTheme());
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
    nav.append(button(t.menu, ArrowLeft, back, "primary"), button(t.options, Settings, options));
  } else {
    const [first, second] = APP_NAME.split(" ");
    title.append(node("i"), node("strong", first), node("small", second));
    nav.append(button(t.start, Flag, () => slots(true), "primary"));
    if (profile.villages.some(Boolean)) nav.append(button(t.load, BookOpen, () => slots(false)));
    nav.append(button(t.options, Settings, options), button(t.quit, DoorOpen, () => {
      play("warning");
      panel(t.exitQuestion, button(t.quit, DoorOpen, quit, "primary"), button(t.cancel, ArrowLeft, close));
    }));
    main.append(node("footer", `v${version}`));
  }
  section.append(title, nav);
  main.append(section);
}

dialog.oncancel = event => { event.preventDefault(); close(); };
document.addEventListener("contextmenu", event => event.preventDefault());
function wakeAudio() {
  if (profile) wake();
}
document.addEventListener("pointerdown", wakeAudio, true);
document.addEventListener("click", wakeAudio, true);
document.onkeydown = event => {
  if (event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return;
  if (!event.repeat) wakeAudio();
  if (event.key === keys.fullscreen) event.preventDefault();
  if (event.repeat || dialog.open || busy() || !profile) return;
  if (event.key === keys.fullscreen) toggleScreen();
  if (event.key === keys.back) {
    event.preventDefault();
    if (scenic) toggleScenery();
    else if (village) back();
    else options();
  }
};
void commit("profile");
