// Varredura "clicar em tudo" (docs/financeiro/varredura-fluxo-extrato.md): abre cada tela na empresa de
// demonstração, acha cada botão e link do conteúdo (fora o menu lateral e o topo), clica num carregamento novo da
// tela e anota o que aconteceu: mudou o endereço, abriu janela ou menu (e então clica em cada item do menu, também
// num carregamento novo), baixou arquivo, abriu aba, ou nada. Só contra um servidor local.
//
//   node docs/financeiro/varredura-cliques.mjs <saida.json> [tela,...]      telas: as chaves de TELAS abaixo
//
// E2E_BASE_URL (padrão http://localhost:3300), E2E_ADMIN e E2E_SENHA (a gestora da demonstração). Prefira um build
// de produção (`next build` e `next start -p 3301`, com E2E_BASE_URL=http://localhost:3301): no servidor de
// desenvolvimento cada clique leva perto de um minuto, e uma navegação que passa dos 2,5 s de espera sai como "nada".
import { createRequire } from "node:module";
import { writeFileSync } from "node:fs";
import { join } from "node:path";

const exigir = createRequire(import.meta.url);
const { chromium } = exigir(process.env.E2E_PLAYWRIGHT_DIR ? join(process.env.E2E_PLAYWRIGHT_DIR, "playwright") : "playwright");
const URL_BASE = process.env.E2E_BASE_URL ?? "http://localhost:3300";
if (!/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(URL_BASE)) throw new Error("Só contra um servidor local.");
const QUEM = { email: process.env.E2E_ADMIN ?? "marina@polarclima.exemplo", senha: process.env.E2E_SENHA ?? "demo-prints-polar" };

const TELAS = {
  diario: "/financeiro/fluxo-caixa",
  mensal: "/financeiro/fluxo-caixa?visao=mensal",
  categorias: "/financeiro/fluxo-caixa/categorias",
  extrato: "/financeiro/extrato",
  // O resto do financeiro (passagem, leva 6, item 4)
  competencia: "/financeiro/competencia",
  receber: "/financeiro/contas-receber",
  pagar: "/financeiro/contas-pagar",
  relatorios: "/financeiro/relatorios",
  "contas-financeiras": "/financeiro/contas-financeiras",
  historico: "/financeiro/historico",
  "categorias-financeiras": "/financeiro/categorias",
  "centros-custo": "/financeiro/centros-custo",
  fornecedores: "/financeiro/fornecedores",
  // Varredura geral de 16/12 (docs/varredura-16-12/financeiro.md): as telas que faltavam
  painel: "/financeiro",
  "despesas-campo": "/financeiro/despesas-campo",
  medicoes: "/financeiro/medicoes",
  "faturamento-contratos": "/financeiro/faturamento-contratos",
  "notas-fiscais": "/financeiro/notas-fiscais",
  fiscal: "/financeiro/fiscal",
  "custo-pessoal": "/financeiro/custo-pessoal",
  encargos: "/financeiro/custo-pessoal/encargos",
  "receber-nova": "/financeiro/contas-receber/nova",
  "pagar-nova": "/financeiro/contas-pagar/nova",
  dre: "/financeiro/relatorios/dre",
  inadimplentes: "/financeiro/relatorios/inadimplentes",
  "visao-de-caixa": "/financeiro/relatorios/visao-de-caixa",
};
const [saida, filtro] = process.argv.slice(2);
if (!saida) throw new Error("Diga o arquivo de saída.");
const pedidas = new Set((filtro ?? "").split(",").filter(Boolean));

// Os controles do conteúdo: fora o menu lateral, o topo e o selo do Next. Nas tabelas, só as 2 primeiras linhas.
const CONTROLES = `(() => {
  const fora = (el) => el.closest("aside, header, nav[aria-label='Menu principal'], nextjs-portal, [data-sidebar]");
  const visivel = (el) => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none"; };
  const els = [...document.querySelectorAll("main button, main a[href], main [role=button], main select, main input[type=checkbox]")]
    .filter((el) => !fora(el) && visivel(el));
  const linhaDe = (el) => { const tr = el.closest("tbody tr, [data-cartao-linha]"); if (!tr) return -1; return [...tr.parentElement.children].indexOf(tr); };
  return els.filter((el) => linhaDe(el) < 2).map((el, i) => {
    el.setAttribute("data-varredura", String(i));
    const rot = (el.getAttribute("aria-label") || el.innerText || el.getAttribute("title") || el.getAttribute("name") || el.tagName).trim().replace(/\\s+/g, " ").slice(0, 70);
    return { i, tag: el.tagName.toLowerCase(), rotulo: rot, href: el.getAttribute("href"), desabilitado: el.disabled || el.getAttribute("aria-disabled") === "true", linha: linhaDe(el) };
  });
})()`;
const ABERTOS = `(() => [...document.querySelectorAll("[role=dialog], [data-menu-acoes], [role=menu], [role=listbox], [data-painel-detalhe], [data-gaveta]")]
  .filter((el) => el.getBoundingClientRect().height > 0).map((el) => (el.getAttribute("aria-label") || el.querySelector("h1,h2,h3")?.innerText || el.getAttribute("role") || el.tagName).trim().replace(/\\s+/g, " ").slice(0, 60)))()`;
const ITENS = `(() => [...document.querySelectorAll("[data-menu-acoes] [data-item], [role=menu] [role=menuitem], [role=listbox] [role=option]")]
  .filter((el) => el.getBoundingClientRect().height > 0).map((el, i) => { el.setAttribute("data-varredura-item", String(i)); return { i, rotulo: (el.innerText || el.getAttribute("aria-label") || "").trim().replace(/\\s+/g, " ").slice(0, 60), desabilitado: el.hasAttribute("data-desabilitado") || el.getAttribute("aria-disabled") === "true" }; }))()`;

async function entrar(browser) {
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 }, locale: "pt-BR", timezoneId: "America/Sao_Paulo", acceptDownloads: true });
  const page = await ctx.newPage();
  await page.goto(`${URL_BASE}/login`, { waitUntil: "load", timeout: 240_000 });
  await page.fill('input[type="email"]', QUEM.email);
  await page.fill('input[type="password"]', QUEM.senha);
  await Promise.all([page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 240_000 }), page.click('button[type="submit"]')]);
  return { ctx, page };
}
async function carregar(page, rota) {
  // Cada clique parte da tela no padrão: os filtros lembrados (lib/listagem/filtros-lembrados.ts) de um clique
  // anterior (um período escolhido no menu, por exemplo) mudariam os botões da tela
  await page.evaluate(() => { for (const k of Object.keys(localStorage)) if (k.startsWith("frivo:filtros:")) localStorage.removeItem(k); }).catch(() => {});
  // O servidor de desenvolvimento recompila e às vezes derruba a conexão: tenta de novo uma vez
  await page.goto(`${URL_BASE}${rota}`, { waitUntil: "load", timeout: 240_000 })
    .catch(async () => { await page.waitForTimeout(10_000); await page.goto(`${URL_BASE}${rota}`, { waitUntil: "load", timeout: 240_000 }); });
  await page.waitForFunction(() => !document.body.innerText.includes("Carregando") && !document.querySelector(".animate-pulse"), null, { timeout: 60_000 }).catch(() => {});
  await page.waitForTimeout(1200);
}
/** Clica e anota o que aconteceu */
async function clicarEAnotar(page, ctx, alvo) {
  const antes = page.url();
  // Varredura de 16/12: o que quebrou por trás do clique (resposta 4xx/5xx da API, erro no navegador)
  const falhas = [];
  const naResposta = (r) => { if (r.status() >= 400 && r.url().startsWith(URL_BASE)) falhas.push(`${r.status()} ${r.request().method()} ${r.url().replace(URL_BASE, "").slice(0, 80)}`); };
  const noErro = (e) => falhas.push(`erro: ${String(e.message).slice(0, 100)}`);
  page.on("response", naResposta); page.on("pageerror", noErro);
  const abertosAntes = await page.evaluate(ABERTOS);
  const baixou = page.waitForEvent("download", { timeout: 4000 }).then((d) => d.suggestedFilename()).catch(() => null);
  const aba = ctx.waitForEvent("page", { timeout: 4000 }).then(async (p) => { await p.waitForLoadState("load").catch(() => {}); return p.url(); }).catch(() => null);
  let erro = null;
  try { await alvo.click({ timeout: 5000 }); } catch (e) { erro = String(e.message).split("\n")[0].slice(0, 120); }
  await page.waitForTimeout(2500);
  const [arquivo, novaAba] = await Promise.all([baixou, aba]);
  const depois = page.url();
  const abertos = (await page.evaluate(ABERTOS)).filter((a) => !abertosAntes.includes(a));
  page.off("response", naResposta); page.off("pageerror", noErro);
  return { ...(falhas.length ? { falhas } : {}), erro, url: depois !== antes ? depois.replace(URL_BASE, "") : null, abriu: abertos, arquivo, novaAba: novaAba?.replace(URL_BASE, "") ?? null };
}

const browser = await chromium.launch();
const resultado = {};
try {
  const { ctx, page } = await entrar(browser);
  for (const [tela, rota] of Object.entries(TELAS)) {
    if (pedidas.size && !pedidas.has(tela)) continue;
    await carregar(page, rota);
    const controles = await page.evaluate(CONTROLES);
    const linhas = [];
    for (const c of controles) {
      if (c.tag === "select" || c.tag === "input") { linhas.push({ ...c, efeito: c.tag === "select" ? "seletor" : "caixa de marcar" }); continue; }
      if (c.desabilitado) { linhas.push({ ...c, efeito: "desabilitado" }); continue; }
      await carregar(page, rota);
      await page.evaluate(CONTROLES);
      const efeito = await clicarEAnotar(page, ctx, page.locator(`[data-varredura="${c.i}"]`));
      const itens = efeito.abriu.length ? await page.evaluate(ITENS) : [];
      const sub = [];
      for (const it of itens) {
        if (it.desabilitado) { sub.push({ ...it, efeito: "desabilitado" }); continue; }
        await carregar(page, rota);
        await page.evaluate(CONTROLES);
        await page.locator(`[data-varredura="${c.i}"]`).click({ timeout: 5000 }).catch(() => {});
        await page.waitForTimeout(800);
        await page.evaluate(ITENS);
        sub.push({ ...it, efeito: await clicarEAnotar(page, ctx, page.locator(`[data-varredura-item="${it.i}"]`)) });
      }
      linhas.push({ ...c, efeito, itens: sub });
      process.stdout.write(`${tela}: ${c.rotulo} → ${JSON.stringify(efeito)}\n`);
    }
    resultado[tela] = linhas;
  }
  await ctx.close();
} finally {
  await browser.close();
  writeFileSync(saida, JSON.stringify(resultado, null, 2));
}
