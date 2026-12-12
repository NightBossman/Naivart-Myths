// Moduł tworzy wspólne elementy interfejsu i blokuje akcje w czasie zapisu.
import { createElement, type IconNode } from "lucide";

export function busy() {
  return document.body.ariaBusy === "true";
}

export function node<K extends keyof HTMLElementTagNameMap>(tag: K, text = "", className = "") {
  const element = document.createElement(tag);
  element.className = className;
  element.textContent = text;
  return element;
}

export function button(label: string, icon: IconNode | null, action: () => void, style = "") {
  const control = node("button", "", style);
  control.type = "button";
  control.setAttribute("aria-label", label);
  if (icon) control.append(createElement(icon, { "aria-hidden": "true" }));
  if (style !== "round") control.append(node("span", label));
  control.onclick = () => { if (!busy()) action(); };
  return control;
}
