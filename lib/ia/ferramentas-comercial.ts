/**
 * Frivo IA, tarefas pelo chat, grupo 3 (orçamento, faturamento e contrato). Como em lib/ia/ferramentas-acoes, NADA é
 * gravado aqui: a ferramenta confere as regras da tela e monta o cartão; quem grava é o Confirmar, pela rota da tela
 * (app/api/ia/acoes/executar-comercial).
 *
 * - O preço é o que a pessoa digitou (lib/ia/falhas confere). O orçamento nasce em rascunho e não vai ao cliente.
 * - A aprovação pode gerar a OS e a cobrança (Configurações › Orçamentos): o cartão diz o que vai sair antes do Confirmar.
 * - Faturar gera a fatura e a conta a receber. A nota e o boleto não saem daqui.
 * - Se o valor mudar entre o cartão e o Confirmar, nada é gravado: por isso ele vai no selo.
 */
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { diaBR, ehTecnico, lista, nomeCli, t, textoCurto, type ContextoIA, type Ferramenta } from "@/lib/ia/base";
import { acharVendedorIA } from "@/lib/ia/achar-vendedor-server";
import { citados, type Pendencia } from "@/lib/ia/achar-conta-server";
import { acharOs, executores, linhaDaOs, quandoVisita, registroDaOs, semOs, type VisitaAchada } from "@/lib/ia/achar-visita-server";
import { acharOrcamento, escopoOrcamentos, itemDoOrcamento, linhaDoOrcamento, quemVe, registroDoOrcamento } from "@/lib/ia/achar-orcamento-server";
import { acharLocal } from "@/lib/ia/achar-local-server";
import { acharBanco, contasBancarias } from "@/lib/ia/ferramentas-contas";
import { acharCliente, acharTecnico, agendaDoDia, avisoDoCliente, instanteDe, nivelBloqueia, passou, quando, selar, type ResultadoAcao } from "@/lib/ia/ferramentas-acoes";
import { acharClientesIA } from "@/lib/ia/nomes-server";
import { clienteDaEscolha } from "@/lib/clientes/escolha";
import { comEscopo } from "@/lib/escopo/proprios";
import { condCardPeriodoOrcamentos } from "@/lib/listas/filtros";
import { CANAIS_APROVACAO, PODE_APROVAR_PELA_EQUIPE, ROTULO_CANAL } from "@/lib/orcamentos/aprovacao-equipe";
import { motivoNaoGerarOs } from "@/lib/orcamentos/gerar-os";
import { osDoOrcamento } from "@/lib/orcamentos/gerar-os-server";
import { faturamentoDaOs, faturamentoDoOrcamento } from "@/lib/faturamento/faturar-server";
import { itensFaturaveisDaOs } from "@/lib/faturamento-os";
import { motivoNaoFaturarOs, numeroFatura, vencimentoAvulso } from "@/lib/faturamento/fatura";
import { travaFaturarOrcamento, travaFaturarOs } from "@/lib/pedido-cliente/server";
import { travaFaturarCampoDaOs } from "@/lib/os/material-campo-cobranca-server";
import { respostaPortaoPrestacao } from "@/lib/estoque/devolucao-server";
import { respostaPortaoConferencia } from "@/lib/materiais/conferencia-server";
import { prepararExecucao } from "@/lib/os/abertura";
import { temModulo } from "@/lib/modulos/servidor";
import { CATEGORIAS_DESPESA, dataDespesaEscritorioValida, NOME_CATEGORIA, type CategoriaDespesa } from "@/lib/tecnico/despesas";
import { MESES_RENOVACAO_PADRAO, erroDoFimNovo, fimMaisMeses, podeRenovar } from "@/lib/contratos/renovacao";
import { STATUS_CONTRATO_ATIVO } from "@/lib/contratos/vigencia";
import { chaveDiaBR, chaveDiaCivil, diaCivilPassou, partesBR } from "@/lib/fuso";
import { formatarMoeda } from "@/lib/utils";
import { totalDaConta } from "@/lib/arredondar";

type Resultado = ResultadoAcao | Pendencia;
const dia = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data no formato AAAA-MM-DD");
const hora = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Hora no formato HH:MM");
const valorZ = z.number().positive().max(9_999_999).refine((v) => Math.abs(v * 100 - Math.round(v * 100)) < 1e-6, "Valor com até 2 casas");
const agoraDe = (ctx: ContextoIA) => ctx.agora ?? new Date();
const erroDe = async (r: Response) => ((await r.json().catch(() => null)) as { erro?: string } | null)?.erro ?? "A tela não permite agora.";

/* ───────── despesa da OS ───────── */

const PAGOU = { COLABORADOR: "PROPRIO", EMPRESA: "EMPRESA" } as const;
const entradaDespesa = z.object({
  os: textoCurto(30), valor: valorZ, categoria: z.enum(CATEGORIAS_DESPESA.map((c) => c.id) as [CategoriaDespesa, ...CategoriaDespesa[]]),
  quemPagou: z.enum(["COLABORADOR", "EMPRESA"]).optional(), conta: textoCurto(120).optional(), colaborador: textoCurto(120).optional(), data: dia.optional(), descricao: textoCurto(200).optional(),
}).strict();

/** A visita da despesa: a do dia, a em andamento ou a última que já passou */
function visitaDaDespesa(l: VisitaAchada[], data: string): VisitaAchada | null {
  const vivas = l.filter((v) => v.status !== "CANCELADA");
  const noDia = vivas.filter((v) => v.dataAgendada && chaveDiaBR(v.dataAgendada) === data);
  return noDia.at(-1) ?? vivas.find((v) => v.status === "EM_ANDAMENTO")
    ?? vivas.filter((v) => v.dataAgendada && chaveDiaBR(v.dataAgendada) <= data).at(-1) ?? vivas[0] ?? null;
}

async function prepararDespesaOs(i: z.infer<typeof entradaDespesa>, ctx: ContextoIA): Promise<Resultado> {
  if (ehTecnico(ctx)) return { erro: "O perfil de técnico lança a despesa pelo app." };
  const os = await acharOs(i.os, ctx);
  if (!os) return semOs(i.os);
  if (os.status === "CANCELADA") return { erro: `A ${os.numero} está cancelada.` };
  const hoje = chaveDiaBR(agoraDe(ctx));
  const data = i.data ?? hoje;
  const invalida = dataDespesaEscritorioValida(data, hoje);
  if (invalida) return { erro: invalida };
  const visita = visitaDaDespesa(os.atividades, data);
  if (!visita) return { erro: `A ${os.numero} não tem visita. A despesa entra numa visita da OS.` };
  if (i.categoria === "OUTROS" && (i.descricao ?? "").length < 3) return { faltando: "o que foi comprado ou pago" };

  let quem = executores(visita).length === 1 ? executores(visita)[0] : null;
  if (i.colaborador) {
    const daVisita = citados(i.colaborador, executores(visita), (x) => [x.nome]);
    const tc = daVisita.length === 1 ? { tecnico: daVisita[0] } : await acharTecnico(i.colaborador, ctx);
    if (!("tecnico" in tc)) return tc as Pendencia;
    quem = tc.tecnico!;
  }
  if (!quem) return { faltando: `de quem é a despesa${executores(visita).length ? ` (${executores(visita).map((x) => x.nome).join(" ou ")})` : ""}` };
  // A tela também não supõe: do bolso do colaborador vira reembolso, da empresa vira conta já paga
  if (!i.quemPagou) return { faltando: `quem pagou (${quem.nome}, com reembolso, ou a empresa)` };
  let conta: { id: string; nome: string } | null = null;
  if (i.quemPagou === "EMPRESA") {
    const todas = await contasBancarias(ctx);
    if (i.conta) {
      const b = await acharBanco(i.conta, ctx);
      if (!("banco" in b)) return b;
      conta = b.banco;
    } else if (todas.length === 1) conta = todas[0];
    else if (todas.length) return { faltando: `a conta ou o cartão que pagou (${todas.map((c) => c.nome).slice(0, 6).join(", ")})` };
  }
  const repetidas = await prisma.despesaCampo.findMany({
    where: { empresaId: ctx.empresaId, ordemServicoId: os.id, categoria: i.categoria, data: new Date(`${data}T00:00:00.000Z`), status: { not: "RECUSADA" } }, take: 3, select: { valor: true, tecnico: { select: { nome: true } } },
  });
  const r = selar(ctx, "despesa_os", {
    ordemServicoId: os.id, corpo: {
      atividadeId: visita.id, tecnicoId: quem.id, categoria: i.categoria, valor: i.valor, data, pagamento: PAGOU[i.quemPagou],
      ...(conta && { contaBancariaId: conta.id }), ...(i.descricao && { descricao: i.descricao }),
    },
  }, "Despesa da OS", [
    linhaDaOs(os),
    `Visita: ${t(visita.titulo, 80)}, ${quandoVisita(visita)}`,
    `Tipo: ${NOME_CATEGORIA[i.categoria]}`,
    `Valor: ${formatarMoeda(i.valor)}`,
    `Data: ${diaBR(data)}`,
    `Colaborador: ${quem.nome}`,
    `Quem pagou: ${i.quemPagou === "EMPRESA" ? `Empresa${conta ? ` (${conta.nome})` : ""}` : "Colaborador (reembolso)"}`,
    ...(i.descricao ? [`Observação: ${i.descricao}`] : []),
  ], [
    ...repetidas.map((x) => `A OS já tem ${NOME_CATEGORIA[i.categoria].toLowerCase()} de ${formatarMoeda(Number(x.valor))} nesse dia, de ${x.tecnico.nome}.`),
    "Entra como a aprovar, em Despesas de campo.",
  ], registroDaOs(os));
  // Lançada pelo escritório: o comprovante é opcional, como em Adicionar despesa ("Exigir a foto do cupom" é do app)
  return "proposta" in r ? { proposta: { ...r.proposta, comprovante: "opcional" } } : r;
}

/* ───────── novo orçamento ───────── */

const itemZ = z.object({ descricao: textoCurto(200), quantidade: z.number().positive().max(9999).optional(), valor: valorZ.optional() }).strict();
const entradaOrcamento = z.object({ cliente: textoCurto(120), local: textoCurto(120).optional(), itens: z.array(itemZ).min(1).max(8) }).strict();

async function prepararOrcamento(i: z.infer<typeof entradaOrcamento>, ctx: ContextoIA): Promise<Resultado> {
  const cl = await acharCliente(i.cliente, ctx);
  if (!("cliente" in cl)) return cl as Pendencia;
  const cliente = cl.cliente!;
  const semPreco = i.itens.filter((x) => x.valor == null);
  if (semPreco.length) return { faltando: `o preço de ${semPreco.map((x) => x.descricao).join(" e de ")}` };
  const l = await acharLocal(clienteDaEscolha(cliente.id), i.local, ctx);
  if ("erro" in l || "escolher" in l) return l;
  const itens = i.itens.map((x) => ({ descricao: x.descricao.charAt(0).toUpperCase() + x.descricao.slice(1), quantidade: x.quantidade ?? 1, valorUnitario: x.valor! }));
  const total = itens.reduce((s, x) => s + totalDaConta(x.quantidade, x.valorUnitario), 0);
  return selar(ctx, "novo_orcamento", { nome: nomeCli(cliente), corpo: { clienteId: cliente.id, unidadeId: l.local?.id ?? null, servicos: itens, produtos: [] } }, "Novo orçamento", [
    `Cliente: ${nomeCli(cliente)}`,
    ...(l.local ? [`Local: ${l.local.nome}`] : []),
    ...itens.map((x) => (x.quantidade === 1 ? `${x.descricao}: ${formatarMoeda(x.valorUnitario)}` : `${x.descricao}: ${x.quantidade} x ${formatarMoeda(x.valorUnitario)}`)),
    `Total: ${formatarMoeda(total)}`,
  ], [
    ...avisoDoCliente(cliente),
    ...(l.locais.length > 1 && !l.local ? [`Sem local: o cliente tem ${l.locais.length}. A escolha é no orçamento.`] : []),
    "Fica em rascunho. Nada vai ao cliente.",
  ]);
}

/* ───────── o cliente aprovou ───────── */

const entradaAprovacao = z.object({ orcamento: textoCurto(30).optional(), cliente: textoCurto(120).optional(), quem: textoCurto(120).optional(), canal: z.enum(CANAIS_APROVACAO).optional() }).strict();

async function prepararAprovacao(i: z.infer<typeof entradaAprovacao>, ctx: ContextoIA): Promise<Resultado> {
  const r = await acharOrcamento(i, ctx, [...PODE_APROVAR_PELA_EQUIPE]);
  if (!("orcamento" in r)) return r;
  const o = r.orcamento;
  if (o.status === "APROVADO" || o.status === "CONVERTIDA") return { erro: `O ${o.codigo} já está aprovado.` };
  if (!(PODE_APROVAR_PELA_EQUIPE as readonly string[]).includes(o.status)) return { erro: `O ${o.codigo} está encerrado. Reabra pela tela do orçamento.` };
  if (diaCivilPassou(o.validadeEm, agoraDe(ctx))) return { erro: `A validade do ${o.codigo} venceu em ${diaBR(o.validadeEm)}. Ajuste pela tela do orçamento.` };
  const quem = i.quem && i.quem.length >= 2 ? i.quem : nomeCli(o.cliente)!.slice(0, 120);
  const total = Number(o.totalGeral);

  // O que a aprovação faz sozinha (lib/orcamentos/aprovado-server): a pessoa lê antes de confirmar
  const avisos: string[] = [];
  if (o.tipo !== "COMUM") avisos.push("Proposta de contrato: a OS e a cobrança não saem daqui.");
  else {
    const [cfg, os, financeiro, ordens, trava, fat] = await Promise.all([
      prisma.configuracao.findUnique({ where: { empresaId: ctx.empresaId }, select: { aprovacaoGeraOs: true, aprovacaoGeraCobranca: true } }),
      osDoOrcamento(ctx.empresaId, o.id), temModulo(ctx.empresaId, "financeiro"), temModulo(ctx.empresaId, "ordens"), travaFaturarOrcamento(ctx.empresaId, o.id), faturamentoDoOrcamento(o.id, ctx.empresaId),
    ]);
    if ((cfg?.aprovacaoGeraOs ?? true) && ordens) avisos.push(os ? `A OS deste orçamento já existe: ${os.numero}.` : "Ao confirmar, a OS é aberta sem técnico e sem data.");
    if ((cfg?.aprovacaoGeraCobranca ?? true) && financeiro) {
      if (trava) avisos.push(`A cobrança não sai agora. ${trava}`);
      else if (fat && fat.saldo > 0) avisos.push(`Ao confirmar, sai a fatura com a conta a receber de ${formatarMoeda(fat.saldo)}.`);
    }
  }
  if (o.status === "RASCUNHO") avisos.push("O orçamento ainda está em rascunho: não foi enviado ao cliente.");
  return selar(ctx, "aprovar_orcamento", { orcamentoId: o.id, total, corpo: { nome: quem, canal: i.canal ?? "OUTRO" } }, "Cliente aprovou", [
    linhaDoOrcamento(o),
    `Serviço: ${t(o.nome, 120)}`,
    `Total: ${formatarMoeda(total)}`,
    `Quem aprovou: ${quem}`,
    `Por onde: ${i.canal ? ROTULO_CANAL[i.canal] : "não informado"}`,
  ], avisos, registroDoOrcamento(o));
}

/* ───────── a OS do orçamento aprovado ───────── */

const entradaOsOrcamento = z.object({ orcamento: textoCurto(30).optional(), cliente: textoCurto(120).optional(), tecnico: textoCurto(120).optional(), data: dia.optional(), hora: hora.optional() }).strict();

async function prepararOsDoOrcamento(i: z.infer<typeof entradaOsOrcamento>, ctx: ContextoIA): Promise<Resultado> {
  const r = await acharOrcamento(i, ctx, ["APROVADO"]);
  if (!("orcamento" in r)) return r;
  const o = r.orcamento;
  const ja = await osDoOrcamento(ctx.empresaId, o.id);
  if (ja) return { erro: `O ${o.codigo} já tem a ${ja.numero}.`, listas: [lista("OS do orçamento", `/ordens/${ja.id}`, 1, [{ rotulo: ja.numero, href: `/ordens/${ja.id}` }], 1, undefined, ["OS", "OS"])] };
  const motivo = motivoNaoGerarOs(o);
  if (motivo) return { erro: o.status === "APROVADO" ? motivo : `O ${o.codigo} ainda não foi aprovado.` };
  if (!i.tecnico) return { faltando: "quem executa (o nome do técnico)" };
  const tc = await acharTecnico(i.tecnico, ctx);
  if (!("tecnico" in tc)) return tc as Pendencia;
  const tecnico = tc.tecnico!;
  if (i.data && !i.hora) return { faltando: "o horário da visita" };
  const em = i.data && i.hora ? instanteDe(i.data, i.hora) : null;
  if (i.data && !em) return { erro: "Data inválida." };
  if (em && passou(em, ctx)) return { erro: "A data e a hora já passaram." };
  const execucao = { tecnicoId: tecnico.id, ...(em && { dataAgendada: em.toISOString() }) };
  const prep = await prepararExecucao(ctx.empresaId, execucao);
  if ("erro" in prep) return { erro: prep.erro };
  return selar(ctx, "os_do_orcamento", { orcamentoId: o.id, codigo: o.codigo, corpo: { execucao } }, "OS do orçamento", [
    linhaDoOrcamento(o),
    `Serviço: ${t(o.nome, 120)}`,
    `Quem executa: ${tecnico.nome}`,
    `Quando: ${em ? quando(em) : "a agendar"}`,
  ], em ? await agendaDoDia(tecnico, em, ctx) : [], registroDoOrcamento(o));
}

/* ───────── faturar a OS ───────── */

const entradaFaturar = z.object({ os: textoCurto(30), vencimento: dia.optional(), parcelas: z.number().int().min(1).max(48).optional() }).strict();

async function prepararFaturamento(i: z.infer<typeof entradaFaturar>, ctx: ContextoIA): Promise<Resultado> {
  const os = await acharOs(i.os, ctx);
  if (!os) return semOs(i.os);
  // As travas da rota, na ordem dela: o que ela recusaria não vira cartão
  const fat = await faturamentoDaOs(os.id);
  const existente = fat.outra ?? (fat.saldo <= 0 ? fat.ultima : null);
  if (existente) {
    const href = `/financeiro/faturas/${existente.id}`, rotulo = `Fatura ${numeroFatura(existente.numero)}`;
    return { erro: `A ${os.numero} já foi faturada: ${rotulo}.`, listas: [lista("Fatura da OS", href, 1, [{ rotulo, href }], 1, undefined, ["fatura", "faturas"])] };
  }
  const dados = await prisma.ordemServico.findFirstOrThrow({ where: { id: os.id, empresaId: ctx.empresaId }, select: { status: true, contratoId: true, emGarantia: true, cliente: { select: { diaFaturamento: true } } } });
  const motivo = motivoNaoFaturarOs(dados) ?? await travaFaturarOs(ctx.empresaId, os.id) ?? await travaFaturarCampoDaOs(os.id);
  if (motivo) return { erro: motivo };
  const portao = await respostaPortaoPrestacao(ctx.empresaId, os.id, "faturar") ?? await respostaPortaoConferencia(ctx.empresaId, quemVe(ctx), os.id);
  if (portao) return { erro: await erroDe(portao) };
  if (fat.saldo <= 0) return { erro: `A ${os.numero} não tem item executado com valor. Marque os itens na tela da OS.` };

  const agora = agoraDe(ctx), hoje = chaveDiaBR(agora);
  if (i.vencimento && i.vencimento < hoje) return { erro: `O vencimento ${diaBR(i.vencimento)} já passou.` };
  if (i.vencimento && Number.isNaN(Date.parse(`${i.vencimento}T00:00:00Z`))) return { erro: "Data inválida." };
  const p = partesBR(agora);
  const vence = i.vencimento ?? chaveDiaCivil(vencimentoAvulso(dados.cliente.diaFaturamento, { ano: p.ano, mes0: p.mes, dia: p.dia }));
  const parcelas = i.parcelas ?? 1;
  const { itens, adicionais } = await itensFaturaveisDaOs(os.id);
  const nomes = [...itens.map((x) => x.descricao), ...adicionais.map((x) => x.descricao)];
  return selar(ctx, "faturar_os", {
    ordemServicoId: os.id, saldo: fat.saldo, corpo: i.vencimento || parcelas > 1 ? { parcelamento: { quantidade: parcelas, primeiroVencimento: vence } } : {},
  }, "Faturar OS", [
    linhaDaOs(os),
    ...nomes.slice(0, 5).map((x) => `Item: ${t(x, 100)}`),
    ...(nomes.length > 5 ? [`E mais ${nomes.length - 5}`] : []),
    ...(fat.faturado > 0 ? [`Já faturado: ${formatarMoeda(fat.faturado)}`] : []),
    `Valor: ${formatarMoeda(fat.saldo)}${parcelas > 1 ? `, em ${parcelas} parcelas` : ""}`,
    `${parcelas > 1 ? "Primeiro vencimento" : "Vencimento"}: ${diaBR(vence)}`,
  ], ["Gera a fatura e a conta a receber. A nota e o boleto não saem agora."], registroDaOs(os));
}

/* ───────── renovar contrato ───────── */

const entradaRenovar = z.object({ cliente: textoCurto(120).optional(), contrato: textoCurto(40).optional(), meses: z.number().int().min(1).max(120).optional() }).strict();

async function prepararRenovacao(i: z.infer<typeof entradaRenovar>, ctx: ContextoIA): Promise<Resultado> {
  if (!i.cliente && !i.contrato) return { faltando: "o cliente ou o número do contrato" };
  const clientes = i.cliente ? await acharClientesIA(i.cliente, ctx.empresaId, { memoria: ctx.memoria }) : [];
  if (i.cliente && !clientes.length) return { erro: `Nenhum cliente encontrado com "${t(i.cliente, 60)}".` };
  const achados = await prisma.contrato.findMany({
    where: {
      empresaId: ctx.empresaId, ...(i.cliente && { clienteId: { in: clientes.map((c) => c.id) } }), ...(i.contrato && { numero: { contains: i.contrato.trim(), mode: "insensitive" } }),
      status: { in: [...STATUS_CONTRATO_ATIVO] },
    },
    orderBy: { dataFim: "asc" }, take: 6, select: { id: true, numero: true, status: true, dataFim: true, cliente: { select: { nome: true, nomeFantasia: true } } },
  });
  const dito = i.cliente ? (clientes.length === 1 ? nomeCli(clientes[0]) : t(i.cliente, 60)) : t(i.contrato, 40);
  if (!achados.length) return { erro: `Nenhum contrato ativo de ${dito}.` };
  const renovaveis = achados.filter((c) => podeRenovar(c));
  if (!renovaveis.length) return { erro: `O contrato ${achados[0].numero} não tem fim de vigência: não precisa renovar.` };
  if (renovaveis.length > 1) return { escolher: "contrato", opcoes: renovaveis.slice(0, 5).map((c) => `${c.numero}, ${nomeCli(c.cliente)}, até ${diaBR(c.dataFim)}`) };
  const c = renovaveis[0];
  const fim = chaveDiaCivil(c.dataFim!), meses = i.meses ?? MESES_RENOVACAO_PADRAO, fimNovo = fimMaisMeses(fim, meses);
  const invalido = erroDoFimNovo(fim, fimNovo);
  if (invalido) return { erro: invalido };
  return selar(ctx, "renovar_contrato", { contratoId: c.id, numero: c.numero, fimEsperado: fim, fimNovo }, "Renovar contrato", [
    `Contrato: ${c.numero}, ${nomeCli(c.cliente)}`,
    `Fim da vigência: ${diaBR(fimNovo)} (antes: ${diaBR(fim)})`,
    `Prazo: mais ${meses} ${meses === 1 ? "mês" : "meses"}`,
  ], ["O reajuste não entra aqui: aplique em Contratos, se for o caso."], [{ rotulo: c.numero, href: `/contratos/${c.id}` }]);
}

/* ───────── orçamentos esperando resposta ───────── */

async function orcamentosAguardando(i: { vendedor?: string }, ctx: ContextoIA) {
  const agora = agoraDe(ctx);
  const v = i.vendedor ? await acharVendedorIA(i.vendedor, ctx) : null;
  if (v && !("nome" in v)) return v;
  // O mesmo recorte do cartão "Em aberto" da tela Orçamentos; o vencido fica à parte
  const de = (card: string) => comEscopo({ empresaId: ctx.empresaId, ...(v && { vendedorId: v.id }), ...(condCardPeriodoOrcamentos(card, agora) as object) }, escopoOrcamentos(ctx));
  const [soma, linhas, vencidos] = await Promise.all([
    prisma.orcamento.aggregate({ where: de("EM_ABERTO"), _count: true, _sum: { totalGeral: true } }),
    prisma.orcamento.findMany({
      where: de("EM_ABERTO"), orderBy: [{ enviadoEm: "asc" }, { criadoEm: "asc" }], take: 15,
      select: { id: true, codigo: true, nome: true, tipo: true, status: true, validadeEm: true, visualizadoEm: true, enviadoEm: true, totalGeral: true, clienteId: true, cliente: { select: { nome: true, nomeFantasia: true } } },
    }),
    prisma.orcamento.count({ where: de("VENCIDO") }),
  ]);
  const nota = vencidos ? { vencidosSemResposta: vencidos } : {};
  if (!soma._count) return { encontrado: false, mensagem: `Nenhum orçamento${v ? ` de ${v.nome}` : ""} esperando resposta.`, ...nota };
  return { ...lista(v ? `Em aberto, de ${v.nome}` : "Em aberto", `/orcamentos?card=EM_ABERTO&periodo=todos${v ? `&vendedorId=${v.id}` : ""}`, soma._count, linhas.map((o) => itemDoOrcamento(o, agora)), 15, Number(soma._sum.totalGeral ?? 0), ["orçamento", "orçamentos"]), ...nota };
}

/* ───────── as ferramentas ───────── */

const PROPOSTA = "Só PREPARA: a pessoa confirma no cartão.";
const objeto = (properties: Record<string, unknown>, required: string[]) => ({ type: "object", properties, required, additionalProperties: false });
const texto = (description: string) => ({ type: "string", description });
const OS = texto("Número da OS (ex.: OS-107 ou 107)");
const ORC = texto("Número do orçamento (ex.: ORC-201), se a pessoa disse");
const CLIENTE = texto("O cliente, do jeito que a pessoa disse");

export const FERRAMENTAS_COMERCIAL: Ferramenta[] = [
  {
    nome: "preparar_despesa_os",
    descricao: `Prepara uma despesa de campo numa OS (estacionamento, pedágio, combustível, alimentação, hospedagem, material). ${PROPOSTA}`,
    entrada: entradaDespesa,
    schema: objeto({
      os: OS, valor: { type: "number", description: "O valor que a pessoa disse, em reais" }, categoria: { type: "string", enum: CATEGORIAS_DESPESA.map((c) => c.id) },
      quemPagou: { type: "string", enum: ["COLABORADOR", "EMPRESA"], description: "Só se a pessoa disse: do bolso do colaborador ou da empresa" }, conta: texto("A conta ou o cartão da empresa que pagou, se a pessoa disse"),
      colaborador: texto("De quem é a despesa, se a pessoa disse"), data: texto("Dia da despesa, AAAA-MM-DD, se não for hoje"), descricao: texto("O que foi pago, obrigatório em OUTROS"),
    }, ["os", "valor", "categoria"]),
    exige: [["ordens", "editar"]],
    executar: async (i, ctx) => (await nivelBloqueia(ctx, "despesa_os")) ?? prepararDespesaOs(i, ctx),
  },
  {
    nome: "preparar_orcamento",
    descricao: `Prepara um orçamento novo, em rascunho, com os serviços e os preços que a pessoa disse. ${PROPOSTA}`,
    entrada: entradaOrcamento,
    schema: objeto({
      cliente: CLIENTE, local: texto("O local do cliente, se a pessoa disse"),
      itens: {
        type: "array", description: "Um item por serviço",
        items: objeto({ descricao: texto("O serviço, com as palavras da pessoa"), quantidade: { type: "number" }, valor: { type: "number", description: "Preço de UMA unidade, só o que a pessoa disse" } }, ["descricao"]),
      },
    }, ["cliente", "itens"]),
    exige: [["orcamentos", "criar"]], mostraValores: true,
    executar: async (i, ctx) => (await nivelBloqueia(ctx, "novo_orcamento")) ?? prepararOrcamento(i, ctx),
  },
  {
    nome: "preparar_aprovacao",
    descricao: `Prepara o registro de que o CLIENTE aprovou um orçamento. ${PROPOSTA}`,
    entrada: entradaAprovacao,
    schema: objeto({ orcamento: ORC, cliente: CLIENTE, quem: texto("A pessoa que aprovou, se foi dita"), canal: { type: "string", enum: [...CANAIS_APROVACAO], description: "Por onde aprovou, só se a pessoa disse" } }, []),
    exige: [["orcamentos", "aprovar"]], mostraValores: true,
    executar: async (i, ctx) => (await nivelBloqueia(ctx, "aprovar_orcamento")) ?? prepararAprovacao(i, ctx),
  },
  {
    nome: "preparar_os_orcamento",
    descricao: `Prepara a OS de um orçamento já aprovado, com o cliente, o local e os itens dele. ${PROPOSTA}`,
    entrada: entradaOsOrcamento,
    schema: objeto({ orcamento: ORC, cliente: CLIENTE, tecnico: texto("Quem executa"), data: texto("Dia, AAAA-MM-DD"), hora: texto("Hora, HH:MM") }, []),
    exige: [["orcamentos", "visualizar"], ["ordens", "criar"]],
    executar: async (i, ctx) => (await nivelBloqueia(ctx, "os_do_orcamento")) ?? prepararOsDoOrcamento(i, ctx),
  },
  {
    nome: "preparar_faturamento_os",
    descricao: `Prepara a fatura de UMA OS concluída, com a conta a receber. Não emite nota nem boleto. ${PROPOSTA}`,
    entrada: entradaFaturar,
    schema: objeto({ os: OS, vencimento: texto("Vencimento (o primeiro, se parcelado), AAAA-MM-DD, se a pessoa disse"), parcelas: { type: "integer", description: "Em quantas vezes, se a pessoa disse" } }, ["os"]),
    exige: [["financeiro", "medicoes"]], mostraValores: true,
    executar: async (i, ctx) => (await nivelBloqueia(ctx, "faturar_os")) ?? prepararFaturamento(i, ctx),
  },
  {
    nome: "preparar_renovacao",
    descricao: `Prepara a renovação de um contrato: o novo fim da vigência. Sem o prazo dito, 12 meses. ${PROPOSTA}`,
    entrada: entradaRenovar,
    schema: objeto({ cliente: CLIENTE, contrato: texto("Número do contrato, se a pessoa disse"), meses: { type: "integer", description: "Por quantos meses" } }, []),
    exige: [["contratos", "editar"]], mostraValores: true,
    executar: async (i, ctx) => (await nivelBloqueia(ctx, "renovar_contrato")) ?? prepararRenovacao(i, ctx),
  },
  {
    nome: "orcamentos_aguardando",
    descricao: "Orçamentos enviados que o cliente ainda não aprovou nem recusou, com o total. Os que passaram da validade vêm contados à parte. `vendedor`: o nome, ou \"eu\" (\"meus orçamentos\").",
    entrada: z.object({ vendedor: textoCurto(80).optional() }).strict(),
    schema: objeto({ vendedor: { type: "string" } }, []),
    exige: [["orcamentos", "visualizar"]], mostraValores: true,
    executar: orcamentosAguardando,
  },
];
