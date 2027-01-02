/**
 * Gera todos os PDFs com dados fictícios, nos casos de tests/pdfs/casos.ts, e confere o que dá para medir:
 * folha vazia ou quase vazia, título de seção sozinho no pé, texto fora da folha, "Página X de Y" em todas,
 * total separado da última linha.
 *
 *   node tests/pdfs/gerar.mjs --saida <pasta> [--so orcamento,medicao] [--imagens]
 *   node tests/pdfs/gerar.mjs --saida <pasta> --itens 1-45   (um documento por quantidade de itens)
 *   node tests/pdfs/gerar.mjs --saida <pasta> --so orcamento-sorteado --sorteio 1-60   (orçamentos sorteados)
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const arg = (n) => { const i = process.argv.indexOf(`--${n}`); return i < 0 ? null : process.argv[i + 1]; };
const SAIDA = path.resolve(arg("saida") ?? path.join(RAIZ, "test-results/pdfs")), SO = arg("so") ?? "", IMAGENS = process.argv.includes("--imagens");
fs.mkdirSync(SAIDA, { recursive: true });
const npx = (a, env = {}) => execFileSync("npx", a, { cwd: RAIZ, stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, ...env } }).toString();

// As saídas da rodada anterior dos mesmos documentos saem antes (uma folha a menos deixava a imagem velha na pasta)
for (const f of fs.readdirSync(SAIDA)) if (/^[a-z0-9-]+__.+\.(html|pdf|png)$/.test(f) && (!SO || SO.split(",").includes(f.split("__")[0]))) fs.rmSync(path.join(SAIDA, f));

try { npx(["vitest", "run", "--config", "tests/pdfs/vitest.config.ts"], { PDFS_SAIDA: SAIDA, PDFS_SO: SO, PDFS_ITENS: arg("itens") ?? "", PDFS_SORTEIO: arg("sorteio") ?? "" }); }
catch (e) { console.log(String(e.stdout).slice(-6000)); process.exit(1); }

const daVez = (ext) => fs.readdirSync(SAIDA).filter((f) => f.endsWith(ext) && (!SO || SO.split(",").includes(f.split("__")[0]))).sort();
const htmls = daVez(".html");
if (htmls.length) {
  const css = path.join(SAIDA, "estilo.css");
  npx(["tailwindcss", "-i", "app/globals.css", "-o", css]);
  const fonte = (f) => `data:font/woff2;base64,${fs.readFileSync(path.join(RAIZ, "app/fonts", f)).toString("base64")}`;
  const rubrica = fs.readFileSync(path.join(RAIZ, "lib/pdf/fontes/allura-latim.ttf")).toString("base64");
  const folha = fs.readFileSync(path.join(RAIZ, "components/orcamento/folha-orcamento.css"), "utf8").replace(/url\("[^"]+\/([\w-]+\.woff2)"\)/g, (_, f) => `url(${fonte(f)})`);
  const estilo = `${fs.readFileSync(css, "utf8")}
${folha}
@font-face{font-family:Inter;src:url(${fonte("inter-latim.woff2")});font-weight:100 900} @font-face{font-family:Archivo;src:url(${fonte("archivo-latim.woff2")});font-weight:600 700}
@font-face{font-family:Allura;src:url(data:font/ttf;base64,${rubrica})} .fonte-local-allura-latim{font-family:Allura}
:root{--font-inter:Inter;--font-archivo:Archivo}`;
  // A mesma medida da página (lib/documentos/folhas-impressao.ts), que ajusta a última folha antes de imprimir
  const ajuste = createRequire(import.meta.url)("esbuild").buildSync({ stdin: { contents: 'export { ajustarFolhas } from "@/lib/documentos/folhas-impressao";', resolveDir: RAIZ, loader: "ts" }, bundle: true, write: false, format: "iife", globalName: "folhas", tsconfig: path.join(RAIZ, "tsconfig.json") }).outputFiles[0].text;
  const { chromium } = createRequire(import.meta.url)("playwright");
  const b = await chromium.launch();
  const fila = [...htmls];
  await Promise.all(Array.from({ length: 3 }, async () => {
    const p = await b.newPage();
    for (let f; (f = fila.shift());) {
      await p.setContent(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><style>${estilo}</style></head><body class="font-sans antialiased bg-surface-page text-ink">${fs.readFileSync(path.join(SAIDA, f), "utf8")}</body></html>`);
      await p.evaluate(async () => { for (const i of document.images) i.loading = "eager"; await document.fonts.ready; });
      if (!process.argv.includes("--sem-ajuste")) await p.evaluate(`(async () => { ${ajuste}; await folhas.ajustarFolhas(); })()`);
      await p.pdf({ path: path.join(SAIDA, f.replace(/html$/, "pdf")), preferCSSPageSize: true, printBackground: true });
    }
  }));
  // --telas: a mesma página na tela, em 1440 e 390, com o aviso de rolagem lateral
  if (process.argv.includes("--telas")) for (const l of [1440, 390]) {
    const p = await b.newPage({ viewport: { width: l, height: 900 }, deviceScaleFactor: l === 390 ? 2 : 1 });
    for (const f of htmls) {
      await p.setContent(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><style>${estilo}</style></head><body class="font-sans antialiased bg-surface-page text-ink">${fs.readFileSync(path.join(SAIDA, f), "utf8")}</body></html>`);
      const sobra = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      if (sobra > 0) console.log(`${f} em ${l}: ${sobra}px de rolagem lateral`);
      await p.screenshot({ path: path.join(SAIDA, f.replace(".html", `--tela-${l}.png`)), fullPage: true });
    }
  }
  await b.close();
}

/** As linhas de cada folha: [topo, altura, texto], do pdftotext */
const folhas = (pdf) => execFileSync("pdftotext", ["-bbox-layout", pdf, "-"], { maxBuffer: 1 << 28 }).toString().split(/<page /).slice(1).map((t) => {
  const [w, h] = [Number(/width="([\d.]+)"/.exec(t)[1]), Number(/height="([\d.]+)"/.exec(t)[1])];
  const linhas = [...t.matchAll(/<line xMin="([-\d.]+)" yMin="([-\d.]+)" xMax="([-\d.]+)" yMax="([-\d.]+)">([\s\S]*?)<\/line>/g)]
    .map((m) => ({ x0: +m[1], y0: +m[2], x1: +m[3], y1: +m[4], texto: [...m[5].matchAll(/>([^<]+)<\/word>/g)].map((x) => x[1]).join(" ") }));
  return { w, h, linhas };
});
/** Os títulos de seção e o cabeçalho das tabelas: nunca a última coisa da folha */
const TITULO = /^(Item Descrição.*|Registro fotográfico|Serviços|Produtos|Despesas|Itens|Itens para cotação|Condições.*|Não incluso|Dados para pagamento|Observaç.*|Serviços incluídos|Equipamentos cobertos.*|Termo de referência|Prazo de atendimento|Aprovação|Cliente|Contratante|Fornecedor|CAPÍTULO \d+|Composição do BDI|Recebimentos|Objeto|Órgão|# Descrição.*|Descrição.*)$/;
const TOTAL = /^(Subtotal |Total geral|Valor total|Valor bruto|Valor líquido|Valor a pagar|Valor global|Total recebido|Total do período|Totais do período|Resultado do período|Total$)/, LINHA = /^\d+$|^\d+ \S|^(# |Item )?descrição|^Lote \d+ · |^Medição \d+$|^Sala \d+|^\d{2}\/\d{2}\/\d{4}$/i;
let achados = 0;
for (const f of daVez(".pdf")) {
  const pgs = folhas(path.join(SAIDA, f)), avisos = [];
  // As fotos do orçamento têm folha própria: a regra da última folha é da folha da assinatura, antes delas
  const fotos = pgs.findIndex((p) => p.linhas.some((l) => l.texto === "Registro fotográfico")), sorteado = f.startsWith("orcamento-sorteado");
  pgs.forEach((p, i) => {
    const corpo = p.linhas.filter((l) => l.y0 < p.h - 50 && !/Página \d+ de \d+/.test(l.texto));
    const fim = Math.max(0, ...corpo.map((l) => l.y1));
    if (corpo.length <= 1) avisos.push(`folha ${i + 1} vazia ou só com uma linha`);
    else if (i === pgs.length - 1 && pgs.length > 1 && fotos < 0 && fim < p.h * 0.16) avisos.push(`folha ${i + 1} quase vazia (${corpo.length} linhas)`);
    // A regra do último terço: a folha final com menos de um terço da área útil (margens de 1,5 cm)
    else if (i === (fotos < 0 ? pgs.length : fotos) - 1 && i > 0 && fim - 42 < (p.h - 84) * 0.325) avisos.push(`última folha com ${Math.round(((fim - 42) / (p.h - 84)) * 100)}%`);
    else if (i < (fotos < 0 ? pgs.length : fotos) - 1 && fim < p.h * 0.45) avisos.push(`folha ${i + 1} para em ${Math.round((fim / p.h) * 100)}%`);
    const ordem = [...corpo].sort((a, b) => a.y0 - b.y0 || a.x0 - b.x0), ultima = ordem.at(-1);
    if (ultima && i < pgs.length - 1) { const mesma = ordem.filter((l) => Math.abs(l.y0 - ultima.y0) < 3); if (TITULO.test(mesma[0].texto)) avisos.push(`folha ${i + 1} termina no título "${mesma[0].texto}"`); }
    if (i > 0 && i === pgs.length - 1 && /^[^\d]+\/[A-Z]{2}, \d+ de |^Para clareza/.test(ordem[0]?.texto ?? "")) avisos.push(`folha ${i + 1} só com a assinatura`);
    // A assinatura do orçamento sai na folha das últimas condições: acima dela há mais do que o cabeçalho curto
    const aceite = ordem.findIndex((l) => /^(De acordo, |Aprovado pelo cliente$)/.test(l.texto));
    if (i > 0 && aceite >= 0 && ordem.slice(0, aceite).filter((l) => l.y0 > 60 && l.y0 < ordem[aceite].y0 - 20).length < 2) avisos.push(`folha ${i + 1} só com a assinatura`);
    const total = ordem.findIndex((l) => TOTAL.test(l.texto) && !(p.w > p.h && l.texto === "Total"));
    // Na folha deitada (relatório em tabela), a linha é a que tem um valor
    const ehLinha = (l) => (p.w > p.h ? /^-?[\d.]+,\d{2}$/.test(l.texto) && l.y0 < ordem[total].y0 - 3 : LINHA.test(l.texto) && l.x0 < 90);
    if (i > 0 && total >= 0 && !ordem.slice(0, total).some(ehLinha)) avisos.push(`folha ${i + 1} com o total separado da última linha`);
    if (!p.linhas.some((l) => new RegExp(`Página ${i + 1} de ${pgs.length}`).test(l.texto))) avisos.push(`folha ${i + 1} sem "Página ${i + 1} de ${pgs.length}"`);
    if (p.linhas.some((l) => l.x0 < 0 || l.x1 > p.w + 0.5 || l.y1 > p.h)) avisos.push(`folha ${i + 1} com texto fora`);
  });
  if (sorteado) for (const [t, r] of [["a assinatura", /^(De acordo, |Aprovado pelo cliente$)/], ["o total", /^Valor total|^Valor (mensal|d)/]]) {
    const vezes = pgs.flatMap((p) => p.linhas).filter((l) => r.test(l.texto)).length;
    if (!vezes) avisos.push(`sem ${t}`);
  }
  achados += avisos.length;
  console.log(`${f.replace(".pdf", "").padEnd(38)} ${String(pgs.length).padStart(2)} fl.  ${avisos.join("; ")}`);
}
console.log(`\n${achados} avisos`);
if (IMAGENS) for (const f of daVez(".pdf")) execFileSync("pdftoppm", ["-r", "70", "-png", path.join(SAIDA, f), path.join(SAIDA, f.replace(".pdf", ""))]);
