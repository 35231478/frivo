#!/usr/bin/env node
/**
 * Prints do rascunho (docs/contas-pagar/rascunho/index.html) em 1366 e 390.
 *   node docs/contas-pagar/rascunho/prints.mjs
 * Só precisa do Playwright com o Chromium. Grava em docs/contas-pagar/prints/rascunho-*.png.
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

// Menus abertos: só a janela, onde aparecem. O resto: página inteira
const ESTADOS = ["lista", "mais-filtros", "lote", "importar", "a-vista", "parcelado", "repetir"];
const NA_JANELA = ["mais-filtros", "lote", "importar"];
const { chromium } = await playwright();
const nav = await chromium.launch();
for (const [tam, opts] of [
  ["1366", { viewport: { width: 1366, height: 768 }, deviceScaleFactor: 2 }],
  ["390", { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }],
]) {
  const ctx = await nav.newContext({ ...opts, locale: "pt-BR" });
  const p = await ctx.newPage();
  for (const e of ESTADOS) {
    // No celular o Importar fica no menu ⋯; o print dele é só do computador
    if (tam === "390" && e === "importar") continue;
    await p.goto(`${PAGINA}#${e}`);
    await p.reload();
    await p.waitForTimeout(200);
    const inteira = !NA_JANELA.includes(e);
    // Na foto da página inteira o rodapé fixo cairia no meio: ele vai para o fim do fluxo
    if (inteira) await p.addStyleTag({ content: ".rodape{position:static}.pagina{padding-bottom:16px}" });
    await p.screenshot({ path: path.join(SAIDA, `rascunho-${e}-${tam}.png`), fullPage: inteira });
  }
  await ctx.close();
}
await nav.close();
console.log("ok");
