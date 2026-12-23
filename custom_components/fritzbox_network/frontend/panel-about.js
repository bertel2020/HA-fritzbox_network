/* Manage › About: the versions, where the help is and how to support the project. Nothing is loaded from outside, the links only lead there. */

import { escapeHtml } from "./shared.js";
import { ic } from "./icons.js";

const REPO = "https://github.com/bertel2020/HA-fritzbox_network";
const ICON_URL = new URL("./brand/icon.png", import.meta.url).href;

const link = (href, icon, label, cls = "") =>
  `<a${cls ? ` class="${cls}"` : ""} href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">${ic(icon)}<span>${escapeHtml(label)}</span></a>`;

/** The page: facts is { version, model, firmware }, a part that is unknown is left out. */
export function renderAbout({ version, model, firmware } = {}, { t }) {
  const a = t.about;
  const line = [version ? `Version ${version}` : "", model, firmware ? `FRITZ!OS ${firmware}` : "", a.license].filter(Boolean).join(" · ");
  return `<div class="phead"><h1 class="sr" id="dtitle" tabindex="-1">${escapeHtml(t.tabs.about)}</h1></div>
    <section class="card pad abouthead"><img src="${ICON_URL}" alt="" width="56" height="56"><div><h2>FRITZ!Box Cockpit</h2><p>${escapeHtml(line)}</p>
      <a class="source" href="${REPO}" target="_blank" rel="noopener noreferrer">${escapeHtml(a.source)}</a></div></section>
    <div class="aboutcols">
    <section class="card pad aboutlinks"><h2>${escapeHtml(a.help)}</h2>
      ${link(`${REPO}/blob/main/${a.guideFile}`, "book", a.guide)}
      ${link(`${REPO}/blob/main/${a.newsFile}`, "list", a.news)}
      ${link(`${REPO}/issues/new/choose`, "bug", a.report)}
      <button type="button" data-act="diag" data-k="diag">${ic("download")}<span>${escapeHtml(a.diag)}</span></button>
      <p>${escapeHtml(a.diagHint)}</p></section>
    <section class="card pad aboutgive"><h2>${escapeHtml(a.support)}</h2><p>${escapeHtml(a.hobby)}</p><div class="gives">
      ${link(REPO, "staroutline", a.star, "btn")}
      ${link("https://buymeacoffee.com/bertel2020", "coffee", "Buy Me a Coffee", "btn")}
      ${link("https://ko-fi.com/bertel2020", "heart", "Ko-fi", "btn")}
      ${link("https://paypal.me/RobertoMartins", "card", "PayPal", "btn")}</div></section></div>
    <p class="aboutfine">${escapeHtml(a.fine)}</p>`;
}
