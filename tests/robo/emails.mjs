/**
 * Robô de varredura: e-mails e mensagens (suíte própria, mesmo relatório, achados ROBO-xx).
 *
 * Nenhum e-mail sai: o robô sobe um simulador do Resend em localhost e o servidor do robô fala com ele
 * (RESEND_BASE_URL; o resto da rede continua bloqueado por bloquear-rede.cjs). A empresa de QA ganha uma configuração
 * de e-mail de teste (chave falsa) enquanto a suíte roda, desligada no fim. Cada e-mail capturado é conferido:
 *  - assunto e corpo sem variável sobrando ({{x}}) nem valor vazado (undefined, null, NaN);
 *  - acentos certos;
 *  - cada link do corpo aponta para o próprio sistema e abre sem login (link com token) ou leva ao login, nunca 404/500;
 *  - os dados certos: o número e o valor do orçamento, o número da OS, o nome do PMOC.
 * Os gatilhos são as ações de verdade: e-mail de teste, orçamento enviado por e-mail, recuperação de senha (sistema e
 * portal), link da OS, pedido de confirmação do serviço, documento do PMOC e as rotinas de lembrete.
 *
 * Uso: node tests/robo/emails.mjs [--porta 3396] [--relatorio dir] [--saida dir]
 */
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { carregarPlaywright } from "../e2e/ambiente.mjs";
import { exigirBancoDeTeste, ROBO_FINANCEIRO, ROBO_PORTAL_ADMIN } from "./seguranca.mjs";
import { subirServidor } from "./servidor.mjs";
import { entrarNaApi, chamar } from "./api.mjs";
import { gravarSuite } from "./suites.mjs";
import { brl } from "./fluxos.mjs";
import { ACENTO_QUEBRADO } from "./pdfs.mjs";

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.resolve(AQUI, "../..");
const SEGREDO_CRON = "robo-cron-local-nao-e-de-producao";
/** Caixa de entrada de teste: o simulador recebe tudo, nada sai. */
const CAIXA_DO_ROBO = "caixa.robo@robo.exemplo";

/** O texto visível de um HTML de e-mail. */
export const textoDoHtml = (html) => String(html ?? "").replace(/<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " ")
  .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, " ").trim();
/** Os links (href) de um HTML. */
export const linksDoHtml = (html) => [...String(html ?? "").matchAll(/href\s*=\s*"([^"]+)"/gi)].map((m) => m[1].replace(/&amp;/g, "&"));

/** Os problemas de forma de um e-mail capturado (o que vale para todo e-mail). */
export function problemasDoEmail(e) {
  const p = [];
  const assunto = String(e.subject ?? "");
  const texto = textoDoHtml(e.html);
  if (!assunto.trim()) p.push("sem assunto");
  if (!texto) p.push("corpo vazio");
  if (!e.to || (Array.isArray(e.to) && !e.to.length)) p.push("sem destinatário");
  const repetida = /(?<![\p{L}\d])([\p{L}\d]{2,})\s+\1(?![\p{L}\d])/iu.exec(assunto);
  if (repetida) p.push(`palavra repetida no assunto: "${repetida[0]}"`);
  for (const [onde, t] of [["assunto", assunto], ["corpo", texto]]) {
    const sobra = /\{\{\s*\w+\s*\}\}/.exec(t);
    if (sobra) p.push(`variável sobrando no ${onde}: ${sobra[0]}`);
    const vaz = /(^|[\s:(])(undefined|null|NaN|\[object Object\]|Invalid Date)($|[\s.,;)])/.exec(t);
    if (vaz) p.push(`valor vazado no ${onde}: "${vaz[2]}"`);
    const q = ACENTO_QUEBRADO.exec(t);
    if (q) p.push(`acento quebrado no ${onde}: "…${t.slice(Math.max(0, q.index - 15), q.index + 15)}…"`);
  }
  return p;
}

/** Simulador do Resend: guarda cada envio e responde como o Resend (id do e-mail). */
function simuladorResend() {
  const recebidos = [];
  const srv = http.createServer((req, res) => {
    let corpo = "";
    req.on("data", (c) => { corpo += c; });
    req.on("end", () => {
      let json = null;
      try { json = JSON.parse(corpo); } catch { /* corpo não JSON */ }
      if (req.method === "POST" && /^\/emails(\/batch)?\/?$/.test(req.url ?? "")) {
        for (const e of Array.isArray(json) ? json : [json]) if (e) recebidos.push({ ...e, em: Date.now() });
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify(Array.isArray(json) ? { data: json.map((_, i) => ({ id: `robo-${recebidos.length}-${i}` })) } : { id: `robo-${recebidos.length}` }));
        return;
      }
      res.writeHead(404, { "content-type": "application/json" });
      res.end(JSON.stringify({ name: "not_found", message: "simulador do robô: só /emails" }));
    });
  });
  return new Promise((ok) => srv.listen(0, "127.0.0.1", () => ok({ base: `http://localhost:${srv.address().port}`, recebidos, fechar: () => srv.close() })));
}

function opcoes(argv) {
  const o = { porta: 3396, saida: path.join(AQUI, "saida"), relatorio: path.join(RAIZ, "docs/varredura/robo"), modo: "completo" };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i], v = () => argv[++i];
    if (a === "--porta") o.porta = Number(v());
    else if (a === "--modo") o.modo = v();
    else if (a === "--saida") o.saida = path.resolve(v());
    else if (a === "--relatorio") o.relatorio = path.resolve(v());
  }
  return o;
}

async function main() {
  const o = opcoes(process.argv.slice(2));
  exigirBancoDeTeste(process.env.DATABASE_URL);
  const dados = JSON.parse(fs.readFileSync(path.join(o.saida, "empresa-b.json"), "utf8"));
  const A = dados.empresaA.ids;
  const D = dados.empresaA.documentos ?? {};
  const pw = await carregarPlaywright();
  if (!pw) throw new Error("Playwright não encontrado.");
  const inicio = Date.now();
  const verificacoes = [];
  const log = (m) => console.log(`[emails] ${m}`);
  const ok = (grupo, etapa, detalhe) => verificacoes.push({ grupo, etapa, ok: true, detalhe });
  const falha = (grupo, etapa, detalhe, severidade = "Média") => { verificacoes.push({ grupo, etapa, ok: false, detalhe, severidade }); log(`${grupo} › ${etapa}: ${detalhe}`); };

  const caixa = await simuladorResend();
  const servidor = await subirServidor({ porta: o.porta, pastaSaida: path.join(o.saida, "emails"), resendLocal: caixa.base, cronSecret: SEGREDO_CRON });
  const base = servidor.base;
  const admin = await entrarNaApi(pw.request, base, "marina@polarclima.exemplo");
  const visitante = await pw.request.newContext({ baseURL: base });
  let configAntes = null;
  const capturados = [];

  /** Faz a ação e devolve os e-mails que ela gerou (espera um pouco: alguns saem depois da resposta). */
  async function gatilho(nome, fazer, { esperado = 1 } = {}) {
    const antes = caixa.recebidos.length;
    let res;
    try { res = await fazer(); } catch (e) { falha("gatilhos", nome, `erro do robô: ${String(e.message).split("\n")[0]}`); return []; }
    if (res && res.status >= 500) { falha("gatilhos", nome, `a ação → HTTP ${res.status} ${(res.json?.erro ?? "").slice(0, 160)}`, "Alta"); return []; }
    if (res && res.status >= 400) { falha("gatilhos", nome, `a ação foi recusada: HTTP ${res.status} ${(res.json?.erro ?? "").slice(0, 160)}`); return []; }
    for (let i = 0; i < 20 && caixa.recebidos.length - antes < esperado; i++) await new Promise((r) => setTimeout(r, 250));
    const novos = caixa.recebidos.slice(antes);
    if (!novos.length) { falha("gatilhos", nome, `nenhum e-mail saiu (resposta: ${JSON.stringify(res?.json ?? {}).slice(0, 160)})`); return []; }
    ok("gatilhos", nome, `${novos.length} e-mail(s): ${novos.map((e) => `"${e.subject}"`).join(", ").slice(0, 200)}`);
    for (const e of novos) capturados.push({ gatilho: nome, ...e });
    return novos;
  }
  /** Confere um dado esperado no e-mail. */
  const conferirDado = (nome, e, rotulo, valor) => {
    if (!valor) return;
    const t = `${e.subject} ${textoDoHtml(e.html)}`;
    if (t.includes(valor)) ok("dados", `${nome}: ${rotulo}`, `"${valor}" no e-mail`);
    else falha("dados", `${nome}: ${rotulo}`, `"${valor}" não aparece no e-mail "${e.subject}"`);
  };

  try {
    // configuração de e-mail de teste (chave falsa: só o simulador recebe)
    const cfg = await chamar(admin, "GET", "/api/email/config");
    configAntes = cfg.json && cfg.status === 200 ? cfg.json : null;
    // nunca por cima de uma chave de verdade: a base de QA não tem e-mail configurado
    if (configAntes?.temApiKey && configAntes?.ativo) { ok("gatilhos", "configurar o e-mail de teste", "pulado: a empresa já tem e-mail configurado (o robô não troca a chave)"); configAntes = { intocado: true }; return; }
    const ligar = await chamar(admin, "PUT", "/api/email/config", { ativo: true, apiKey: "re_robo_local_nao_e_chave", remetente: "robo@frivo-teste.exemplo", nomeRemetente: "Robô do Frivo" });
    if (ligar.status !== 200) { falha("gatilhos", "configurar o e-mail de teste", `PUT /api/email/config → HTTP ${ligar.status}`, "Alta"); return; }

    // 1) e-mail de teste
    await gatilho("e-mail de teste (Configurações)", () => chamar(admin, "POST", "/api/email/config", { para: CAIXA_DO_ROBO }));

    // 2) orçamento enviado por e-mail
    const orc = await chamar(admin, "POST", "/api/orcamentos", { clienteId: A.cliente, servicos: [{ descricao: "Robô e-mail: limpeza de filtros", quantidade: 2, valorUnitario: 1234.56 }] });
    if (orc.status < 300) {
      const [e] = await gatilho("orçamento enviado por e-mail", () => chamar(admin, "POST", `/api/orcamentos/${orc.json.id}/enviar`, { canal: "EMAIL" }));
      if (e) { conferirDado("orçamento", e, "número", String(orc.json.codigo ?? "").replace(/^\D+-?/, "")); // o cliente vê "Nº 2424"
        conferirDado("orçamento", e, "valor", brl(orc.json.totalGeral ?? 2469.12)); }
    } else falha("gatilhos", "orçamento enviado por e-mail", `criar o orçamento → HTTP ${orc.status}`);

    // 3) recuperação de senha (sistema e portal): sem login, como a tela "Esqueci a senha"
    const pedir = async (url, email) => { const r = await visitante.post(url, { data: { email }, failOnStatusCode: false }); return { status: r.status(), json: await r.json().catch(() => null) }; };
    const conferirPara = (nome, e, email) => {
      if (!e) return;
      const para = [e.to].flat().join(", ");
      if (para.toLowerCase().includes(email)) ok("dados", `${nome}: destinatário`, "vai para quem pediu");
      else falha("dados", `${nome}: destinatário`, `foi para ${para.replace(/[^@\s,]+@/g, "…@")}, e não para quem pediu`, "Alta");
    };
    conferirPara("recuperação (sistema)", (await gatilho("recuperação de senha (sistema)", () => pedir("/api/publico/esqueci-senha", ROBO_FINANCEIRO.email)))[0], ROBO_FINANCEIRO.email);
    conferirPara("recuperação (portal)", (await gatilho("recuperação de senha (portal)", () => pedir("/api/portal/esqueci-senha", ROBO_PORTAL_ADMIN.email)))[0], ROBO_PORTAL_ADMIN.email);

    // 4) OS: o link da OS e o pedido de confirmação do serviço
    const osConcluida = D.atividade?.ordemServicoId;
    const os = osConcluida ? await chamar(admin, "GET", `/api/ordens/${osConcluida}`) : null;
    const numeroOs = os?.json?.chamadoNumero ?? os?.json?.numero;
    if (osConcluida) {
      const [e1] = await gatilho("link da OS por e-mail", () => chamar(admin, "POST", `/api/ordens/${osConcluida}/compartilhar`, { canal: "email" }));
      if (e1) conferirDado("link da OS", e1, "número da OS", numeroOs);
      const [e2] = await gatilho("confirmação do serviço (aceite)", () => chamar(admin, "POST", `/api/ordens/${osConcluida}/aceite/enviar?canal=email`));
      if (e2) conferirDado("aceite", e2, "número da OS", numeroOs);
    } else ok("gatilhos", "OS por e-mail", "pulado: o seed não tem OS concluída");

    // 5) documento do PMOC
    if (D.pmoc) {
      const p = await chamar(admin, "GET", `/api/pmocs/${D.pmoc.id}`);
      const [e] = await gatilho("documento do PMOC por e-mail", () => chamar(admin, "POST", `/api/pmocs/${D.pmoc.id}/enviar`, { canal: "EMAIL" }));
      if (e) conferirDado("PMOC", e, "nome do plano", p.json?.nome);
    }

    // 6) rotinas de lembrete (o que tiver para lembrar hoje; nenhum lembrete é achado só se a rotina falhar)
    for (const url of ["/api/email/processar-lembretes", "/api/cron/orcamentos-a-fazer", "/api/cron/lembretes-pedido"]) {
      const antes = caixa.recebidos.length;
      const r = await fetch(base + url, { headers: { authorization: `Bearer ${SEGREDO_CRON}` } }).then(async (x) => ({ status: x.status, corpo: await x.text() })).catch((e) => ({ status: 0, corpo: String(e.message) }));
      if (r.status !== 200) falha("gatilhos", `rotina ${url}`, `HTTP ${r.status} ${r.corpo.slice(0, 120)}`, r.status >= 500 || r.status === 0 ? "Alta" : "Média");
      else {
        const novos = caixa.recebidos.slice(antes);
        for (const e of novos) capturados.push({ gatilho: `rotina ${url}`, ...e });
        ok("gatilhos", `rotina ${url}`, `${novos.length} lembrete(s)`);
      }
    }

    // 7) cada e-mail: forma, e cada link abre (sem login: link com token; senão, o login)
    const vistos = new Map();
    for (const e of capturados) {
      const etapa = `${e.gatilho}: "${String(e.subject).slice(0, 80)}"`;
      const problemas = problemasDoEmail(e);
      const links = linksDoHtml(e.html).filter((l) => /^https?:/i.test(l));
      for (const l of links) {
        let u;
        try { u = new URL(l); } catch { problemas.push(`link inválido: ${l.slice(0, 80)}`); continue; }
        if (u.origin !== new URL(base).origin) {
          // link do sistema com outro endereço (ex.: o domínio de produção) não abre no ambiente do cliente certo
          if (!/wa\.me|whatsapp|google\.com\/maps|maps\.app/i.test(u.host)) problemas.push(`link para fora do sistema: ${u.origin}${u.pathname.slice(0, 40)}`);
          continue;
        }
        const caminho = u.pathname + u.search;
        if (!vistos.has(caminho)) {
          const r = await visitante.get(caminho, { failOnStatusCode: false, maxRedirects: 0, timeout: 60_000 }).catch(() => null);
          vistos.set(caminho, r ? r.status() : 0);
        }
        const st = vistos.get(caminho);
        if (st === 404 || st >= 500 || st === 0) problemas.push(`link quebrado (${st}): ${u.pathname.replace(/[A-Za-z0-9_-]{20,}/g, "…")}`);
      }
      if (problemas.length) falha("e-mails", etapa, problemas.join("; "), problemas.some((p) => /\(5\d\d\)|\(0\)/.test(p)) ? "Alta" : "Média");
      else ok("e-mails", etapa, `forma ok, ${links.length} link(s) abrem`);
    }
    fs.writeFileSync(path.join(o.saida, "emails", "capturados.json"), JSON.stringify(capturados.map(({ attachments, ...e }) => ({ ...e, anexos: (attachments ?? []).map((a) => a.filename) })), null, 2));
  } finally {
    // desliga a configuração de teste (a chave falsa fica guardada, mas desligada: nada tenta enviar)
    if (!configAntes?.intocado) await chamar(admin, "PUT", "/api/email/config", { ativo: false }).catch(() => {});
    await admin.dispose();
    await visitante.dispose();
    await servidor.parar();
    caixa.fechar();
    const descricao = [
      "Nenhum e-mail sai: o robô sobe um simulador do Resend em localhost (o SDK fala com ele por `RESEND_BASE_URL`; o resto da rede segue bloqueado) e liga, só durante a suíte, uma configuração de e-mail de teste com chave falsa.",
      "Os e-mails saem das ações de verdade (e-mail de teste, orçamento por e-mail, recuperação de senha do sistema e do portal, link da OS, confirmação do serviço, documento do PMOC e as rotinas de lembrete). Cada um é conferido: assunto e corpo sem variável sobrando nem valor vazado, acentos certos, os dados certos (número e valor do orçamento, número da OS, nome do PMOC) e cada link abre no próprio sistema, nunca 404 ou 500. Os e-mails capturados ficam no artefato (`emails/capturados.json`).",
    ].join("\n\n");
    const { json } = gravarSuite([o.relatorio, o.saida], "emails", { titulo: "e-mails (capturados no simulador, nunca enviados)", descricao, modo: o.modo, inicio, verificacoes });
    log(`fim: ${json.resumo.verificacoes} verificações, ${json.resumo.achados} achados, ${caixa.recebidos.length} e-mail(s) capturado(s)`);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => { console.error("[emails]", e); process.exit(2); });
}
