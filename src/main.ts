// Ten moduł obsługuje menu, okna dialogowe i widok założonej osady.
import { invoke } from "@tauri-apps/api/core";
import {
  ArrowLeft, BookOpen, Check, createElement, DoorOpen, Eye, EyeOff, Flag,
  Info, Maximize, Minimize, Play, Settings, Tent, Volume2, X,
} from "lucide";
import { busy, button, node } from "./controls";
import { createWorld, type Report, reportContent } from "./world";
import { type Progress, reportAfter, resume } from "./development";
import { gameTime } from "./clock";
import { type Mix, type Theme, play, setMix, setTheme, wake } from "./audio/player";
import { APP_NAME, words as t } from "./text";
import { version } from "../package.json";
import lucide from "lucide/LICENSE?raw";
import alegreya from "@fontsource/alegreya/LICENSE?raw";
import cinzel from "@fontsource/cinzel/LICENSE?raw";
import "./theme.css";

type Profile = {
  villages: (string | null)[];
  progress: Progress[];
  settings: { fullscreen: boolean; reduced: boolean; rtss: boolean; audio: Mix };
};

const main = document.querySelector("main") as HTMLElement;
const dialog = document.querySelector("dialog") as HTMLDialogElement;
const report = node("dialog", "", "report");
report.setAttribute("aria-labelledby", "welcome");
document.body.append(report);
const keys = { back: "Escape", fullscreen: "F11" };
let profile: Profile;
let activeSlot: number | null = null;
let world: ReturnType<typeof createWorld> | undefined;
let scenic = false;
let away = document.hidden;
let saving: Promise<void> | undefined;
document.title = APP_NAME;

function currentTheme(): Theme {
  return activeSlot !== null ? "village" : "menu";
}

function dismiss(target: HTMLDialogElement) {
  if (!target.open || target.classList.contains("leaving")) return;
  target.classList.add("leaving");
  Promise.allSettled(target.getAnimations().map(a => a.finished)).then(() => {
    target.close();
    target.classList.remove("leaving");
  });
}

function close() {
  if (busy() || !profile || !dialog.open) return;
  setMix(profile.settings.audio);
  setTheme(currentTheme());
  dismiss(dialog);
}

function welcome(result: Report) {
  if (activeSlot === null || result.elapsed < reportAfter) return;
  const name = profile.villages[activeSlot];
  if (!name) return;
  const names = [name, ...profile.progress[activeSlot].settlements.map(s => s.name)];
  const heading = node("h2", t.welcome);
  heading.id = "welcome";
  heading.tabIndex = -1;
  const done = () => dismiss(report);
  report.replaceChildren(heading, ...reportContent(result, names),
    button(t.continue, Play, done, "primary"), button(t.close, X, done, "round"));
  if (!report.open) report.showModal();
  heading.focus();
}

function panel(title: string, ...content: HTMLElement[]) {
  const heading = node("h2", title);
  heading.id = "heading";
  heading.tabIndex = -1;
  dialog.replaceChildren(heading, ...content, button(t.close, X, close, "round"));
  dialog.classList.toggle("inspection", !!dialog.querySelector(".portrait"));
  if (!dialog.open) dialog.showModal();
  const first = dialog.querySelector<HTMLElement>("input, button:enabled, summary");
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

// Zapis w tle nie zamyka okien, nie odtwarza dźwięku i nie cofa zmian z kolejnej sekundy.
function checkpoint() {
  if (!world || activeSlot === null || busy()) return;
  const data = { slot: activeSlot, progress: world.snapshot() };
  const write = async () => { await invoke("save_progress", data); };
  saving = (saving ? saving.then(write) : write()).catch(fail);
}

async function commit(command: string, data?: Record<string, unknown>, after?: () => void, result?: Report) {
  if (busy()) return;
  document.body.ariaBusy = "true";
  try {
    if (saving) await saving;
    const next = await invoke<Profile>(command, data);
    if (command === "configure" && world) next.progress = profile.progress;
    profile = next;
    document.body.ariaBusy = "false";
    setMix(profile.settings.audio);
    document.body.classList.toggle("reduced", profile.settings.reduced);
    after?.();
    close();
    if (command === "configure" || (command === "save_progress" && !after)) play("confirm");
    render(result);
    if (result) welcome(result);
  } catch (error) {
    document.body.ariaBusy = "false";
    fail(error);
  } finally {
    world?.setAway(away);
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
    void commit("found", { slot, previous, name: input.value, updated: gameTime() }, () => {
      activeSlot = slot;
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
        const enter = () => {
          activeSlot = slot;
          play("load");
        };
        const progress = structuredClone(profile.progress[slot]);
        const result = resume(progress, gameTime());
        void commit("save_progress", { slot, progress }, enter, result);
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
  if (!world) return;
  world.tick();
  void commit("save_progress", { slot: activeSlot, progress: world.snapshot() }, () => {
    scenic = false;
    activeSlot = null;
    world?.dispose();
    world = undefined;
  });
}

function quit() {
  void invoke("quit").catch(fail);
}

function render(result?: Report) {
  setTheme(currentTheme());
  const full = profile.settings.fullscreen;
  if (activeSlot !== null) {
    const slot = activeSlot;
    const name = profile.villages[slot];
    if (!name) return;
    if (!world) {
      world = createWorld(name, panel, close,
        progress => void commit("save_progress", { slot, progress }), checkpoint, welcome, result);
      main.replaceChildren(world.root);
    }
    world.update(profile.progress[slot], scenic, [
      button(t.options, Settings, options, "round"),
      button(full ? t.window : t.full, full ? Minimize : Maximize, toggleScreen, "round"),
      button(scenic ? t.show : t.view, scenic ? Eye : EyeOff, toggleScenery, "round"),
      button(t.menu, DoorOpen, back, "round"),
    ]);
    return;
  }
  const tools = node("aside");
  if (!scenic) tools.append(
    button(t.credits, Info, credits, "round"),
    button(full ? t.window : t.full, full ? Minimize : Maximize, toggleScreen, "round"),
  );
  tools.append(button(scenic ? t.show : t.view, scenic ? Eye : EyeOff, toggleScenery, "round"));
  main.replaceChildren(tools);
  if (scenic) return;

  const section = node("section");
  const title = node("h1");
  const nav = node("nav");
  const [first, second] = APP_NAME.split(" ");
  title.append(node("i"), node("strong", first), node("small", second));
  nav.append(button(t.start, Flag, () => slots(true), "primary"));
  if (profile.villages.some(Boolean)) nav.append(button(t.load, BookOpen, () => slots(false)));
  nav.append(button(t.options, Settings, options), button(t.quit, DoorOpen, () => {
    play("warning");
    panel(t.exitQuestion, button(t.quit, DoorOpen, quit, "primary"), button(t.cancel, ArrowLeft, close));
  }));
  main.append(node("footer", `v${version}`));
  section.append(title, nav);
  main.append(section);
}

dialog.oncancel = event => { event.preventDefault(); close(); };
report.oncancel = event => { event.preventDefault(); dismiss(report); };
function presence(absent: boolean) {
  away = absent;
  if (!busy()) world?.setAway(away);
}
window.addEventListener("blur", () => presence(true));
window.addEventListener("focus", () => presence(document.hidden));
document.addEventListener("visibilitychange", () => presence(document.hidden));
window.addEventListener("pagehide", () => presence(true));
window.addEventListener("pageshow", () => presence(document.hidden));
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
  if (event.repeat || dialog.open || report.open || busy() || !profile) return;
  if (event.key === keys.fullscreen) toggleScreen();
  if (event.key === keys.back) {
    event.preventDefault();
    if (scenic) toggleScenery();
    else if (activeSlot !== null) back();
    else options();
  }
};
void commit("profile");
