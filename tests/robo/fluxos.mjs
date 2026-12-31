#!/usr/bin/env node
// ROBÔ — FLUXOS DE PONTA A PONTA (suíte própria; relatório em docs/varredura/robo/fluxos.md, achados ROBO-xx).
//
//   DATABASE_URL=postgresql://…/frivo_qa node tests/robo/fluxos.mjs
//
// Cada fluxo anda pelas mesmas rotas que as telas usam, com a sessão de quem faz cada passo (escritório, portal,
// técnico, cliente no link público), e no fim confere que os NÚMEROS batem entre as telas (API, ficha, link público,
// exportação). Um fluxo para na primeira etapa que falha; a falha é o achado.
//   1. Solicitação (portal) → OS agendada → app do técnico (fila offline sincronizada depois, reenviada sem duplicar)
//      → relatório → aceite do cliente.
//   2. Orçamento → link público → aprovação → OS e fatura gerados → baixa.
//   3. Contrato → Faturar o mês → fatura → NFS-e e boleto (sem simulador: só a recusa clara) → baixa.
//   4. Conta a pagar → pagamento → extrato.
//   5. PMOC → equipamentos → cronograma → publicação → OS geradas.
// Tudo o que o robô cria leva "Robô fluxo" no nome, na base de QA. Rede de fora bloqueada (servidor e navegador).
import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { carregarPlaywright } from "../e2e/ambiente.mjs";
import { exigirBancoDeTeste, exigirEnderecoDeTeste, ROBO_PORTAL_ADMIN } from "./seguranca.mjs";
import { subirServidor } from "./servidor.mjs";
import { entrarNaApi, entrarNoPortal, chamar } from "./api.mjs";
import { gravarSuite } from "./suites.mjs";

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.resolve(AQUI, "../..");
// Assinatura: sem "=" no meio (o app recusa base64 quebrado) e maior que o mínimo aceito
const PNG = "data:image/png;base64,iVBORw0KGgo" + "A".repeat(200);

/** Foto de verdade (PNG 1×1): o app guarda a foto como veio. */
const FOTO = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=";

/** 1234.5 → "1.234,50" (como as telas mostram). */
export const brl = (n) => Number(n).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
/** Dia de hoje em Brasília, AAAA-MM-DD. */
export const hojeBrasilia = (d = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(d);

/** Lê um CSV de exportação (";" e aspas) em linhas de objetos pelo cabeçalho. */
export function lerCsv(texto) {
  const linhas = texto.replace(/^\uFEFF/, "").split(/\r?\n/).filter(Boolean);
  const campos = (l) => [...l.matchAll(/"((?:[^"]|"")*)"|([^;]+)|(?<=;)(?=;|$)/g)].map((m) => (m[1] ?? m[2] ?? "").replace(/""/g, '"'));
  const [cab, ...resto] = linhas.map(campos);
  return resto.map((c) => Object.fromEntries((cab ?? []).map((k, i) => [k, c[i] ?? ""])));
}
/** "1.234,56" → 1234.56 */
export const numeroBr = (s) => Number(String(s ?? "").replace(/[^\d,-]/g, "").replace(",", "."));

function opcoes(argv) {
  const o = { porta: 3399, saida: path.join(AQUI, "saida"), relatorio: path.join(RAIZ, "docs/varredura/robo"), modo: "completo" };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i], v = () => argv[++i];
    if (a === "--porta") o.porta = Number(v());
    else if (a === "--sem-servidor") o.semServidor = true;
    else if (a === "--modo") o.modo = v();
    else if (a === "--saida") o.saida = path.resolve(v());
    else if (a === "--relatorio") o.relatorio = path.resolve(v());
    else if (a === "--fluxos") o.fluxos = v().split(",");
  }
  return o;
}

class FalhaDeEtapa extends Error {}

async function main() {
  const o = opcoes(process.argv.slice(2));
  exigirBancoDeTeste(process.env.DATABASE_URL);
  const dados = JSON.parse(fs.readFileSync(path.join(o.saida, "empresa-b.json"), "utf8"));
  const A = dados.empresaA.ids;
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
  const log = (m) => console.log(`[fluxos] ${m}`);
  const marca = `Robô fluxo ${new Date().toISOString().slice(5, 16).replace("T", " ")}`;
  const hoje = hojeBrasilia();

  const admin = await entrarNaApi(pw.request, base, "marina@polarclima.exemplo");
  const browser = await pw.chromium.launch();

  /** Roda um fluxo: cada etapa vira uma verificação; a primeira que falha encerra o fluxo. */
  async function fluxo(grupo, etapas) {
    if (o.fluxos && !o.fluxos.some((f) => grupo.toLowerCase().includes(f))) return;
    const ctx = {};
    for (const [etapa, fazer] of etapas) {
      try {
        const detalhe = await fazer(ctx);
        verificacoes.push({ grupo, etapa, ok: true, detalhe: detalhe ?? "ok" });
      } catch (e) {
        const msg = e instanceof FalhaDeEtapa ? e.message : `erro do robô: ${String(e.message).split("\n")[0]}`;
        verificacoes.push({ grupo, etapa, ok: false, detalhe: msg, severidade: e.severidade ?? "Média" });
        log(`${grupo} › ${etapa}: ${msg}`);
        return;
      }
    }
    log(`${grupo}: ok`);
  }
  /** Exige a resposta esperada; senão a etapa falha com o status e o começo da resposta. */
  const exigir = (res, esperado, oque) => {
    const ok = Array.isArray(esperado) ? esperado.includes(res.status) : res.status === esperado;
    if (!ok) {
      const e = new FalhaDeEtapa(`${oque}: HTTP ${res.status} ${(res.json?.erro ?? res.corpo).toString().slice(0, 200)}`);
      if (res.status >= 500) e.severidade = "Alta";
      throw e;
    }
    return res.json;
  };
  const conferir = (cond, msg, severidade = "Alta") => { if (!cond) { const e = new FalhaDeEtapa(msg); e.severidade = severidade; throw e; } };
  const pagina = async (r, url) => { const resp = await r.get(url, { failOnStatusCode: false }); return { status: resp.status(), texto: await resp.text() }; };
  const csv = async (url) => { const resp = await admin.get(url, { failOnStatusCode: false }); return lerCsv(await resp.text()); };

  try {
    const rafael = A.tecnicoRafael ? { id: A.tecnicoRafael } : null;
    const conta = A.contaBancaria; // a conta da demonstração: recebimento e pagamento caem nela

    // 1) Solicitação → OS → app do técnico (offline) → relatório → aceite
    await fluxo("1. Solicitação → OS → técnico → relatório → aceite", [
      ["portal abre a solicitação", async (c) => {
        c.portal = await entrarNoPortal(browser, base, ROBO_PORTAL_ADMIN.email);
        const r = await chamar(c.portal.req, "POST", `${base}/api/portal/chamados`, { descricao: `${marca}: ar não gela (solicitação do robô)`, urgencia: "NORMAL" });
        const j = exigir(r, [200, 201], "POST /api/portal/chamados");
        c.osId = j.id; c.chamado = j.chamadoNumero;
        return `chamado ${j.chamadoNumero}`;
      }],
      ["a solicitação aparece para o escritório", async (c) => {
        const j = exigir(await chamar(admin, "GET", "/api/solicitacoes"), 200, "GET /api/solicitacoes");
        const lista = Array.isArray(j) ? j : j?.solicitacoes ?? j?.itens ?? [];
        conferir(lista.some((s) => s.id === c.osId), `a solicitação ${c.chamado} não está na lista de solicitações`);
        return `${lista.length} na lista`;
      }],
      ["o escritório aceita e agenda para o técnico", async (c) => {
        conferir(rafael, "o técnico Rafael não está na lista de técnicos", "Média");
        const corpo = { dataHora: `${hoje}T10:00`, descricao: `${marca}: visita para o ar que não gela`, tecnicoId: rafael.id };
        const aceitar = (x = {}) => chamar(admin, "POST", `/api/solicitacoes/${c.osId}/aceitar`, { ...corpo, ...x });
        // Rafael já ocupado às 10:00: o encaixe, como na tela, com o choque à vista
        let r = await aceitar();
        if (r.json?.codigo === "CONFLITO") r = await aceitar({ conflitosVistos: r.json.ids });
        const j = exigir(r, [200, 201], "aceitar a solicitação");
        const os = exigir(await chamar(admin, "GET", `/api/ordens/${c.osId}`), 200, "GET da OS");
        c.numero = os.numero; c.atividadeId = os.atividades?.[0]?.id;
        conferir(c.atividadeId, "a OS aceita não tem atividade");
        conferir(os.status === "AGENDADA", `a OS aceita ficou ${os.status}, não AGENDADA`);
        return `OS ${os.numero} agendada (${j?.ok ?? "ok"})`;
      }],
      ["a OS aparece no app do técnico", async (c) => {
        c.tec = await entrarNaApi(pw.request, base, "rafael@polarclima.exemplo");
        const meuDia = exigir(await chamar(c.tec, "GET", "/api/tecnico/meu-dia"), 200, "Meu dia");
        const ag = await chamar(c.tec, "GET", "/api/tecnico/agenda");
        conferir(JSON.stringify(meuDia).includes(c.atividadeId) || ag.corpo.includes(c.atividadeId), `a atividade da OS ${c.numero} não aparece no Meu dia nem na agenda do técnico`);
        return "no Meu dia";
      }],
      ["offline: a fila acumulada sincroniza de uma vez", async (c) => {
        // a fila do app: operações gravadas sem rede (com a hora em que aconteceram), mandadas juntas quando volta
        const antes = Date.now() - 40 * 60_000;
        c.ops = [
          { id: randomUUID(), atividadeId: c.atividadeId, tipo: "visualizada", em: new Date(antes).toISOString() },
          { id: randomUUID(), atividadeId: c.atividadeId, tipo: "avisoCliente", em: new Date(antes + 60_000).toISOString(), dados: { evento: "A_CAMINHO" } },
          { id: randomUUID(), atividadeId: c.atividadeId, tipo: "iniciar", em: new Date(antes + 20 * 60_000).toISOString() },
          { id: randomUUID(), atividadeId: c.atividadeId, tipo: "concluir", em: new Date(antes + 35 * 60_000).toISOString(), dados: { resumo: `${marca}: limpeza e recarga de gás feitas offline`, semEquipamentoMotivo: "Equipamento sem etiqueta: cadastrar na próxima visita (robô)" } },
        ];
        const j = exigir(await chamar(c.tec, "POST", "/api/tecnico/sync", { operacoes: c.ops, agora: new Date().toISOString() }), 200, "POST /api/tecnico/sync");
        const res = j?.resultados ?? [];
        const ruins = res.filter((x) => x && (x.ok === false || x.erro || /erro|recus/i.test(String(x.status ?? ""))));
        conferir(!ruins.length, `a sincronização recusou: ${JSON.stringify(ruins).slice(0, 250)}`);
        return `${res.length} operações aplicadas`;
      }],
      ["reenviar a mesma fila não duplica", async (c) => {
        const j = exigir(await chamar(c.tec, "POST", "/api/tecnico/sync", { operacoes: c.ops }), 200, "reenvio da fila");
        const os = exigir(await chamar(admin, "GET", `/api/ordens/${c.osId}`), 200, "GET da OS");
        conferir((os.atividades ?? []).length === 1, `a OS ficou com ${(os.atividades ?? []).length} atividades depois do reenvio`);
        c.osFinal = os;
        return `reenvio: ${JSON.stringify(j?.resultados?.map((x) => x.status ?? x.ok)).slice(0, 80)}`;
      }],
      ["a OS conclui e o relatório nasce", async (c) => {
        conferir(c.osFinal.status === "CONCLUIDA", `depois da conclusão no app a OS ficou ${c.osFinal.status}`);
        const rel = exigir(await chamar(admin, "GET", `/api/ordens/${c.osId}/relatorios`), 200, "relatórios da OS");
        const lista = Array.isArray(rel) ? rel : rel?.relatorios ?? [];
        conferir(lista.length > 0, "a OS concluída não tem relatório");
        c.tokenRel = (lista.find((x) => x.escopo === "GERAL") ?? lista[0]).tokenPublico;
        const pag = await pagina(admin, `/relatorio/${c.tokenRel}`);
        conferir(pag.status === 200, `o link do relatório respondeu ${pag.status}`);
        conferir(pag.texto.includes(c.numero) || pag.texto.includes(c.chamado), `o relatório não mostra o número da OS (${c.numero})`);
        return `${lista.length} relatório(s); link abre com ${c.numero}`;
      }],
      ["o cliente dá o aceite pelo link", async (c) => {
        const ac = exigir(await chamar(admin, "GET", `/api/ordens/${c.osId}/aceite`), 200, "estado do aceite");
        const token = String(ac?.caminhoPublico ?? "").split("/").pop();
        conferir(token, `a OS concluída não tem link de aceite (${JSON.stringify(ac).slice(0, 120)})`);
        const pag = await pagina(c.portal.req, `${base}/relatorio/aceite/${token}`);
        conferir(pag.status === 200, `a página do aceite respondeu ${pag.status}`);
        exigir(await chamar(c.portal.req, "POST", `${base}/api/publico/aceites/${token}/confirmar`, { nome: "Paulo Portal (robô)", avaliacao: 5 }), [200, 201], "confirmar o aceite");
        const depois = exigir(await chamar(admin, "GET", `/api/ordens/${c.osId}/aceite`), 200, "estado do aceite");
        conferir(depois?.estado && depois.estado !== ac.estado, `o aceite continuou "${depois?.estado}" depois de confirmado`);
        return `aceite: ${ac.estado} → ${depois.estado}`;
      }],
      ["os números batem: escritório, portal e relatório", async (c) => {
        const ficha = await pagina(admin, `/ordens/${c.osId}`);
        const portal = await pagina(c.portal.req, `${base}/portal/chamados/${c.osId}`);
        conferir(ficha.texto.includes(c.numero), `a ficha da OS não mostra ${c.numero}`);
        conferir(portal.status === 200 && (portal.texto.includes(c.chamado) || portal.texto.includes(c.numero)), `o chamado no portal (${portal.status}) não mostra ${c.chamado}`);
        await c.portal.ctx.close();
        await c.tec.dispose();
        return `${c.numero} / chamado ${c.chamado} nas três telas`;
      }],
    ]);

    // 2) Orçamento → link → aprovação → OS e fatura → baixa
    await fluxo("2. Orçamento → aprovação pelo link → OS", [
      ["criar o orçamento", async (c) => {
        c.itens = [{ descricao: `${marca}: limpeza de split`, quantidade: 3, valorUnitario: 123.45 }, { descricao: `${marca}: carga de gás`, quantidade: 1, valorUnitario: 0.07 }];
        c.total = Math.round(c.itens.reduce((s, i) => s + i.quantidade * i.valorUnitario, 0) * 100) / 100;
        const j = exigir(await chamar(admin, "POST", "/api/orcamentos", { clienteId: A.cliente, servicos: c.itens }), [200, 201], "POST /api/orcamentos");
        c.id = j.id; c.codigo = j.codigo; c.token = j.tokenPublico;
        conferir(Number(j.totalGeral) === c.total, `total do orçamento ${j.totalGeral}, esperado ${c.total}`);
        return `${j.codigo}: R$ ${brl(c.total)}`;
      }],
      ["enviar pelo link", async (c) => {
        const j = exigir(await chamar(admin, "POST", `/api/orcamentos/${c.id}/enviar`, { canal: "LINK" }), 200, "enviar o orçamento");
        conferir(String(j?.publicUrl ?? "").includes(c.token), "o link devolvido não é o do orçamento");
        return "ENVIADO";
      }],
      ["o link público mostra o mesmo total", async (c) => {
        const pub = exigir(await chamar(admin, "GET", `/api/publico/orcamentos/${c.token}`), 200, "dados públicos");
        conferir(Number(pub.totalGeral) === c.total, `o link público diz ${pub.totalGeral}, a ficha ${c.total}`);
        const pag = await pagina(admin, `/orcamento/${c.token}`);
        conferir(pag.texto.includes(brl(c.total)), `a página pública não mostra R$ ${brl(c.total)}`);
        const ficha = await pagina(admin, `/orcamentos/${c.id}`);
        conferir(ficha.texto.includes(brl(c.total)), `a ficha do orçamento não mostra R$ ${brl(c.total)}`);
        return `R$ ${brl(c.total)} na API, no link e na ficha`;
      }],
      ["o cliente aprova pelo link", async (c) => {
        const anon = await pw.request.newContext({ baseURL: base });
        exigir(await chamar(anon, "POST", `/api/publico/orcamentos/${c.token}/aprovar`, { nome: "Cliente Robô", cpf: "12345678909", assinaturaUrl: PNG }), 200, "aprovar pelo link");
        const segunda = await chamar(anon, "POST", `/api/publico/orcamentos/${c.token}/aprovar`, { nome: "Cliente Robô", cpf: "12345678909", assinaturaUrl: PNG });
        conferir(segunda.status >= 400 && segunda.status < 500, `aprovar de novo respondeu ${segunda.status} (devia recusar)`, "Média");
        await anon.dispose();
        return "APROVADO; a segunda aprovação é recusada";
      }],
      ["a OS e a fatura nascem com o mesmo valor", async (c) => {
        const orc = exigir(await chamar(admin, "GET", `/api/orcamentos/${c.id}`), 200, "GET do orçamento");
        conferir(orc.status === "APROVADO", `o orçamento ficou ${orc.status}`);
        conferir((orc.ordensServico ?? []).length === 1, `o orçamento aprovado tem ${(orc.ordensServico ?? []).length} OS`);
        const fat = exigir(await chamar(admin, "POST", `/api/orcamentos/${c.id}/faturar`, {}), 200, "fatura do orçamento");
        conferir(fat.jaExistia === true, "a fatura não tinha nascido na aprovação (o Faturar criou agora)", "Média");
        const med = exigir(await chamar(admin, "GET", `/api/medicoes/${fat.id}`), 200, "GET da fatura");
        conferir(Number(med.valorLiquido) === c.total, `fatura líquida ${med.valorLiquido}, orçamento ${c.total}`);
        c.conta = med.contasReceber?.[0]?.id;
        conferir(c.conta, "a fatura não tem conta a receber");
        const cr = exigir(await chamar(admin, "GET", `/api/contas-receber/${c.conta}`), 200, "GET da conta a receber");
        conferir(Number(cr.valor) === c.total, `conta a receber ${cr.valor}, orçamento ${c.total}`);
        c.numeroConta = cr.numero;
        return `OS ${orc.ordensServico[0].ordemServico?.numero}; fatura ${fat.rotulo ?? fat.numero}; conta ${cr.numero} de R$ ${brl(cr.valor)}`;
      }],
      ["baixa do recebimento e a exportação bate", async (c) => {
        exigir(await chamar(admin, "POST", `/api/contas-receber/${c.conta}/recebimentos`, { data: hoje, contaBancariaId: conta }), [200, 201], "informar o recebimento");
        const cr = exigir(await chamar(admin, "GET", `/api/contas-receber/${c.conta}`), 200, "GET da conta");
        conferir(/RECEBID/.test(cr.status), `depois da baixa a conta ficou ${cr.status}`);
        const linhas = await csv(`/api/contas-receber/exportar?periodo=todos&q=${encodeURIComponent(c.numeroConta)}`);
        const l = linhas.find((x) => x["Número"] === c.numeroConta);
        conferir(l, `a exportação de contas a receber não traz ${c.numeroConta}`);
        conferir(numeroBr(l["Valor"]) === c.total && numeroBr(l["Recebido"]) === c.total, `exportação: valor ${l["Valor"]}, recebido ${l["Recebido"]}; esperado ${brl(c.total)}`);
        return `${cr.status}; exportação com R$ ${l["Recebido"]} recebido`;
      }],
    ]);

    // 3) Contrato → Faturar o mês → fatura → NFS-e → boleto → baixa
    await fluxo("3. Contrato → Faturar o mês → fatura → NFS-e → boleto → baixa", [
      ["criar o contrato ativo", async (c) => {
        c.valor = 1987.65;
        const num = exigir(await chamar(admin, "GET", "/api/contratos/proximo-numero"), 200, "próximo número");
        const corpo = { clienteId: A.cliente, numero: num?.numero ?? `CT-ROBO-${Date.now()}`, tipo: "MANUTENCAO_PREVENTIVA", status: "ATIVO", dataInicio: `${hoje.slice(0, 8)}01`, diaVencimento: 28, itens: [{ descricao: `${marca}: manutenção mensal`, quantidade: 1, valorUnitario: c.valor }] };
        const j = exigir(await chamar(admin, "POST", "/api/contratos", corpo), [200, 201], "POST /api/contratos");
        c.id = j.id; c.numero = j.numero;
        conferir(Number(j.valorMensal) === c.valor, `valor mensal ${j.valorMensal}, itens somam ${c.valor}`);
        return `${j.numero}: R$ ${brl(c.valor)}/mês`;
      }],
      ["o contrato aparece no Faturar o mês com o mesmo valor", async (c) => {
        c.comp = hoje.slice(0, 7);
        const j = exigir(await chamar(admin, "GET", `/api/faturar-mes?competencia=${c.comp}`), 200, "GET /api/faturar-mes");
        const cli = (j.clientes ?? []).find((x) => x.id === A.cliente);
        const linha = cli?.linhas?.find((l) => l.chave === `contrato:${c.id}`);
        conferir(linha, `o contrato ${c.numero} não aparece no Faturar o mês de ${c.comp}`);
        conferir(!linha.bloqueio, `o contrato aparece bloqueado: ${JSON.stringify(linha.bloqueio).slice(0, 150)}`, "Média");
        conferir(Number(linha.valor) === c.valor, `Faturar o mês diz ${linha.valor}, o contrato ${c.valor}`);
        return `linha de R$ ${brl(linha.valor)}`;
      }],
      ["faturar o mês gera a fatura e a conta", async (c) => {
        const j = exigir(await chamar(admin, "POST", "/api/faturar-mes", { competencia: c.comp, clientes: [{ clienteId: A.cliente, chaves: [`contrato:${c.id}`] }] }), [200, 201], "POST /api/faturar-mes");
        const med = (j?.faturas ?? []).find((f) => Number(f.valor) === c.valor) ?? j?.faturas?.[0];
        conferir(med?.id, `o Faturar o mês não devolveu a fatura do contrato ${c.numero} (${JSON.stringify(j).slice(0, 150)})`);
        c.med = exigir(await chamar(admin, "GET", `/api/medicoes/${med.id}`), 200, "GET da fatura");
        conferir(Number(c.med.valorTotal) === c.valor, `fatura de ${c.med.valorTotal}, contrato de ${c.valor}`);
        c.conta = c.med.contasReceber?.[0]?.id;
        return `fatura ${c.med.numero} (${c.med.status}) de R$ ${brl(c.med.valorTotal)}${c.conta ? "" : "; sem conta a receber ainda (cliente com aprovação)"}`;
      }],
      ["NFS-e sem o PlugNotas: recusa clara, sem erro 500", async (c) => {
        const r = await chamar(admin, "POST", "/api/fiscal/notas", { medicaoId: c.med.id, origem: "MEDICAO" });
        conferir(r.status < 500, `emitir a NFS-e deu HTTP ${r.status}`);
        conferir(r.status < 300 || r.json?.erro, `emitir a NFS-e recusou sem mensagem (HTTP ${r.status})`, "Média");
        return `HTTP ${r.status}: ${(r.json?.erro ?? r.json?.status ?? "").toString().slice(0, 100)}`;
      }],
      ["boleto sem banco configurado: recusa clara, sem erro 500", async (c) => {
        const r = await chamar(admin, "POST", `/api/medicoes/${c.med.id}/boleto`, {});
        conferir(r.status < 500, `gerar o boleto deu HTTP ${r.status}: ${(r.json?.erro ?? r.corpo).slice(0, 120)}`);
        conferir(r.status < 300 || r.json?.erro, `gerar o boleto recusou sem mensagem (HTTP ${r.status})`, "Média");
        return `HTTP ${r.status}: ${(r.json?.erro ?? "").toString().slice(0, 100)}`;
      }],
      ["baixa e a fatura fica paga", async (c) => {
        if (!c.conta) return "sem conta a receber (fatura aguarda a aprovação do cliente): baixa não se aplica";
        exigir(await chamar(admin, "POST", `/api/contas-receber/${c.conta}/recebimentos`, { data: hoje, contaBancariaId: conta }), [200, 201], "informar o recebimento");
        const cr = exigir(await chamar(admin, "GET", `/api/contas-receber/${c.conta}`), 200, "GET da conta");
        conferir(/RECEBID/.test(cr.status), `a conta ficou ${cr.status} depois da baixa`);
        const med = exigir(await chamar(admin, "GET", `/api/medicoes/${c.med.id}`), 200, "GET da fatura");
        return `conta ${cr.status}; fatura ${med.status}`;
      }],
    ]);

    // 4) Conta a pagar → pagamento → extrato
    await fluxo("4. Conta a pagar → pagamento → extrato", [
      ["lançar a conta a pagar", async (c) => {
        c.valor = 321.09;
        const j = exigir(await chamar(admin, "POST", "/api/contas-pagar", { descricao: `${marca}: compra de filtros`, valorTotal: c.valor, dataVencimento: hoje }), [200, 201], "POST /api/contas-pagar");
        c.id = j.id ?? j.conta?.id ?? j.contas?.[0]?.id;
        conferir(c.id, `a resposta não trouxe a conta: ${JSON.stringify(j).slice(0, 150)}`, "Média");
        const cp = exigir(await chamar(admin, "GET", `/api/contas-pagar/${c.id}`), 200, "GET da conta a pagar");
        c.numero = cp.numero;
        conferir(Number(cp.valorTotal) === c.valor && Number(cp.saldoRestante) === c.valor, `conta lançada com total ${cp.valorTotal} e saldo ${cp.saldoRestante}, esperado ${c.valor}`);
        return `${cp.numero}: R$ ${brl(c.valor)}`;
      }],
      ["pagar", async (c) => {
        exigir(await chamar(admin, "POST", `/api/contas-pagar/${c.id}/pagamentos`, { valor: c.valor, dataPagamento: hoje, contaBancariaId: conta }), [200, 201], "registrar o pagamento");
        const cp = exigir(await chamar(admin, "GET", `/api/contas-pagar/${c.id}`), 200, "GET da conta a pagar");
        conferir(Number(cp.saldoRestante) === 0, `depois do pagamento o saldo ficou ${cp.saldoRestante}`);
        return `${cp.status}`;
      }],
      ["o pagamento aparece no extrato com o mesmo valor", async (c) => {
        const resp = await admin.get(`/api/financeiro/extrato/exportar?de=${hoje}&ate=${hoje}`, { failOnStatusCode: false });
        const texto = await resp.text();
        conferir(resp.status() === 200, `a exportação do extrato respondeu ${resp.status()}`);
        const linhas = lerCsv(texto);
        const l = linhas.find((x) => Object.values(x).some((v) => String(v).includes(c.numero) || String(v).includes(`${marca}: compra de filtros`)));
        conferir(l, `o pagamento ${c.numero} não aparece no extrato de hoje (${linhas.length} linhas)`);
        const valores = Object.values(l).map(numeroBr).filter((n) => Math.abs(n) === c.valor);
        conferir(valores.length, `a linha do extrato não tem R$ ${brl(c.valor)}: ${JSON.stringify(l).slice(0, 200)}`);
        return `linha do extrato com R$ ${brl(c.valor)}`;
      }],
    ]);

    // 5) PMOC → equipamentos → cronograma → publicação → OS
    await fluxo("5. PMOC → cronograma → OS", [
      ["criar o plano", async (c) => {
        const ini = hoje, fim = `${Number(hoje.slice(0, 4)) + 1}${hoje.slice(4)}`;
        c.unidade = A.unidadeDoCliente ?? A.unidade;
        const j = exigir(await chamar(admin, "POST", "/api/pmocs", { nome: `${marca}: PMOC`, clienteId: A.cliente, unidadeId: c.unidade, dataInicio: ini, dataExpiracao: fim, status: "RASCUNHO", tecnicoPadraoId: rafael?.id }), [200, 201], "POST /api/pmocs");
        c.id = j.id; c.plano = j;
        return `plano ${j.numero ?? j.id}`;
      }],
      ["equipamento novo no local, ligado ao plano", async (c) => {
        // equipamento novo a cada rodada: um equipamento só pode estar em um plano vigente
        const eq = exigir(await chamar(admin, "POST", "/api/equipamentos", { unidadeId: c.unidade, tipo: "AR_CONDICIONADO_SPLIT", marca: "Robô", modelo: marca }), [200, 201], "POST /api/equipamentos");
        exigir(await chamar(admin, "POST", `/api/pmocs/${c.id}/equipamentos`, { equipamentoIds: [eq.id] }), [200, 201], "ligar o equipamento ao plano");
        c.equipamentos = [eq];
        return `equipamento ${eq.id.slice(-6)} ligado`;
      }],
      ["item de cronograma mensal", async (c) => {
        const tipos = exigir(await chamar(admin, "GET", "/api/tipos-os"), 200, "tipos de OS");
        const tipo = (Array.isArray(tipos) ? tipos : tipos?.tipos ?? tipos?.itens ?? [])[0];
        conferir(tipo, "nenhum tipo de OS cadastrado", "Média");
        exigir(await chamar(admin, "POST", `/api/pmocs/${c.id}/cronograma`, { tipoOsId: tipo.id, dataInicio: hoje, intervaloMeses: 1, diaExecucao: Math.min(28, Number(hoje.slice(8))), equipamentoId: c.equipamentos[0].id, tecnicoId: rafael?.id }), [200, 201], "item de cronograma");
        return `tipo ${tipo.nome}`;
      }],
      ["publicar gera as OS do cronograma", async (c) => {
        const atual = exigir(await chamar(admin, "GET", `/api/pmocs/${c.id}`), 200, "GET do plano");
        const corpo = { nome: atual.nome, clienteId: atual.clienteId, unidadeId: atual.unidadeId, dataInicio: String(atual.dataInicio).slice(0, 10), dataExpiracao: String(atual.dataExpiracao).slice(0, 10), status: "PUBLICADO", tecnicoPadraoId: atual.tecnicoPadraoId, rtNome: "Eng. Robô Responsável", rtCrea: "SP-0000000", artNumero: "ART-ROBO-0001" };
        exigir(await chamar(admin, "PUT", `/api/pmocs/${c.id}`, corpo), 200, "publicar o plano");
        const crono = exigir(await chamar(admin, "GET", `/api/pmocs/${c.id}/cronograma`), 200, "cronograma");
        const ordens = crono?.ordens ?? [];
        conferir(ordens.length > 0, `publicar não gerou OS no cronograma (motivo: ${crono?.motivo ?? "nenhum"})`);
        const total = (crono.totais?.futuras ?? 0) + (crono.totais?.passadas ?? 0);
        conferir(total === ordens.length, `o cronograma diz ${total} OS e lista ${ordens.length}`, "Média");
        const meses = new Set(ordens.map((x) => x.periodo));
        conferir(meses.size === ordens.length, `duas OS no mesmo mês de um item mensal (${ordens.length} OS em ${meses.size} meses)`);
        c.primeira = ordens.slice().sort((a, b) => String(a.data).localeCompare(String(b.data)))[0];
        return `${ordens.length} OS mensais (${[...meses].sort()[0]} a ${[...meses].sort().at(-1)})`;
      }],
      ["a primeira OS do plano é executada no app e o relatório nasce", async (c) => {
        const os = exigir(await chamar(admin, "GET", `/api/ordens/${c.primeira.id}`), 200, "GET da OS do plano");
        const atividadeId = os.atividades?.[0]?.id;
        conferir(atividadeId, "a OS do plano não tem atividade");
        const tec = await entrarNaApi(pw.request, base, "rafael@polarclima.exemplo");
        const eqId = c.equipamentos[0].id;
        exigir(await chamar(tec, "POST", "/api/tecnico/sync", { operacoes: [{ id: randomUUID(), atividadeId, tipo: "iniciar" }] }), 200, "iniciar a atividade");
        // o checklist do equipamento, como o app recebe: medição com número dentro da faixa, o resto OK; foto onde o item pede
        const retrato = exigir(await chamar(tec, "GET", `/api/tecnico/atividades/${atividadeId}`), 200, "retrato da atividade no app");
        const doEq = (retrato?.execucao?.equipamentos ?? []).find((e) => e.equipamento?.id === eqId) ?? retrato?.execucao?.equipamentos?.[0];
        conferir(doEq, "a atividade do plano não traz o equipamento no app");
        const ops = [{ id: randomUUID(), atividadeId, tipo: "foto", equipamentoId: eqId, dados: { dataUrl: FOTO, momento: "ANTES" } }];
        for (const it of doEq.itens ?? []) {
          const meio = it.valorMin != null && it.valorMax != null ? (Number(it.valorMin) + Number(it.valorMax)) / 2 : Number(it.valorMin ?? it.valorMax ?? 1);
          ops.push({ id: randomUUID(), atividadeId, tipo: "resposta", equipamentoId: eqId, itemId: it.id, dados: it.tipoResposta === "MEDICAO" ? { valor: meio } : { status: "OK" } });
          if (it.pedirFoto) ops.push({ id: randomUUID(), atividadeId, tipo: "foto", equipamentoId: eqId, dados: { dataUrl: FOTO, itemId: it.id } });
        }
        ops.push({ id: randomUUID(), atividadeId, tipo: "foto", equipamentoId: eqId, dados: { dataUrl: FOTO, momento: "DEPOIS" } });
        ops.push({ id: randomUUID(), atividadeId, tipo: "concluir", dados: { resumo: `${marca}: manutenção do PMOC feita pelo robô` } });
        const j = exigir(await chamar(tec, "POST", "/api/tecnico/sync", { operacoes: ops }), 200, "sincronizar a execução");
        await tec.dispose();
        const ruins = (j?.resultados ?? []).filter((x) => x && (x.ok === false || x.erro));
        conferir(!ruins.length, `o app recusou a execução da OS do plano: ${JSON.stringify(ruins).slice(0, 220)}`);
        const depois = exigir(await chamar(admin, "GET", `/api/ordens/${c.primeira.id}`), 200, "GET da OS");
        conferir(depois.status === "CONCLUIDA", `a OS do plano ficou ${depois.status}`);
        const rel = exigir(await chamar(admin, "GET", `/api/ordens/${c.primeira.id}/relatorios`), 200, "relatórios");
        const lista = Array.isArray(rel) ? rel : rel?.relatorios ?? [];
        conferir(lista.length > 0, "a OS do plano concluída não tem relatório");
        const crono = exigir(await chamar(admin, "GET", `/api/pmocs/${c.id}/cronograma`), 200, "cronograma");
        const naLista = (crono.ordens ?? []).find((x) => x.id === c.primeira.id);
        conferir(!naLista || naLista.status === "CONCLUIDA", `o cronograma ainda mostra a ${c.primeira.numero} como ${naLista?.status}`, "Média");
        return `${c.primeira.numero} concluída; ${lista.length} relatório(s)`;
      }],
    ]);
  } finally {
    await browser.close().catch(() => {});
    const descricao = "NFS-e e boleto: o sistema não tem modo simulado e o robô bloqueia a rede de fora, então a etapa confere a recusa clara (pendência do emissor ou banco não configurado), sem erro 500. A emissão de verdade fica para quando houver um simulador local do PlugNotas e do banco.";
    const { json } = gravarSuite([o.relatorio, o.saida], "fluxos", { titulo: "fluxos de ponta a ponta", descricao, modo: o.modo, inicio, verificacoes });
    log(`fim: ${json.resumo.verificacoes} etapas, ${json.resumo.achados} achados`);
    await servidor.parar();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => { console.error("[fluxos]", e); process.exit(2); });
}
