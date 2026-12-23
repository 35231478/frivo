/**
 * RELATÓRIOS COM VOLUME GRANDE, no navegador (Playwright), contra o servidor local da massa
 * (scripts/relatorios/semear-volume.ts; o resto da medição em scripts/relatorios/medir-volume.mjs):
 *   - celular 390: o tempo até a página montada, a página que passa da largura da tela e um print de cada relatório;
 *   - o CSV que a tela gera no navegador (DRE, Visão de caixa, Inadimplentes, Análise por categorias): os 5 maiores
 *     valores da tela estão no arquivo;
 *   - prints 1440 da lista por página e das situações limite (mês sem dado, um dia, filtro que não acha nada).
 *
 *   BASE=http://localhost:3500 OUT=/tmp/prints node scripts/relatorios/volume-navegador.mjs saida.json [so=dre,baixas]
 *
 * Só aceita um servidor local: os logins são os da empresa fictícia da massa.
 */
import { createRequire } from "node:module";
import fs from "node:fs";
const { chromium } = createRequire(import.meta.url)("playwright");
const B = process.env.BASE ?? "http://localhost:3500";
if (!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(B)) throw new Error(`Recusado: BASE precisa ser local, não ${B}`);
const OUT = process.env.OUT ?? "prints-volume";
fs.mkdirSync(OUT, { recursive: true });
const SAIDA = process.argv[2] ?? "volume-navegador.json";
const SO = process.argv[3]?.startsWith("so=") ? new Set(process.argv[3].slice(3).split(",")) : null;

const NUM = /-?\d{1,3}(?:\.\d{3})*,\d{2}/g;
const cent = (s) => Math.round(Number(s.includes(",") ? s.replace(/\./g, "").replace(",", ".") : s) * 100);
// "-R$ 1.234,56" (o menos antes da moeda) vira "-1.234,56"
const semMoeda = (t) => t.replace(/-\s*R\$\s*/g, "-");
const maiores = (t) => [...new Set(semMoeda(t).match(NUM) ?? [])].sort((a, b) => Math.abs(cent(b)) - Math.abs(cent(a))).slice(0, 5);

const TELAS = [
  ["dre", "/financeiro/relatorios/dre?ano=2026"], ["dre-centro-custo", "/financeiro/relatorios/dre-centro-custo?de=2024-01-01&ate=2026-12-31"],
  ["fluxo-diario", "/financeiro/fluxo-caixa"], ["fluxo-mensal", "/financeiro/fluxo-caixa?visao=mensal&ano=2026"],
  ["visao-de-caixa", "/financeiro/relatorios/visao-de-caixa?ano=2026"], ["inadimplentes", "/financeiro/relatorios/inadimplentes"],
  ["baixas", "/financeiro/relatorios/baixas?de=2024-01-01&ate=2026-12-31"], ["analise-categorias", "/financeiro/fluxo-caixa/categorias?de=2024-01-01&ate=2026-12-31"],
  ["categorias-mensal", "/financeiro/relatorios/categorias-mensal?de=2024-01-01&ate=2026-12-31"], ["analise-centros", "/financeiro/relatorios/analise-centros?de=2024-01-01&ate=2026-12-31"],
  ["relacao-contas", "/financeiro/relatorios/relacao-contas"], ["posicao-contas", "/financeiro/relatorios/posicao-contas?de=2024-01-01&ate=2026-12-31"],
  ["retencoes", "/financeiro/relatorios/retencoes"], ["margem", "/financeiro/relatorios/margem?de=2024-01-01&ate=2026-12-31"],
  ["vendas-clientes", "/financeiro/relatorios/vendas-clientes?de=2024-01-01&ate=2026-12-31"], ["vendas-vendedores", "/financeiro/relatorios/vendas-vendedores?de=2024-01-01&ate=2026-12-31"],
  ["faturamento-contratos", "/financeiro/faturamento-contratos"], ["situacao-contratos", "/financeiro/relatorios/situacao-contratos?de=2024-01-01&ate=2026-12-31"],
  ["situacao-orcamentos", "/financeiro/relatorios/situacao-orcamentos?de=2024-01-01&ate=2026-12-31"], ["custo-pessoal", "/financeiro/custo-pessoal"],
  ["posicao-estoque", "/estoque"], ["manutencoes", "/contratos/relatorio?voltar=relatorios"],
  ["cumprimento-prazos", "/ordens/cumprimento?voltar=relatorios&de=2024-01-01&ate=2026-12-31"],
];
// O Exportar que gera o CSV no navegador (o botão) e a tela de onde sai
const CSV_NO_NAVEGADOR = [
  ["dre", "/financeiro/relatorios/dre?ano=2026", "[data-exportar-dre]"],
  ["visao-de-caixa", "/financeiro/relatorios/visao-de-caixa?ano=2026", "[data-exportar-dre]"],
  ["inadimplentes", "/financeiro/relatorios/inadimplentes", "[data-exportar-inadimplentes]"],
  ["analise-categorias", "/financeiro/fluxo-caixa/categorias?de=2024-01-01&ate=2026-12-31", "[data-exportar-analise]"],
];

async function entrar(ctx) {
  const p = await ctx.newPage();
  await p.goto(B + "/login", { waitUntil: "domcontentloaded" });
  await p.fill('input[type="email"], input[name="email"]', "gestao@volume.exemplo");
  await p.fill('input[type="password"]', "volume-2026");
  await Promise.all([p.waitForURL((u) => !/login/.test(u.pathname), { timeout: 120000 }), p.click('button[type="submit"]')]);
  await p.close();
}
// O tempo até o evento "load" (o HTML, os scripts e a página montada). "networkidle" nunca chega: o sino e as
// conversas consultam o servidor de tempos em tempos
async function abrir(p, url) {
  const t = Date.now();
  await p.goto(B + url, { waitUntil: "load", timeout: 180000 });
  const ms = Date.now() - t;
  await p.waitForTimeout(1500);
  return ms;
}

const br = await chromium.launch();
const res = { celular: [], csvNavegador: [] };
try {
  // Celular (390): o tempo até a página parar, o estouro lateral e um print do topo
  const cel = await br.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: "pt-BR", timezoneId: "America/Sao_Paulo", isMobile: true, hasTouch: true });
  await entrar(cel);
  const p = await cel.newPage();
  for (const [id, url] of TELAS.filter(([id]) => !SO || SO.has(id))) {
    const ms = await abrir(p, url);
    const m = await p.evaluate(() => ({
      largura: document.documentElement.scrollWidth, tela: window.innerWidth,
      // O que passa da tela sem estar dentro de uma área com rolagem própria (a tabela larga rola sozinha)
      foraDaTela: [...document.querySelectorAll("main *")].filter((e) => {
        const r = e.getBoundingClientRect();
        if (r.width === 0 || r.right <= window.innerWidth + 1) return false;
        for (let a = e.parentElement; a; a = a.parentElement) { const o = getComputedStyle(a).overflowX; if (o === "auto" || o === "scroll" || o === "hidden") return false; }
        return true;
      }).slice(0, 3).map((e) => `${e.tagName.toLowerCase()}.${String(e.className).split(" ").slice(0, 3).join(".")}`),
      erro: /Algo deu errado|Application error/i.test(document.body.innerText),
      html: document.documentElement.outerHTML.length,
    }));
    await p.screenshot({ path: `${OUT}/vol-390-${id}.png` });
    const pag = p.locator("[data-paginacao-relatorio]");
    if (await pag.count()) { await pag.scrollIntoViewIfNeeded(); await p.waitForTimeout(400); await p.screenshot({ path: `${OUT}/vol-390-${id}-rodape.png` }); }
    res.celular.push({ id, url, ms, ...m });
    console.log(`390 ${id.padEnd(22)} ${String(ms).padStart(6)} ms  largura ${m.largura}/${m.tela}${m.foraDaTela.length ? " FORA " + m.foraDaTela.join(" ") : ""}${m.erro ? " ERRO" : ""}`);
    fs.writeFileSync(SAIDA, JSON.stringify(res, null, 2));
  }
  await cel.close();

  // Os CSV gerados no navegador: os maiores valores da tela estão no arquivo
  const desk = await br.newContext({ viewport: { width: 1440, height: 900 }, locale: "pt-BR", timezoneId: "America/Sao_Paulo", acceptDownloads: true });
  await entrar(desk);
  const d = await desk.newPage();
  // Prints 1440 da lista por página (3 anos): o rodapé com "Mostrando 1–50 de ..."
  if (!process.env.SEM_PRINTS) {
    for (const [id, url] of [["baixas", "/financeiro/relatorios/baixas?de=2024-01-01&ate=2026-12-31"], ["posicao-contas", "/financeiro/relatorios/posicao-contas?de=2024-01-01&ate=2026-12-31"]]) {
      await abrir(d, url);
      await d.screenshot({ path: `${OUT}/vol-1440-${id}-topo.png` });
      const pag = d.locator("[data-paginacao-relatorio]");
      if (await pag.count()) { await pag.scrollIntoViewIfNeeded(); await d.waitForTimeout(400); await d.screenshot({ path: `${OUT}/vol-1440-${id}-rodape.png` }); }
      res.prints = [...(res.prints ?? []), { id, rodape: await pag.count() > 0, faixa: await pag.locator("[data-faixa]").innerText().catch(() => null) }];
    }
    // Situações limite: mês sem dado, um dia e o filtro que não acha nada
    for (const [nome, url] of [
      ["mes-sem-dado-baixas", "/financeiro/relatorios/baixas?mes=2023-06"],
      ["mes-sem-dado-centros", "/financeiro/relatorios/analise-centros?mes=2023-06"],
      ["um-dia-margem", "/financeiro/relatorios/margem?de=2025-03-17&ate=2025-03-17"],
      ["zera-posicao", "/financeiro/relatorios/posicao-contas?busca=zzzzzz"],
    ]) {
      await abrir(d, url);
      await d.screenshot({ path: `${OUT}/vol-1440-${nome}.png` });
    }
  }
  for (const [id, url, botao] of CSV_NO_NAVEGADOR.filter(([id]) => !SO || SO.has(id))) {
    await abrir(d, url);
    const tela = maiores(await d.locator("main").innerText());
    const [dl] = await Promise.all([d.waitForEvent("download", { timeout: 120000 }), d.click(botao)]);
    const arq = await dl.path();
    const t = fs.readFileSync(arq, "utf8");
    const vals = new Set((t.match(/-?\d{1,3}(?:\.\d{3})+,\d{2}|-?\d+(?:[.,]\d{1,2})?(?!\d)/g) ?? []).map(cent));
    const naTela = new Set(semMoeda(await d.locator("main").innerText()).match(NUM)?.map(cent) ?? []);
    const faltam = tela.filter((n) => !vals.has(cent(n)) && !(naTela.has(-cent(n)) && vals.has(-cent(n))));
    res.csvNavegador.push({ id, arquivo: dl.suggestedFilename(), tela, faltam });
    console.log(`csv ${id.padEnd(20)} ${dl.suggestedFilename()} faltam: ${faltam.length ? faltam.join(" ") : "nenhum"}`);
    fs.writeFileSync(SAIDA, JSON.stringify(res, null, 2));
  }
  await desk.close();
} finally {
  await br.close();
}
