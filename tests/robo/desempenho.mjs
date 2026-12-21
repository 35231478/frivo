/**
 * Robô de varredura: desempenho (suíte própria, mesmo relatório, achados ROBO-xx).
 *
 *  - Telas: cada tela de cada perfil (as de detalhe com um registro de cada tipo do seed) é aberta no navegador, em 1440.
 *    Conta o tempo até a tela estar pronta (load e o <main> na tela); mais de 3 s é achado. O detalhe separa o tempo do
 *    servidor (até o primeiro byte: as consultas e a montagem da página) do tempo do navegador (JS, imagens).
 *  - Consultas: cada GET da API (as de registro com um registro do seed) é chamada como administrador; mais de 1 s é
 *    "consulta lenta" (3 s para exportação, PDF e relatório, que montam arquivo).
 * Cada medida que estoura é refeita uma vez e vale a menor (um soluço do servidor não vira achado).
 *
 * Uso: node tests/robo/desempenho.mjs [--sem-servidor] [--modo completo|rapido] [--relatorio dir] [--saida dir]
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { carregarPlaywright } from "../e2e/ambiente.mjs";
import { exigirBancoDeTeste, exigirEnderecoDeTeste } from "./seguranca.mjs";
import { subirServidor } from "./servidor.mjs";
import { entrarNaApi } from "./api.mjs";
import { novoContexto, entrar } from "./navegador.mjs";
import { gravarSuite } from "./suites.mjs";
import { descobrirRotas } from "./rotas.mjs";
import { handlersDaApi, montarUrl, API_FORA, ID_FALSO } from "./permissoes-api.mjs";
import { PERFIS, SENHA_DEMO } from "./perfis.mjs";

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.resolve(AQUI, "../..");
/** O limite do pedido: tela que demora mais de 3 s. */
export const LIMITE_TELA_MS = 3000;
/** Consulta da API: 1 s; a que monta arquivo (exportação, PDF, relatório) tem 3 s. */
export const LIMITE_API_MS = 1000;
export const LIMITE_ARQUIVO_MS = 3000;
const MONTA_ARQUIVO = /exporta|pdf|xml|zip|relatorio|planilha|danfe|backup|download|modelo/i;
/** GETs que não se mede: streaming, ou fora do sistema (as mesmas que a suíte de permissões deixa de fora). */
const API_NAO_MEDIR = /\/exportar-dados\/|\/eventos(\/|$)|\/stream(\/|$)/;

/** O limite de um GET da API. */
export const limiteDaApi = (rota) => (MONTA_ARQUIVO.test(rota) ? LIMITE_ARQUIVO_MS : LIMITE_API_MS);

/**
 * As telas a medir de um perfil: as estáticas e as de detalhe que o seed resolve (sem id falso).
 * @returns {{ padrao: string, url: string }[]}
 */
export function telasDoPerfil(rotas, perfil, ids, rapido = false) {
  if (rapido) return perfil.principais.map((/** @type {string} */ url) => ({ padrao: url, url }));
  /** @type {{ padrao: string, url: string }[]} */
  const lista = [];
  for (const r of rotas.filter((x) => perfil.areas.includes(x.area))) {
    if (!r.dinamica) { lista.push({ padrao: r.padrao, url: r.padrao }); continue; }
    if (r.padrao.includes("[...") || !ids) continue;
    const { url } = montarUrl(r.padrao, ids);
    if (!url.includes(ID_FALSO) && !url.includes("/robo/") && !/\[/.test(url)) lista.push({ padrao: r.padrao, url });
  }
  return lista;
}

/** Os GETs da API a medir: sem os de fora, sem streaming, e os de registro só com um registro de verdade. */
export function getsDaApi(handlers, ids) {
  const vistos = new Set();
  const lista = [];
  for (const h of handlers) {
    if (h.metodo !== "GET" || API_FORA.test(h.rota) || API_NAO_MEDIR.test(h.rota) || vistos.has(h.rota)) continue;
    vistos.add(h.rota);
    const { url } = montarUrl(h.rota, ids);
    if (url.includes(ID_FALSO) || url.includes("/robo")) continue;
    lista.push({ rota: h.rota, url });
  }
  return lista;
}

/** "1,2 s" */
export const seg = (ms) => `${(ms / 1000).toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} s`;

function opcoes(argv) {
  const o = { porta: 3399, saida: path.join(AQUI, "saida"), relatorio: path.join(RAIZ, "docs/varredura/robo"), modo: "completo" };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i], v = () => argv[++i];
    if (a === "--porta") o.porta = Number(v());
    else if (a === "--sem-servidor") o.semServidor = true;
    else if (a === "--modo") o.modo = v();
    else if (a === "--saida") o.saida = path.resolve(v());
    else if (a === "--relatorio") o.relatorio = path.resolve(v());
  }
  return o;
}

async function main() {
  const o = opcoes(process.argv.slice(2));
  const rapido = o.modo === "rapido";
  exigirBancoDeTeste(process.env.DATABASE_URL);
  const dados = JSON.parse(fs.readFileSync(path.join(o.saida, "empresa-b.json"), "utf8"));
  const idsA = dados.empresaA.ids;
  const pw = await carregarPlaywright();
  if (!pw) throw new Error("Playwright não encontrado.");
  let servidor;
  if (o.semServidor) {
    const base = (process.env.ROBO_BASE_URL ?? "").replace(/\/$/, "");
    exigirEnderecoDeTeste(base);
    servidor = { base, parar: () => {} };
  } else servidor = await subirServidor({ porta: o.porta, pastaSaida: o.saida });
  const base = servidor.base;
  const inicio = Date.now();
  const verificacoes = [];
  const medidas = [];
  const log = (m) => console.log(`[desempenho] ${m}`);
  const ok = (grupo, etapa, detalhe) => verificacoes.push({ grupo, etapa, ok: true, detalhe });
  const falha = (grupo, etapa, detalhe, severidade = "Média") => { verificacoes.push({ grupo, etapa, ok: false, detalhe, severidade }); log(`${grupo} › ${etapa}: ${detalhe}`); };

  const rotas = descobrirRotas(path.join(RAIZ, "app"));
  const browser = await pw.chromium.launch();
  try {
    // 1) Telas, por perfil
    const perfis = PERFIS.filter((p) => p.login && (!rapido || ["admin", "tecnico", "portal-admin"].includes(p.id)));
    for (const perfil of perfis) {
      let estado;
      try { ({ storageState: estado } = await entrar(browser, base, perfil, SENHA_DEMO)); }
      catch (e) { falha(`telas: ${perfil.nome}`, "entrar", String(e.message).slice(0, 160), "Alta"); continue; }
      const ctx = await novoContexto(browser, { tela: "1440", storageState: estado, base, controle: { escrita: "bloqueada", foraBloqueadas: new Set() } });
      const page = await ctx.newPage();
      const grupo = `telas: ${perfil.nome}`;
      // o financeiro só nas telas dele: as outras já são do administrador
      const telas = telasDoPerfil(rotas, perfil, perfil.areas.includes("interno") || perfil.areas.includes("tecnico") ? idsA : null, rapido)
        .filter((t) => rapido || perfil.explorar(t.url));
      // a primeira tela aquece o servidor (cache de rotas e conexões): não entra na conta
      await page.goto(base + (perfil.principais[0] ?? "/"), { waitUntil: "load", timeout: 60_000 }).catch(() => {});
      let dentro = 0, pulei = 0;
      const medir = async (url) => {
        const t0 = Date.now();
        let resp = null;
        try { resp = await page.goto(base + url, { waitUntil: "load", timeout: 30_000 }); }
        catch (e) {
          // a tela redirecionou sozinha (sem permissão, meta refresh): vale a tela final
          if (!/interrupted by another navigation|net::ERR_ABORTED/.test(String(e.message))) throw e;
          await page.waitForLoadState("load", { timeout: 30_000 }).catch(() => {});
        }
        // pronta: o <main> na tela (as telas de impressão não têm <main>: basta o texto)
        await page.waitForFunction(() => document.querySelector("main") || document.body.innerText.trim().length > 40, null, { timeout: 15_000 }).catch(() => {});
        const ms = Date.now() - t0;
        const nav = await page.evaluate(() => { const n = performance.getEntriesByType("navigation")[0]; return n ? { servidor: n.responseStart - n.requestStart } : null; }).catch(() => null);
        return { ms, servidor: Math.round(nav?.servidor ?? 0), status: resp?.status() ?? 0, final: new URL(page.url()).pathname };
      };
      for (const t of telas) {
        let m;
        try {
          m = await medir(t.url);
          if (m.ms > LIMITE_TELA_MS) { const m2 = await medir(t.url); if (m2.ms < m.ms) m = m2; }
        } catch (e) {
          falha(grupo, t.padrao, `não abriu em 30 s (${String(e.message).split("\n")[0].slice(0, 100)})`);
          continue;
        }
        if (m.final !== t.url.split("?")[0] && /login|sem-permissao/.test(m.final)) { pulei++; continue; } // não é tela deste perfil
        medidas.push({ tipo: "tela", perfil: perfil.id, padrao: t.padrao, url: t.url, ms: m.ms, servidorMs: m.servidor, status: m.status });
        if (m.ms > LIMITE_TELA_MS) {
          const onde = m.servidor > m.ms / 2 ? "a maior parte no servidor (consultas e montagem da página)" : "a maior parte no navegador (JS, imagens)";
          falha(grupo, t.padrao, `${seg(m.ms)} para abrir (servidor ${seg(m.servidor)}; ${onde})`);
        } else dentro++;
      }
      ok(grupo, "telas dentro de 3 s", `${dentro} de ${telas.length - pulei} telas${pulei ? ` (${pulei} redirecionam: não são deste perfil)` : ""}`);
      await ctx.close();
    }

    // 2) Consultas da API (administrador)
    if (!rapido) {
      const admin = await entrarNaApi(pw.request, base, "marina@polarclima.exemplo");
      try {
        const gets = getsDaApi(handlersDaApi(path.join(RAIZ, "app/api")), idsA);
        let dentro = 0;
        const medir = async (url) => {
          const t0 = Date.now();
          const r = await admin.get(url, { failOnStatusCode: false, maxRedirects: 0, timeout: 30_000 });
          await r.body().catch(() => null);
          return { ms: Date.now() - t0, status: r.status() };
        };
        for (const g of gets) {
          const limite = limiteDaApi(g.rota);
          let m;
          try {
            m = await medir(g.url);
            if (m.ms > limite) { const m2 = await medir(g.url); if (m2.ms < m.ms) m = m2; }
          } catch (e) { falha("consultas da API", `GET ${g.rota}`, `não respondeu em 30 s`); continue; }
          medidas.push({ tipo: "api", rota: g.rota, url: g.url, ms: m.ms, status: m.status });
          if (m.ms > limite && m.status < 400) falha("consultas da API", `GET ${g.rota}`, `consulta lenta: ${seg(m.ms)} (limite ${seg(limite)})`);
          else dentro++;
        }
        ok("consultas da API", "consultas dentro do limite", `${dentro} de ${gets.length} GETs`);
      } finally { await admin.dispose(); }
    }
  } finally {
    await browser.close();
    fs.mkdirSync(path.join(o.saida, "desempenho"), { recursive: true });
    fs.writeFileSync(path.join(o.saida, "desempenho", "medidas.json"), JSON.stringify(medidas.sort((a, b) => b.ms - a.ms), null, 2));
    const porTela = new Map();
    for (const m of medidas.filter((x) => x.tipo === "tela").sort((a, b) => b.ms - a.ms)) if (!porTela.has(m.padrao)) porTela.set(m.padrao, m);
    const lentas = [...porTela.values()].slice(0, 10);
    if (lentas.length) ok("as 10 telas mais lentas", "ranking", lentas.map((m) => `${m.padrao} ${seg(m.ms)}`).join(" · "));
    const descricao = [
      `Cada tela de cada perfil (as de detalhe com um registro de cada tipo do seed) é aberta em 1440 e cronometrada até estar pronta; mais de ${LIMITE_TELA_MS / 1000} s é achado, com o tempo do servidor separado do tempo do navegador. Cada GET da API é chamado como administrador: mais de ${LIMITE_API_MS / 1000} s é consulta lenta (${LIMITE_ARQUIVO_MS / 1000} s para exportação, PDF e relatório).`,
      "A medida que estoura é refeita uma vez e vale a menor. Os tempos são do servidor do robô (next start na máquina do CI, base de QA): servem para comparar telas entre si e rodadas entre si, não como tempo de produção. Todas as medidas ficam no artefato, em `desempenho/medidas.json`.",
    ].join("\n\n");
    const { json } = gravarSuite([o.relatorio, o.saida], "desempenho", { titulo: "desempenho", descricao, modo: o.modo, inicio, verificacoes });
    log(`fim: ${json.resumo.verificacoes} verificações, ${json.resumo.achados} achados`);
    await servidor.parar();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => { console.error("[desempenho]", e); process.exit(2); });
}
