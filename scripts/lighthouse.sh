#!/usr/bin/env bash
# `npm run lighthouse -- <url> [мітка]` (spec §5, завдання 5): Lighthouse (mobile) сторінки топ-10.
# Без залежності в проєкті: фіксована версія через npx; потрібен локальний Chrome/Chromium.
# Звіт: reports/lighthouse/<мітка>.report.{html,json} + стисле зведення в консоль.
set -euo pipefail
cd "$(dirname "$0")/.."
URL="${1:?Використання: npm run lighthouse -- <url> [мітка]}"
LABEL="${2:-lighthouse}"
mkdir -p reports/lighthouse
npx -y lighthouse@13.8.0 "$URL" --quiet \
  --chrome-flags="--headless=new --no-sandbox" \
  --only-categories=performance,accessibility,best-practices,seo \
  --output=json --output=html --output-path="reports/lighthouse/$LABEL"
node -e '
  const r = require(process.argv[1]);
  const c = r.categories, a = r.audits;
  console.log(`${r.finalDisplayedUrl} · Lighthouse ${r.lighthouseVersion} · ${r.configSettings.formFactor}`);
  console.log(Object.values(c).map((x) => `${x.title}: ${Math.round(x.score * 100)}`).join(" · "));
  for (const id of ["first-contentful-paint", "largest-contentful-paint", "cumulative-layout-shift", "total-blocking-time", "speed-index"])
    console.log(`  ${a[id].title}: ${a[id].displayValue}`);
  const failed = Object.values(a).filter((x) => x.score !== null && x.score < 0.9 && x.scoreDisplayMode !== "informative" && x.scoreDisplayMode !== "notApplicable" && x.scoreDisplayMode !== "manual");
  console.log("Не пройдено:");
  for (const x of failed) console.log(`  - [${x.id}] ${x.title}${x.displayValue ? " — " + x.displayValue : ""}`);
' "$PWD/reports/lighthouse/$LABEL.report.json"
