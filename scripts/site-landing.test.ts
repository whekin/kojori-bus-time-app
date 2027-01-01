import { expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";

const at = (file: string) => new URL(`../site/${file}`, import.meta.url);
const read = (file: string) => readFileSync(at(file), "utf8");
const page = read("index.html");

test("the landing page has no departure board and asks TTC nothing", () => {
  for (const code of [page, read("landing.js"), read("styles.css"), read("../scripts/build-site.ts")]) {
    expect(code).not.toMatch(/\/ttc\b|transit\.ttc\.com\.ge|BOARD_TIMES|boardTimes|arrival-times|id="board"|\.board\b/);
  }
});

test("the first screen shows a picture of the app in every language, by day and in the evening", () => {
  const hero = page.slice(page.indexOf('<div class="hero">'), page.indexOf('id="features"'));
  for (const mode of ["light", "dark"]) {
    expect(hero).toContain(`/img/screens/en/exit-${mode}.webp" data-localize`);
    for (const lang of ["en", "ka", "ru"]) expect(existsSync(at(`img/screens/${lang}/exit-${mode}.webp`))).toBe(true);
  }
  // Its size is known before it loads, and it does not wait for a script.
  expect(hero).toMatch(/<img [^>]*exit-dark\.webp[^>]* width="780" height="1600"/);
  expect(hero).not.toContain('loading="lazy"');
});

test("the app in the phone starts over the picture, and only from the script", () => {
  const hero = page.slice(page.indexOf('<div class="hero">'), page.indexOf('id="features"'));
  // Without a script, and until the page has loaded, there is the picture and nothing that does not work.
  expect(page).not.toContain("<iframe");
  for (const id of ["demo-start", "demo-stop"]) expect(hero).toMatch(new RegExp(`<button [^>]*id="${id}" hidden`));
  const script = read("landing.js");
  expect(script).toContain("setAttribute('sandbox', 'allow-scripts')");
  expect(script).not.toContain("allow-same-origin");
  expect(script).toContain("event.source !== frame.contentWindow || event.origin !== 'null'");
  // The counter of the page hears nothing of what is done in the demo.
  expect(script.match(/umami/g)).toHaveLength(1);
});

test("the web app stays one tap away", () => {
  expect(page).toMatch(/<a class="btn primary" href="\/app\/"><span data-i18n="ctaOpen">/);
  expect(page).toContain('<link rel="manifest" href="/app/manifest.webmanifest">');
  expect(page).toContain("location.replace('/app/' + location.search + location.hash)");
  expect(page).toContain('id="install"');
  expect(page).toContain('href="https://github.com/whekin/gzaap/releases/latest"');
});
