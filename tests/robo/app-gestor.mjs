// ROBÔ DO APP DO GESTOR — o sistema do escritório no celular (docs/varredura/app-gestor-mapa.md).
//
// Entra com cada perfil do escritório (administrador, gestor do operacional, financeiro e o mínimo) e passa por todas as
// telas do escritório em dois aparelhos:
//  - iPhone: WebKit (motor do Safari), 390x844, toque, com a área segura simulada (47 em cima, 34 embaixo);
//  - Android: Chromium, 360x800, toque.
// Em cada tela: erro, rolagem para o lado, botão fora da tela, tabela que devia virar cartão, valor cortado, item por
// baixo do relógio ou da barra do iPhone, conteúdo coberto pela barra de baixo, área de toque menor que 44 px, e abre
// cada menu de três pontos e cada janela (Filtros, Novo...) para ver se cabem e rolam até o fim. O administrador também
// abre a tela no computador (1440) para listar as ações que existem lá e somem no celular.
//
// Escrita bloqueada (como na exploração do robô): nada é gravado aqui. Os fluxos que gravam ficam em app-gestor-fluxos.mjs.
//
//   DATABASE_URL=postgresql://postgres:postgres@localhost:5432/frivo_qa node tests/robo/app-gestor.mjs [--perfis admin] [--aparelhos iphone,android] [--rotas /financeiro] [--sem-servidor]
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { descobrirRotas, resolverDinamicas } from "./rotas.mjs";
import { TELAS, novoContexto, entrar } from "./navegador.mjs";
import { monitorar } from "./checagens.mjs";
import { subirServidor } from "./servidor.mjs";
import { ROBO_FINANCEIRO, ROBO_GESTOR, ROBO_MINIMO, exigirEnderecoDeTeste } from "./seguranca.mjs";
import { SENHA_DEMO } from "./perfis.mjs";
import { simularAreaSegura, lerLayoutCelular, lerJanela, lerMenu, lerAcoes, marcarGatilhos } from "./app-gestor-checagens.mjs";

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const require = createRequire(import.meta.url);
const { chromium, webkit } = require(process.env.PLAYWRIGHT_MODULO || "playwright");

const AREA = { topo: 47, baixo: 34 };
const IPHONE_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1";
TELAS.iphone = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1, userAgent: IPHONE_UA };
TELAS.android = { viewport: { width: 360, height: 800 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 };
// No Android o app instalado começa abaixo da barra de status (o Chrome não desenha a página por baixo dela): a área
// segura é 0. Antes o robô media com 24 px no topo sem simular nada, e acusava o topo inteiro "sob o relógio"
const APARELHOS = { iphone: { motor: webkit, area: AREA }, android: { motor: chromium, area: { topo: 0, baixo: 0 } } };

export const PERFIS_GESTOR = [
  { id: "admin", nome: "Administrador", email: "marina@polarclima.exemplo", desktop: true },
  { id: "gestor", nome: "Gestor do operacional", email: ROBO_GESTOR.email },
  { id: "financeiro", nome: "Financeiro", email: ROBO_FINANCEIRO.email },
  { id: "minimo", nome: "Mínimo", email: ROBO_MINIMO.email },
];

const arg = (nome, padrao) => { const i = process.argv.indexOf(`--${nome}`); return i > 0 ? process.argv[i + 1] : padrao; };
const SAIDA = path.join(RAIZ, arg("saida", "tests/robo/saida/app-gestor"));

/** Rotas do escritório que o app do gestor alcança (sem o painel do dono do Frivo, o app do técnico e a impressão). */
function rotasDoGestor() {
  return descobrirRotas(path.join(RAIZ, "app")).filter((r) => r.area === "interno" && !/^\/(admin|tecnico|impressao|imprimir)\b/.test(r.padrao) && !/\/(imprimir|impressao)(\/|$)/.test(r.padrao));
}

async function abrir(page, base, caminho) {
  const resp = await page.goto(base + caminho, { waitUntil: "load", timeout: 60_000 }).catch((e) => ({ erro: e.message }));
  await page.waitForLoadState("networkidle", { timeout: 2500 }).catch(() => {});
  await page.waitForTimeout(400);
  return resp;
}

async function varrerTela(page, { base, caminho, aparelho, area, monitor, coletarLinks }) {
  const tela = { caminho, achados: [], menus: [], janelas: [], acoes: [] };
  const resp = await abrir(page, base, caminho);
  const final = new URL(page.url()).pathname;
  if (resp?.erro) { tela.achados.push({ tipo: "nao-abriu", detalhe: resp.erro.slice(0, 200) }); return tela; }
  tela.status = resp?.status?.() ?? 0;
  tela.final = final;
  if (final.startsWith("/sem-permissao")) { tela.semPermissao = true; return tela; }
  if (final === "/login") { tela.achados.push({ tipo: "caiu-no-login" }); return tela; }
  if (tela.status >= 500 || (await page.locator("text=/Algo deu errado|Application error/i").count())) tela.achados.push({ tipo: "erro-servidor", detalhe: `HTTP ${tela.status}` });
  if (aparelho === "iphone") await page.evaluate(simularAreaSegura, area).catch(() => {});
  await page.waitForTimeout(150);
  tela.titulo = (await page.locator("main h1").first().innerText({ timeout: 1500 }).catch(() => "")).trim();
  tela.achados.push(...(await page.evaluate(lerLayoutCelular, { ...area, fase: "topo" })));
  if (coletarLinks) tela.links = await page.evaluate(() => [...document.querySelectorAll("main a[href^='/']")].map((a) => a.getAttribute("href")).slice(0, 400));
  tela.acoes = await page.evaluate(lerAcoes);
  // rola até o fim
  await page.evaluate(() => { const d = document.scrollingElement; d.scrollTop = d.scrollHeight; for (const el of document.querySelectorAll("main, main *")) { const s = getComputedStyle(el); if (/(auto|scroll)/.test(s.overflowY) && el.scrollHeight > el.clientHeight + 4 && el.clientHeight > 300) el.scrollTop = el.scrollHeight; } });
  await page.waitForTimeout(250);
  tela.achados.push(...(await page.evaluate(lerLayoutCelular, { ...area, fase: "fim" })).filter((a) => ["sob-barra-iphone", "coberto-pela-barra"].includes(a.tipo)));
  await page.evaluate(() => { document.scrollingElement.scrollTop = 0; });
  // menus e janelas
  const gatilhos = await page.evaluate(marcarGatilhos, { limite: 10 });
  for (const g of gatilhos) {
    const alvo = page.locator(`[data-robo-gatilho="${g.n}"]`);
    if (!(await alvo.count())) continue;
    await alvo.scrollIntoViewIfNeeded({ timeout: 2000 }).catch(() => {});
    const antes = page.url();
    await alvo.tap({ timeout: 3000 }).catch(() => alvo.click({ timeout: 3000 }).catch(() => {}));
    await page.waitForTimeout(450);
    if (page.url() !== antes) { tela.janelas.push({ gatilho: g.nome, navegou: new URL(page.url()).pathname }); await abrir(page, base, caminho); if (aparelho === "iphone") await page.evaluate(simularAreaSegura, area).catch(() => {}); continue; }
    const menu = await page.evaluate(lerMenu);
    const janela = await page.evaluate(lerJanela, area);
    if (menu) { tela.menus.push({ gatilho: g.nome, itens: menu.itens }); tela.achados.push(...menu.achados.map((a) => ({ ...a, nome: `${g.nome} › ${a.nome}` }))); }
    if (janela) {
      tela.janelas.push({ gatilho: g.nome, titulo: janela.titulo });
      tela.achados.push(...janela.achados);
      tela.achados.push(...(await page.evaluate(lerLayoutCelular, { ...area, fase: "janela" })).filter((a) => !["toque-pequeno"].includes(a.tipo)).map((a) => ({ ...a, nome: `${janela.titulo || g.nome} › ${a.nome || ""}` })));
    }
    if (!menu && !janela && g.tipo === "menu") tela.achados.push({ tipo: "clique-sem-efeito", nome: g.nome, detalhe: "o menu não abriu" });
    await page.keyboard.press("Escape").catch(() => {});
    await page.waitForTimeout(200);
    if (await page.locator("[role=dialog]:visible, [role=menu]:visible").count()) { await page.keyboard.press("Escape").catch(() => {}); await page.waitForTimeout(200); }
  }
  for (const a of monitor.colher?.() ?? []) tela.achados.push(a);
  return tela;
}

async function varrerPerfil(browser, base, perfil, aparelho, rotas, opcoes) {
  const { storageState } = await entrar(browser, base, { login: "/login", email: perfil.email }, SENHA_DEMO);
  const controle = { escrita: "bloqueada", foraBloqueadas: new Set() };
  const ctx = await novoContexto(browser, { tela: aparelho, storageState, base, controle });
  const page = await ctx.newPage();
  const monitor = monitorar(page, base);
  controle.aoAbortar = (d) => monitor.marcarAborto(d);
  const saida = { perfil: perfil.id, aparelho, telas: [], moldura: null };
  // moldura: barra de baixo e o menu Mais
  await abrir(page, base, "/inicio");
  saida.inicio = new URL(page.url()).pathname;
  saida.barra = await page.locator("nav[aria-label='Navegação principal'] a, nav[aria-label='Navegação principal'] button").allInnerTexts().catch(() => []);
  const mais = page.locator("nav[aria-label='Navegação principal'] button", { hasText: "Mais" });
  if (await mais.count()) {
    await mais.tap().catch(() => mais.click().catch(() => {}));
    await page.waitForTimeout(600);
    saida.menuMais = await page.locator("aside a:visible, [role=dialog] a:visible").allInnerTexts().catch(() => []);
    if (aparelho === "iphone") await page.evaluate(simularAreaSegura, APARELHOS[aparelho].area).catch(() => {});
    saida.molduraAchados = (await page.evaluate(lerLayoutCelular, { ...APARELHOS[aparelho].area, fase: "topo" })).filter((a) => a.tipo !== "sob-barra-iphone");
    // a gaveta rolada até o fim: o último item não pode ficar sob a barra do iPhone
    await page.evaluate(() => { for (const el of document.querySelectorAll("aside, aside *")) if (el.scrollHeight > el.clientHeight + 4 && /(auto|scroll)/.test(getComputedStyle(el).overflowY)) el.scrollTop = el.scrollHeight; });
    await page.waitForTimeout(200);
    saida.molduraAchados.push(...(await page.evaluate(lerLayoutCelular, { ...APARELHOS[aparelho].area, fase: "fim" })).filter((a) => a.tipo === "sob-barra-iphone"));
    await page.keyboard.press("Escape").catch(() => {});
  }
  const fila = rotas.filter((r) => !r.dinamica).map((r) => r.padrao);
  const feitas = new Set();
  const links = new Set();
  const comecou = Date.now();
  for (let i = 0; i < fila.length; i++) {
    if (Date.now() - comecou > opcoes.prazoMin * 60_000) { saida.prazoEstourado = fila.length - i; break; }
    const caminho = fila[i];
    if (feitas.has(caminho)) continue;
    feitas.add(caminho);
    monitor.colher?.();
    const tela = await varrerTela(page, { base, caminho, aparelho, area: APARELHOS[aparelho].area, monitor, coletarLinks: true }).catch((e) => ({ caminho, achados: [{ tipo: "robo-falhou", detalhe: e.message.slice(0, 200) }] }));
    for (const l of tela.links ?? []) links.add(l);
    delete tela.links;
    saida.telas.push(tela);
    if (i === fila.length - 1) {
      // as dinâmicas alcançadas pelos links (um registro de cada tipo)
      for (const [, concreto] of resolverDinamicas(rotas, [...links])) if (!feitas.has(concreto)) fila.push(concreto);
    }
    process.stdout.write(`\r[${perfil.id}/${aparelho}] ${i + 1}/${fila.length} ${caminho.slice(0, 60).padEnd(60)}`);
  }
  process.stdout.write("\n");
  await ctx.close();
  return saida;
}

/** O administrador no computador: as ações de cada tela, para achar a que some no celular. */
async function acoesNoComputador(browser, base, caminhos) {
  const { storageState } = await entrar(browser, base, { login: "/login", email: PERFIS_GESTOR[0].email }, SENHA_DEMO);
  const controle = { escrita: "bloqueada", foraBloqueadas: new Set() };
  const ctx = await novoContexto(browser, { tela: "1440", storageState, base, controle });
  const page = await ctx.newPage();
  const mapa = {};
  for (const c of caminhos) {
    await abrir(page, base, c);
    mapa[c] = await page.evaluate(lerAcoes).catch(() => []);
  }
  await ctx.close();
  return mapa;
}

async function main() {
  const perfis = PERFIS_GESTOR.filter((p) => arg("perfis", "admin,gestor,financeiro,minimo").split(",").includes(p.id));
  const aparelhos = arg("aparelhos", "iphone,android").split(",");
  const filtro = arg("rotas", "");
  const prazoMin = Number(arg("prazo", "90"));
  let rotas = rotasDoGestor();
  if (filtro) rotas = rotas.filter((r) => filtro.split(",").some((f) => r.padrao.startsWith(f)));
  fs.mkdirSync(SAIDA, { recursive: true });
  let base = process.env.ROBO_BASE_URL;
  let servidor = null;
  if (!base || !process.argv.includes("--sem-servidor")) {
    servidor = await subirServidor({ porta: Number(arg("porta", "3399")), pastaSaida: SAIDA, dev: process.argv.includes("--dev") });
    base = servidor.base;
  }
  exigirEnderecoDeTeste(base);
  console.log(`[app do gestor] ${rotas.length} rotas, perfis ${perfis.map((p) => p.id).join(", ")}, aparelhos ${aparelhos.join(", ")}`);
  try {
    await Promise.all(aparelhos.map(async (ap) => {
      const browser = await APARELHOS[ap].motor.launch();
      try {
        for (const perfil of perfis) {
          const r = await varrerPerfil(browser, base, perfil, ap, rotas, { prazoMin });
          if (perfil.desktop && ap === aparelhos[0]) {
            const chromiumB = ap === "android" ? browser : await chromium.launch();
            r.computador = await acoesNoComputador(chromiumB, base, r.telas.filter((t) => !t.semPermissao).map((t) => t.caminho));
            if (chromiumB !== browser) await chromiumB.close();
          }
          fs.writeFileSync(path.join(SAIDA, `${perfil.id}-${ap}.json`), JSON.stringify(r, null, 1));
        }
      } finally {
        await browser.close();
      }
    }));
  } finally {
    await servidor?.parar();
  }
  console.log(`[app do gestor] resultados em ${SAIDA}`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((e) => { console.error(e); process.exit(1); });
}
