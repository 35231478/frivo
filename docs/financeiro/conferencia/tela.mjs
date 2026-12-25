// O navegador do robô da conferência: abre a tela, clica como a pessoa e diz o que achou (LEIA-ME.md).
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { lerPecas, lerPresos } from "./retrato.mjs";

const { chromium } = createRequire(import.meta.url)("playwright");
export const BASE = process.env.E2E_BASE_URL ?? "http://localhost:3300";
if (!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(BASE)) throw new Error("O robô só roda contra um servidor local.");
const QUEM = { email: process.env.E2E_ADMIN ?? "marina@polarclima.exemplo", senha: process.env.E2E_SENHA ?? "demo-prints-polar" };
let sessao; // a entrada, uma vez só: vale para todas as telas desta rodada
const FOTOS = process.env.E2E_PRINTS;

/** A linha não confere: o texto diz o que a tela mostra no lugar. */
export class Difere extends Error {}

export async function abrirNavegador() {
  const nav = await chromium.launch();
  const ctx = await nav.newContext({ locale: "pt-BR", timezoneId: "America/Sao_Paulo" });
  const pg = await ctx.newPage();
  await pg.goto(BASE + "/login");
  await pg.fill("input[type=email]", QUEM.email);
  await pg.fill("input[type=password]", QUEM.senha);
  await pg.click("button[type=submit]");
  await pg.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 60_000 });
  sessao = await ctx.storageState();
  await ctx.close();
  return nav;
}

const limpo = (s) => (s ?? "").replace(/\s+/g, " ").trim();

/** Uma tela aberta numa largura. Tudo o que a conferência de uma linha precisa passa por aqui. */
export class Tela {
  /** `deOutra`: usa o navegador já quente de outra tela da mesma largura (só a página é nova) */
  static async abrir(nav, largura = 1440, altura = largura < 500 ? 844 : 900, deOutra) {
    const ctx = deOutra?.ctx ?? await nav.newContext({
      viewport: { width: largura, height: altura }, locale: "pt-BR", timezoneId: "America/Sao_Paulo", acceptDownloads: true, reducedMotion: "reduce",
      ...(largura < 500 && { isMobile: true, hasTouch: true }), storageState: sessao,
    });
    if (!deOutra) await ctx.route((u) => !/^(localhost|127\.0\.0\.1)$/.test(u.hostname), (r) => r.abort());
    if (!deOutra) await ctx.addInitScript(() => { window.print = () => { window.__imprimiu = true; }; });
    const pg = await ctx.newPage();
    pg.setDefaultTimeout(8000);
    return new Tela(ctx, pg, largura);
  }
  constructor(ctx, pg, largura) { Object.assign(this, { ctx, pg, largura, erros: [] }); 
    // o que a tela ainda espera do servidor, sem o que o Next adianta por conta e sem o canal de avisos, que não fecha
    this.pedidos = new Set(); this.mexeu = 0;
    const conta = (r) => !(r.resourceType() === "eventsource" || r.headers()["next-router-prefetch"] || r.headers()["purpose"] === "prefetch" || r.resourceType() === "image" || /\/novidades\b/.test(r.url()));
    pg.on("request", (r) => { if (conta(r)) { this.pedidos.add(r); this.mexeu = Date.now(); } });
    for (const fim of ["requestfinished", "requestfailed"]) pg.on(fim, (r) => { if (this.pedidos.delete(r)) this.mexeu = Date.now(); });
    pg.on("framenavigated", (f) => { if (f === pg.mainFrame()) this.pedidos.clear(); });
    pg.on("pageerror", (e) => this.erros.push(String(e.message).slice(0, 200))); }
  fechar() { return this.ctx.close(); }
  fecharPagina() { return this.pg.close(); }

  /** Espera a tela assentar: rede quieta, nada carregando. */
  async pronta(folga = 250) {
    for (let i = 0; i < 100 && (this.pedidos.size || Date.now() - this.mexeu < 200); i++) await this.pg.waitForTimeout(50);
    await this.pg.waitForFunction(() => !document.querySelector(".animate-spin, .animate-pulse, [aria-busy=true]") && !/Carregando/.test(document.body?.innerText ?? ""), null, { timeout: 8000 }).catch(() => {});
    await this.pg.waitForTimeout(folga);
  }
  async ir(rota) {
    await this.pg.mouse.move(this.largura * 0.6, this.pg.viewportSize().height - 2); // longe do menu lateral, que abre com o mouse em cima
    await this.pg.goto(BASE + rota, { waitUntil: "domcontentloaded" }); await this.pronta();
    // na primeira página o navegador põe o mouse no canto, em cima do menu lateral, que abre por cima da tela: tira de lá
    await this.pg.mouse.move(this.largura * 0.6 + 3, this.pg.viewportSize().height - 3);
    await this.pg.waitForFunction(() => { const m = document.querySelector("[data-menu-lateral]"); return !m || (m.dataset.menuLateral !== "hover" && m.getBoundingClientRect().width < 80); }, null, { timeout: 3000 }).catch(() => {});
  }
  /** O primeiro que está à vista. Aceita seletor ou locator; `texto` filtra (string ou regex). */
  achar(alvo, texto) {
    let l = typeof alvo === "string" ? this.pg.locator(alvo) : alvo;
    if (texto !== undefined) l = l.filter({ hasText: texto });
    return l.filter({ visible: true });
  }
  async ha(alvo, texto) { return (await this.achar(alvo, texto).count()) > 0; }
  async quantos(alvo, texto) { return this.achar(alvo, texto).count(); }
  async clicar(alvo, texto) {
    const l = this.achar(alvo, texto).first();
    await l.waitFor({ timeout: 4000 });
    await l.evaluate((e) => { if (!e.closest("[role=menu]")) e.scrollIntoView({ block: "center" }); });
    await this.pg.waitForTimeout(120);
    await l.click();
    await this.pronta(300);
  }
  async texto(alvo = "main") { const l = this.achar(alvo).first(); await l.waitFor(); return limpo(await l.innerText()); }
  async textos(alvo) { return (await this.achar(alvo).allInnerTexts()).map(limpo).filter(Boolean); }
  /** Os títulos das colunas da tabela, na ordem. */
  async colunas(tabela = "main table") {
    return (await this.achar(tabela).first().locator("thead th").evaluateAll((l) => l.filter((e) => e.getBoundingClientRect().width > 1).map((e) => e.innerText))).map(limpo).filter(Boolean);
  }
  /** Abre um menu e devolve o texto dos itens, na ordem. Fica aberto; feche com esc(). */
  async menu(alvo, texto) {
    await this.clicar(alvo, texto);
    const itens = this.achar("[role=menuitem], [role=menuitemcheckbox], [role=menuitemradio], [role=option]");
    await itens.first().waitFor({ timeout: 2500 });
    return (await itens.allInnerTexts()).map(limpo);
  }
  /** Os itens do menu que está aberto agora (vazio se não há) */
  itensDoMenu() { return this.textos("[role=menuitem], [role=menuitemcheckbox], [role=menuitemradio]"); }
  async esc() { await this.pg.keyboard.press("Escape"); await this.pg.waitForTimeout(250); }
  /** O nome da janela, gaveta ou tela cheia aberta por cima; vazio se não há. */
  async janela() {
    return this.pg.evaluate(() => {
      const l = [...document.querySelectorAll('[role="dialog"],[role="alertdialog"]')].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; });
      const e = l.at(-1);
      if (!e) return "";
      return (document.getElementById(e.getAttribute("aria-labelledby") ?? "")?.innerText || e.querySelector("h1,h2,h3")?.innerText || e.getAttribute("aria-label") || "sem nome").replace(/\s+/g, " ").trim();
    });
  }
  rota() { const u = new URL(this.pg.url()); return u.pathname + u.search; }
  /** Rola a tela (a página ou a área que rola dentro dela). */
  async rolar(y) {
    await this.pg.evaluate((y) => {
      const rolam = [document.scrollingElement, ...document.querySelectorAll("main, main *, [role=dialog], [role=dialog] *")].filter((e) => e && e.scrollHeight > e.clientHeight + 40 && (e === document.scrollingElement || /auto|scroll/.test(getComputedStyle(e).overflowY)));
      rolam.sort((a, b) => b.scrollHeight - b.clientHeight - (a.scrollHeight - a.clientHeight));
      rolam[0]?.scrollTo({ top: y });
    }, y);
    await this.pg.waitForTimeout(450);
  }
  /** Está dentro da janela do navegador agora (serve para dizer que ficou preso depois de rolar). */
  async aVista(alvo, texto) {
    const l = this.achar(alvo, texto);
    for (const e of await l.all()) { const r = await e.boundingBox(); if (r && r.y >= -1 && r.y + Math.min(r.height, 20) <= this.pg.viewportSize().height) return true; }
    return false;
  }
  /** x, y, largura e altura do primeiro à vista. */
  async caixa(alvo, texto) { const l = this.achar(alvo, texto).first(); await l.waitFor(); return l.boundingBox(); }
  async estilo(alvo, prop) { const l = this.achar(alvo).first(); await l.waitFor(); return l.evaluate((e, p) => getComputedStyle(e)[p], prop); }
  /** Clica e devolve o nome do arquivo baixado. */
  async baixar(alvo, texto) {
    const [d] = await Promise.all([this.pg.waitForEvent("download", { timeout: 20_000 }), this.clicar(alvo, texto)]);
    return d.suggestedFilename();
  }
  pecas() { return this.pg.evaluate(lerPecas); }
  presos() { return this.pg.evaluate(lerPresos); }
  async foto(nome) { if (!FOTOS) return; mkdirSync(FOTOS, { recursive: true }); await this.pg.screenshot({ path: join(FOTOS, `${nome}-${this.largura}.png`) }); }

  // ───── o que a linha exige ─────
  certo(cond, senao) { if (!cond) throw new Difere(senao); }
  igual(achado, esperado, oque = "") {
    const [a, b] = [JSON.stringify(achado), JSON.stringify(esperado)];
    if (a !== b) throw new Difere(`${oque ? oque + ": " : ""}esperado ${b}, a tela tem ${a}`);
  }
  /** Os textos aparecem nessa ordem (pode haver outros no meio: o que o Frivo tem a mais fica). */
  ordem(lista, esperados, oque = "") {
    let i = -1;
    for (const e of esperados) {
      const j = lista.findIndex((x, k) => k > i && (e instanceof RegExp ? e.test(x) : x === e));
      if (j < 0) throw new Difere(`${oque ? oque + ": " : ""}falta ${e} na ordem; a tela tem ${JSON.stringify(lista)}`);
      i = j;
    }
  }
  async temTexto(re, alvo = "main") {
    const s = await this.texto(alvo);
    if (!(re instanceof RegExp ? re.test(s) : s.includes(re))) throw new Difere(`não aparece ${re}`);
  }
  async semTexto(re, alvo = "main") {
    const s = await this.texto(alvo); const a = re instanceof RegExp ? s.match(re)?.[0] : s.includes(re) && re;
    if (a) throw new Difere(`aparece ${JSON.stringify(a)}`);
  }
}
