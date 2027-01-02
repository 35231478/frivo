#!/usr/bin/env node
/**
 * `npm run build` → `next build` com o teto de memória (heap do V8) certo para cada lugar. Ver docs/build-memoria.md.
 *
 * - Na Vercel (VERCEL definido): a máquina tem 8 GB e o next build NÃO checa tipos nem lint (next.config; o job
 *   Typecheck do CI é o portão). Teto menor: o heap não passa da RAM do container e sobra para os outros processos.
 * - No CI, o job "Build de produção" segue as regras da Vercel (FRIVO_BUILD_COMO_VERCEL=1): mesmo teto, sem tipos, sem
 *   lint e sem o cache do webpack. O que estoura na Vercel estoura antes no CI, que também reprova o pico somado de
 *   todos os processos acima do limite (scripts/memoria-do-build.mjs).
 * - Local: o next build checa os tipos, e essa etapa sozinha já chega a 8,8 GB de RSS neste projeto
 *   (medição de 20/12). Teto de 12 GB: o runner do GitHub tem 16 GB e o processo da compilação já terminou.
 * - Na Vercel o teto é SEMPRE o daqui, para todos os processos (o build worker herda o NODE_OPTIONS): qualquer
 *   --max-old-space-size ou --max_old_space_size herdado (o painel da Vercel tinha --max_old_space_size=8192) sai.
 *   O orçamento de memória medido em docs/build-memoria.md só vale com um valor só.
 * - Na Vercel e no CI (ou com FRIVO_AGRUPAR_ROTAS=1), as rotas dinâmicas de app/api são agrupadas antes do next build
 *   (limite de rotas da Vercel, docs/limite-de-rotas-vercel.md). Fora da Vercel tudo volta ao lugar no fim, mesmo com erro.
 * - Fora da Vercel, um teto já definido no NODE_OPTIONS (com hífen ou underline) vale e não é trocado.
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { LIMITE_VERCEL, agrupar, contar, desfazer, deveAgrupar, entradasNaVercel } from "./agrupar-rotas.mjs";
import { acompanhar, avaliarPico, codigoCompilado, formatarAviso } from "./memoria-do-build.mjs";

export const HEAP_VERCEL_MB = 4608;
export const HEAP_COM_TIPOS_MB = 12288;

/** As regras da Vercel valem nela e no build do CI (o next.config.ts lê as mesmas duas variáveis) */
export const comoNaVercel = (env) => !!env.VERCEL || env.FRIVO_BUILD_COMO_VERCEL === "1";

/** --max-old-space-size / --max_old_space_size, com o valor depois de "=" ou de espaço (o Node aceita as duas grafias) */
const TETO_HEAP = /--max[-_]old[-_]space[-_]size(?:=|\s+)\S+/g;

/** O NODE_OPTIONS do next build, a partir do ambiente. */
export function nodeOptionsDoBuild(env) {
  const atual = (env.NODE_OPTIONS ?? "").trim();
  if (comoNaVercel(env)) {
    const semTeto = atual.replace(TETO_HEAP, " ").replace(/\s+/g, " ").trim();
    return `${semTeto} --max-old-space-size=${HEAP_VERCEL_MB}`.trim();
  }
  if (new RegExp(TETO_HEAP.source).test(atual)) return atual;
  return `${atual} --max-old-space-size=${HEAP_COM_TIPOS_MB}`.trim();
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const NODE_OPTIONS = nodeOptionsDoBuild(process.env);
  console.log(`[build] NODE_OPTIONS=${NODE_OPTIONS}${comoNaVercel(process.env) ? " (regras da Vercel: sem tipos, lint e cache do webpack)" : ""}`);
  const next = createRequire(import.meta.url).resolve("next/dist/bin/next");
  const env = { ...process.env, NODE_OPTIONS };
  const raiz = process.cwd();
  const agrupa = deveAgrupar(process.env);
  const devolve = !process.env.VERCEL;
  let status = 1;
  try {
    // Sobra de um build que morreu no meio volta ao lugar, com ou sem agrupar
    if (devolve && desfazer(raiz)) console.log("[rotas] Desfeito o agrupamento de um build interrompido.");
    if (agrupa) {
      // Ctrl+C e SIGTERM chegam também ao next build: ele termina e o finally devolve os arquivos
      for (const sinal of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(sinal, () => {});
      const { antes, depois } = contar(raiz);
      const g = agrupar(raiz);
      // Os testes importam as rotas pelo nome original: com elas agrupadas, quem checa os tipos é o npm run typecheck
      env.FRIVO_BUILD_SEM_TIPOS = "1";
      console.log(`[rotas] ${g.agrupadas} rotas dinâmicas em ${g.grupos} grupos; ${antes} → ${depois} dinâmicas, cerca de ${entradasNaVercel(depois)} das ${LIMITE_VERCEL} entradas da Vercel.`);
    }
    const filho = spawn(process.execPath, [next, "build", ...process.argv.slice(2)], { stdio: "inherit", env });
    const memoria = acompanhar(filho.pid);
    status = await new Promise((fim) => { filho.on("error", (e) => { console.error(e); fim(1); }); filho.on("close", (codigo) => fim(codigo ?? 1)); });
    const { cabe, linhas, avisos } = avaliarPico(memoria.parar(), status === 0 ? codigoCompilado(raiz) : null);
    for (const l of linhas) console.log(l);
    for (const a of avisos) console.log(formatarAviso(a, process.env));
    // Só o CI reprova: na Vercel o build já terminou e coube
    if (status === 0 && !cabe && process.env.FRIVO_BUILD_COMO_VERCEL === "1") status = 1;
  } finally {
    if (agrupa && devolve) desfazer(raiz);
  }
  process.exit(status);
}
