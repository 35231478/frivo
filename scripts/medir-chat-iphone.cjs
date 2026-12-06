// Hotfix do chat (06/12): mede e fotografa a tela do Chat num iPhone 393x852 simulado no WebKit (o motor do Safari),
// como o app INSTALADO (janela 47 pt mais curta que a tela, área segura 47 em cima e 34 embaixo) — a mesma simulação de
// scripts/medir-barra-iphone.cjs. Mede a distância da barra até o fim da tela, da caixa de escrever até a barra e se
// algum contêiner recorta a barra. Com "filtro": segura o título de uma OS, escolhe outra OS nos chips, uma OS sem
// mensagem e o X do filtro.
// Uso (app rodando, banco de demonstração; MODO=navegador para a janela do tamanho da tela):
//   BASE=http://localhost:3000 EMAIL=... SENHA=... node scripts/medir-chat-iphone.cjs <saida-prefixo> [filtro]
const { webkit } = require("playwright");
const BASE = process.env.BASE || "http://localhost:3000";
const EMAIL = process.env.EMAIL || "carlos@demo.test";
const SENHA = process.env.SENHA || "tecnico123";
const [, , saida, cena = "chat"] = process.argv;
const TELA = { w: 393, h: 852 }, TOPO = 47, BAIXO = 34;
const MODO = process.env.MODO || "instalado";
const JANELA = MODO === "instalado" ? TELA.h - TOPO : TELA.h;

(async () => {
  const b = await webkit.launch();
  const ctx = await b.newContext({ viewport: { width: TELA.w, height: TELA.h }, deviceScaleFactor: 2, hasTouch: true, isMobile: true,
    userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1" });
  const p = await ctx.newPage();
  p.setDefaultTimeout(180000);
  for (let i = 0; i < 6 && !/tecnico/.test(p.url()); i++) {
    await p.goto(`${BASE}/login`);
    await p.waitForLoadState("networkidle");
    await p.waitForTimeout(4000);
    await p.fill('input[type="email"]', EMAIL);
    await p.fill('input[type="password"]', SENHA);
    await p.click('button[type="submit"]');
    await p.waitForURL(/tecnico/, { timeout: 60000 }).catch(() => {});
  }
  await p.route(/\.css(\?|$)/, async (rota) => {
    const r = await rota.fetch();
    let t = await r.text();
    t = t.replace(/env\(safe-area-inset-top(,[^)]*)?\)/g, `${TOPO}px`).replace(/env\(safe-area-inset-bottom(,[^)]*)?\)/g, `${BAIXO}px`).replace(/env\(safe-area-inset-(left|right)(,[^)]*)?\)/g, "0px");
    if (JANELA !== TELA.h) t = t.replace(/\b100dvh\b/g, `${JANELA}px`).replace(/\b100vh\b/g, `${JANELA}px`);
    await rota.fulfill({ response: r, body: t });
  });
  await p.addInitScript(({ janela, tela, instalado }) => {
    Object.defineProperty(navigator, "standalone", { configurable: true, get: () => instalado });
    Object.defineProperty(screen, "height", { configurable: true, get: () => tela.h });
    Object.defineProperty(screen, "width", { configurable: true, get: () => tela.w });
    if (janela === tela.h) return;
    Object.defineProperty(window, "innerHeight", { configurable: true, get: () => janela });
    // a área visível do iPhone instalado também é a da janela (sem o teclado)
    if (window.visualViewport) Object.defineProperty(window.visualViewport, "height", { configurable: true, get: () => janela });
    const st = document.createElement("style");
    st.textContent = `body { transform: translateZ(0); height: ${janela}px !important; min-height: 0 !important; overflow: visible !important; }`;
    document.addEventListener("DOMContentLoaded", () => document.head.appendChild(st));
  }, { janela: JANELA, tela: TELA, instalado: MODO === "instalado" });
  await p.goto(`${BASE}/tecnico?ver=chat&c=principal`, { waitUntil: "domcontentloaded" });
  await p.waitForSelector("[data-mensagem]");
  await p.waitForFunction(() => getComputedStyle(document.documentElement).getPropertyValue("--tec-barra").trim() !== "");
  await p.waitForTimeout(2500);
  await p.evaluate(() => {
    const i = document.createElement("div");
    i.style.cssText = "position:fixed;left:50%;bottom:8px;width:134px;height:5px;margin-left:-67px;border-radius:3px;background:#111;z-index:9999;pointer-events:none";
    document.documentElement.appendChild(i);
    const s = document.createElement("style");
    s.textContent = "nextjs-portal { display: none !important; }";
    document.head.appendChild(s);
  });
  const medir = (rotulo) => p.evaluate(({ tela, rotulo }) => {
    const r = (s) => { const e = document.querySelector(s); return e ? e.getBoundingClientRect() : null; };
    const nav = r("[data-barra-app]"), cap = r("[data-capsula-barra]"), esc = r("[data-escrever]"), conv = r("[data-chat-conversa]");
    // a barra recortada: algum ancestral dela (ou da tela do chat) que corta o que passa do seu fim
    const recortes = [];
    for (const sel of ["[data-barra-app]"]) {
      let e = document.querySelector(sel)?.parentElement;
      const alvo = document.querySelector(sel)?.getBoundingClientRect();
      while (e && alvo) {
        const cs = getComputedStyle(e), b = e.getBoundingClientRect();
        if ((cs.overflow !== "visible" || cs.overflowY !== "visible") && b.bottom < alvo.bottom - 0.5 && e !== document.documentElement && e !== document.body) recortes.push(`${e.tagName}.${[...e.classList].slice(0, 2).join(".")} termina em ${Math.round(b.bottom)}`);
        e = e.parentElement;
      }
    }
    const rotulos = [...document.querySelectorAll("[data-nav]")].map((x) => Math.round(x.getBoundingClientRect().bottom));
    return {
      cena: rotulo, tecFundo: getComputedStyle(document.documentElement).getPropertyValue("--tec-fundo").trim(), janela: innerHeight, tela: tela.h,
      navAteFimDaTela: nav && Math.round(tela.h - nav.bottom), capsulaAteFimDaTela: cap && Math.round(tela.h - cap.bottom),
      escreverAteBarra: esc && nav && Math.round(nav.top - esc.bottom), chatAteBarra: conv && nav && Math.round(nav.top - conv.bottom),
      rotulosAte: Math.max(...rotulos), recortes,
      filtro: document.querySelector("[data-filtro-os-rotulo]")?.textContent ?? null,
      titulos: [...document.querySelectorAll("[data-titulo-trecho]")].map((t) => t.textContent).slice(-3),
      vazio: document.querySelector("[data-sem-mensagens-os]")?.textContent ?? null,
      mensagens: document.querySelectorAll("[data-mensagem]").length,
    };
  }, { tela: TELA, rotulo });
  const out = [];
  out.push(await medir("chat"));
  await p.screenshot({ path: `${saida}-chat.png` });
  if (cena === "filtro") {
    // segura o título de um trecho com OS (o filtro liga) e escolhe outra OS embaixo
    const titulo = p.locator("[data-abrir-os-trecho]:not([data-abrir-os-trecho='sem-os'])").last();
    await titulo.dispatchEvent("contextmenu");
    await p.waitForSelector("[data-filtro-os]");
    await p.waitForTimeout(500);
    out.push(await medir("filtro-ligado"));
    await p.screenshot({ path: `${saida}-filtro.png` });
    const filtrada = await p.getAttribute("[data-filtro-os]", "data-filtro-os");
    const outra = p.locator(`[data-os-opcao]:not([data-os-opcao='${filtrada}']):not([data-os-opcao='sem-os'])`).first();
    await outra.click();
    await p.waitForTimeout(600);
    out.push(await medir("outra-os-no-chip"));
    await p.screenshot({ path: `${saida}-filtro-outra-os.png` });
    // uma OS dos chips sem mensagem na conversa (senão, "Sem OS")
    const semMensagem = await p.evaluate(() => {
      const ids = [...document.querySelectorAll("[data-os-opcao]")].map((e) => e.getAttribute("data-os-opcao")).filter((x) => x !== "sem-os");
      return ids.at(-1) ?? "sem-os";
    });
    if (await p.$(`[data-os-opcao='${semMensagem}']`)) {
      await p.click(`[data-os-opcao='${semMensagem}']`);
      await p.waitForTimeout(600);
      out.push(await medir("sem-os-no-chip"));
      await p.screenshot({ path: `${saida}-filtro-vazio.png` });
    }
    await p.click("[data-limpar-filtro-os]");
    await p.waitForTimeout(600);
    out.push(await medir("x-do-filtro"));
  }
  for (const o of out) console.log(JSON.stringify(o));
  await b.close();
})().catch((e) => { console.error("ERRO", e.message); process.exit(1); });
