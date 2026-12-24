/**
 * Robô de varredura: rotinas automáticas (cron) com o relógio simulado (suíte própria, mesmo relatório, ROBO-xx).
 *
 * Para cada instante crítico (dia comum, 23:30 em Brasília com o UTC já no dia seguinte, 31/12 às 23:50 em Brasília com
 * o UTC já no ano novo, 1º/01 às 00:10 e de manhã, 02/01 (sábado), 02/02/2027 da madrugada à noite, a virada de 28/02 e 29/02/2028), o robô sobe um servidor com o relógio naquele instante
 * (tests/robo/relogio.cjs) e um segredo de cron local, e:
 *  - roda cada rotina do vercel.json (e a do push) DUAS vezes: as duas respondem 200, a primeira sem falha, e a
 *    segunda não cria nem envia nada de novo (as rotinas são idempotentes no mesmo dia);
 *  - confere a rotina sem o segredo (401);
 *  - "Faturar o mês sozinho" (ligado pelo robô no dia 1): em 31/12 às 23:50 de Brasília ainda não fatura; no dia 1º
 *    fatura uma vez só;
 *  - o "Vencido há N dias" de contas a receber conta os dias pelo dia de Brasília;
 *  - as telas que dependem da data (painel, agenda, financeiro) abrem sem erro.
 * E-mail e rede ficam bloqueados como no resto do robô (bloquear-rede.cjs): nada sai.
 *
 * Uso: node tests/robo/rotinas.mjs [--modo completo|rapido] [--porta 3398] [--relatorio dir] [--saida dir]
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { carregarPlaywright } from "../e2e/ambiente.mjs";
import { exigirBancoDeTeste } from "./seguranca.mjs";
import { subirServidor } from "./servidor.mjs";
import { entrarNaApi, chamar } from "./api.mjs";
import { gravarSuite } from "./suites.mjs";
import { descobrirRotas, ehDinamica } from "./rotas.mjs";
import { lerCsv, hojeBrasilia } from "./fluxos.mjs";

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.resolve(AQUI, "../..");
/** Segredo só deste servidor local (abre as rotas de cron para o robô): não é o de produção. */
const SEGREDO_CRON = "robo-cron-local-nao-e-de-producao";

/** Os instantes, em ordem (as rotinas mudam a base: o relógio só anda para a frente). */
export const CENARIOS = [
  { id: "dia-comum", nome: "Dia comum (21/12, 09:00 em Brasília)", agora: "2026-12-21T12:00:00Z", rapido: true },
  { id: "virada-dia", nome: "21/12 às 23:30 em Brasília (em UTC já é dia 22)", agora: "2026-12-22T02:30:00Z" },
  { id: "ano-20h50", nome: "31/12 às 20:50 em Brasília (em UTC ainda é 31/12)", agora: "2026-12-31T23:50:00Z", faturarMes: "nao", telas: "todas" },
  { id: "ano-21h05", nome: "31/12 às 21:05 em Brasília (em UTC já é 01/01/2027)", agora: "2027-01-01T00:05:00Z", faturarMes: "nao", telas: "todas" },
  { id: "virada-ano-br", nome: "31/12 às 23:50 em Brasília (em UTC já é 2027)", agora: "2027-01-01T02:50:00Z", faturarMes: "nao" },
  { id: "ano-23h59", nome: "31/12 às 23:59 em Brasília (o último minuto do ano)", agora: "2027-01-01T02:58:30Z", faturarMes: "nao", telas: "todas" },
  { id: "ano-00h01", nome: "1º/01/2027 às 00:01 em Brasília (o primeiro minuto do ano)", agora: "2027-01-01T03:01:00Z", faturarMes: "sim", telas: "todas" },
  { id: "meia-noite", nome: "1º/01/2027 às 00:10 em Brasília (20 minutos depois)", agora: "2027-01-01T03:10:00Z", faturarMes: "sim" },
  { id: "ano-03h05", nome: "1º/01/2027 às 03:05 em Brasília", agora: "2027-01-01T06:05:00Z", faturarMes: "sim", telas: "todas" },
  { id: "ano-novo", nome: "1º/01/2027 às 08:30 em Brasília (virada do mês e do ano)", agora: "2027-01-01T11:30:00Z", faturarMes: "sim", rapido: true },
  { id: "sabado", nome: "02/01/2027, sábado, às 08:30 em Brasília", agora: "2027-01-02T11:30:00Z", faturarMes: "sim" },
  // Fevereiro de 2027: 28 dias, o vencimento dos dias 29 a 31 e o primeiro dia de uma empresa nova, 02/02 (terça), inteiro
  { id: "fev-inicio", nome: "1º/02/2027 às 08:30 em Brasília (o vencimento de domingo, 31/01)", agora: "2027-02-01T11:30:00Z" },
  { id: "dia-02-madrugada", nome: "02/02/2027 às 00:10 em Brasília", agora: "2027-02-02T03:10:00Z" },
  { id: "dia-02-manha", nome: "02/02/2027 às 08:00 em Brasília", agora: "2027-02-02T11:00:00Z" },
  { id: "dia-02-tarde", nome: "02/02/2027 às 14:00 em Brasília", agora: "2027-02-02T17:00:00Z" },
  { id: "dia-02-noite", nome: "02/02/2027 às 21:30 em Brasília (em UTC já é dia 3)", agora: "2027-02-03T00:30:00Z" },
  { id: "dia-02-fim", nome: "02/02/2027 às 23:50 em Brasília", agora: "2027-02-03T02:50:00Z" },
  { id: "fev-fim", nome: "28/02/2027, domingo, às 23:50 em Brasília (o vencimento dos dias 28 a 31)", agora: "2027-03-01T02:50:00Z" },
  { id: "marco", nome: "1º/03/2027 às 08:30 em Brasília", agora: "2027-03-01T11:30:00Z" },
  { id: "bissexto", nome: "29/02/2028 (ano bissexto)", agora: "2028-02-29T12:00:00Z" },
];

/** As rotinas do vercel.json, mais a do push (agendador de fora). `fora`: dependem de serviço de fora (bloqueado). */
export const ROTINAS = [
  { url: "/api/cron/faturar-contratos" },
  { url: "/api/cron/lembretes-pedido" },
  { url: "/api/cron/relatorios-em-espera" },
  { url: "/api/cron/arts" },
  { url: "/api/cron/orcamentos-a-fazer" },
  { url: "/api/cron/ocorrencias" },
  { url: "/api/cron/municipios" },
  { url: "/api/cron/push" },
  { url: "/api/cron/compras-recorrentes" },
  { url: "/api/cron/regua-cobranca" },
  { url: "/api/cron/relatorios-agendados" },
  { url: "/api/cron/resumo-financeiro" },
  { url: "/api/cron/ia-autonomia" },
  { url: "/api/cron/resumo-manha" },
  { url: "/api/cron/assinaturas" },
  { url: "/api/cron/encerramentos" },
  { url: "/api/cron/boletos-pendentes" },
  { url: "/api/email/processar-lembretes" },
  { url: "/api/cron/conferir-boletos", fora: true },
  { url: "/api/fiscal/reconciliar", fora: true },
  { url: "/api/cron/notas-recebidas", fora: true },
];

/** Os contadores do que a rotina CRIA ou ENVIA: na segunda rodada do mesmo dia, todos têm de ser zero. */
const CRIA = /^(novas|previsoes|contas|enviados|inseridos|escalonadas|lembretes|resumos|faturarMes|faturas|processadas|itens|geradas|pedidos|executadas)$/;
/** Os contadores de falha: na primeira rodada, zero (menos nas rotinas que dependem de serviço de fora). */
const FALHA = /^(falhas|erros)$/;

/** Os números de um JSON, achatados com o caminho ("horizonte.previsoes": 3). */
export function contadores(obj, prefixo = "", saida = {}) {
  for (const [k, v] of Object.entries(obj ?? {})) {
    if (typeof v === "number") saida[prefixo + k] = v;
    else if (v && typeof v === "object" && !Array.isArray(v)) contadores(v, `${prefixo}${k}.`, saida);
  }
  return saida;
}
/** O que a segunda rodada criou de novo (devia ser nada). */
export const criadosDeNovo = (json) => Object.entries(contadores(json)).filter(([k, v]) => CRIA.test(k.split(".").at(-1)) && v > 0);
/** As falhas da rodada. */
export const falhasDe = (json) => Object.entries(contadores(json)).filter(([k, v]) => FALHA.test(k.split(".").at(-1)) && v > 0);

/** Dias entre duas datas "dd/mm/aaaa" e "aaaa-mm-dd" (o dia civil, sem hora). */
export function diasDesde(vencimentoBr, hojeIso) {
  const [d, m, a] = vencimentoBr.split("/").map(Number);
  return Math.round((Date.parse(`${hojeIso}T00:00:00Z`) - Date.UTC(a, m - 1, d)) / 86_400_000);
}

/**
 * As contas vencidas da planilha de contas a receber ("Vencido 7 dias" na coluna Situação) e as erradas: as que contam
 * outro número de dias e as que venceram antes de `hojeIso` e ainda não aparecem vencidas.
 */
export function vencidosErrados(todas, hojeIso) {
  const dias = (l) => /^Vencid[ao] (?:há )?(\d+) dias?$/i.exec(l["Situação"] ?? "")?.[1];
  const linhas = todas.filter((l) => dias(l) !== undefined);
  const esquecidas = todas.filter((l) => /^(A receber|Em aberto|Vence)/i.test(l["Situação"] ?? "") && diasDesde(l.Vencimento, hojeIso) > 0);
  return { linhas, erradas: [...linhas.filter((l) => Number(dias(l)) !== diasDesde(l.Vencimento, hojeIso)), ...esquecidas] };
}

/** Telas que respondem 404 de propósito quando abertas assim: a assinatura com a cobrança desligada e o relatório montado sem ?modelo= */
const TELAS_COM_404 = new Set(["/configuracoes/assinatura", "/financeiro/relatorios/consulta"]);
/** As telas do painel sem parâmetro no endereço (as rotas interceptadas e as de convite ficam de fora) */
export const telasDoPainel = () => [...new Set(descobrirRotas(path.join(RAIZ, "app")).filter((r) => r.grupo === "dashboard" && !ehDinamica(r.padrao) && !/@/.test(r.padrao)).map((r) => r.padrao))].sort();

function opcoes(argv) {
  const o = { porta: 3398, saida: path.join(AQUI, "saida"), relatorio: path.join(RAIZ, "docs/varredura/robo"), modo: "completo" };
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
  const pw = await carregarPlaywright();
  if (!pw) throw new Error("Playwright não encontrado.");
  const inicio = Date.now();
  const verificacoes = [];
  const log = (m) => console.log(`[rotinas] ${m}`);
  const ok = (grupo, etapa, detalhe) => verificacoes.push({ grupo, etapa, ok: true, detalhe });
  const falha = (grupo, etapa, detalhe, severidade = "Média") => { verificacoes.push({ grupo, etapa, ok: false, detalhe, severidade }); log(`${grupo} › ${etapa}: ${detalhe}`); };
  const cenarios = CENARIOS.filter((c) => o.modo !== "rapido" || c.rapido);
  let ligouFaturarMes = false;
  let ultimo = null;

  try {
    for (const c of cenarios) {
      const pasta = path.join(o.saida, "rotinas", c.id);
      log(`${c.nome}: subindo o servidor com o relógio em ${c.agora}`);
      const partida = Date.now();
      /** O instante do relógio do servidor agora: ele anda, e a rodada das 23:59 atravessa a meia-noite */
      const agoraNoServidor = () => new Date(Date.parse(c.agora) + Date.now() - partida);
      const servidor = await subirServidor({ porta: o.porta, pastaSaida: pasta, relogio: c.agora, cronSecret: SEGREDO_CRON });
      ultimo = servidor;
      const cron = (url, comSegredo = true) => fetch(servidor.base + url, { headers: comSegredo ? { authorization: `Bearer ${SEGREDO_CRON}` } : {}, signal: AbortSignal.timeout(300_000) })
        .then(async (r) => { const corpo = await r.text(); let json = null; try { json = JSON.parse(corpo); } catch {} return { status: r.status, corpo, json }; })
        .catch((e) => ({ status: 0, corpo: String(e.message), json: null }));
      const admin = await entrarNaApi(pw.request, servidor.base, "marina@polarclima.exemplo");
      try {
        if (c.faturarMes && !ligouFaturarMes) {
          const r = await chamar(admin, "PUT", "/api/configuracoes/faturar-mes", { corte: 10, auto: true, dia: 1 });
          if (r.status === 200) ligouFaturarMes = true;
          else falha(c.nome, "ligar o Faturar o mês sozinho (dia 1)", `PUT /api/configuracoes/faturar-mes → HTTP ${r.status}`);
        }
        // sem o segredo, a rotina não abre
        const semSegredo = await cron("/api/cron/faturar-contratos", false);
        if (semSegredo.status === 401) ok(c.nome, "sem o segredo do cron", "401");
        else falha(c.nome, "sem o segredo do cron", `GET /api/cron/faturar-contratos sem o segredo → HTTP ${semSegredo.status}`, "Alta");

        for (const rot of ROTINAS) {
          const r1 = await cron(rot.url);
          const r2 = await cron(rot.url);
          const problemas = [];
          if (r1.status !== 200) problemas.push(`1ª rodada → HTTP ${r1.status} ${r1.corpo.slice(0, 120)}`);
          if (r2.status !== 200) problemas.push(`2ª rodada → HTTP ${r2.status} ${r2.corpo.slice(0, 120)}`);
          if (r1.status === 200 && !rot.fora) {
            const f = falhasDe(r1.json);
            if (f.length) problemas.push(`falhas na 1ª rodada: ${f.map(([k, v]) => `${k}=${v}`).join(", ")}`);
          }
          if (r2.status === 200) {
            const de2 = criadosDeNovo(r2.json);
            if (de2.length) problemas.push(`a 2ª rodada do mesmo dia criou ou enviou de novo: ${de2.map(([k, v]) => `${k}=${v}`).join(", ")}`);
          }
          if (rot.url === "/api/cron/faturar-contratos" && c.faturarMes && r1.status === 200) {
            const n = r1.json?.faturarMes ?? 0;
            if (c.faturarMes === "nao" && n > 0 && hojeBrasilia(agoraNoServidor()) < "2027") problemas.push(`faturou o mês em 31/12 em Brasília (o mês ainda não acabou): faturarMes=${n}`);
            // a competência fica marcada na base: numa rodada local repetida, a rotina (certa) não fatura de novo
            const marca = path.join(o.saida, "rotinas", "faturar-mes-feito.json");
            const jaFeito = fs.existsSync(marca);
            if (c.faturarMes === "sim" && n < 1 && !jaFeito) problemas.push("no dia 1º (o dia escolhido) o Faturar o mês sozinho não rodou: faturarMes=0");
            if (c.faturarMes === "sim" && n > 0 && jaFeito) problemas.push(`faturou de novo uma competência já faturada numa rodada anterior: faturarMes=${n}`);
            if (c.faturarMes === "sim" && n > 0) fs.writeFileSync(marca, JSON.stringify({ competencia: "2026-12", em: new Date().toISOString() }) + "\n");
          }
          const sev = [r1.status, r2.status].some((s) => s >= 500 || s === 0) ? "Alta" : "Média";
          if (problemas.length) falha(c.nome, rot.url, problemas.join("; "), sev);
          else ok(c.nome, rot.url, `200 duas vezes; a 2ª não repete nada${r1.json ? ` (${Object.entries(contadores(r1.json)).filter(([, v]) => v).slice(0, 4).map(([k, v]) => `${k}=${v}`).join(", ") || "nada a fazer"})` : ""}`);
        }

        // "Vencido há N dias": o dia de Brasília, não o do servidor (UTC)
        const hoje = hojeBrasilia(agoraNoServidor());
        const csv = await chamar(admin, "GET", "/api/contas-receber/exportar?periodo=todos");
        if (csv.status !== 200) falha(c.nome, "vencidos pelo dia de Brasília", `GET /api/contas-receber/exportar → HTTP ${csv.status}`, csv.status >= 500 ? "Alta" : "Média");
        else {
          const todas = lerCsv(csv.corpo);
          const { linhas, erradas } = vencidosErrados(todas, hoje);
          // coluna com outro nome: antes a conferência passava sem olhar linha nenhuma
          if (todas.length && !("Situação" in todas[0])) falha(c.nome, "vencidos pelo dia de Brasília", "a planilha de contas a receber não tem a coluna Situação");
          else if (erradas.length) falha(c.nome, "vencidos pelo dia de Brasília", `${erradas.length} de ${linhas.length}: ${erradas.slice(0, 3).map((l) => `${l["Número"]} vence ${l.Vencimento} e mostra "${l["Situação"]}" (em Brasília é dia ${hoje.split("-").reverse().join("/")}: ${diasDesde(l.Vencimento, hoje)} dias)`).join("; ")}`);
          else ok(c.nome, "vencidos pelo dia de Brasília", `${linhas.length} conta(s) vencida(s), os dias contados pelo dia de Brasília`);
        }

        // as telas que dependem da data
        const telas = c.telas === "todas" ? telasDoPainel() : ["/dashboard", "/linha-do-tempo", "/calendario", "/financeiro", "/financeiro/fluxo-caixa", "/financeiro/faturar"];
        for (const tela of telas) {
          const r = await admin.get(tela, { failOnStatusCode: false, maxRedirects: 0, timeout: 60_000 }).catch((e) => ({ status: () => 0, text: async () => String(e.message) }));
          const corpo = r.status() === 200 ? await r.text() : "";
          if (r.status() >= 500 || r.status() === 0 || /Application error|Erro inesperado|Internal Server Error/.test(corpo)) falha(c.nome, `tela ${tela}`, `HTTP ${r.status()}${corpo ? ": erro na tela" : ""}`, "Alta");
          else if (r.status() !== 200 && !(r.status() === 404 && TELAS_COM_404.has(tela)) && !(c.telas === "todas" && [301, 302, 303, 307, 308].includes(r.status()))) falha(c.nome, `tela ${tela}`, `HTTP ${r.status()}: a tela não abriu`);
          else ok(c.nome, `tela ${tela}`, `HTTP ${r.status()}`);
        }
      } finally {
        await admin.dispose();
        await servidor.parar();
        ultimo = null;
      }
    }
  } finally {
    // desliga o que o robô ligou (com o relógio de verdade)
    if (ligouFaturarMes) {
      const s = await subirServidor({ porta: o.porta, pastaSaida: path.join(o.saida, "rotinas", "fim") }).catch(() => null);
      if (s) {
        const adm = await entrarNaApi(pw.request, s.base, "marina@polarclima.exemplo").catch(() => null);
        if (adm) { await chamar(adm, "PUT", "/api/configuracoes/faturar-mes", { corte: 10, auto: false, dia: 5 }); await adm.dispose(); }
        await s.parar();
      }
    }
    await ultimo?.parar();
    const descricao = [
      "Cada rotina automática roda com o relógio do servidor simulado em instantes críticos: dia comum, 23:30 em Brasília com o UTC já no dia seguinte, 31/12 às 20:50, 21:05, 23:50 e 23:59 em Brasília, 1º/01 às 00:01, 00:10, 03:05 e de manhã, 02/01 (sábado), 02/02/2027 da madrugada à noite, a virada de 28/02 e 29/02/2028. O relógio simulado vale para o que o código calcula em JavaScript; o `now()` do banco continua o de verdade.",
      "Em cada instante: cada rotina roda duas vezes (200 nas duas, a primeira sem falha, a segunda sem criar nem enviar nada de novo), a rotina sem o segredo dá 401, o Faturar o mês sozinho (ligado pelo robô no dia 1 e desligado no fim) não fatura em 31/12 de Brasília e fatura uma vez no dia 1º, o \"Vencido há N dias\" conta pelo dia de Brasília e as telas que dependem da data abrem (às 20:50, 21:05, 23:59, 00:01 e 03:05 da virada, todas as telas do painel). E-mail e rede de fora ficam bloqueados: nada sai.",
    ].join("\n\n");
    const { json } = gravarSuite([o.relatorio, o.saida], "rotinas", { titulo: "rotinas automáticas com o relógio simulado", descricao, modo: o.modo, inicio, verificacoes });
    log(`fim: ${json.resumo.verificacoes} verificações, ${json.resumo.achados} achados`);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => { console.error("[rotinas]", e); process.exit(2); });
}
