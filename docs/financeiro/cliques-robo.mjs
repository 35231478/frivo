// Conta cliques, campos e telas de cada tarefa do financeiro no Frivo (docs/financeiro/cliques-conta-azul.md).
// Só contra um servidor local, com dados fictícios.
//
//   node docs/financeiro/cliques-robo.mjs <saida.json> [01,02,...]
//   node docs/financeiro/cliques-robo.mjs --tabela <saida.csv> <antes.json...> [--depois <depois.json...>]
//
// E2E_BASE_URL (padrão http://localhost:3120), E2E_ADMIN, E2E_SENHA, E2E_PRINTS (pasta: guarda um print no fim de cada tarefa).
import { createRequire } from "node:module";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { TAREFAS } from "./cliques-tarefas.mjs";

const { chromium } = createRequire(import.meta.url)("playwright");
export const BASE = process.env.E2E_BASE_URL ?? "http://localhost:3120";
if (!/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(BASE)) throw new Error("Só contra um servidor local.");
const QUEM = { email: process.env.E2E_ADMIN ?? "", senha: process.env.E2E_SENHA ?? "" };
const PRINTS = process.env.E2E_PRINTS;
const LARGURAS = [{ w: 1440, h: 900 }, { w: 390, h: 844 }].filter((l) => !process.env.E2E_LARGURA || String(l.w) === process.env.E2E_LARGURA);

/** Uma tarefa em andamento: cada clique, campo e tela nova passa por aqui. */
class Contador {
  constructor(pg, w) { Object.assign(this, { pg, w, celular: w < 768, cliques: 0, campos: 0, telas: 0, passos: [], espera: 0, vistas: new Set() }); }
  /** A tela é o endereço mais as janelas abertas por cima. O calendário e os menus não são tela. */
  async onde() {
    return this.pg.evaluate(() => {
      const visivel = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
      const nome = (e) => e.getAttribute("aria-label") || document.getElementById(e.getAttribute("aria-labelledby") ?? "")?.textContent || "janela";
      return [location.pathname, ...[...document.querySelectorAll('[role="dialog"],[role="alertdialog"]')].filter((e) => visivel(e) && !e.closest("nav,aside") && !/^Escolher a data|^Menu/.test(nome(e))).map((e) => "janela: " + nome(e).trim().replace(/\s+/g, " "))];
    });
  }
  /** Espera a tela assentar (sem mudança por 300 ms) e devolve o tempo gasto sem essa folga. */
  async assentar(t0 = Date.now()) {
    for (let i = 0; i < 40; i++) {
      const quieta = await this.pg.evaluate(() => new Promise((ok) => {
        const FOLGA = 300, LIMITE = 8000, ini = performance.now(); let ult = ini;
        const m = new MutationObserver((l) => { if (l.some((x) => !x.target.closest?.("[data-relogio],[aria-live]"))) ult = performance.now(); });
        m.observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ["class", "open", "aria-busy", "aria-expanded", "disabled"] });
        const ver = () => {
          const agora = performance.now(), ocupada = !!document.querySelector(".animate-spin, .animate-pulse, [aria-busy=true]");
          if ((agora - ult > FOLGA && !ocupada) || agora - ini > LIMITE) { m.disconnect(); ok(true); } else setTimeout(ver, 40);
        };
        ver();
      })).catch(() => false);
      if (quieta) break;
      await this.pg.waitForTimeout(100);
    }
    this.espera += Math.max(0, Date.now() - t0 - 300);
  }
  /** Um clique que mostra algo novo vale uma tela, mesmo que a página nova já venha com a janela aberta */
  async contarTelas() {
    const novas = (await this.onde()).filter((t) => !this.vistas.has(t));
    if (!novas.length) return;
    for (const t of novas) this.vistas.add(t);
    this.telas++; this.passos.push(`[tela ${novas.at(-1).replace(/\/c[a-z0-9]{20,}/g, "/…")}]`);
  }
  /** `vai`: o endereço para onde o clique leva (a página do servidor chega depois do clique) */
  async clicar(alvo, nome, vai) {
    const l = (typeof alvo === "string" ? this.pg.locator(alvo) : alvo).filter({ visible: true }).first();
    await l.waitFor({ timeout: 6000 });
    await l.evaluate((e) => { if (!e.closest("[role=menu]")) e.scrollIntoView({ block: "center" }); }).catch(() => {}); await this.pg.waitForTimeout(400); // rolar fecha os menus: rola antes, como a pessoa
    const t0 = Date.now();
    await l.click({ timeout: 6000 });
    this.cliques++; this.passos.push(nome);
    if (vai) await this.pg.waitForURL((u) => vai instanceof RegExp ? vai.test(u.pathname) : u.pathname === vai, { timeout: 15000, waitUntil: "commit" });
    await this.assentar(t0); await this.contarTelas();
  }
  /** Um campo preenchido (digitado ou escolhido na lista): conta como 1 campo, e não como clique, nos dois sistemas. */
  async campo(nome, fazer) { const t0 = Date.now(); await fazer(this.pg); this.campos++; this.passos.push(`campo ${nome}`); await this.assentar(t0); await this.contarTelas(); }
  digitar(alvo, valor, nome) { return this.campo(nome, async () => { const l = (typeof alvo === "string" ? this.pg.locator(alvo) : alvo).filter({ visible: true }).first(); await l.click(); await l.fill(valor); }); }
  /** Data digitada (o campo aceita dd/mm/aaaa) */
  data(rotulo, valor, nome) { return this.campo(nome, async (pg) => { const i = pg.getByLabel(rotulo, { exact: true }).filter({ visible: true }).first(); await i.click(); await i.fill(valor); await i.press("Tab"); }); }
  /** Escolhe num select comum */
  lista(alvo, texto, nome) { return this.campo(nome, async (pg) => { const l = pg.locator(`select${alvo}, ${alvo} select`).first(); await l.selectOption({ label: (await l.locator("option").allTextContents()).find((t) => t.includes(texto)) }); }); }
  /** Escolhe numa lista com busca (cliente, fornecedor, categoria, conta) */
  escolher(alvo, texto, nome) {
    return this.campo(nome, async (pg) => {
      const l = (typeof alvo === "string" ? pg.locator(alvo) : alvo).filter({ visible: true }).first();
      await l.click(); await pg.keyboard.type(texto, { delay: 5 });
      await pg.locator('[role="option"]').filter({ visible: true }).first().waitFor({ timeout: 8000 });
      const op = pg.locator('[role="option"]').filter({ visible: true, hasText: texto }).first();
      await op.waitFor({ timeout: 8000 }); await op.click();
    });
  }
  /** Achar a linha certa não conta em nenhum dos dois sistemas: a pessoa olha a lista. */
  async achar(texto) {
    const l = this.pg.locator("[data-linha-conta],[data-cartao-conta],[data-linha-extrato],[data-cartao-linha]").filter({ visible: true, hasText: texto }).first();
    for (let i = 0; i < 3 && !(await l.count()); i++) { // a busca digitada antes de a tela responder se perde: tenta de novo
      const b = this.pg.locator('main input[type="search"], main input[placeholder*="esquis"], main input[placeholder*="uscar"]').filter({ visible: true }).first();
      const t0 = this.espera; await b.fill(""); await b.fill(texto); await b.press("Enter"); await l.waitFor({ timeout: 3000 }).catch(() => {}); await this.assentar(); this.espera = t0;
    }
    await l.waitFor({ timeout: 6000 });
    return l;
  }
  /** Do Painel financeiro à tela do menu: 1 clique no computador; no celular, Mais e o item. */
  async menu(rotulo, href) {
    if (this.celular) await this.clicar(this.pg.locator("nav button", { hasText: "Mais" }), "Mais");
    await this.clicar(this.pg.locator(`nav a[href="${href}"], aside a[href="${href}"]`), `menu ${rotulo}`, href);
    if (!this.celular) { await this.pg.mouse.move(this.w - 60, 88); await this.pg.waitForTimeout(350); } // o menu aberto pelo mouse fecha ao sair dele
  }
  async acoes(linha) { await this.clicar(linha.locator('[data-acao="menu"]'), "Ações"); }
  item(id, nome) { return this.clicar(`[role=menu] [data-item="${id}"]`, nome); }
}

export async function api(pg, metodo, caminho, corpo) {
  const [st, j] = await pg.evaluate(async ([metodo, caminho, corpo]) => {
    const r = await fetch(caminho, { method: metodo, headers: corpo ? { "Content-Type": "application/json" } : {}, body: corpo ? JSON.stringify(corpo) : undefined });
    const t = await r.text(); try { return [r.status, JSON.parse(t)]; } catch { return [r.status, t.slice(0, 300)]; }
  }, [metodo, caminho, corpo]);
  if (st >= 400) throw new Error(`${metodo} ${caminho}: ${st} ${JSON.stringify(j).slice(0, 300)}`);
  return j;
}

async function main() {
  const [saida, filtro] = process.argv.slice(2);
  if (!saida) throw new Error("Diga o arquivo de saída.");
  const pedidas = (filtro ?? "").split(",").filter(Boolean);
  const nav = await chromium.launch(); const res = [];
  if (PRINTS) mkdirSync(PRINTS, { recursive: true });
  await Promise.all(LARGURAS.map(async ({ w, h }) => {
    const ctx = await nav.newContext({ viewport: { width: w, height: h }, hasTouch: w < 768, isMobile: w < 768, deviceScaleFactor: 1, timezoneId: "America/Sao_Paulo", locale: "pt-BR", acceptDownloads: true });
    const pg = await ctx.newPage(); pg.setDefaultTimeout(15000);
    await pg.goto(BASE + "/login"); await pg.fill('input[type="email"]', QUEM.email); await pg.fill('input[type="password"]', QUEM.senha);
    await Promise.all([pg.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 60000 }), pg.click('button[type="submit"]')]);
    for (const t of TAREFAS) {
      if (!t.frivo || (pedidas.length && !pedidas.includes(t.n))) continue;
      let c;
      try {
        await pg.goto(BASE + "/financeiro", { waitUntil: "load" });
        const marca = `Robô ${t.n} ${w} ${Date.now().toString(36)}`;
        const dado = t.preparar ? await t.preparar({ pg, api: (...a) => api(pg, ...a), marca, w }) : null;
        await pg.goto(BASE + "/financeiro", { waitUntil: "load" }); c = new Contador(pg, w); await c.assentar(); c.espera = 0;
        for (const x of await c.onde()) c.vistas.add(x); // a tela de partida não conta
        const t0 = Date.now();
        await t.frivo(c, { marca, dado, pg });
        const total = Date.now() - t0;
        if (t.conferir) await t.conferir({ pg, api: (...a) => api(pg, ...a), marca, dado });
        res.push({ n: t.n, w, ok: true, cliques: c.cliques, campos: c.campos, telas: c.telas, espera: c.espera, total, passos: c.passos });
      } catch (e) {
        res.push({ n: t.n, w, ok: false, erro: String(e.message).split("\n").slice(0, 3).join(" "), cliques: c?.cliques, campos: c?.campos, telas: c?.telas, passos: c?.passos });
      }
      const u = res.at(-1);
      console.log(t.n, w, u.ok ? "ok" : "FALHOU", `cliques ${u.cliques} campos ${u.campos} telas ${u.telas} espera ${u.espera ?? "-"}ms |`, (u.passos ?? []).join(" > "), u.erro ?? "");
      if (u.ok && !t.conferir) u.semConferencia = true;
      if (PRINTS) await pg.screenshot({ path: `${PRINTS}/${t.n}-${w}.png` }).catch(() => {});
      writeFileSync(saida, JSON.stringify(res, null, 1));
    }
  }));
  await nav.close();
}

// ---- A tabela: node docs/financeiro/cliques-robo.mjs --tabela <saida.csv> <medida.json> [...] ----
/** Tempo da pessoa pelo modelo de teclas (KLM): 2,65 s por clique (pensar, apontar, apertar) e 5,45 s por campo (mais ~10 teclas). É estimativa, igual nos dois lados. */
const pessoa = (cliques, campos) => cliques * 2.65 + campos * 5.45;
const n1 = (n) => n.toFixed(1).replace(".", ",");
function tabela(saida, arquivos) {
  const med = {};
  const corte = arquivos.indexOf("--depois"); const depois = {};
  const ler = (as, em) => { for (const a of as) for (const r of JSON.parse(readFileSync(a, "utf8"))) em[`${r.n}-${r.w}`] = r; };
  ler(corte < 0 ? arquivos : arquivos.slice(0, corte), med); if (corte >= 0) ler(arquivos.slice(corte + 1), depois);
  const cab = ["n", "tarefa", "ca_cliques", "ca_campos", "ca_telas", "ca_pessoa_s", "frivo1440_cliques", "frivo1440_campos", "frivo1440_telas", "frivo1440_sistema_s", "frivo1440_total_s", "frivo390_cliques", "frivo390_campos", "frivo390_telas", "frivo390_sistema_s", "frivo390_total_s", "resultado", "depois_1440", "depois_390", "resultado_depois", "correcao", "caminho_conta_azul", "caminho_frivo", "fonte_conta_azul", "observacao"];
  const cel = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const linhas = [cab.map(cel).join(";")];
  for (const t of TAREFAS) {
    const [d, m] = [med[`${t.n}-1440`], med[`${t.n}-390`]];
    const lado = (r) => !r ? ["", "", "", "", ""] : !r.ok ? ["não fecha", "", "", "", ""] : [r.cliques, r.campos, r.telas, n1(r.espera / 1000), n1(r.espera / 1000 + pessoa(r.cliques, r.campos))];
    const perde = (r) => !r?.ok ? ["não fecha"] : [r.cliques > t.ca.cliques && "cliques", r.telas > t.ca.telas && "telas"].filter(Boolean);
    const veredito = (a, b) => { const p = a && b ? [...new Set([...perde(a), ...perde(b)])] : null; return p === null ? "a medir" : p.includes("não fecha") ? "perde: não fecha" : p.length ? `perde em ${p.join(" e ")}` : a.cliques < t.ca.cliques || a.telas < t.ca.telas ? "ganha" : "empata"; };
    const [dd, dm] = [depois[`${t.n}-1440`], depois[`${t.n}-390`]];
    const curto = (r) => !r ? "" : !r.ok ? "não fecha" : `${r.cliques} cliques, ${r.campos} campos, ${r.telas} telas, ${lado(r)[4]} s`;
    const campos = d?.ok && d.campos > t.ca.campos ? " (1 campo a mais)" : "";
    linhas.push([t.n, t.tarefa, t.ca.cliques, t.ca.campos, t.ca.telas, n1(pessoa(t.ca.cliques, t.ca.campos)), ...lado(d), ...lado(m),
      veredito(d, m) + campos, curto(dd), curto(dm), corte < 0 ? "" : veredito(dd, dm), t.lote ?? "",
      t.ca.caminho, (d?.passos ?? []).filter((x) => !x.startsWith("[")).join(" > "), `${t.ca.fonte} (${t.ca.base})`, t.obs ?? ""].map(cel).join(";"));
  }
  writeFileSync(saida, "\ufeff" + linhas.join("\r\n") + "\r\n");
}

if (process.argv[2] === "--tabela") tabela(process.argv[3], process.argv.slice(4));
else if (process.argv[1]?.endsWith("cliques-robo.mjs")) await main();
