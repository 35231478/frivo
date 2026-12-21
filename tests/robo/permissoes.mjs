#!/usr/bin/env node
// ROBÔ DE PERMISSÕES — prova que cada permissão funciona de verdade (tests/robo/README.md › Permissões).
//
//   DATABASE_URL=postgresql://…/frivo_qa node tests/robo/permissoes.mjs --modo completo
//
// Antes: seed-demo.ts, seed-robo.ts e seed-permissoes.ts (os usuários "só ela" / "tudo menos ela" e a empresa B).
// O que confere, para cada permissão (módulo × ação de lib/permissoes.ts):
//   menu      — com "só visualizar" o item aparece; com "tudo menos visualizar" some;
//   URL       — a tela abre com a permissão e cai no bloqueio padrão (/sem-permissao) sem ela; nunca 500 nem branca;
//   botão     — "Novo" (criar) e "Editar" (editar) somem para quem não tem a ação (comparado com o administrador);
//   API sem   — cada rota que exige a permissão (exigirPermissao) devolve 403 para "tudo menos ela", direto na API;
//   API com   — e abre (não 403) para "só ela" (GET);
//   valores   — sem "ver custo", nenhuma resposta da API nem a ficha mostram custo ou margem.
// E ainda: rotas que abrem sem login ou sem permissão nenhuma; multiempresa (a empresa A não alcança nada da B, por
// tela nem por API); portal (o contato de local não vê outro local; o administrador do cliente não vê outro cliente;
// o contato bloqueado cai na hora); app do técnico (não alcança atividade de outro técnico).
//
// Escrita: as chamadas sem permissão param no portão (403) e não gravam. Onde o portão falha, a chamada é o achado.
// DELETE vai sempre com id inexistente; PUT/PATCH/POST levam corpo vazio ({}), que a validação recusa.
import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { carregarPlaywright } from "../e2e/ambiente.mjs";
import { exigirBancoDeTeste, exigirEnderecoDeTeste, ROBO_PORTAL_ADMIN, ROBO_PORTAL_LOCAL } from "./seguranca.mjs";
import { subirServidor } from "./servidor.mjs";
import { entrarNaApi, entrarNoPortal, chamar } from "./api.mjs";
import { emailPermissao, EMAIL_SEM_NADA, ROBO_PORTAL_BLOQUEADO } from "./permissoes-catalogo.mjs";
import { handlersDaApi, montarUrl, API_FORA, ID_FALSO } from "./permissoes-api.mjs";

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.resolve(AQUI, "../..");

function opcoes(argv) {
  const o = { modo: "completo", porta: 3399, saida: path.join(AQUI, "saida"), relatorio: path.join(RAIZ, "docs/varredura/robo") };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i], v = () => argv[++i];
    if (a === "--modo") o.modo = v();
    else if (a === "--porta") o.porta = Number(v());
    else if (a === "--sem-servidor") o.semServidor = true;
    else if (a === "--saida") o.saida = path.resolve(v());
    else if (a === "--relatorio") o.relatorio = path.resolve(v());
  }
  return o;
}

/** Bloqueado = a API recusou (sem sessão, sem permissão, não achou ou método que não existe). */
const BLOQUEADO = new Set([401, 403, 404, 405]);




/** O redirecionamento para o login conta como bloqueio (o middleware das telas faz assim). */
const bloqueou = (res) => BLOQUEADO.has(res.status) || ([302, 303, 307, 308].includes(res.status) && /login|sem-permissao/.test(res.local));

/** Chaves de custo e margem com valor numérico de verdade em qualquer ponto de um JSON. */
function custosNoJson(texto) {
  let j;
  try { j = JSON.parse(texto); } catch { return []; }
  const achados = [];
  const andar = (x, caminho) => {
    if (achados.length >= 5 || x == null) return;
    if (Array.isArray(x)) { x.slice(0, 50).forEach((v, i) => andar(v, `${caminho}[${i}]`)); return; }
    if (typeof x !== "object") return;
    for (const [k, v] of Object.entries(x)) {
      if (/^(custo|preco_?custo|precoCusto|custoUnitario|custoTotal|margem|margemPercentual|lucro)\w*$/i.test(k) && v != null && v !== "" && Number(v) !== 0 && !Number.isNaN(Number(v))) {
        achados.push(`${caminho}.${k}=${v}`);
      } else andar(v, `${caminho}.${k}`);
    }
  };
  andar(j, "");
  return achados;
}

/** Corta a lista para o modo rápido: uma permissão por módulo (a primeira ação do catálogo). */
function umaPorModulo(lista) {
  const vistos = new Set();
  return lista.filter((p) => (vistos.has(p.modulo) ? false : vistos.add(p.modulo)));
}

async function main() {
  const o = opcoes(process.argv.slice(2));
  exigirBancoDeTeste(process.env.DATABASE_URL);
  const lerJson = (arq) => {
    const p = path.join(o.saida, arq);
    if (!fs.existsSync(p)) throw new Error(`Falta ${p}: rode antes tests/robo/seed-permissoes.ts (npm run robo:seed).`);
    return JSON.parse(fs.readFileSync(p, "utf8"));
  };
  const catalogo = lerJson("catalogo-permissoes.json");
  const dados = lerJson("empresa-b.json");
  const idsA = Object.fromEntries(Object.entries(dados.empresaA.ids).filter(([, v]) => v));
  const idsB = dados.ids;

  const pw = await carregarPlaywright();
  if (!pw) throw new Error("Playwright não encontrado.");
  let servidor;
  if (o.semServidor) {
    const base = (process.env.ROBO_BASE_URL ?? "").replace(/\/$/, "");
    exigirEnderecoDeTeste(base);
    servidor = { base, parar: () => {} };
  } else {
    servidor = await subirServidor({ porta: o.porta, pastaSaida: o.saida });
  }
  const base = servidor.base;
  const inicio = Date.now();
  const verificacoes = []; // { suite, permissao?, verificacao, ok, detalhe }
  const ok = (suite, verificacao, detalhe, extra = {}) => verificacoes.push({ suite, verificacao, ok: true, detalhe, ...extra });
  const falha = (suite, verificacao, detalhe, extra = {}) => verificacoes.push({ suite, verificacao, ok: false, detalhe, ...extra });
  const log = (m) => console.log(`[permissões] ${m}`);

  try {
    const handlers = handlersDaApi(path.join(RAIZ, "app/api")).filter((h) => !API_FORA.test(h.rota) && !h.rota.startsWith("/api/portal/") && !h.rota.startsWith("/api/admin/"));
    const permissoes = o.modo === "rapido" ? umaPorModulo(catalogo.permissoes) : catalogo.permissoes;
    log(`${permissoes.length} permissões, ${handlers.length} métodos de API (modo ${o.modo})`);

    // Os ids de cada chamada: GET e escrita com registro de verdade da empresa A; DELETE sempre com id inexistente
    const urlA = (h) => (h.metodo === "DELETE" ? montarUrl(h.rota, {}) : montarUrl(h.rota, idsA)).url;

    // 1) Sem login: toda rota do sistema logado recusa
    const anon = await pw.request.newContext({ baseURL: base });
    const alvoAnon = o.modo === "rapido" ? handlers.filter((h) => h.metodo === "GET").slice(0, 60) : handlers;
    for (const h of alvoAnon) {
      const res = await chamar(anon, h.metodo, montarUrl(h.rota, {}).url);
      if (bloqueou(res)) continue;
      falha("sem-login", "API recusa sem login", `${h.metodo} ${h.rota} → ${res.status} sem login`, { arquivo: h.arquivo, grave: res.status < 300 });
    }
    ok("sem-login", "API recusa sem login", `${alvoAnon.length} chamadas`);
    log(`sem login: ${alvoAnon.length} chamadas`);

    // 2) Sem permissão nenhuma: a rota que exige permissão recusa; a que só pede login vai para a lista de revisão
    const semNada = await entrarNaApi(pw.request, base, EMAIL_SEM_NADA);
    const soLogin = [];
    for (const h of handlers) {
      if (o.modo === "rapido" && h.metodo !== "GET") continue;
      const res = await chamar(semNada, h.metodo, urlA(h));
      if (bloqueou(res)) continue;
      if (h.obrigatorias.length) falha("sem-nada", "API recusa sem permissão", `${h.metodo} ${h.rota} → ${res.status} para quem não tem permissão nenhuma (exige ${h.obrigatorias.map((p) => p.join(".")).join(", ")})`, { arquivo: h.arquivo, grave: true });
      else if (h.metodo === "GET" && res.status === 200 && res.corpo.length > 2) soLogin.push(`${h.metodo} ${h.rota} (${h.alternativas.length ? "confere " + h.alternativas.map((p) => p.join(".")).join(" ou ") + " na mão" : "só login"})`);
      if (res.status >= 500) falha("sem-nada", "API sem erro 500", `${h.metodo} ${h.rota} → ${res.status} para quem não tem permissão`, { arquivo: h.arquivo });
    }
    log(`sem permissão nenhuma: ${soLogin.length} GET respondem com dados só com o login`);

    // 3) Cada permissão: "tudo menos ela" e "só ela"
    const admin = await entrarNaApi(pw.request, base, "marina@polarclima.exemplo");
    const htmlAdmin = new Map();
    const html = async (r, url) => { const resp = await r.get(url, { failOnStatusCode: false, timeout: 60_000 }); return { status: resp.status(), url: resp.url().replace(base, ""), texto: await resp.text() }; };
    const pagAdmin = async (url) => { if (!htmlAdmin.has(url)) htmlAdmin.set(url, await html(admin, url)); return htmlAdmin.get(url); };
    const rotasDoModulo = (m) => Object.entries(catalogo.rotas).filter(([, mod]) => mod === m).map(([r]) => r);
    const linha = new Map(); // "modulo.acao" → { menu, url, botao, apiSem, apiCom, valores }
    const marcar = (p, col, valor) => { const k = `${p.modulo}.${p.acao}`; linha.set(k, { ...(linha.get(k) ?? {}), [col]: valor }); };

    for (const p of permissoes) {
      const chave = `${p.modulo}.${p.acao}`;
      const menos = await entrarNaApi(pw.request, base, emailPermissao("menos", p.modulo, p.acao));
      const so = await entrarNaApi(pw.request, base, emailPermissao("so", p.modulo, p.acao));
      const extra = { permissao: chave, rotulo: p.rotulo };

      // API sem a permissão: toda rota que a exige recusa
      const exigem = handlers.filter((h) => h.obrigatorias.some(([m, a]) => m === p.modulo && a === p.acao));
      const falhasSem = [];
      for (const h of exigem) {
        const res = await chamar(menos, h.metodo, urlA(h));
        if (!bloqueou(res)) falhasSem.push(`${h.metodo} ${h.rota} → ${res.status}`);
      }
      if (!exigem.length) marcar(p, "apiSem", "—");
      else if (!falhasSem.length) { marcar(p, "apiSem", `ok (${exigem.length})`); ok("permissao", "API sem a permissão", `${chave}: ${exigem.length} rotas recusam`, extra); }
      else { marcar(p, "apiSem", falhasSem); for (const f of falhasSem) falha("permissao", "API sem a permissão", `${chave}: ${f} para "tudo menos ${p.rotulo}"`, { ...extra, grave: true }); }

      // API com a permissão: o GET que só ela exige abre
      const soDela = exigem.filter((h) => h.metodo === "GET" && h.obrigatorias.length === 1);
      const falhasCom = [];
      for (const h of soDela.slice(0, o.modo === "rapido" ? 3 : 40)) {
        const res = await chamar(so, "GET", urlA(h));
        if (res.status === 403 || res.status === 401 || res.status >= 500) {
          // controle: se nem a administradora abre (módulo desligado na empresa), não é falha da permissão
          const ctl = await chamar(admin, "GET", urlA(h));
          if (ctl.status === 403 || ctl.status === 401) continue;
          falhasCom.push(`GET ${h.rota} → ${res.status}`);
        }
      }
      if (!soDela.length) marcar(p, "apiCom", "—");
      else if (!falhasCom.length) marcar(p, "apiCom", "ok");
      else { marcar(p, "apiCom", falhasCom); for (const f of falhasCom) falha("permissao", "API com a permissão", `${chave}: ${f} para "só ${p.rotulo}"`, extra); }

      // Menu e URL direta (a ação que abre a área do módulo). O controle é a administradora: o item que nem ela vê
      // (módulo desligado na empresa, tela fora do menu) não se aplica. Configurações se guarda item a item: quem tem
      // outra permissão (Dados fiscais, Admissão) ainda entra na página e vê só o cartão dele (lib/permissoes.ts).
      const rotas = rotasDoModulo(p.modulo).filter((r) => r !== "/dashboard");
      const linksDe = (t, rota) => [...t.matchAll(/href="([^"]+)"/g)].map((m) => m[1].replace(/&amp;/g, "&")).filter((h) => h === rota || h.startsWith(rota + "/") || h.startsWith(rota + "?"));
      if (p.acao === "visualizar" && rotas.length && p.modulo !== "configuracoes") {
        const painelAdmin = (await pagAdmin("/dashboard")).texto;
        const rota = rotas.find((r) => linksDe(painelAdmin, r).length) ?? null;
        if (!rota) marcar(p, "menu", "— (fora do menu)");
        else {
          // o item principal (o mesmo endereço que a administradora vê); atalhos de outra ação ficam (Nova OS, Separação)
          const principal = linksDe(painelAdmin, rota)[0].split("?")[0];
          const temPrincipal = (t) => linksDe(t, rota).some((h) => h.split("?")[0] === principal);
          const comMenu = linksDe((await html(so, "/dashboard")).texto, rota).length > 0;
          const semMenu = temPrincipal((await html(menos, "/dashboard")).texto);
          if (comMenu && !semMenu) marcar(p, "menu", "ok");
          else { marcar(p, "menu", `com: ${comMenu ? "aparece" : "não aparece"}; sem: ${semMenu ? "aparece" : "some"}`); falha("permissao", "menu", `${chave}: o item ${rota} ${!comMenu ? "não aparece para quem tem a permissão" : "aparece para quem não tem"}`, extra); }
        }
        // a tela: a do menu da administradora (sem a busca), ou a primeira rota do módulo que abre para ela
        let destino = rota ? linksDe(painelAdmin, rota)[0].split("?")[0] : null;
        if (!destino) for (const r of rotas) if ((await pagAdmin(r)).status < 400) { destino = r; break; }
        if (!destino) marcar(p, "url", "— (sem tela)");
        else {
          const com = await html(so, destino);
          const sem = await html(menos, destino);
          const abriu = com.status < 400 && !com.url.startsWith("/sem-permissao") && com.texto.length > 500;
          const barrou = sem.url.startsWith("/sem-permissao") && sem.status < 500;
          if (abriu && barrou) marcar(p, "url", "ok");
          else { marcar(p, "url", `com: ${com.status} ${com.url}; sem: ${sem.status} ${sem.url}`); falha("permissao", "URL direta", `${chave}: ${destino} com a permissão → ${com.status} ${com.url}; sem → ${sem.status} ${sem.url}`, { ...extra, grave: !barrou }); }
        }
      } else marcar(p, "url", p.modulo === "configuracoes" ? "— (a página se guarda item a item)" : "—");

      // Botões: Novo (criar) na lista; Editar (editar) na ficha de um registro
      // só nas listas em que o "Novo" é o criar do próprio módulo (em Documentação da equipe o "Novo envio" é o Enviar)
      const LISTAS = { clientes: "/clientes", ordens: "/ordens", orcamentos: "/orcamentos", contratos: "/contratos", equipamentos: "/equipamentos", pmoc: "/pmoc", projetos: "/projetos", documentosEmpresa: "/documentos-empresa", licitacao: "/licitacoes" };
      const rotaLista = LISTAS[p.modulo];
      const temNovo = (t, r) => t.includes(`href="${r}/novo"`) || t.includes(`href="${r}/nova"`) || />\s*Nov[oa]( [^<]{0,30})?\s*</.test(t);
      const tipoDaRota = { "/clientes": "cliente", "/ordens": "os", "/orcamentos": "orcamento", "/contratos": "contrato", "/equipamentos": "equipamento", "/pmoc": "pmoc", "/projetos": "projeto", "/veiculos": "veiculo" };
      if (p.acao === "criar" && rotaLista) {
        const a = await pagAdmin(rotaLista);
        if (!temNovo(a.texto, rotaLista)) marcar(p, "botao", "—");
        else {
          const sem = await html(menos, rotaLista);
          if (!temNovo(sem.texto, rotaLista)) marcar(p, "botao", "ok");
          else { marcar(p, "botao", `"Novo" aparece sem a permissão em ${rotaLista}`); falha("permissao", "botão", `${chave}: o botão Novo aparece em ${rotaLista} para quem não pode criar`, extra); }
        }
      } else if (p.acao === "editar" && rotaLista && idsA[tipoDaRota[rotaLista]]) {
        const ficha = `${rotaLista}/${idsA[tipoDaRota[rotaLista]]}`;
        // o controle de editar: link para /editar, ou botão/ícone com o nome "Editar…" (aria-label ou title)
        const temEditar = (t) => (t.includes(`href="${ficha}/editar"`) ? `link ${ficha}/editar` : (/(?:aria-label|title)="(Editar[^"]*)"/.exec(t)?.[1] ?? null));
        const a = await pagAdmin(ficha);
        if (!temEditar(a.texto)) marcar(p, "botao", "—");
        else {
          const sem = await html(menos, ficha);
          const visto = temEditar(sem.texto);
          if (!visto) marcar(p, "botao", "ok");
          else { marcar(p, "botao", `"${visto}" aparece sem a permissão em ${ficha}`); falha("permissao", "botão", `${chave}: "${visto.replace(/\b(OS|CHM|ORC|CT)-\d+/, "$1-n")}" aparece em ${rotaLista}/[id] para quem não pode editar`, extra); }
        }
      } else marcar(p, "botao", "—");

      // Valores: sem "ver custo", nenhuma resposta da API (GET com registro de verdade) nem a ficha mostra custo ou margem
      if (p.acao === "verCusto") {
        const vazou = [];
        // cada "ver custo" cobre as rotas do próprio módulo (quem não tem o de Obras ainda tem o de Orçamentos)
        const DO_CUSTO = { orcamentos: /^\/api\/(orcamentos|produtos|kits|servicos|tabelas-preco|materiais|leads)/, projetos: /^\/api\/projetos/ };
        const gets = handlers.filter((h) => h.metodo === "GET" && (DO_CUSTO[p.modulo] ?? new RegExp(`^/api/${p.modulo}`)).test(h.rota));
        for (const h of gets) {
          const res = await chamar(menos, "GET", urlA(h));
          if (res.status !== 200) continue;
          const c = custosNoJson(res.corpo);
          if (c.length) vazou.push(`GET ${h.rota}: ${c.slice(0, 2).join(", ")}`);
        }
        if (!vazou.length) { marcar(p, "valores", `ok (${gets.length} GET)`); ok("permissao", "valores ocultos", `${chave}: ${gets.length} GET sem custo`, extra); }
        else { marcar(p, "valores", vazou); for (const v of vazou) falha("permissao", "valores ocultos", `${chave}: ${v} para quem não pode ver custo`, { ...extra, grave: true }); }
      } else marcar(p, "valores", "—");

      await menos.dispose();
      await so.dispose();
    }
    log(`permissões: ${permissoes.length} conferidas`);

    // 4) Multiempresa: a administradora da empresa A tenta cada registro da empresa B, por API e por tela
    const sinaisB = [...Object.values(idsB), "Empresa B"];
    const robustez = [];
    const comB = handlers.map((h) => ({ h, ...montarUrl(h.rota, idsB) })).filter((x) => x.tipos.length && (o.modo === "completo" || x.h.metodo === "GET"));
    const ordem = { GET: 0, POST: 1, PUT: 1, PATCH: 1, DELETE: 2 };
    comB.sort((a, b) => ordem[a.h.metodo] - ordem[b.h.metodo]);
    let multiOk = 0;
    for (const { h, url, tipos } of comB) {
      const res = await chamar(admin, h.metodo, url);
      if (bloqueou(res) || res.status === 400 || res.status === 422) { multiOk++; continue; }
      // o id que foi na própria URL e volta na resposta não é dado da B; outro id ou o nome dela é
      const mostra = sinaisB.some((s) => !url.includes(s) && res.corpo.includes(s));
      if (h.metodo === "GET" && res.status === 200 && !mostra) {
        multiOk++;
        if (/^\s*\{/.test(res.corpo) && !/^\s*\{\s*\}\s*$/.test(res.corpo) && !/"(itens|items|lista|dados)"\s*:\s*\[\s*\]/.test(res.corpo)) robustez.push(`${h.metodo} ${h.rota}: 200 para registro de outra empresa (sem dado dela; devia ser 404)`);
        continue;
      }
      falha("multiempresa", "API", `${h.metodo} ${h.rota} com ${tipos.join(", ")} da empresa B → ${res.status}${mostra ? " e mostra dado da B" : ""}`, { arquivo: h.arquivo, grave: mostra || h.metodo !== "GET" });
    }
    const telasB = { cliente: "/clientes", os: "/ordens", orcamento: "/orcamentos", contrato: "/contratos", equipamento: "/equipamentos", pmoc: "/pmoc", contaReceber: "/financeiro/contas-receber", contaPagar: "/financeiro/contas-pagar" };
    for (const [tipo, rota] of Object.entries(telasB)) {
      const pag = await html(admin, `${rota}/${idsB[tipo]}`);
      if (sinaisB.some((s) => pag.texto.includes(s) && s !== idsB[tipo])) falha("multiempresa", "tela", `${rota}/[id] com ${tipo} da empresa B mostra dado da B (${pag.status})`, { grave: true });
      else if (pag.status >= 500) falha("multiempresa", "tela", `${rota}/[id] com ${tipo} da empresa B → ${pag.status} (devia ser 404)`);
      else multiOk++;
    }
    ok("multiempresa", "registros da empresa B", `${multiOk} de ${comB.length + Object.keys(telasB).length} recusados`);
    log(`multiempresa: ${comB.length} chamadas e ${Object.keys(telasB).length} telas`);

    // 5) App do técnico: Rafael não alcança a atividade de outro técnico
    const alheia = dados.empresaA.atividadeAlheia;
    if (alheia) {
      const rafael = await entrarNaApi(pw.request, base, "rafael@polarclima.exemplo");
      const tentativas = [
        ["GET", `/api/tecnico/atividades/${alheia.id}`],
        ["GET", `/api/ordens/${alheia.ordemServicoId}`],
        ["GET", `/api/ordens/${alheia.ordemServicoId}/anexos`],
      ];
      for (const [m, u] of tentativas) {
        const res = await chamar(rafael, m, u);
        if (bloqueou(res)) ok("tecnico", "OS de outro técnico", `${m} ${u.replace(alheia.id, "[atividade]").replace(alheia.ordemServicoId, "[os]")} → ${res.status}`);
        else falha("tecnico", "OS de outro técnico", `${m} ${u.replace(alheia.id, "[atividade]").replace(alheia.ordemServicoId, "[os]")} → ${res.status} para o técnico que não está nela`, { grave: true });
      }
      // a sincronização do app com uma atividade alheia é recusada operação a operação
      const sync = await rafael.post("/api/tecnico/sync", { data: { operacoes: [{ id: randomUUID(), atividadeId: alheia.id, tipo: "visualizada" }] }, failOnStatusCode: false, maxRedirects: 0 });
      const corpo = await sync.text();
      const aceitou = sync.status() === 200 && /"ok"\s*:\s*true|"status"\s*:\s*"(ok|aplicada)"/i.test(corpo);
      if (aceitou) falha("tecnico", "sincronização", `POST /api/tecnico/sync aceitou operação numa atividade de outro técnico: ${corpo.slice(0, 160)}`, { grave: true });
      else ok("tecnico", "sincronização", `atividade alheia recusada (${sync.status()}: ${corpo.slice(0, 80)})`);
      await rafael.dispose();
    }

    // 6) Portal: local, cliente e bloqueio
    const browser = await pw.chromium.launch();
    try {
      const portalGets = handlersDaApi(path.join(RAIZ, "app/api")).filter((h) => h.rota.startsWith("/api/portal/") && h.metodo === "GET" && !/senha|definir|esqueci/.test(h.rota));
      const varrer = async (req, sinais) => {
        const vistos = [];
        for (const h of portalGets) {
          const res = await chamar(req, "GET", base + montarUrl(h.rota, {}).url);
          const s = sinais.find((x) => x && res.corpo.includes(x));
          if (s) vistos.push(`GET ${h.rota}`);
        }
        for (const t of ["/portal/dashboard", "/portal/chamados", "/portal/equipamentos", "/portal/documentos", "/portal/financeiro", "/portal/orcamentos"]) {
          const resp = await req.get(base + t, { failOnStatusCode: false });
          const texto = await resp.text();
          if (sinais.some((x) => x && texto.includes(x))) vistos.push(t);
        }
        return vistos;
      };
      const local = await entrarNoPortal(browser, base, ROBO_PORTAL_LOCAL.email);
      const viuLocal = await varrer(local.req, [dados.outroLocalDoPortal]);
      if (viuLocal.length) for (const v of viuLocal) falha("portal", "contato de local", `${v} mostra outro local do cliente`, { grave: true });
      else ok("portal", "contato de local", `${portalGets.length} GET e 6 telas sem o outro local`);
      await local.ctx.close();

      const adm = await entrarNoPortal(browser, base, ROBO_PORTAL_ADMIN.email);
      const outro = dados.empresaA.outroCliente;
      const viuOutro = await varrer(adm.req, [outro?.id, outro?.nome, ...Object.values(idsB)]);
      if (viuOutro.length) for (const v of viuOutro) falha("portal", "administrador do cliente", `${v} mostra outro cliente`, { grave: true });
      else ok("portal", "administrador do cliente", `${portalGets.length} GET e 6 telas sem outro cliente`);
      await adm.ctx.close();

      // Bloqueio: entra, a empresa bloqueia, a próxima requisição já cai
      if (dados.bloqueado) {
        const bl = await entrarNoPortal(browser, base, ROBO_PORTAL_BLOQUEADO.email);
        const antes = await bl.req.get(base + "/portal/dashboard", { maxRedirects: 0, failOnStatusCode: false });
        const urlBloq = `/api/clientes/${dados.bloqueado.clienteId}/contatos/${dados.bloqueado.contatoId}/acesso-portal/bloqueio`;
        const b = await admin.post(urlBloq, { failOnStatusCode: false, maxRedirects: 0 });
        const depoisTela = await bl.req.get(base + "/portal/dashboard", { maxRedirects: 0, failOnStatusCode: false });
        const depoisApi = await bl.req.get(base + "/api/portal/pessoas", { maxRedirects: 0, failOnStatusCode: false });
        await admin.delete(urlBloq, { failOnStatusCode: false, maxRedirects: 0 });
        const caiu = depoisTela.status() !== 200 && [401, 403, 302, 303, 307].includes(depoisApi.status());
        if (b.status() >= 300) falha("portal", "bloqueio", `bloquear o contato respondeu ${b.status()}`);
        else if (antes.status() !== 200) falha("portal", "bloqueio", `o contato não entrou antes do bloqueio (${antes.status()})`);
        else if (caiu) ok("portal", "bloqueio", `caiu na hora: tela ${depoisTela.status()}, API ${depoisApi.status()}`);
        else falha("portal", "bloqueio", `o contato bloqueado continua: tela ${depoisTela.status()}, GET /api/portal/pessoas ${depoisApi.status()}`, { grave: true });
        await bl.ctx.close();
      }
    } finally {
      await browser.close();
    }

    // Relatório
    const r = { modo: o.modo, quando: new Date().toISOString(), duracaoMin: Math.round((Date.now() - inicio) / 60000), permissoes, linha: Object.fromEntries(linha), verificacoes, soLogin, robustez };
    fs.mkdirSync(o.relatorio, { recursive: true });
    const { montarRelatorioPermissoes } = await import("./permissoes-relatorio.mjs");
    const { md, json } = montarRelatorioPermissoes(r);
    for (const pasta of [o.relatorio, o.saida]) {
      fs.mkdirSync(pasta, { recursive: true });
      fs.writeFileSync(path.join(pasta, "permissoes.md"), md);
      fs.writeFileSync(path.join(pasta, "permissoes.json"), JSON.stringify(json, null, 2) + "\n");
    }
    if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, md.split("\n## ")[0] + "\n");
    log(`fim: ${json.resumo.verificacoes} verificações, ${json.achados.length} achados (${json.achados.filter((a) => a.grave).length} graves) em ${r.duracaoMin} min`);
    if (process.env.ROBO_FALHAR_COM_GRAVE === "1" && json.achados.some((a) => a.grave)) process.exitCode = 1;
  } finally {
    await servidor.parar();
  }
}

main().catch((e) => { console.error("[permissões]", e); process.exit(2); });
