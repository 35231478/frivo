// Refaz a conferência das telas do operacional contra a referência do Field: a ordem dos blocos, das abas e das colunas, os
// textos dos botões e dos menus, o que cada clique abre e como a tela fica depois de voltar. Cada conferência leva o número
// da linha de diferencas-field.csv, ou o bloco de igual-ao-field.md, que ela protege.
// Só contra um servidor local, com dados fictícios. O modo de usar está em regressao-field.md.
//
//   node docs/os-field/regressao-robo.mjs <saida.json> [cena,cena,...]
//   node docs/os-field/regressao-robo.mjs --tabela <tabela.csv> <saida.json[,saida.json...]> [dia aaaa-mm-dd]
//
// E2E_BASE_URL (padrão http://localhost:3120), E2E_BANCO (a base local), E2E_ADMIN, E2E_SENHA, E2E_LARGURA (1440 ou 390),
// E2E_PRINTS (pasta: guarda um print no fim de cada cena).
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { motivoBanco, motivoEndereco } from "../../tests/robo/seguranca.mjs";
import { CENAS as CENAS_FIELD, FORA_DO_ROBO } from "./regressao-casos.mjs";
import { CENAS_DESPACHO } from "./despacho-casos.mjs";

const BASE = process.env.E2E_BASE_URL ?? "http://localhost:3120";
const PRINTS = process.env.E2E_PRINTS;
const LARGURAS = [1440, 390].filter((w) => !process.env.E2E_LARGURA || String(w) === process.env.E2E_LARGURA);
const CENAS = [...CENAS_FIELD, ...CENAS_DESPACHO];
/** Quantas cenas ao mesmo tempo em cada largura */
const JUNTAS = Number(process.env.E2E_JUNTAS ?? 2);

const limpo = (s) => String(s ?? "").replace(/\s+/g, " ").trim();
export class Diferente extends Error {}

/** Uma tela em conferência */
class Tela {
  constructor(pg, w, dados, pessoa) { Object.assign(this, { pg, w, dados, pessoa, celular: w < 768 }); }
  exige(ok, motivo) { if (!ok) throw new Diferente(motivo); }
  async ir(rota) {
    await this.pg.goto(BASE + rota, { waitUntil: "load" });
    if (!this.celular) await this.pg.mouse.move(720, 4); // a página nova nasce com o ponteiro no canto, e ele abre o menu lateral por cima da tela
    await this.assentar();
  }
  /** Espera a tela ficar parada (nada muda por 250 ms) */
  async assentar(limite = 6000) {
    await this.pg.evaluate((limite) => new Promise((ok) => {
      const ini = performance.now(); let ult = ini;
      const m = new MutationObserver((l) => { if (l.some((x) => !x.target.closest?.("[data-relogio],[aria-live]"))) ult = performance.now(); });
      m.observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ["class", "open", "aria-busy", "disabled"] });
      const ver = () => {
        const agora = performance.now(), // com uma pergunta aberta, o botão que a abriu segue girando: a tela já está esperando a pessoa
          ocupada = !document.querySelector("[data-confirmacao]") && !!document.querySelector(".animate-spin, .animate-pulse, [aria-busy=true]");
        if ((agora - ult > 250 && !ocupada) || agora - ini > limite) { m.disconnect(); ok(); } else setTimeout(ver, 40);
      };
      ver();
    }), limite).catch(() => {});
  }
  /** O primeiro elemento à vista */
  l(alvo) { return (typeof alvo === "string" ? this.pg.locator(alvo) : alvo).filter({ visible: true }).first(); }
  async ha(alvo) { return (typeof alvo === "string" ? this.pg.locator(alvo) : alvo).filter({ visible: true }).count(); }
  async precisa(alvo, nome = String(alvo), ms = 3000) { await this.l(alvo).waitFor({ timeout: ms }).catch(() => {}); this.exige(await this.ha(alvo), `falta: ${nome}`); return this.l(alvo); }
  async clicar(alvo) { const l = this.l(alvo); await l.waitFor({ timeout: 5000 }); await l.click({ timeout: 5000 }); await this.assentar(); }
  botao(nome) { return this.pg.getByRole("button", { name: nome }); }
  async texto(alvo = "main") { return limpo(await this.l(alvo).innerText({ timeout: 5000 })); }
  /** Os textos à vista de cada elemento, na ordem em que a pessoa lê */
  async textos(alvo) {
    const l = (typeof alvo === "string" ? this.pg.locator(alvo) : alvo).filter({ visible: true });
    return (await l.evaluateAll((es) => es.map((e) => (e.innerText || "").trim() || e.getAttribute("aria-label") || e.getAttribute("title") || ""))).map(limpo);
  }
  /** Consulta ou ajusta a base local */
  sql(q) { return sql(q); }
  /** Todos os textos aparecem, nesta ordem (a tela tem até 3 s para terminar de montar) */
  async emOrdem(alvo, lista) {
    for (const fim = Date.now() + 3000; ;) {
      try { return await this.emOrdemJa(alvo, lista); } catch (e) { if (!(e instanceof Diferente) || Date.now() > fim) throw e; await this.pg.waitForTimeout(150); }
    }
  }
  async emOrdemJa(alvo, lista) {
    const t = (await this.texto(alvo)).toLowerCase(); let de = 0;
    for (const x of lista) {
      const i = t.indexOf(x.toLowerCase(), de);
      this.exige(i >= 0, t.includes(x.toLowerCase()) ? `"${x}" fora de ordem` : `falta "${x}"`);
      de = i + x.length;
    }
  }
  async sem(alvo, ...textos) { const t = await this.texto(alvo); for (const x of textos) this.exige(!t.includes(x), `apareceu "${x}"`); }
  igual(achado, esperado, oque) {
    const [a, b] = [achado, esperado].map((x) => (Array.isArray(x) ? x.join(" · ") : String(x)));
    this.exige(a.toLowerCase() === b.toLowerCase(), `${oque}: esperado "${b}", achado "${a}"`);
  }
  /** Os itens da lista vêm nesta ordem (pode haver outros no meio) */
  sequencia(achado, esperado, oque) {
    let de = 0; const a = achado.map((x) => x.toLowerCase());
    for (const x of esperado) { const i = a.indexOf(x.toLowerCase(), de); this.exige(i >= 0, `${oque}: falta "${x}" ou está fora de ordem (achado: ${achado.join(" · ")})`); de = i + 1; }
  }
  /** Os títulos das colunas, também no celular (a tabela existe e a tela mostra cartões) */
  async colunas() { return (await this.pg.locator("thead th[data-coluna]").evaluateAll((es) => es.map((e) => e.getAttribute("data-titulo-papel") || e.innerText || e.textContent))).map(limpo).filter((x) => x && !/^Selecionar/i.test(x)); }
  janela() { return this.pg.locator('[role="dialog"],[role="alertdialog"]').filter({ visible: true }).last(); }
  async fechar() { await this.pg.keyboard.press("Escape"); await this.assentar(1500); }
  /** Abre um menu e devolve os itens */
  async menu(alvo) {
    await this.clicar(alvo);
    const m = this.pg.locator('[role="menu"]').filter({ visible: true }).last(); await m.waitFor({ timeout: 5000 });
    return (await m.locator('[role^="menuitem"], a, button').evaluateAll((es) => es.map((e) => e.innerText))).map((x) => limpo(x)).filter(Boolean);
  }
  /** Os nomes dos filtros da gaveta, na ordem */
  async gaveta() {
    await this.clicar("[data-abrir-filtros]");
    await this.janela().waitFor({ timeout: 5000 });
    return this.janela();
  }
  async semRolagem() {
    const sobra = await this.pg.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    this.exige(sobra <= 1, `a página passa ${sobra} px da largura`);
  }
}

/** Consulta a base local: acha os registros que a conferência abre */
export function sql(q) {
  return execFileSync("psql", [process.env.E2E_BANCO, "-w", "-At", "-c", q], { encoding: "utf8" }).trim().split("\n").filter(Boolean).map((l) => l.split("|"));
}

async function main() {
  const [saida, filtro] = process.argv.slice(2);
  if (!saida) throw new Error("Diga o arquivo de saída.");
  const recusa = motivoEndereco(BASE) ?? motivoBanco(process.env.E2E_BANCO);
  if (recusa) throw new Error(recusa);
  if (PRINTS) mkdirSync(PRINTS, { recursive: true });
  const pedidas = (filtro ?? "").split(",").filter(Boolean);
  const cenas = CENAS.filter((c) => !pedidas.length || pedidas.includes(c.id));
  const dados = Object.fromEntries(Object.entries(DADOS).map(([k, q]) => [k, sql(q)[0]?.[0] ?? null]));
  const nav = await chromiumDaqui().launch(); const res = [];
  await Promise.all(LARGURAS.map(async (w) => {
    const entrar = async (email) => {
      const ctx = await nav.newContext({ viewport: { width: w, height: w < 768 ? 844 : 900 }, hasTouch: w < 768, isMobile: w < 768, timezoneId: "America/Sao_Paulo", locale: "pt-BR", acceptDownloads: true });
      await ctx.route((u) => !["localhost", "127.0.0.1"].includes(u.hostname), (r) => r.abort());
      const entrada = await ctx.newPage();
      await entrada.goto(BASE + "/login"); await entrada.fill('input[type="email"]', email); await entrada.fill('input[type="password"]', process.env.E2E_SENHA ?? "");
      await Promise.all([entrada.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 60000 }), entrada.click('button[type="submit"]')]);
      await entrada.close();
      return ctx;
    };
    const ctx = await entrar(process.env.E2E_ADMIN ?? "marina@polarclima.exemplo");
    /** Outra pessoa, na sessão dela (entra uma vez por largura) */
    const outras = new Map();
    const pessoa = async (email) => {
      if (!outras.has(email)) outras.set(email, entrar(email));
      const pg = await (await outras.get(email)).newPage(); pg.setDefaultTimeout(8000);
      return new Tela(pg, w, dados);
    };
    // As mais longas primeiro: nenhuma fica sozinha no fim segurando a volta
    const fila = cenas.filter((c) => !c.so || c.so === w).sort((a, b) => b.confere.length - a.confere.length);
    await Promise.all(Array.from({ length: JUNTAS }, async () => {
      for (let cena; (cena = fila.shift());) {
        const pg = await ctx.newPage(); pg.setDefaultTimeout(8000);
        const comeco = Date.now(), erros = []; pg.on("pageerror", (e) => erros.push(limpo(e.message).slice(0, 160)));
        const t = new Tela(pg, w, dados, pessoa); let parou = null;
        for (const [linhas, oque, conferir, so] of cena.confere) {
          if (so && so !== w) continue;
          let motivo = null; const inicio = Date.now();
          try { if (parou) throw new Diferente(`a cena parou antes: ${parou}`); await conferir(t, pg); } catch (e) { motivo = limpo(e.message).slice(0, 300); if (oque.startsWith("Abre")) parou ??= motivo; if (!(e instanceof Diferente)) motivo = `não fechou: ${motivo}`; }
          res.push({ cena: cena.id, tela: cena.tela, linhas: [linhas].flat().map(String), oque, w, ok: !motivo, motivo, ms: Date.now() - inicio });
          console.log(motivo ? "DIFERENTE" : "igual", w, cena.id, `[${[linhas].flat().join(" ")}]`, oque, motivo ? `| ${motivo}` : "");
        }
        res.push({ cena: cena.id, tela: cena.tela, linhas: [], oque: "Sem erro na página", w, ok: !erros.length, motivo: erros.join(" / ") || null });
        console.log("cena", w, cena.id, `${((Date.now() - comeco) / 1000).toFixed(1)} s`);
        if (erros.length) console.log("ERRO", w, cena.id, erros.join(" / "));
        if (PRINTS) await pg.screenshot({ path: `${PRINTS}/${cena.id}-${w}.png` }).catch(() => {});
        await pg.close(); await t.outra?.pg.close();
      }
    }));
    await ctx.close(); for (const c of outras.values()) await (await c).close();
  }));
  await nav.close();
  writeFileSync(saida, JSON.stringify(res, null, 1));
  const ruins = res.filter((r) => !r.ok);
  console.log(`${res.length} conferências, ${ruins.length} diferentes.`);
  process.exitCode = ruins.length ? 1 : 0;
}
const chromiumDaqui = () => createRequire(import.meta.url)("playwright").chromium;

const VISITA = "exists (select 1 from atividades_os a where a.ordem_servico_id = o.id and a.status =";
/** Os registros que as cenas abrem, achados na base da demonstração */
const DADOS = {
  concluida: "select id from ordens_servico where numero = 'OS-1306'",
  andamento: "select id from ordens_servico where numero = 'OS-1305'",
  agendada: `select o.id from ordens_servico o where o.status = 'AGENDADA' and ${VISITA} 'AGENDADA') order by o.numero limit 1`,
  equipamento: "select equipamento_id from ordens_servico where equipamento_id is not null order by numero limit 1",
  colaborador: "select id from tecnicos where nome = 'Rafael Moura'",
  veiculo: "select id from veiculos where placa = 'PLR0A01'",
  cliente: "select id from clientes where nome like 'Academia Movimento%' limit 1",
  orcamento: "select id from orcamentos order by criado_em desc, id limit 1",
  contrato: "select id from contratos where numero = 'CT-43'",
  clienteContrato: "select cliente_id from contratos where status = 'ATIVO' order by numero limit 1",
  marcadorCliente: "select 1 from cliente_marcador_vinculos limit 1",
  pmoc: "select id from pmocs order by criado_em limit 1",
};

// ---- A tabela ----
function tabela(destino, arquivos, dia = new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10)) {
  const res = arquivos.split(",").flatMap((a) => JSON.parse(readFileSync(a, "utf8")));
  const br = dia.split("-").reverse().join("/");
  const cel = (v) => { const s = String(v ?? ""); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const linhas = new Map();
  for (const r of res) for (const n of r.linhas) {
    const x = linhas.get(n) ?? { tela: r.tela, oque: [], 1440: [], 390: [], motivo: [] };
    if (!x.oque.includes(r.oque)) x.oque.push(r.oque);
    x[r.w].push(r.ok); if (r.motivo) x.motivo.push(`${r.w}: ${r.motivo}`);
    linhas.set(n, x);
  }
  for (const [n, { tela, oque, como }] of Object.entries(FORA_DO_ROBO)) if (!linhas.has(n)) linhas.set(n, { tela, oque: [oque], 1440: [], 390: [], motivo: [], como });
  const veredito = (v) => (!v.length ? "" : v.every(Boolean) ? "igual" : "diferente");
  const ordem = (n) => (/^\d+$/.test(n) ? Number(n) : 1000 + (n.charCodeAt(0) * 100) + Number(n.slice(1)));
  const corpo = [...linhas].sort((a, b) => ordem(a[0]) - ordem(b[0])).map(([n, x]) =>
    [n, x.tela, x.oque.join("; "), br, veredito(x[1440]) || (x.como ? "igual" : "só no celular"), veredito(x[390]) || (x.como ? "igual" : "só no computador"), x.motivo.join(" / ") || x.como || ""].map(cel).join(","));
  writeFileSync(destino, "\ufeffnúmero,tela,o que foi conferido,data,1440,390,observação\n" + corpo.join("\n") + "\n");
  console.log(`${corpo.length} linhas na tabela.`);
}

if (process.argv[2] === "--tabela") tabela(...process.argv.slice(3));
else if (process.argv[1]?.endsWith("regressao-robo.mjs")) await main();
