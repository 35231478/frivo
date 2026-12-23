// Mede, no zoom do navegador, se alguma tela do financeiro rola para o lado ou corta algo (dados fictícios da demonstração).
// O zoom do navegador é a tela com menos px de CSS e mais pixels por px: viewport = largura / zoom, escala = zoom.
// Uso: NODE_PATH=/opt/node22/lib/node_modules node docs/zoom/zoom-medir.mjs <larguras> <zooms> <menu: solto|fixo|ambos> [telas] [pasta-prints]
//   ex.: node docs/zoom/zoom-medir.mjs 1366,1920 80,90,110,125 ambos todas
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
const { chromium } = createRequire(import.meta.url)("playwright");

const [larg = "1366,1920", zs = "80,90,110,125", menu = "ambos", lista = "todas", pasta = ""] = process.argv.slice(2);
const URL_BASE = process.env.URL_BASE ?? "http://localhost:3300";
const QUEM = { email: process.env.E2E_ADMIN ?? "marina@polarclima.exemplo", senha: process.env.E2E_SENHA ?? "demo-prints-polar" };

export const TELAS = {
  "receber": "/financeiro/contas-receber",
  "pagar": "/financeiro/contas-pagar",
  "extrato": "/financeiro/extrato",
  "competencia": "/financeiro/competencia",
  "fluxo-caixa": "/financeiro/fluxo-caixa",
  "contas-financeiras": "/financeiro/contas-financeiras",
  "faturas": "/financeiro/faturas",
  "faturar": "/financeiro/faturar",
  "medicoes": "/financeiro/medicoes",
  "notas-fiscais": "/financeiro/notas-fiscais",
  "notas-recebidas": "/financeiro/notas-recebidas",
  "historico": "/financeiro/historico",
  "custo-pessoal": "/financeiro/custo-pessoal",
  "faturamento-contratos": "/financeiro/faturamento-contratos",
  "despesas-campo": "/financeiro/despesas-campo",
  "categorias": "/financeiro/categorias",
  "centros-custo": "/financeiro/centros-custo",
  "relatorios": "/financeiro/relatorios",
  "rel-dre": "/financeiro/relatorios/dre",
  "rel-dre-centro": "/financeiro/relatorios/dre-centro-custo",
  "rel-analise-centros": "/financeiro/relatorios/analise-centros",
  "rel-baixas": "/financeiro/relatorios/baixas",
  "rel-categorias-mensal": "/financeiro/relatorios/categorias-mensal",
  "rel-compras": "/financeiro/relatorios/compras-categorias",
  "rel-impostos": "/financeiro/relatorios/impostos-notas",
  "rel-inadimplentes": "/financeiro/relatorios/inadimplentes",
  "rel-margem": "/financeiro/relatorios/margem",
  "rel-posicao": "/financeiro/relatorios/posicao-contas",
  "rel-relacao": "/financeiro/relatorios/relacao-contas",
  "rel-retencoes": "/financeiro/relatorios/retencoes",
  "rel-contratos": "/financeiro/relatorios/situacao-contratos",
  "rel-orcamentos": "/financeiro/relatorios/situacao-orcamentos",
  "rel-vendas-clientes": "/financeiro/relatorios/vendas-clientes",
  "rel-vendas-vendedores": "/financeiro/relatorios/vendas-vendedores",
  "rel-visao-caixa": "/financeiro/relatorios/visao-de-caixa",
};

/** No navegador: a página rola para o lado? Algo visível passa da borda? Uma tabela rola por dentro? */
function medirNaPagina() {
  const main = document.getElementById("conteudo-scroll");
  const raiz = document.scrollingElement;
  const ladoPagina = Math.max(0, (main ? main.scrollWidth - main.clientWidth : 0), raiz.scrollWidth - raiz.clientWidth);
  const borda = (main ?? document.body).getBoundingClientRect().right;
  // Corta: um elemento visível que passa da borda direita do conteúdo, fora de uma área que rola por dentro
  const cortados = [];
  for (const el of (main ?? document.body).querySelectorAll("button, a, input, select, th, h1, h2, [data-card], label")) {
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) continue;
    if (getComputedStyle(el).visibility === "hidden") continue;
    let rolaDentro = false;
    for (let p = el.parentElement; p && p !== main; p = p.parentElement) {
      const cs = getComputedStyle(p);
      if (/(auto|scroll|hidden)/.test(cs.overflowX) && p.scrollWidth > p.clientWidth + 1) { rolaDentro = true; break; }
    }
    if (!rolaDentro && r.right > borda + 1) cortados.push(`${el.tagName.toLowerCase()} "${(el.textContent || el.getAttribute("aria-label") || "").trim().slice(0, 28)}" +${Math.round(r.right - borda)}px`);
  }
  // Tabelas (ou listas largas) que rolam para o lado por dentro
  const rolam = [];
  for (const el of (main ?? document.body).querySelectorAll("*")) {
    const cs = getComputedStyle(el);
    if (!/(auto|scroll)/.test(cs.overflowX)) continue;
    if (el.scrollWidth > el.clientWidth + 1 && el.clientWidth > 0 && el !== main) {
      const t = el.querySelector("table");
      rolam.push(`${t ? "tabela" : el.tagName.toLowerCase()}${el.getAttribute("role") === "tablist" || el.querySelector("[role=tab]") ? "(abas)" : ""} ${el.clientWidth}→${el.scrollWidth}`);
    }
  }
  // Rótulo com reticências: título de coluna, rótulo da faixa de resumo, botão, título da página e aba (o texto da
  // célula da lista pode ter reticências, como no Conta Azul: o texto inteiro fica no detalhe e na dica)
  const reticencias = [];
  for (const el of document.querySelectorAll("main :is(th, h1, h2, button, a[role=tab], [data-faixa-resumo] span)")) {
    if (el.closest("td")) continue;
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) continue;
    const cs = getComputedStyle(el);
    const corta = (cs.textOverflow === "ellipsis" && el.scrollWidth > el.clientWidth + 1)
      || (cs.webkitLineClamp !== "none" && cs.webkitLineClamp !== "" && el.scrollHeight > el.clientHeight + 1);
    // O ⋯ de dentro (o span do título no th) conta pelo span, não pelo th
    const dentro = [...el.querySelectorAll("*")].find((f) => { const c = getComputedStyle(f); return (c.textOverflow === "ellipsis" && f.scrollWidth > f.clientWidth + 1) || (c.webkitLineClamp !== "none" && c.webkitLineClamp !== "" && f.scrollHeight > f.clientHeight + 1); });
    if (corta || dentro) reticencias.push(`${el.tagName.toLowerCase()} "${(el.textContent || "").trim().slice(0, 30)}"`);
  }
  return { viewport: innerWidth, conteudo: Math.round(main?.clientWidth ?? 0), ladoPagina, cortados: cortados.slice(0, 6), rolam: rolam.slice(0, 4), reticencias: [...new Set(reticencias)].slice(0, 6) };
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
  const nomes = lista === "todas" ? Object.keys(TELAS) : lista.split(",");
  const menus = menu === "ambos" ? ["solto", "fixo"] : [menu];
  if (pasta) mkdirSync(pasta, { recursive: true });
  for (const m of menus) for (const w of larg.split(",").map(Number)) for (const z of zs.split(",").map(Number)) {
    const zoom = z / 100;
    const ctx = await browser.newContext({ storageState: sessao, viewport: { width: Math.round(w / zoom), height: Math.round((w > 1900 ? 1080 : 768) / zoom) }, deviceScaleFactor: zoom });
    // menu fixo: a escolha guardada no navegador (a chave antiga "0" = fixo aberto)
    if (m === "fixo") await ctx.addInitScript(() => { try { localStorage.setItem("frivo:sidebar-recolhido", "0"); } catch {} });
    const page = await ctx.newPage();
    for (const nome of nomes) {
      try {
        await page.goto(`${URL_BASE}${TELAS[nome]}`, { waitUntil: "load", timeout: 240_000 });
        await page.waitForTimeout(3500);
        await page.mouse.move(Math.round(w / zoom) - 5, 300); // tira o mouse de cima do menu solto
        await page.waitForTimeout(500);
        const r = await page.evaluate(medirNaPagina);
        // A página de erro não conta como "coube" (o banco local sem uma tabela nova dava falso ok)
        const erro = await page.evaluate(() => /Página indisponível|Não foi possível carregar/.test(document.querySelector("main")?.textContent ?? ""));
        if (erro) { console.log(`ERR ${m} ${w}@${z}% ${nome} página de erro`); saida.push({ menu: m, largura: w, zoom: z, tela: nome, erro: true }); continue; }
        const ok = r.ladoPagina === 0 && r.cortados.length === 0 && r.rolam.length === 0 && r.reticencias.length === 0;
        const linha = { menu: m, largura: w, zoom: z, tela: nome, ok, ...r };
        saida.push(linha);
        console.log(`${ok ? "ok " : "XX "} ${m} ${w}@${z}% ${nome} vp=${r.viewport} cont=${r.conteudo} lado=${r.ladoPagina} ${r.cortados.join("; ")} ${r.rolam.join("; ")}${r.reticencias.length ? ` reticências: ${r.reticencias.join("; ")}` : ""}`);
        // PRINTS=1: tira o print também do que coube (o "depois" da documentação)
        if (pasta && (!ok || process.env.PRINTS)) await page.screenshot({ path: `${pasta}/${nome}-${w}-${z}-${m}.png` });
      } catch (e) { console.log(`ERR ${m} ${w}@${z}% ${nome} ${String(e).slice(0, 120)}`); }
    }
    await ctx.close();
  }
} finally { await browser.close(); }
writeFileSync(process.env.SAIDA ?? "/dev/null", JSON.stringify(saida, null, 1));
