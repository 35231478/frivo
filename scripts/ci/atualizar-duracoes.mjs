#!/usr/bin/env node
/**
 * Atualiza tests/duracoes-testes.json (o peso de cada arquivo na divisão dos shards: scripts/ci/dividir-testes.mjs) a
 * partir dos logs dos shards de uma ou mais rodadas do CI. Usa o `gh` já autenticado; não roda no CI.
 *
 *   node scripts/ci/atualizar-duracoes.mjs 20412345678 20412399999
 *
 * As máquinas do GitHub variam muito: o mesmo shard levou 18 min numa rodada e 13 na outra. Por isso cada job tem a
 * velocidade dele descontada (semAMaquina), e fica a mediana das rodadas dadas. Dê duas ou três rodadas, de preferência
 * com divisões diferentes. Arquivo que não rodou nelas fica com o valor que já estava; arquivo apagado sai da lista.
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

const mediana = (v) => { const o = [...v].sort((x, y) => x - y), m = o.length >> 1; return o.length % 2 ? o[m] : (o[m - 1] + o[m]) / 2; };

/**
 * O tempo de cada arquivo sem a velocidade da máquina. `jobs`: uma lista de { arquivo: ms }, uma por shard de cada rodada.
 * Alterna duas contas até assentar: o tempo do arquivo é a mediana das medidas dele divididas pelo fator de cada job; o fator
 * do job é a mediana de medida/tempo dos arquivos dele, com o arquivo demorado pesando mais. Média dos fatores: 1.
 */
export function semAMaquina(jobs, voltas = 60) {
  const medidas = new Map(); // arquivo → [[job, ms]]
  jobs.forEach((d, j) => { for (const [a, ms] of Object.entries(d)) medidas.set(a, [...(medidas.get(a) ?? []), [j, ms]]); });
  let fator = jobs.map(() => 1);
  let tempo = new Map();
  for (let v = 0; v < voltas; v++) {
    tempo = new Map([...medidas].map(([a, l]) => [a, mediana(l.map(([j, ms]) => ms / fator[j]))]));
    const novo = jobs.map((d) => {
      // Abaixo de 1 s o tempo é quase só ruído
      const q = Object.entries(d).filter(([a, ms]) => ms >= 1000 && tempo.get(a) >= 1000).map(([a, ms]) => [ms / tempo.get(a), ms]).sort((x, y) => x[0] - y[0]);
      const meio = q.reduce((s, [, ms]) => s + ms, 0) / 2;
      let ate = 0;
      for (const [f, ms] of q) if ((ate += ms) >= meio) return f;
      return 1;
    });
    const media = Math.exp(novo.reduce((s, f) => s + Math.log(f), 0) / novo.length);
    fator = novo.map((f) => f / media);
  }
  return { tempo: Object.fromEntries(tempo), fator };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const rodadas = process.argv.slice(2);
  if (!rodadas.length) { console.error("uso: atualizar-duracoes.mjs <id da rodada> [...]"); process.exit(2); }
  const atual = fs.existsSync(ARQ) ? JSON.parse(fs.readFileSync(ARQ, "utf8")) : {};
  const shards = [];
  for (const id of rodadas) {
    const jobs = JSON.parse(execFileSync("gh", ["api", `repos/${REPO}/actions/runs/${id}/jobs?per_page=100`], { encoding: "utf8" })).jobs;
    for (const j of jobs.filter((x) => x.name.startsWith("Testes"))) {
      const log = execFileSync("gh", ["api", `repos/${REPO}/actions/jobs/${j.id}/logs`], { encoding: "utf8", maxBuffer: 256 * 1024 * 1024 });
      shards.push(duracoesDoLog(log));
    }
  }
  const { tempo, fator } = semAMaquina(shards);
  console.log(`velocidade das máquinas (1 = média; maior = mais lenta): ${fator.map((f) => f.toFixed(2)).join(" ")}`);
  const novo = Object.fromEntries(Object.entries({ ...atual, ...tempo }).filter(([a]) => fs.existsSync(path.join(RAIZ, a))).sort()
    .map(([a, ms]) => [a, Math.round(ms / 100) * 100]));
  fs.writeFileSync(ARQ, JSON.stringify(novo, null, 0).replace(/^\{/, "{\n  ").replace(/,"/g, ',\n  "').replace(/\}$/, "\n}") + "\n");
  console.log(`${Object.keys(novo).length} arquivos em ${path.relative(RAIZ, ARQ)}`);
}
