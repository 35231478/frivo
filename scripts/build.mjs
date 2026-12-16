#!/usr/bin/env node
/**
 * `npm run build` → `next build` com o teto de memória (heap do V8) certo para cada lugar. Ver docs/build-memoria.md.
 *
 * - Na Vercel (VERCEL definido): a máquina tem 8 GB e o next build NÃO checa tipos nem lint (next.config; o job
 *   Typecheck do CI é o portão). Teto menor: o heap não passa da RAM do container e sobra para os outros processos.
 * - No CI e local: o next build checa os tipos, e essa etapa sozinha já chega a 6,6 GB de RSS neste projeto
 *   (medição de 06/12 na master). Teto de 8 GB: o runner do GitHub tem 16 GB e o processo da compilação já terminou.
 * - Na Vercel o teto é SEMPRE o daqui, para todos os processos (o build worker herda o NODE_OPTIONS): qualquer
 *   --max-old-space-size ou --max_old_space_size herdado (o painel da Vercel tinha --max_old_space_size=8192) sai.
 *   O orçamento de memória medido em docs/build-memoria.md só vale com um valor só.
 * - Fora da Vercel, um teto já definido no NODE_OPTIONS (com hífen ou underline) vale e não é trocado.
 */
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";

export const HEAP_VERCEL_MB = 4096;
export const HEAP_COM_TIPOS_MB = 8192;

/** --max-old-space-size / --max_old_space_size, com o valor depois de "=" ou de espaço (o Node aceita as duas grafias) */
const TETO_HEAP = /--max[-_]old[-_]space[-_]size(?:=|\s+)\S+/g;

/** O NODE_OPTIONS do next build, a partir do ambiente. */
export function nodeOptionsDoBuild(env) {
  const atual = (env.NODE_OPTIONS ?? "").trim();
  if (env.VERCEL) {
    const semTeto = atual.replace(TETO_HEAP, " ").replace(/\s+/g, " ").trim();
    return `${semTeto} --max-old-space-size=${HEAP_VERCEL_MB}`.trim();
  }
  if (new RegExp(TETO_HEAP.source).test(atual)) return atual;
  return `${atual} --max-old-space-size=${HEAP_COM_TIPOS_MB}`.trim();
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const NODE_OPTIONS = nodeOptionsDoBuild(process.env);
  console.log(`[build] NODE_OPTIONS=${NODE_OPTIONS}${process.env.VERCEL ? " (Vercel: sem tipos e lint no next build)" : ""}`);
  const next = createRequire(import.meta.url).resolve("next/dist/bin/next");
  const r = spawnSync(process.execPath, [next, "build", ...process.argv.slice(2)], { stdio: "inherit", env: { ...process.env, NODE_OPTIONS } });
  process.exit(r.status ?? 1);
}
