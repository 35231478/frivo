#!/usr/bin/env node
/**
 * Prints do rascunho (docs/os-field/rascunho/index.html) em 1366 e 390.
 *   node docs/os-field/rascunho/prints.mjs
 * Só precisa do Playwright com o Chromium. Grava em docs/os-field/prints/rascunho-*.png.
 */
import { createRequire } from "node:module";
import { execSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const SAIDA = path.join(AQUI, "..", "prints");
const PAGINA = pathToFileURL(path.join(AQUI, "index.html")).href;

async function playwright() {
  try { return await import("playwright"); } catch { /* tenta o global */ }
  return createRequire(path.join(execSync("npm root -g", { encoding: "utf8" }).trim(), "_"))("playwright");
}

const ESTADOS = [
  "geral", "editar-atividade", "formularios", "vinculos", "produtos", "servicos", "despesas", "movimentacoes",
  "anexos", "orcamentos", "comentarios", "historico", "cobranca", "compartilhar", "mais-opcoes", "relatorio-cliente",
];
// As janelas do topo são fotografadas na janela do navegador, onde aparecem
const SO_JANELA = ["compartilhar", "mais-opcoes"];

const { chromium } = await playwright();
const nav = await chromium.launch();
for (const [tam, opts] of [
  ["1366", { viewport: { width: 1366, height: 768 }, deviceScaleFactor: 2 }],
  ["390", { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }],
]) {
  const ctx = await nav.newContext({ ...opts, locale: "pt-BR" });
  const p = await ctx.newPage();
  for (const e of ESTADOS) {
    await p.goto(`${PAGINA}#${e}`);
    await p.reload();
    await p.waitForTimeout(200);
    await p.screenshot({ path: path.join(SAIDA, `rascunho-${e}-${tam}.png`), fullPage: !SO_JANELA.includes(e) });
  }
  await ctx.close();
}
await nav.close();
console.log("ok");
