#!/usr/bin/env node
// ROBÔ DE VARREDURA DO FRIVO — entra com cada perfil do seed de QA, passa por todas as telas (1440 e 390), clica em tudo
// e escreve o relatório de pontas soltas. Ver tests/robo/README.md.
//
//   node tests/robo/varredura.mjs --modo completo     (toda madrugada no CI; local: ~1 a 2 h)
//   node tests/robo/varredura.mjs --modo rapido       (o subconjunto do PR: telas principais de cada perfil)
//
// Opções: --perfis admin,tecnico  --porta 3399  --dev (next dev em vez do build)  --saida <pasta>  --relatorio <pasta>
//         --telas 390 (só o celular, ou 1440, só o computador: refazer a parte que faltou de uma rodada interrompida)
//         --limite-rotas N (para testar o próprio robô)  --rotas /a,/b (só estas, pelo padrão: refazer achados)  --sem-servidor (usa ROBO_BASE_URL já no ar; ver README)
//         --paralelo N (trilhas ao mesmo tempo; padrão 4 no completo, 2 no rápido)
//         --prazo M (minutos: passado o prazo, só checa as telas, sem cliques nem links; o relatório sai sempre)
//         --cenario normal|vazia|modulos|rede-lenta (os quatro perfis numa empresa vazia, numa empresa com os módulos
//           opcionais desligados ou com a internet lenta; relatório em relatorio-<cenario>.md; ver README)
import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { carregarPlaywright } from "../e2e/ambiente.mjs";
import { CENARIOS_EMPRESA, exigirBancoDeTeste, exigirEnderecoDeTeste } from "./seguranca.mjs";
import { subirServidor } from "./servidor.mjs";
import { descobrirRotas, resolverDinamicas, caminhoComTokenInexistente, regexDoPadrao } from "./rotas.mjs";
import { contarGiros, lerTela, monitorar, LINK_PROIBIDO } from "./checagens.mjs";
import { aplicarRedeLenta, novoContexto, entrar, REDE_LENTA } from "./navegador.mjs";
import { explorarTela, esperarEstilos, esperarHidratacao } from "./explorar.mjs";
import { caminhosDoBanco } from "./registros.mjs";
import { exercitarCadastro } from "./formularios.mjs";
import { PERFIS, SENHA_DEMO } from "./perfis.mjs";
import { montarRelatorio } from "./relatorio.mjs";
import { EXCECOES } from "./excecoes.mjs";

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.resolve(AQUI, "../..");

function opcoes(argv) {
  const o = { modo: "completo", cenario: "normal", prazo: null, paralelo: null, porta: 3399, dev: false, semServidor: false, perfis: null, telas: ["1440", "390"], limiteRotas: Infinity, saida: path.join(RAIZ, "tests/robo/saida"), relatorio: path.join(RAIZ, "docs/varredura/robo") };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const v = () => argv[++i];
    if (a === "--modo") o.modo = v();
    else if (a === "--porta") o.porta = Number(v());
    else if (a === "--dev") o.dev = true;
    else if (a === "--sem-servidor") o.semServidor = true;
    else if (a === "--perfis") o.perfis = v().split(",");
    else if (a === "--telas") o.telas = v().split(",");
    else if (a === "--limite-rotas") o.limiteRotas = Number(v());
    else if (a === "--rotas") o.rotas = v().split(",");
    else if (a === "--prazo") o.prazo = Number(v());
    else if (a === "--paralelo") o.paralelo = Number(v());
    else if (a === "--cenario") o.cenario = v();
    else if (a === "--saida") o.saida = path.resolve(v());
    else if (a === "--relatorio") o.relatorio = path.resolve(v());
    else throw new Error(`Opção desconhecida: ${a}`);
  }
  if (!["completo", "rapido"].includes(o.modo)) throw new Error("--modo completo | rapido");
  if (!o.telas.length || o.telas.some((t) => t !== "1440" && t !== "390")) throw new Error("--telas 1440 | 390 | 1440,390");
  if (!CENARIOS[o.cenario]) throw new Error(`--cenario ${Object.keys(CENARIOS).join(" | ")}`);
  // cada cenário tem a sua pasta de prints (um não apaga o do outro)
  if (o.cenario !== "normal" && !argv.includes("--saida")) o.saida = path.join(o.saida, o.cenario);
  o.paralelo ??= o.modo === "completo" ? 4 : 2; // completo: 4 perfis do escritório clicando em 1440 e 390
  return o;
}

/**
 * Os cenários difíceis: os quatro perfis do dia a dia (administrador, financeiro, supervisor e técnico) numa empresa sem
 * nenhum dado, numa empresa com os módulos opcionais desligados (tests/robo/seed-cenarios.ts) ou com a internet lenta
 * (cada pedido espera 400 ms e a banda é a de um 3G fraco). Neles, o robô espera mais pela resposta do clique e pelo
 * fim do "carregando", e não roda os cadastros (a empresa vazia continua vazia).
 */
const QUATRO_PERFIS = ["admin", "financeiro", "supervisor", "tecnico"];
const CENARIOS = {
  normal: { esperaMs: 1200, giroMs: 12_000, navegarMs: 60_000 },
  vazia: { empresa: "vazia", perfis: QUATRO_PERFIS, esperaMs: 1200, giroMs: 12_000, navegarMs: 60_000 },
  modulos: { empresa: "modulos", perfis: QUATRO_PERFIS, esperaMs: 1200, giroMs: 12_000, navegarMs: 60_000 },
  "rede-lenta": { rede: REDE_LENTA, perfis: QUATRO_PERFIS, esperaMs: 6000, giroMs: 30_000, navegarMs: 120_000 },
};

const MODO = {
  completo: { cliquesPorTela: 30, cliquesMoldura: 40, linksPorPerfil: 800, prints: 600, cadastros: true, prazo: 190 },
  rapido: { cliquesPorTela: 6, cliquesMoldura: 8, linksPorPerfil: 20, prints: 80, cadastros: false, prazo: 6 },
};

const slug = (s) => s.replace(/^\//, "").replace(/[^\w-]+/g, "_").slice(0, 60) || "raiz";
const commitAtual = () => { try { return execSync("git rev-parse --short HEAD", { cwd: RAIZ }).toString().trim(); } catch { return "?"; } };

async function main() {
  const o = opcoes(process.argv.slice(2));
  const cfg = MODO[o.modo];
  const cen = CENARIOS[o.cenario];
  const t0 = Date.now();
  const prazoMs = (o.prazo ?? cfg.prazo) * 60_000;
  let avisouPrazo = false;
  const noPrazo = () => {
    const ok = Date.now() - t0 < prazoMs;
    if (!ok && !avisouPrazo) { avisouPrazo = true; console.log("[robô] prazo esgotado: daqui em diante só as checagens de tela (sem cliques e sem links)"); }
    return ok;
  };
  // Travas antes de qualquer coisa: banco de teste local e endereço local
  exigirBancoDeTeste(process.env.DATABASE_URL);
  // limpa só o que é desta suíte: o seed do robô (empresa-b.json, catalogo-permissoes.json) e as outras suítes
  // também escrevem nesta pasta
  for (const f of ["prints", "relatorio.md", "relatorio.json", "servidor.log", "rede-bloqueada.jsonl"]) fs.rmSync(path.join(o.saida, f), { recursive: true, force: true });
  fs.mkdirSync(path.join(o.saida, "prints"), { recursive: true });

  const pw = await carregarPlaywright();
  if (!pw) throw new Error("Playwright não encontrado: `npm i --no-save playwright` (ou defina E2E_PLAYWRIGHT_DIR).");

  let servidor;
  if (o.semServidor) {
    const base = process.env.ROBO_BASE_URL ?? "";
    exigirEnderecoDeTeste(base);
    console.warn("[robô] --sem-servidor: o bloqueio de rede do SERVIDOR só vale se ele subiu com `npm run robo:servidor`.");
    servidor = { base: base.replace(/\/$/, ""), parar: () => {}, logRede: process.env.ROBO_REDE_LOG ?? "" };
  } else {
    console.log(`[robô] subindo o servidor (${o.dev ? "next dev" : "next start"}) na porta ${o.porta}...`);
    servidor = await subirServidor({ porta: o.porta, dev: o.dev, pastaSaida: o.saida });
  }
  const base = servidor.base;
  console.log(`[robô] no ar: ${base}`);

  const rotas = descobrirRotas(path.join(RAIZ, "app"));
  const porPadrao = new Map(rotas.map((r) => [r.padrao, r]));
  const padraoDe = (caminho) => {
    const limpo = caminho.split(/[?#]/)[0].replace(/\/$/, "") || "/";
    if (porPadrao.has(limpo)) return limpo;
    const r = rotas.filter((x) => x.dinamica).sort((a, b) => b.padrao.split("/").length - a.padrao.split("/").length).find((x) => regexDoPadrao(x.padrao).test(limpo));
    return r?.padrao ?? limpo;
  };

  const achados = [];
  const cadastros = [];
  const visitadas = new Set();
  const hrefsVistos = new Set();
  // as telas de detalhe a que nenhum link leva: um registro de cada tipo, do banco (só na empresa de demonstração)
  const doBanco = o.modo === "completo" && !o.rotas && !cen.empresa ? await caminhosDoBanco() : [];
  const foraNavegador = new Set();
  let telasAbertas = 0, cliques = 0, nPrints = 0, escritasBloqueadas = 0, foraPorRegra = 0;
  const resumoPerfis = [];

  const browser = await pw.chromium.launch();
  const perfis = PERFIS
    .filter((p) => (!o.perfis || o.perfis.includes(p.id)) && (!cen.perfis || cen.perfis.includes(p.id)))
    .map((p) => (cen.empresa ? { ...p, email: CENARIOS_EMPRESA[cen.empresa].usuarios[p.id] } : p));
  const porPerfil = new Map(); // estado compartilhado entre as trilhas de um perfil
  const trilhas = [];
  try {
    // 1. entra com cada perfil (um login só por perfil: a sessão serve às duas larguras e a todas as trilhas)
    for (const perfil of perfis) {
      const resumo = { id: perfil.id, nome: perfil.nome, telas: {}, cliques: 0, obs: "" };
      resumoPerfis.push(resumo);
      let storageState;
      if (perfil.login) {
        try {
          ({ storageState } = await entrar(browser, base, perfil, SENHA_DEMO));
        } catch (e) {
          resumo.obs = `não conseguiu entrar: ${String(e.message).slice(0, 160)}`;
          achados.push({ tipo: "erro-servidor", perfil: perfil.id, tela: "1440", padrao: perfil.login, caminho: perfil.login, modulo: "entrada", detalhe: `login do perfil ${perfil.nome} falhou: ${String(e.message).slice(0, 200)}` });
          continue;
        }
      }
      const doPerfil = rotas.filter((r) => perfil.areas.includes(r.area));
      let fila;
      if (o.modo === "rapido") fila = perfil.principais.slice();
      else fila = doPerfil.filter((r) => !r.dinamica).map((r) => r.padrao);
      if (perfil.tokensInexistentes && o.modo === "completo") {
        fila.push(...doPerfil.filter((r) => r.dinamica && /\[(token|codigo)\]/.test(r.padrao)).map((r) => caminhoComTokenInexistente(r.padrao)));
      }
      if (o.rotas) fila = o.rotas.filter((c) => doPerfil.some((r) => r.padrao === padraoDe(c)));
      fila = fila.slice(0, o.limiteRotas);
      const estado = { perfil, resumo, storageState, doPerfil, fila, linksChecados: new Map(), linksPorPadrao: new Map(), moldura: { "1440": new Set(), "390": new Set() }, feitas: { "1440": new Set(), "390": new Set() } };
      porPerfil.set(perfil.id, estado);
      // a trilha da tela larga do administrador é longa: vai em partes (módulos inteiros em cada parte)
      const partes = o.modo === "completo" && fila.length > 40 ? Math.max(1, o.paralelo) : 1;
      for (const tela of o.telas) {
        const fatias = Array.from({ length: tela === "1440" ? partes : 1 }, () => []);
        const modulos = [...new Set(fila.map((c) => c.split("/")[1]))];
        fila.forEach((c) => fatias[modulos.indexOf(c.split("/")[1]) % fatias.length].push(c));
        fatias.forEach((f, i) => trilhas.push({ estado, tela, fila: f, nome: `${perfil.id} ${tela}${fatias.length > 1 ? ` (${i + 1}/${fatias.length})` : ""}` }));
      }
      if (perfil.cadastros && cfg.cadastros && !o.rotas && o.cenario === "normal") trilhas.push({ estado, tela: "1440", cadastros: true, fila: [], nome: `${perfil.id} cadastros` });
    }
    // as telas largas primeiro: são elas que acham os registros que as trilhas de 390 também abrem
    trilhas.sort((a, b) => (a.tela === "1440" ? 0 : 1) - (b.tela === "1440" ? 0 : 1));

    const rodarTrilha = async (t) => {
      const { estado, tela } = t;
      const { perfil, resumo, storageState, doPerfil, fila, linksChecados, linksPorPadrao } = estado;
      const feitas = estado.feitas[tela];
      const molduraVista = estado.moldura[tela];
      const controle = { escrita: "bloqueada", foraBloqueadas: foraNavegador, rede: cen.rede };
      const ctx = await novoContexto(browser, { tela, storageState, base, controle });
      const page = await ctx.newPage();
      if (cen.rede) await aplicarRedeLenta(page, cen.rede);
      const monitor = monitorar(page, base);
      controle.aoAbortar = (acao) => { escritasBloqueadas++; monitor.marcarAborto(acao); };
      const fazPrint = async (nome) => {
        if (nPrints >= cfg.prints) return null;
        const arq = `prints/${String(++nPrints).padStart(4, "0")}-${perfil.id}-${tela}-${slug(nome)}.png`;
        await page.screenshot({ path: path.join(o.saida, arq) }).catch(() => {});
        return arq;
      };
      console.log(`[robô] trilha ${t.nome}: ${t.cadastros ? "cadastros" : `${t.fila.length} rotas`}`);
      try {
        if (t.cadastros) {
          const novos = rotas.filter((r) => r.area === "interno" && /\/(novo|nova)$/.test(r.padrao)).slice(0, o.limiteRotas);
          for (const r of novos) {
            if (!noPrazo()) { cadastros.push({ rota: r.padrao, etapas: {}, parou: "prazo da rodada esgotado" }); continue; }
            const c = await exercitarCadastro(page, { base, rota: r.padrao, controle, monitor });
            console.log(`[robô] cadastro ${r.padrao}: ${c.parou ?? "completo"}`);
            cadastros.push({ rota: c.rota, etapas: c.etapas, parou: c.parou });
            if (c.achados.length) {
              const arq = await fazPrint(`${r.padrao}-cadastro`);
              for (const a of c.achados) achados.push({ perfil: perfil.id, tela, padrao: r.padrao, caminho: r.padrao, modulo: r.modulo, print: arq, ...a });
            }
          }
          return;
        }
        const percorrer = [...t.fila];
        const clicaAqui = (o.modo === "rapido" && perfil.telasDeCliqueRapido ? perfil.telasDeCliqueRapido : perfil.telasDeClique).includes(tela);
        while (percorrer.length) {
          const caminho = percorrer.shift();
          if (feitas.has(caminho)) continue;
          feitas.add(caminho);
          const padrao = padraoDe(caminho);
          const rota = porPadrao.get(padrao);
          const modulo = rota?.modulo ?? "outros";
          const tokenFalso = caminho.includes("robo-token-inexistente") || caminho.includes("robo-nao-existe");
          monitor.colher();
          // o mouse fica onde foi o último clique: parado sobre o menu lateral, ele o abre por cima do título da tela
          const janela = page.viewportSize();
          if (janela) await page.mouse.move(janela.width - 2, janela.height - 2).catch(() => {});
          const tRota = Date.now();
          let resp = await page.goto(base + caminho, { waitUntil: "load", timeout: cen.navegarMs }).catch((e) => ({ erro: e }));
          // o redirecionamento atrasado da tela anterior (ex.: /sem-permissao) interrompe esta navegação: tenta de novo
          if (resp?.erro && /interrupted by another navigation/.test(String(resp.erro.message))) {
            await page.waitForLoadState("load").catch(() => {});
            resp = await page.goto(base + caminho, { waitUntil: "load", timeout: cen.navegarMs }).catch((e) => ({ erro: e }));
          }
          telasAbertas++;
          resumo.telas[tela] = (resumo.telas[tela] ?? 0) + 1;
          if (!resp?.erro) { await esperarHidratacao(page); await esperarEstilos(page); }
          await page.waitForTimeout(700);
          const registrar = async (lista, comPrint = true) => {
            if (!lista.length) return;
            const arq = comPrint ? await fazPrint(caminho) : null;
            for (const a of lista) achados.push({ perfil: perfil.id, tela, padrao, caminho, modulo, print: arq, ...a });
          };
          if (resp?.erro) { await registrar([{ tipo: "erro-servidor", detalhe: `a tela não abriu: ${String(resp.erro.message).split("\n")[0]}` }]); continue; }
          const status = resp?.status?.() ?? 0;
          const final = new URL(page.url());
          visitadas.add(padrao);
          if (/\/(portal\/)?login$/.test(final.pathname) && perfil.login && !/login$/.test(caminho)) {
            resumo.obs = `a sessão caiu em ${caminho}`;
            await registrar([{ tipo: "erro-servidor", detalhe: `a sessão caiu: ${caminho} levou ao login` }]);
            break;
          }
          if (final.pathname === "/sem-permissao" && caminho !== "/sem-permissao") continue; // fora do perfil: previsto
          const leitura = await page.evaluate(lerTela).catch((e) => ({ falhou: String(e.message) }));
          const daTela = [];
          if (status >= 500) daTela.push({ tipo: "erro-servidor", detalhe: `HTTP ${status}${tokenFalso ? " (link público com token inexistente: devia dar 404)" : ""}` });
          else if (leitura.erroNaTela) daTela.push({ tipo: "erro-servidor", detalhe: `${leitura.erroNaTela}${tokenFalso ? " (token inexistente)" : ""}` });
          if (!tokenFalso && (status === 404 || leitura.naoEncontrada) && final.pathname === caminho.split("?")[0]) daTela.push({ tipo: "nao-encontrada", detalhe: `HTTP ${status}: ${leitura.titulo ?? ""}` });
          if (leitura.branca && status < 400) daTela.push({ tipo: "tela-em-branco", detalhe: `${leitura.textoLen} caracteres de texto e nenhuma imagem` });
          // rolagem para o lado: no celular e no computador (a tabela larga tem a rolagem própria e não conta)
          if (leitura.rolagem) daTela.push({ tipo: "rolagem-horizontal", detalhe: `${tela} px: ${leitura.rolagem}` });
          if (leitura.cortado) daTela.push({ tipo: "texto-cortado-topo", detalhe: leitura.cortado });
          // a tela que fica carregando: o "girando" que não acaba depois do prazo
          if (status < 400 && !leitura.erroNaTela && (await page.evaluate(contarGiros).catch(() => 0)) > 0) {
            const tg = Date.now();
            let gira = true;
            while (gira && Date.now() - tg < cen.giroMs) { await page.waitForTimeout(500); gira = (await page.evaluate(contarGiros).catch(() => 0)) > 0; }
            if (gira) daTela.push({ tipo: "tela-girando", detalhe: `segue carregando depois de ${Math.round((Date.now() - tRota) / 1000)} s` });
          }
          for (const c of leitura.cortes ?? []) daTela.push({ tipo: "texto-cortado", detalhe: c });
          for (const src of leitura.imagens ?? []) daTela.push({ tipo: "imagem-quebrada", detalhe: src.replace(base, "") });
          // link público com token inexistente: o 404 da própria tela é o previsto (e o navegador repete no console)
          const eco404 = (a) => tokenFalso && ((a.tipo === "requisicao-com-erro" && a.detalhe.startsWith(`GET ${caminho.split("?")[0]}`) && a.detalhe.endsWith("→ 404"))
            || (a.tipo === "erro-console" && /status of 404/.test(a.detalhe)));
          daTela.push(...monitor.colher().filter((a) => !eco404(a)));
          await registrar(daTela);
          // links internos: guarda para resolver as rotas com registro e confere se abrem (até 2 por rota: a lista
          // de clientes tem um link por cliente, e todos levam à mesma tela)
          const aChecar = [];
          for (const h of leitura.links ?? []) {
            hrefsVistos.add(h);
            if (!noPrazo() || LINK_PROIBIDO.test(h) || linksChecados.has(h) || linksChecados.size >= cfg.linksPorPerfil) continue;
            const semHash = h.split("#")[0];
            if (fila.includes(semHash)) { linksChecados.set(h, "visitada"); continue; } // a rota vai ser aberta de qualquer jeito
            const p = padraoDe(semHash);
            if ((linksPorPadrao.get(p) ?? 0) >= 2) continue;
            linksPorPadrao.set(p, (linksPorPadrao.get(p) ?? 0) + 1);
            linksChecados.set(h, "pendente");
            aChecar.push(h);
          }
          for (let i = 0; i < aChecar.length; i += 6) {
            await Promise.all(aChecar.slice(i, i + 6).map(async (h) => {
              const r = await page.request.get(base + h, { timeout: 30_000, maxRedirects: 5, failOnStatusCode: false }).catch(() => null);
              const s = r?.status() ?? 0;
              linksChecados.set(h, s);
              if (s === 404 || s >= 500) await registrar([{ tipo: "link-quebrado", detalhe: `${h} → ${s || "sem resposta"}` }], false);
            }));
          }
          // cliques
          if (clicaAqui && noPrazo() && perfil.explorar(padrao) && status < 400 && !leitura.erroNaTela) {
            const urlDaRota = page.url();
            const aoSemAcao = async (item, loc) => {
              let arq = null;
              if (loc && nPrints < cfg.prints) {
                await loc.evaluate((el) => { el.style.outline = "3px solid #e11d48"; el.style.outlineOffset = "2px"; }, null, { timeout: 500 }).catch(() => {});
                arq = await fazPrint(`${caminho}-${item.nome}`);
                await loc.evaluate((el) => { el.style.outline = ""; el.style.outlineOffset = ""; }, null, { timeout: 500 }).catch(() => {});
              }
              achados.push({ perfil: perfil.id, tela, padrao, caminho, modulo, print: arq, tipo: "botao-sem-acao", detalhe: `${item.nome} [${item.papel}]` });
            };
            const aoNaoFecha = async (item) => {
              const arq = await fazPrint(`${caminho}-${item.nome}-janela`);
              achados.push({ perfil: perfil.id, tela, padrao, caminho, modulo, print: arq, tipo: "janela-nao-fecha", detalhe: `${item.nome}: ${item.problema}` });
            };
            const aoGirando = async (item, loc) => {
              let arq = null;
              if (loc && nPrints < cfg.prints) arq = await fazPrint(`${caminho}-${item.nome}-girando`);
              achados.push({ perfil: perfil.id, tela, padrao, caminho, modulo, print: arq, tipo: "botao-girando", detalhe: `${item.nome} [${item.papel}]: segue girando depois de ${item.segundos} s` });
            };
            const espera = { aoSemAcao, aoNaoFecha, aoGirando, esperaMs: cen.esperaMs, giroMs: cen.giroMs, tetoMs: cen.rede ? 180_000 : 90_000 };
            const r1 = await explorarTela(page, { urlDaRota, monitor, limite: o.modo === "rapido" ? cfg.cliquesPorTela * (perfil.limiteCliques ? 2 : 1) : perfil.limiteCliques ?? cfg.cliquesPorTela, ...espera });
            const r2 = await explorarTela(page, { urlDaRota, monitor, limite: cfg.cliquesMoldura, escopo: "moldura", jaVistos: molduraVista, ...espera });
            foraPorRegra += r1.foraPorRegra + r2.foraPorRegra;
            for (const u of [...r1.navegou, ...r2.navegou]) { try { const p = new URL(u); if (p.origin === base) hrefsVistos.add(p.pathname + p.search); } catch { /* fora */ } }
            cliques += r1.cliques + r2.cliques;
            resumo.cliques += r1.cliques + r2.cliques;
            const depois = monitor.colher();
            if (depois.length) await registrar(depois.map((a) => ({ ...a, detalhe: `${a.detalhe} (depois de um clique)` })));
          }
          // rotas com registro: assim que um link leva a uma, ela entra na fila desta trilha (no modo completo)
          if (o.modo === "completo" && !percorrer.length) {
            for (const [, c] of resolverDinamicas(doPerfil, [...hrefsVistos, ...doBanco])) if (!feitas.has(c) && !percorrer.includes(c)) percorrer.push(c);
          }
          console.log(`[robô] ${t.nome} ${caminho} (${((Date.now() - tRota) / 1000).toFixed(1)} s; ${achados.length} achados até agora)`);
        }
      } finally {
        await ctx.close().catch(() => {});
      }
    };

    // 2. as trilhas, em paralelo (o.paralelo de cada vez)
    const pendentes = [...trilhas];
    const trabalhador = async () => { while (pendentes.length) await rodarTrilha(pendentes.shift()).catch((e) => console.error(`[robô] trilha falhou: ${e.stack ?? e}`)); };
    await Promise.all(Array.from({ length: Math.max(1, o.paralelo) }, trabalhador));
  } finally {
    await browser.close().catch(() => {});
    servidor.parar();
  }

  // Rede bloqueada do servidor
  const contagem = new Map();
  if (servidor.logRede && fs.existsSync(servidor.logRede)) {
    for (const l of fs.readFileSync(servidor.logRede, "utf8").split("\n").filter(Boolean)) {
      try { const { host } = JSON.parse(l); contagem.set(host, (contagem.get(host) ?? 0) + 1); } catch { /* linha cortada */ }
    }
  }
  const alcance = new Set(perfis.flatMap((p) => p.areas));
  const naoCobertas = rotas
    .filter((r) => !visitadas.has(r.padrao))
    .map((r) => ({
      padrao: r.padrao,
      motivo: !alcance.has(r.area) ? `área "${r.area}" fora dos perfis desta rodada`
        : o.modo === "rapido" ? "fora do subconjunto rápido"
          : r.padrao.includes("[...") ? "rota de captura (qualquer caminho): coberta pelo 404"
            : r.dinamica ? "nenhuma tela levou a um registro deste tipo" : "não visitada (limite da rodada)",
    }));
  const resultado = {
    modo: o.modo,
    cenario: o.cenario,
    geradoEm: new Date().toISOString().replace("T", " ").slice(0, 16) + " UTC",
    commit: commitAtual(),
    duracaoMin: Math.round((Date.now() - t0) / 60000),
    rotas: { total: rotas.length, estaticas: rotas.filter((r) => !r.dinamica).length, dinamicas: rotas.filter((r) => r.dinamica).length, visitadas: visitadas.size, naoCobertas },
    telasAbertas, cliques, escritasBloqueadas, foraPorRegra, prazoEsgotado: avisouPrazo,
    perfis: resumoPerfis,
    achados, cadastros,
    rede: { servidor: [...contagem].map(([host, vezes]) => ({ host, vezes })).sort((a, b) => b.vezes - a.vezes), navegador: [...foraNavegador].sort() },
  };
  const { md, json, grupos } = montarRelatorio(resultado, { excecoes: EXCECOES });
  fs.mkdirSync(o.relatorio, { recursive: true });
  const nomeRel = o.cenario === "normal" ? "relatorio" : `relatorio-${o.cenario}`;
  fs.writeFileSync(path.join(o.relatorio, `${nomeRel}.md`), md + "\n");
  fs.writeFileSync(path.join(o.relatorio, `${nomeRel}.json`), JSON.stringify(json, null, 2) + "\n");
  // cópia na pasta de saída (vai junto com os prints no artefato do CI)
  fs.writeFileSync(path.join(o.saida, `${nomeRel}.md`), md + "\n");
  fs.writeFileSync(path.join(o.saida, `${nomeRel}.json`), JSON.stringify(json, null, 2) + "\n");
  const graves = grupos.filter((g) => g.gravidade === "grave").length;
  console.log(`\n[robô] fim: ${telasAbertas} telas, ${cliques} cliques, ${grupos.length} achados (${graves} graves) em ${resultado.duracaoMin} min.`);
  console.log(`[robô] relatório: ${path.relative(RAIZ, o.relatorio)}/${nomeRel}.md; prints: ${path.relative(RAIZ, o.saida)}/prints`);
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, md.split("## Achados por módulo")[0]);
  if (process.env.ROBO_FALHAR_COM_GRAVE === "1" && graves > 0) process.exitCode = 1;
}

main().catch((e) => {
  console.error(`[robô] ${e.stack ?? e}`);
  process.exitCode = 2;
});
