// scripts/lighthouse-run.mjs
//
// Mide el rendimiento de una URL con Lighthouse (B3): N corridas en modo
// celular y N en escritorio, y se queda con la MEDIANA de cada métrica —
// una sola corrida varía mucho según la red del momento.
//
// Uso:
//   node scripts/lighthouse-run.mjs --url https://tu-sitio.netlify.app/ --runs 3 --out docs/lighthouse/base-2026-10-21.json
//
// Necesita un Chrome/Chromium: usa CHROME_PATH si está definido. Lighthouse
// se baja con npx (no es dependencia del proyecto: no se usa en producción).
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

const LIGHTHOUSE = "lighthouse@13.5.0";

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith("--")) {
      out[argv[i].slice(2)] = argv[i + 1];
      i++;
    }
  }
  return out;
}
const { url, runs = "3", out } = parseArgs(process.argv.slice(2));
if (!url || !out) {
  console.error("Uso: node scripts/lighthouse-run.mjs --url <url> [--runs 3] --out <archivo.json>");
  process.exit(1);
}

const median = (values) => {
  const v = values.filter((x) => typeof x === "number").sort((a, b) => a - b);
  return v.length ? v[Math.floor(v.length / 2)] : null;
};

function runOnce(formFactor) {
  const tmp = path.join(os.tmpdir(), `lh-${process.pid}-${Date.now()}.json`);
  const args = [
    "--yes", LIGHTHOUSE, url,
    "--output=json", `--output-path=${tmp}`, "--quiet",
    "--only-categories=performance,accessibility,best-practices,seo",
    "--chrome-flags=--headless=new --no-sandbox",
  ];
  if (formFactor === "desktop") args.push("--preset=desktop");
  execFileSync("npx", args, { stdio: "inherit", shell: process.platform === "win32" });
  const report = JSON.parse(readFileSync(tmp, "utf8"));
  rmSync(tmp, { force: true });
  return report;
}

function summarize(reports) {
  const score = (r, id) => Math.round((r.categories[id]?.score ?? 0) * 100);
  const audit = (r, id) => r.audits[id]?.numericValue;
  const summary = {
    performance: median(reports.map((r) => score(r, "performance"))),
    accessibility: median(reports.map((r) => score(r, "accessibility"))),
    bestPractices: median(reports.map((r) => score(r, "best-practices"))),
    seo: median(reports.map((r) => score(r, "seo"))),
    lcpMs: median(reports.map((r) => audit(r, "largest-contentful-paint"))),
    cls: median(reports.map((r) => audit(r, "cumulative-layout-shift"))),
    tbtMs: median(reports.map((r) => audit(r, "total-blocking-time"))),
    totalBytes: median(reports.map((r) => audit(r, "total-byte-weight"))),
  };
  // Oportunidades y fallas de la corrida mediana en performance: lo que
  // Lighthouse dice que más ahorraría (en ms o en bytes), más las auditorías
  // de las otras categorías que no pasaron.
  const mid = reports.find((r) => score(r, "performance") === summary.performance) || reports[0];
  const opportunities = Object.values(mid.audits)
    .filter((a) => a.score !== null && a.score < 0.9 && (a.details?.overallSavingsMs > 0 || a.details?.overallSavingsBytes > 0 || a.metricSavings))
    .map((a) => ({
      id: a.id,
      title: a.title,
      savingsMs: Math.round(a.details?.overallSavingsMs || a.metricSavings?.LCP || a.metricSavings?.FCP || 0),
      savingsKB: Math.round((a.details?.overallSavingsBytes || 0) / 1024),
      display: a.displayValue || "",
    }))
    .filter((o) => o.savingsMs > 0 || o.savingsKB > 0)
    .sort((a, b) => b.savingsMs - a.savingsMs || b.savingsKB - a.savingsKB);
  const failed = [];
  for (const cat of ["accessibility", "best-practices", "seo"]) {
    for (const ref of mid.categories[cat]?.auditRefs || []) {
      const a = mid.audits[ref.id];
      if (ref.weight > 0 && a && a.score !== null && a.score < 1) failed.push({ category: cat, id: a.id, title: a.title });
    }
  }
  return { summary, opportunities, failed };
}

const n = Number(runs);
const result = { url, date: new Date().toISOString(), runs: n, lighthouse: LIGHTHOUSE };
for (const formFactor of ["mobile", "desktop"]) {
  const reports = [];
  for (let i = 0; i < n; i++) {
    console.log(`\n▶ ${formFactor} ${i + 1}/${n}`);
    reports.push(runOnce(formFactor));
  }
  result[formFactor] = summarize(reports);
}
mkdirSync(path.dirname(out), { recursive: true });
writeFileSync(out, JSON.stringify(result, null, 2) + "\n");

const fmt = (s) =>
  `Perf ${s.performance} · A11y ${s.accessibility} · BP ${s.bestPractices} · SEO ${s.seo} · LCP ${(s.lcpMs / 1000).toFixed(1)}s · CLS ${s.cls?.toFixed(3)} · TBT ${Math.round(s.tbtMs)}ms · ${Math.round(s.totalBytes / 1024)} KB`;
console.log(`\nMediana mobile:  ${fmt(result.mobile.summary)}`);
console.log(`Mediana desktop: ${fmt(result.desktop.summary)}`);
console.log(`\nGuardado en ${out}`);
