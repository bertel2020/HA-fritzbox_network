/* Manage › About: the versions, where the help is and how to support the project. Nothing is loaded from outside, the links only lead there. */

import { escapeHtml } from "./shared.js";
import { ic } from "./icons.js";

const REPO = "https://github.com/bertel2020/HA-fritzbox_network";
const ICON_URL = new URL("./brand/icon.png", import.meta.url).href;

const link = (href, label) =>
  `<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer"><span>${escapeHtml(label)}</span>${ic("external")}</a>`;

/** The page: facts is { version, model, firmware }, a part that is unknown is left out. */
export function renderAbout({ version, model, firmware } = {}, { t }) {
  const a = t.about;
  const line = [version ? `Version ${version}` : "", model, firmware ? `FRITZ!OS ${firmware}` : ""].filter(Boolean).join(" · ");
  return `<div class="phead"><h1 class="sr">${escapeHtml(t.tabs.about)}</h1></div>
    <section class="card pad abouthead"><img src="${ICON_URL}" alt="" width="56" height="56"><div><h2>FRITZ!Box Cockpit</h2>${line ? `<p>${escapeHtml(line)}</p>` : ""}</div></section>
    <div class="aboutcols">
    <section class="card pad aboutlinks"><h2>${escapeHtml(a.help)}</h2>
      ${link(`${REPO}/blob/main/${a.guideFile}`, a.guide)}
      ${link(`${REPO}/blob/main/${a.newsFile}`, a.news)}
      ${link(`${REPO}/issues/new/choose`, a.report)}</section>
    <section class="card pad aboutlinks"><h2>${escapeHtml(a.support)}</h2><p>${escapeHtml(a.hobby)}</p>
      ${link(REPO, a.star)}
      ${link("https://buymeacoffee.com/bertel2020", "Buy Me a Coffee")}
      ${link("https://ko-fi.com/bertel2020", "Ko-fi")}
      ${link("https://paypal.me/RobertoMartins", "PayPal")}</section></div>
    <p class="aboutfine">${escapeHtml(a.fine)}</p>`;
}
