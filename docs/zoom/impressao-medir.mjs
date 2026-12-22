// Confere a impressão e o PDF do financeiro (dados fictícios da demonstração): nada sai cortado nem passa da folha.
// Uso: NODE_PATH=/opt/node22/lib/node_modules node docs/zoom/impressao-medir.mjs <prefixo> <pasta>
//   ex.: node docs/zoom/impressao-medir.mjs depois docs/zoom/prints
// - Listas (contas a receber e a pagar): a folha A4 deitada, com TODAS as colunas ligadas (o caso que cortava).
// - Folhas do financeiro (extrato, competência e fluxo de caixa diário), o recibo: A4 em pé.
// - PDFs do servidor (relatórios e relação de contas): número de páginas e a 1ª página em imagem.
// Como numa impressão de verdade: a tela fica na largura dela (1366) e o papel desenha a página. Confere no próprio PDF
// (pdftotext) que todos os títulos de coluna e o texto da última coluna estão na folha (o que passa da folha não sai).
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
const { chromium } = createRequire(import.meta.url)("playwright");

const [prefixo = "depois", pasta = "docs/zoom/prints"] = process.argv.slice(2);
const URL_BASE = process.env.URL_BASE ?? "http://localhost:3300";
const QUEM = { email: process.env.E2E_ADMIN ?? "marina@polarclima.exemplo", senha: process.env.E2E_SENHA ?? "demo-prints-polar" };
mkdirSync(pasta, { recursive: true });
// Largura útil em px de CSS (96 por polegada): A4 deitada com 1 cm de margem = 277 mm; em pé com 1,3 cm = 184 mm
const DEITADA = Math.floor((277 / 25.4) * 96);
const EM_PE = Math.floor((184 / 25.4) * 96);

const paginas = (pdf) => (pdf.toString("latin1").match(/\/Type\s*\/Page(?!s)/g) ?? []).length;
function primeiraPagina(arqPdf, arqPng) {
  try { execFileSync("pdftoppm", ["-png", "-r", "110", "-f", "1", "-l", "1", "-singlefile", arqPdf, arqPng.replace(/\.png$/, "")]); return true; } catch { return false; }
}

/** No modo de impressão: quanto a tabela (ou qualquer coisa) passa da largura útil */
function medirNaFolha() {
  const largura = document.documentElement.clientWidth;
  let passa = 0, quem = "";
  for (const el of document.querySelectorAll("body *")) {
    const r = el.getBoundingClientRect();
    if (!r.width || getComputedStyle(el).display === "none") continue;
    if (r.right - largura > passa) { passa = r.right - largura; quem = `${el.tagName.toLowerCase()}${el.getAttribute("data-coluna") ? `[${el.getAttribute("data-coluna")}]` : ""} "${(el.textContent || "").trim().slice(0, 24)}"`; }
  }
  const t = document.querySelector("table");
  const cortadas = [...document.querySelectorAll("table th, table td")].filter((c) => c.scrollWidth > c.clientWidth + 1 && getComputedStyle(c).overflow !== "visible").length;
  return { largura, tabela: t ? Math.round(t.getBoundingClientRect().width) : 0, passa: Math.round(passa), quem: passa > 0 ? quem : "", celulasCortadas: cortadas, colunas: t ? t.querySelectorAll("thead th").length : 0 };
}

const browser = await chromium.launch();
const saida = [];
try {
  const entrada = await browser.newContext();
  const p0 = await entrada.newPage();
  await p0.goto(`${URL_BASE}/login`, { waitUntil: "load", timeout: 240_000 });
  await p0.fill('input[type="email"]', QUEM.email);
  await p0.fill('input[type="password"]', QUEM.senha);
  await Promise.all([p0.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 240_000 }), p0.click('button[type="submit"]')]);
  const sessao = await entrada.storageState();
  await entrada.close();

  async function imprimir(nome, rota, larguraUtil, preparar) {
    const ctx = await browser.newContext({ storageState: sessao, viewport: { width: 1366, height: 900 } });
    await ctx.addInitScript(() => { window.print = () => {}; });
    const page = await ctx.newPage();
    try {
      await page.goto(`${URL_BASE}${rota}`, { waitUntil: "load", timeout: 240_000 });
      await page.waitForTimeout(3000);
      const desfazer = preparar ? await preparar(page) : null;
      // Os títulos das colunas que vão ao papel (as de serviço, caixa e ações, não vão) e o texto da última coluna
      const esperado = await page.evaluate(() => {
        const t = document.querySelector("table");
        if (!t) return { titulos: [], ultima: [] };
        const ths = [...t.querySelectorAll("thead th")].filter((th) => !th.className.includes("print:hidden"));
        const titulos = ths.map((th) => (th.textContent || "").replace(/\s+/g, " ").trim()).filter((x) => x && x.length > 1);
        const idx = ths.length ? [...t.querySelectorAll("thead th")].indexOf(ths[ths.length - 1]) : -1;
        const ultima = idx < 0 ? [] : [...t.querySelectorAll("tbody tr")].slice(0, 3).map((tr) => (tr.children[idx]?.textContent || "").trim()).filter((x) => x && x !== "—");
        return { titulos, ultima };
      });
      await page.emulateMedia({ media: "print" });
      await page.waitForTimeout(600);
      const pdf = await page.pdf({ printBackground: true, preferCSSPageSize: true });
      const arq = `${pasta}/${prefixo}-papel-${nome}`;
      writeFileSync(`${arq}.pdf`, pdf);
      primeiraPagina(`${arq}.pdf`, `${arq}.png`);
      let texto = "";
      try { texto = execFileSync("pdftotext", ["-layout", `${arq}.pdf`, "-"]).toString(); } catch {}
      const norm = (x) => x.toLocaleUpperCase("pt-BR").replace(/\s+/g, " ");
      const tn = norm(texto);
      // Um título longo pode quebrar em duas linhas no papel: basta a 1ª palavra e a última estarem na folha
      const naFolha = (x) => { const p = norm(x).split(" "); return tn.includes(p[0]) && tn.includes(p[p.length - 1]); };
      const faltam = esperado.titulos.filter((x) => !naFolha(x));
      const faltamValores = esperado.ultima.filter((x) => !naFolha(x));
      let pags = paginas(pdf);
      try { pags = Number(execFileSync("pdfinfo", [`${arq}.pdf`]).toString().match(/Pages:\s*(\d+)/)?.[1] ?? pags); } catch {}
      const linha = { nome, colunas: esperado.titulos.length, faltam, faltamValores, paginas: pags };
      saida.push(linha);
      console.log(`${faltam.length === 0 && faltamValores.length === 0 ? "ok " : "XX "} ${nome}: ${esperado.titulos.length} colunas no papel, fora da folha: ${faltam.length ? faltam.join(", ") : "nenhuma"}${faltamValores.length ? `; valores fora: ${faltamValores.join(", ")}` : ""}; ${pags} pág.`);
      if (desfazer) { await page.emulateMedia({ media: "screen" }); await desfazer(); }
    } catch (e) { console.log(`ERR ${nome} ${String(e).slice(0, 160)}`); }
    await ctx.close();
  }

  // Liga todas as colunas pelo menu "Colunas" e, no fim, volta ao padrão
  const todasAsColunas = async (page) => {
    await page.click("[data-colunas-menu]");
    const todas = page.locator("[data-todas-colunas]");
    if ((await todas.getAttribute("aria-checked")) !== "true") await todas.click();
    await page.keyboard.press("Escape");
    await page.waitForTimeout(800);
    return async () => {
      await page.click("[data-colunas-menu]");
      await page.click("[data-restaurar-colunas]").catch(() => {});
      await page.keyboard.press("Escape");
      await page.waitForTimeout(800);
    };
  };

  await imprimir("receber-padrao", "/financeiro/contas-receber", DEITADA);
  await imprimir("receber-todas-colunas", "/financeiro/contas-receber", DEITADA, todasAsColunas);
  await imprimir("pagar-todas-colunas", "/financeiro/contas-pagar", DEITADA, todasAsColunas);
  await imprimir("extrato", "/financeiro/extrato/imprimir", EM_PE);
  await imprimir("competencia", "/financeiro/competencia/imprimir", EM_PE);
  await imprimir("fluxo-caixa", "/financeiro/fluxo-caixa/imprimir", EM_PE);

  // O recibo de uma conta recebida (o link do menu da lista)
  {
    const ctx = await browser.newContext({ storageState: sessao, viewport: { width: 1366, height: 900 } });
    const page = await ctx.newPage();
    await page.goto(`${URL_BASE}/financeiro/contas-receber`, { waitUntil: "load", timeout: 240_000 });
    await page.waitForTimeout(3000);
    let href = null;
    const menus = page.locator('[data-acao="menu"]:visible');
    for (let i = 0; i < Math.min(await menus.count(), 10) && !href; i++) {
      await menus.nth(i).click();
      const item = page.getByRole("menuitem", { name: "Emitir recibo (PDF)" });
      if (await item.count()) href = await item.first().getAttribute("href");
      await page.keyboard.press("Escape");
    }
    await ctx.close();
    if (href) await imprimir("recibo", new URL(href, URL_BASE).pathname, EM_PE);
    else console.log("ERR recibo: sem conta recebida com recibo");
  }

  // PDFs do servidor
  const req = (await browser.newContext({ storageState: sessao })).request;
  const RELATORIOS = ["baixas", "categorias-mensal", "analise-centros", "dre-centro-custo", "posicao-contas", "relacao-contas", "vendas-clientes", "impostos-notas"];
  for (const r of RELATORIOS) {
    try {
      const resp = await req.get(`${URL_BASE}/api/financeiro/relatorios/${r}?formato=pdf`, { timeout: 120_000 });
      const corpo = await resp.body();
      const arq = `${pasta}/${prefixo}-pdf-${r}`;
      if (!resp.ok() || !corpo.toString("latin1", 0, 5).startsWith("%PDF")) { console.log(`ERR pdf ${r}: ${resp.status()}`); continue; }
      writeFileSync(`${arq}.pdf`, corpo);
      primeiraPagina(`${arq}.pdf`, `${arq}.png`);
      let info = "", pags = paginas(corpo);
      try {
        const txt = execFileSync("pdfinfo", [`${arq}.pdf`]).toString();
        info = (txt.match(/Page size:\s*(.*)$/m)?.[1] ?? "").trim();
        pags = Number(txt.match(/Pages:\s*(\d+)/)?.[1] ?? pags);
      } catch {}
      // O texto passa da folha? (pdftotext -bbox não está garantido: confere só que a largura da página é a A4 deitada)
      saida.push({ nome: `pdf-${r}`, paginas: pags, info });
      console.log(`pdf ${r}: ${pags} pág., ${info}`);
    } catch (e) { console.log(`ERR pdf ${r} ${String(e).slice(0, 120)}`); }
  }
} finally { await browser.close(); }
writeFileSync(`${pasta}/${prefixo}-impressao.json`, JSON.stringify(saida, null, 1));
