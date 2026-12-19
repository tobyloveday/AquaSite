// Fills a map popup with site details using DOM APIs (no HTML strings).
import { directionsUrl, w3wUrl, type SiteLocation } from "@/lib/site-location-types";

type PopupInfo = {
  title: string;
  subtitle?: string;
  site: SiteLocation;
  lines?: string[];
  link?: { href: string; text: string };
};

function add(parent: HTMLElement, tag: string, text: string, className?: string) {
  const el = document.createElement(tag);
  el.textContent = text;
  if (className) el.className = className;
  parent.appendChild(el);
  return el;
}

function anchor(parent: HTMLElement, href: string, text: string, external: boolean) {
  const a = add(parent, "a", text, "font-medium text-aqua underline") as HTMLAnchorElement;
  a.href = href;
  if (external) {
    a.target = "_blank";
    a.rel = "noreferrer";
  }
  return a;
}

export function fillSitePopup(el: HTMLElement, info: PopupInfo) {
  el.className = "flex flex-col gap-1 text-sm";
  add(el, "strong", info.title, "text-aqua");
  if (info.subtitle) add(el, "span", info.subtitle, "text-slate-600");
  if (info.site.grid_ref) add(el, "span", `Grid ref: ${info.site.grid_ref}`);
  if (info.site.w3w) anchor(el, w3wUrl(info.site.w3w), `///${info.site.w3w}`, true);
  for (const line of info.lines ?? []) add(el, "span", line, "text-slate-600");
  const links = document.createElement("div");
  links.className = "mt-1 flex gap-3";
  el.appendChild(links);
  if (info.link) anchor(links, info.link.href, info.link.text, false);
  anchor(links, directionsUrl(info.site), "Directions", true);
}
