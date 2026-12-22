#!/usr/bin/env node
/**
 * Atualiza tests/duracoes-testes.json (o peso de cada arquivo na divisão dos shards: scripts/ci/dividir-testes.mjs) a
 * partir dos logs dos shards de uma ou mais rodadas do CI. Usa o `gh` já autenticado; não roda no CI.
 *
 *   node scripts/ci/atualizar-duracoes.mjs 20412345678 20412399999
 *
 * Fica a mediana das medidas (as rodadas dadas e o valor que já estava). Arquivo apagado sai da lista.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const ARQ = path.join(RAIZ, "tests/duracoes-testes.json");
const REPO = process.env.GITHUB_REPOSITORY ?? "35231478/frivo";

/** "✓ tests/unit/x.test.ts (12 tests) 3456ms" → { "tests/unit/x.test.ts": 3456 } (sem as cores do terminal) */
export function duracoesDoLog(texto) {
  const limpo = texto.replace(/\x1b\[[0-9;]*m/g, "");
  const saida = {};
  for (const m of limpo.matchAll(/[✓❯×↓] (tests\/unit\/\S+\.test\.ts) \(\d+ tests?[^)]*\)(?: (\d+)ms)?/g)) saida[m[1]] = Number(m[2] ?? 0);
  return saida;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const rodadas = process.argv.slice(2);
  if (!rodadas.length) { console.error("uso: atualizar-duracoes.mjs <id da rodada> [...]"); process.exit(2); }
  const atual = fs.existsSync(ARQ) ? JSON.parse(fs.readFileSync(ARQ, "utf8")) : {};
  const medidas = Object.fromEntries(Object.entries(atual).map(([a, ms]) => [a, [ms]]));
  for (const id of rodadas) {
    const jobs = JSON.parse(execFileSync("gh", ["api", `repos/${REPO}/actions/runs/${id}/jobs?per_page=100`], { encoding: "utf8" })).jobs;
    for (const j of jobs.filter((x) => x.name.startsWith("Testes"))) {
      const log = execFileSync("gh", ["api", `repos/${REPO}/actions/jobs/${j.id}/logs`], { encoding: "utf8", maxBuffer: 256 * 1024 * 1024 });
      for (const [a, ms] of Object.entries(duracoesDoLog(log))) (medidas[a] ??= []).push(ms);
    }
  }
  const mediana = (v) => [...v].sort((x, y) => x - y)[Math.floor(v.length / 2)];
  const novo = Object.fromEntries(Object.entries(medidas).filter(([a]) => fs.existsSync(path.join(RAIZ, a))).sort()
    .map(([a, v]) => [a, Math.round(mediana(v) / 100) * 100]));
  fs.writeFileSync(ARQ, JSON.stringify(novo, null, 0).replace(/^\{/, "{\n  ").replace(/,"/g, ',\n  "').replace(/\}$/, "\n}") + "\n");
  console.log(`${Object.keys(novo).length} arquivos em ${path.relative(RAIZ, ARQ)}`);
}
