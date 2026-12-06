// Mede (e fotografa) a barra de navegação e o topo do app do técnico num iPhone 393x852 simulado — hotfix 2 do iPhone.
// O Playwright não tem a área segura nem o app instalado do iOS; aqui os dois são simulados, do mesmo jeito em qualquer
// versão do app (serve para comparar antes e depois):
//  - área segura de 47 pt em cima e 34 pt embaixo (CDP Emulation.setSafeAreaInsetsOverride; sem ele, troca o env() do CSS);
//  - MODO=instalado: o app instalado na tela de início com a barra de status translúcida, em que a janela (innerHeight,
//    100dvh e o "bottom: 0" dos fixos) termina 47 pt antes do fim físico da tela; MODO=navegador: janela = tela.
// Saída: uma linha JSON com a distância da cápsula até o fim da tela (o esperado é a área segura + até 8 = até 42) e onde
// começa o conteúdo do cabeçalho (o esperado é 47, abaixo da barra de status).
//
// Uso (app rodando, banco de demonstração):
//   BASE=http://localhost:3000 EMAIL=... SENHA=... MODO=instalado node scripts/medir-barra-iphone.cjs saida.png "/tecnico" [rolar]
// ESPERAR="<seletor>" espera um elemento antes de medir (ex.: "[data-lista-equipamentos]" na lista da OS).
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path");
const BASE = process.env.BASE || "http://localhost:3000";
const [, , saida, url, rolar] = process.argv;
const MODO = process.env.MODO || "instalado";
const TELA = { w: 393, h: 852 }, TOPO = 47, BAIXO = 34;
const JANELA = MODO === "instalado" ? TELA.h - TOPO : TELA.h;
const EMAIL = process.env.EMAIL || "carlos@demo.test";
const SENHA = process.env.SENHA || "tecnico123";
if (!saida || !url) { console.error("uso: node scripts/medir-barra-iphone.cjs <saida.png> <url> [rolar]"); process.exit(2); }
const estado = path.join(path.dirname(saida), ".sessao-medir-barra.json");
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: TELA.w, height: TELA.h }, deviceScaleFactor: 2, hasTouch: true, isMobile: true,
    userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1",
    storageState: fs.existsSync(estado) ? estado : undefined });
  const p = await ctx.newPage();
  const log = [];
  p.on("pageerror", (e) => log.push(`pageerror: ${e.message.slice(0, 200)}`));
  if (!fs.existsSync(estado)) {
    await p.goto(BASE + "/login");
    await p.fill('input[type="email"], input[name="email"]', EMAIL);
    await p.fill('input[type="password"]', SENHA);
    await p.click('button[type="submit"]');
    await p.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 90000 });
    await ctx.storageState({ path: estado });
  }
  // a área segura
  const cdp = await ctx.newCDPSession(p);
  let viaCdp = true;
  try { await cdp.send("Emulation.setSafeAreaInsetsOverride", { insets: { top: TOPO, bottom: BAIXO, left: 0, right: 0 } }); }
  catch { viaCdp = false; }
  // o CSS: o env() (se o CDP não simular) e, no app instalado, as unidades da janela com a altura curta
  await p.route(/\.css(\?|$)/, async (rota) => {
    const r = await rota.fetch();
    let t = await r.text();
    if (!viaCdp) t = t.replace(/env\(safe-area-inset-top(,[^)]*)?\)/g, `${TOPO}px`).replace(/env\(safe-area-inset-bottom(,[^)]*)?\)/g, `${BAIXO}px`).replace(/env\(safe-area-inset-(left|right)(,[^)]*)?\)/g, "0px");
    if (JANELA !== TELA.h) t = t.replace(/\b100dvh\b/g, `${JANELA}px`).replace(/\b100vh\b/g, `${JANELA}px`);
    await rota.fulfill({ response: r, body: t });
  });
  await p.addInitScript(({ janela, tela, instalado }) => {
    Object.defineProperty(navigator, "standalone", { configurable: true, get: () => instalado });
    Object.defineProperty(screen, "height", { configurable: true, get: () => tela.h });
    Object.defineProperty(screen, "width", { configurable: true, get: () => tela.w });
    if (janela === tela.h) return;
    Object.defineProperty(window, "innerHeight", { configurable: true, get: () => janela });
    // os fixos param no fim da janela (não no fim da tela), como no iOS: o <body> vira a caixa deles, com a altura da janela
    const st = document.createElement("style");
    st.textContent = `body { transform: translateZ(0); height: ${janela}px !important; min-height: 0 !important; overflow: visible !important; }`;
    document.addEventListener("DOMContentLoaded", () => document.head.appendChild(st));
  }, { janela: JANELA, tela: TELA, instalado: MODO === "instalado" });
  await p.goto(BASE + url, { waitUntil: "domcontentloaded", timeout: 180000 });
  await p.locator("[data-barra-app]").first().waitFor({ timeout: 150000 }).catch(() => log.push("sem barra"));
  // o app já hidratou (mede a barra em --tec-barra) e a tela saiu do carregando
  await p.waitForFunction(() => getComputedStyle(document.documentElement).getPropertyValue("--tec-barra").trim() !== "", null, { timeout: 120000 }).catch(() => log.push("sem --tec-barra"));
  await p.waitForFunction(() => !document.querySelector("[data-rolagem-app] main .animate-spin"), null, { timeout: 60000 }).catch(() => log.push("ainda carregando"));
  if (process.env.ESPERAR) await p.locator(process.env.ESPERAR).first().waitFor({ timeout: 120000 }).catch(() => log.push(`sem ${process.env.ESPERAR}`));
  await p.waitForTimeout(2500);
  if (rolar) {
    await p.evaluate(() => { const a = document.querySelector("[data-rolagem-app]"); (a || document.scrollingElement).scrollTop = 1e6; });
    await p.waitForTimeout(1200);
  }
  // só para o print: o indicador de início do iPhone (preso na tela, fora do <body>) e sem o botão do Next em desenvolvimento
  await p.evaluate(() => {
    const i = document.createElement("div");
    i.style.cssText = "position:fixed;left:50%;bottom:8px;width:134px;height:5px;margin-left:-67px;border-radius:3px;background:#111;z-index:9999;pointer-events:none";
    document.documentElement.appendChild(i);
    const s = document.createElement("style");
    s.textContent = "nextjs-portal { display: none !important; }";
    document.head.appendChild(s);
  });
  const m = await p.evaluate(({ tela }) => {
    const r = (s) => { const e = document.querySelector(s); return e ? e.getBoundingClientRect() : null; };
    const cap = r("[data-capsula-barra]"), nav = r("[data-barra-app]"), topo = r("[data-topo-app]"), area = r("[data-rolagem-app]");
    const h = document.querySelector("[data-topo-app]");
    const conteudoTopo = h ? Math.min(...[...h.children].map((c) => c.getBoundingClientRect().top)) : null;
    return {
      tecFundo: getComputedStyle(document.documentElement).getPropertyValue("--tec-fundo").trim() || "(sem)",
      janela: innerHeight, tela: tela.h,
      capsulaAteFimDaTela: cap && Math.round(tela.h - cap.bottom),
      navAteFimDaTela: nav && Math.round(tela.h - nav.bottom),
      topoDoCabecalho: topo && Math.round(topo.top),
      conteudoDoCabecalho: conteudoTopo && Math.round(conteudoTopo),
      areaQueRolaAteFim: area && Math.round(tela.h - area.bottom),
    };
  }, { tela: TELA });
  await p.screenshot({ path: saida });
  console.log(JSON.stringify({ modo: MODO, areaSeguraVia: viaCdp ? "CDP" : "CSS", ...m }));
  if (log.length) console.log(log.join("\n"));
  await b.close();
})().catch((e) => { console.error("ERRO", e.message); process.exit(1); });
