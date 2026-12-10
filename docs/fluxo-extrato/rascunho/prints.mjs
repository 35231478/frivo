#!/usr/bin/env node
/**
 * Prints do rascunho (docs/fluxo-extrato/rascunho/index.html) em 1366 e 390.
 *   node docs/fluxo-extrato/rascunho/prints.mjs
 * Só precisa do Playwright com o Chromium. Grava em docs/fluxo-extrato/prints/rascunho-*.png.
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

const ESTADOS = ["fluxo-diario", "fluxo-conta", "fluxo-mensal", "extrato", "extrato-nova", "extrato-mais-filtros", "extrato-lote", "extrato-linha", "transferencia", "competencia", "contas", "conta-nova", "conta-nova-dados", "conta", "conta-movimentacoes"];
// Menus e gavetas abertos: só a janela, onde aparecem. O resto: página inteira
const NA_JANELA = ["fluxo-conta", "extrato-nova", "extrato-mais-filtros", "extrato-lote", "extrato-linha", "transferencia", "conta-nova", "conta-nova-dados"];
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
    // No celular a linha da tabela vira cartão: o menu da linha abre no cartão (o mesmo menu)
    if (tam === "390" && e === "extrato-linha") continue;
    const alvo = await p.$(".menu.aberto, .seletor.aberto");
    if (alvo) await alvo.scrollIntoViewIfNeeded();
    await p.screenshot({ path: path.join(SAIDA, `rascunho-${e}-${tam}.png`), fullPage: !NA_JANELA.includes(e) });
  }
  await ctx.close();
}
await nav.close();
console.log("ok");
