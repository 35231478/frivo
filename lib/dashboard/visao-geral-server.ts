/**
 * Consultas da Visão geral (o Painel, 18/12): uma por seção, só agregados ou listas curtas. Toda consulta filtra por
 * `empresaId`. Cada número conta pelo MESMO filtro da lista que ele abre (lib/dashboard/visao-geral), para o número e
 * a lista não se separarem. "Hoje" e "mês" seguem o calendário de Brasília (lib/fuso).
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { lerPeriodo, hojeBR, diaMais } from "@/lib/periodo";
import { chaveDiaBR, chaveDiaCivil, diaCivilDeChave, diasAteDiaCivil, hojeDiaCivil, horaBR, inicioHojeBR } from "@/lib/fuso";
import { CARD_SO_COBRANCAS, condCardPeriodoPagar, condCardPeriodoReceber, condPeriodoVencimento } from "@/lib/listas/filtros";
import { whereAtividades } from "@/lib/atividades/lista";
import { atividadesDoDia } from "@/lib/operacao/atividades-do-dia-server";
import { ondeDiaDeHoje } from "@/lib/os/em-curso-server";
import { fotosDosColaboradores } from "@/lib/colaborador/foto-server";
import type { AtividadePainel } from "@/lib/dashboard/operacao-dia";
import { saldoDoAgregado } from "@/lib/financeiro/parcelas-server";
import { saldosDaEmpresa } from "@/lib/financeiro/movimentos-server";
import { vendasNoPeriodo } from "@/lib/financeiro/vendas-periodo-server";
import { resumoConciliacaoDasContas } from "@/lib/financeiro/conciliacao-server";
import { extratoDaEmpresa } from "@/lib/financeiro/extrato-server";
import { montarFluxoDiario, type DiaFluxo } from "@/lib/financeiro/fluxo-diario";
import { bancoDaConta, bancoDoCodigo } from "@/lib/financeiro/bancos";
import { SOLICITACAO_PENDENTE } from "@/lib/solicitacoes";
import { comEscopo, filtroOrdens, type QuemVe } from "@/lib/escopo/proprios";
import { avisosAtivos } from "@/lib/pmoc-avisos-server";
import { configDocumentos } from "@/lib/documentos-empresa/servidor";
import { prazosAvisoDaEmpresa } from "@/lib/prazos-aviso-server";
import { diasAvisoVeiculoDaEmpresa, documentosQuitados } from "@/lib/veiculos/despesas-server";
import { diasAvisoContratoDaEmpresa } from "@/lib/contratos/renovacao-server";
import { condContratoVencendo } from "@/lib/contratos/vigencia";
import { rotuloEquipe } from "@/lib/atividade-equipe";
import { FILTRO_PARTE, hrefLancamentosSemConta, type ParteFinanceira } from "@/lib/dashboard/visao-geral";
import { FONTES_VENCIMENTOS, type BlocoId, type FonteVencimento } from "@/lib/dashboard/blocos";
import { dadosOsDoDia } from "@/lib/dashboard/dados";
import { totalAFaturar } from "@/lib/financeiro/a-faturar";
import { nomeDoCliente, SEM_CLIENTE } from "@/lib/financeiro/sem-cliente";

type EscopoOs = Prisma.OrdemServicoWhereInput;
const nomeCliente = (c: { nome: string; nomeFantasia: string | null } | null | undefined) => (c ? c.nomeFantasia || c.nome : "—");
const PARTES: ParteFinanceira[] = ["vencidos", "hoje", "restante"];

/* ───────── A receber / A pagar ───────── */

export interface ParteValor { valor: number; quantidade: number }
export type LadoFinanceiro = Record<ParteFinanceira, ParteValor>;

/**
 * Vencidos, Vencem hoje e Restante do mês: os cards da lista de contas a receber e a pagar (o mesmo where e o mesmo
 * campo somado: o saldo do que está em aberto). `receber`: só com Financeiro › Contas a receber.
 */
export async function dadosReceberPagar(empresaId: string, ver: { receber: boolean }, agora = new Date()) {
  // A faturar (Edione, 19/12): orçamentos aprovados ainda sem fatura, a OS concluída ou não. Fica numa linha à parte
  // do A receber e NÃO entra no total: é venda ainda não cobrada. A mesma função da lista (?faturar=1)
  const periodo = (parte: ParteFinanceira) => condPeriodoVencimento(lerPeriodo(FILTRO_PARTE[parte], agora, { permitirTodos: true }));
  const receber = (parte: ParteFinanceira) => prisma.contaReceber.aggregate({
    where: { empresaId, excluidaEm: null, AND: [CARD_SO_COBRANCAS, periodo(parte) ?? {}, condCardPeriodoReceber(FILTRO_PARTE[parte].card, agora) ?? {}] as object[] },
    _sum: { valor: true, valorRecebido: true }, _count: { _all: true },
  }).then((a) => ({ valor: saldoDoAgregado(a), quantidade: a._count._all }));
  const pagar = (parte: ParteFinanceira) => prisma.contaPagar.aggregate({
    where: { empresaId, AND: [periodo(parte) ?? {}, condCardPeriodoPagar(FILTRO_PARTE[parte].card, agora) ?? {}] as object[] },
    _sum: { saldoRestante: true }, _count: { _all: true },
  }).then((a) => ({ valor: Number(a._sum.saldoRestante ?? 0), quantidade: a._count._all }));
  const [r, p, aFaturar, inadimplentes] = await Promise.all([
    ver.receber ? Promise.all(PARTES.map(receber)) : null,
    Promise.all(PARTES.map(pagar)),
    ver.receber ? totalAFaturar(empresaId, agora) : null,
    ver.receber ? dadosInadimplentes(empresaId, agora) : null,
  ]);
  const lado = (xs: ParteValor[]) => Object.fromEntries(PARTES.map((k, i) => [k, xs[i]])) as LadoFinanceiro;
  return { receber: r ? lado(r) : null, pagar: lado(p), aFaturar, inadimplentes };
}

/** Quantos clientes o painel mostra; os outros estão em Inadimplentes */
export const MAX_INADIMPLENTES = 3;

/**
 * Quem deve mais: os primeiros da tela Inadimplentes, na mesma ordem (o maior saldo, depois o maior atraso), pelas
 * mesmas contas do card Vencidos. A soma por cliente é do banco: só vêm os nomes dos que aparecem.
 */
export async function dadosInadimplentes(empresaId: string, agora = new Date()) {
  const grupos = await prisma.contaReceber.groupBy({
    by: ["clienteId"], where: { empresaId, excluidaEm: null, AND: [CARD_SO_COBRANCAS, condCardPeriodoReceber("VENCIDO", agora) ?? {}] as object[] },
    _sum: { valor: true, valorRecebido: true }, _min: { dataVencimento: true }, _count: { _all: true },
  });
  const devendo = grupos.map((g) => ({
    clienteId: g.clienteId, valor: saldoDoAgregado(g), parcelas: g._count._all,
    dias: g._min.dataVencimento ? Math.max(0, -(diasAteDiaCivil(g._min.dataVencimento, agora) ?? 0)) : 0,
  })).filter((g) => g.valor > 0).sort((a, b) => b.valor - a.valor || b.dias - a.dias);
  const maiores = devendo.slice(0, MAX_INADIMPLENTES);
  const ids = maiores.flatMap((g) => g.clienteId ?? []);
  const clientes = ids.length ? await prisma.cliente.findMany({ where: { empresaId, id: { in: ids } }, select: { id: true, nome: true, nomeFantasia: true } }) : [];
  const nomes = new Map(clientes.map((c) => [c.id, nomeDoCliente(c)]));
  return { clientes: devendo.length, maiores: maiores.map((g) => ({ ...g, nome: (g.clienteId && nomes.get(g.clienteId)) || SEM_CLIENTE })) };
}

/* ───────── Precisa da sua atenção (Painel operacional) ───────── */

/**
 * As atividades atrasadas (a regra e o where da lista de Atividades com `atrasadas=1`) e o MAIOR atraso em dias, pelo
 * dia de referência mais antigo (o prazo próprio ou, sem ele, o dia agendado); as solicitações aguardando triagem,
 * com quantas vêm de cada canal (portal do cliente e QR Code; WhatsApp).
 */
export async function dadosAtencao(empresaId: string, quem: QuemVe | undefined, agora = new Date()) {
  const where = whereAtividades(empresaId, { atrasadas: "1" }, agora, filtroOrdens(quem));
  const [atrasadas, comPrazo, semPrazo, porOrigem] = await Promise.all([
    prisma.atividadeOs.count({ where }),
    prisma.atividadeOs.aggregate({ where: { AND: [where, { prazo: { not: null } }] }, _min: { prazo: true } }),
    prisma.atividadeOs.aggregate({ where: { AND: [where, { prazo: null }] }, _min: { dataAgendada: true } }),
    prisma.ordemServico.groupBy({
      by: ["origem"], where: comEscopo({ empresaId, ...SOLICITACAO_PENDENTE } as EscopoOs, filtroOrdens(quem)), _count: { _all: true },
    }),
  ]);
  const atraso = (dia: Date | null | undefined) => (dia ? Math.max(0, -(diasAteDiaCivil(dia, agora) ?? 0)) : 0);
  const maisAntigaSemPrazo = semPrazo._min?.dataAgendada;
  const maiorAtraso = Math.max(
    atraso(comPrazo._min?.prazo),
    atraso(maisAntigaSemPrazo ? diaCivilDeChave(chaveDiaBR(maisAntigaSemPrazo)) : null),
  );
  const origem = (o: string) => porOrigem.find((g) => g.origem === o)?._count._all ?? 0;
  const portal = origem("PORTAL_CLIENTE"), whatsapp = origem("WHATSAPP");
  return { atrasadas, maiorAtraso: atrasadas ? maiorAtraso : 0, solicitacoes: portal + whatsapp, origem: { portal, whatsapp } };
}

/* ───────── Operação do dia (Painel operacional) ───────── */

/**
 * As atividades de um dia (a consulta da Linha do tempo e do Mapa, lib/operacao/atividades-do-dia-server: as mesmas
 * situações e a mesma regra do dia) e, dos técnicos delas, o nome e a foto (para os rostos de "em paralelo").
 */
export async function dadosOperacao(empresaId: string, quem: QuemVe | undefined, dia: string, agora = new Date()) {
  const lista = await atividadesDoDia(empresaId, quem ?? {}, dia, agora, { emCurso: true });
  const ids = [...new Set(lista.flatMap((a) => a.tecnicoIds))];
  const [tecnicos, fotos] = ids.length
    ? await Promise.all([
      prisma.tecnico.findMany({ where: { empresaId, id: { in: ids } }, select: { id: true, nome: true } }),
      fotosDosColaboradores(ids),
    ])
    : [[], new Map<string, string>()];
  const atividades: AtividadePainel[] = lista.map((a) => ({
    id: a.id, osId: a.osId, numero: a.numero, cliente: a.cliente, titulo: a.titulo, tipo: a.tipoOs?.nome ?? null, inicio: a.inicio, semHorario: a.semHorario,
    duracaoMin: a.duracaoMin, situacao: a.situacao, tecnicoIds: a.tecnicoIds, desde: a.desde,
  }));
  return {
    dia, hoje: hojeBR(agora), atividades,
    tecnicos: Object.fromEntries(tecnicos.map((t) => [t.id, { nome: t.nome, foto: fotos.get(t.id) ?? null }])) as Record<string, { nome: string; foto: string | null }>,
  };
}

/* ───────── Saldo em contas ───────── */

/**
 * O saldo de hoje de cada conta ativa (a regra única de lib/financeiro/movimentos) e o total, como em Contas financeiras.
 * Com as conciliações pendentes de cada conta (a mesma contagem da coluna Conciliações de Contas financeiras): null
 * enquanto a conta nunca importou extrato (não há o que conciliar).
 */
export async function dadosSaldo(empresaId: string, agora = new Date()) {
  const [contas, saldos, conciliacao] = await Promise.all([
    prisma.contaBancaria.findMany({
      where: { empresaId, ativo: true },
      orderBy: [{ padrao: "desc" }, { nome: "asc" }],
      select: { id: true, nome: true, codigoBanco: true, banco: true, tipo: true },
    }),
    saldosDaEmpresa(empresaId, agora),
    // nunca derruba o painel: sem o resumo, as contas aparecem sem o selo
    resumoConciliacaoDasContas(empresaId).catch((err) => { console.error("[painel] conciliações pendentes", err); return new Map<string, { pendencias: number }>(); }),
  ]);
  return {
    total: saldos.total,
    emBranco: saldos.emBranco,
    hrefSemConta: hrefLancamentosSemConta(hojeBR(agora)),
    contas: contas.map((c) => ({
      id: c.id, nome: c.nome, codigoBanco: c.codigoBanco, banco: c.banco,
      bancoNome: bancoDoCodigo(c.codigoBanco)?.nome ?? bancoDaConta(c),
      saldo: saldos.porConta.get(c.id) ?? 0,
      pendencias: conciliacao.get(c.id)?.pendencias ?? null,
    })),
  };
}

/* ───────── Fluxo de caixa diário ───────── */

/** Os dias do gráfico: a semana que passou e a que vem, com hoje no meio (como o Conta Azul) */
export const DIAS_ANTES_FLUXO = 6;
export const DIAS_DEPOIS_FLUXO = 7;

/** O fluxo dos dias em volta de hoje, de todas as contas: a mesma conta do Fluxo de caixa (lib/financeiro/fluxo-diario) */
export async function dadosFluxo(empresaId: string, agora = new Date()): Promise<{ dias: DiaFluxo[] }> {
  const hoje = hojeBR(agora);
  const de = diaMais(hoje, -DIAS_ANTES_FLUXO), ate = diaMais(hoje, DIAS_DEPOIS_FLUXO);
  const e = await extratoDaEmpresa(empresaId, { de, ate }, agora, undefined, { comPedidosDeCompra: true, marcasDepois: true });
  return { dias: montarFluxoDiario(e, { de, ate }, hoje).dias };
}

/* ───────── Gráfico de vendas ───────── */

/**
 * As VENDAS de cada mês do ano corrente (o "Gráfico de vendas" da Visão geral do Conta Azul; o "vendas por mês" do
 * Edione): as contas a receber pela data da venda, a competência (a mesma data da DRE); a conta sem competência vale
 * pelo vencimento. A conta é a da Visão de competência (lib/financeiro/vendas-periodo-server): o parcelado inteiro no
 * dia do lançamento, sem as canceladas e sem a renegociação (vale a cobrança original).
 * Antes o gráfico somava pelo mês do VENCIMENTO, que é a cobrança, não a venda.
 */
export async function dadosFaturamento(empresaId: string, agora = new Date()) {
  const ano = hojeBR(agora).slice(0, 4);
  const meses = Array.from({ length: 12 }, (_, i) => `${ano}-${String(i + 1).padStart(2, "0")}`);
  const valores = await Promise.all(meses.map((mes) => vendasNoPeriodo(empresaId, lerPeriodo({ mes }, agora))));
  return { ano: Number(ano), mesAtual: hojeBR(agora).slice(0, 7), meses: meses.map((mes, i) => ({ mes, valor: valores[i] })) };
}

/* ───────── Equipe hoje ───────── */

/**
 * Os técnicos com atividade hoje (a regra do dia da Agenda, lib/dashboard/dados › dadosOsDoDia) e, de cada um, a
 * atividade ATUAL: a que está em andamento; sem ela, a próxima ainda não concluída (null = o dia dele acabou).
 */
export async function dadosEquipe(empresaId: string, agora = new Date(), eo: EscopoOs = {}) {
  const dia = await dadosOsDoDia(empresaId, agora, eo);
  const pendentes = dia.total ? await prisma.atividadeOs.findMany({
    where: {
      empresaId, AND: [await ondeDiaDeHoje(empresaId, agora)], status: { in: ["AGENDADA", "EM_ANDAMENTO"] },
      ordemServico: comEscopo({ status: { not: "CANCELADA" } } as EscopoOs, eo),
    },
    orderBy: [{ dataAgendada: "asc" }, { id: "asc" }],
    select: {
      tecnicoId: true, status: true, dataAgendada: true, semHorario: true, iniciadaEm: true,
      ordemServico: { select: { id: true, numero: true, cliente: { select: { nome: true, nomeFantasia: true } } } },
    },
  }) : [];
  const atual = new Map<string, (typeof pendentes)[number]>();
  for (const a of pendentes) {
    const chave = a.tecnicoId ?? "sem-tecnico";
    const ja = atual.get(chave);
    if (!ja || (a.status === "EM_ANDAMENTO" && ja.status !== "EM_ANDAMENTO")) atual.set(chave, a);
  }
  return {
    outros: dia.outros,
    linhas: dia.linhas.map((l) => {
      const a = atual.get(l.chave);
      return {
        chave: l.chave, nome: l.nome, equipe: l.equipe ? rotuloEquipe(l.equipe) : null,
        concluidas: l.concluidas, total: l.total, aoVivoDesde: l.aoVivoDesde,
        atual: a ? {
          osId: a.ordemServico.id, numero: a.ordemServico.numero, cliente: nomeCliente(a.ordemServico.cliente),
          emAndamento: a.status === "EM_ANDAMENTO",
          // a hora marcada (ou a do início, quando já começou); a visita "sem horário" fica sem hora
          hora: a.status === "EM_ANDAMENTO" && a.iniciadaEm ? horaBR(a.iniciadaEm) : a.semHorario || !a.dataAgendada ? null : horaBR(a.dataAgendada),
        } : null,
      };
    }),
  };
}

/* ───────── Vence nos próximos dias ───────── */

export interface ItemVencimento {
  fonte: FonteVencimento;
  /** "AAAA-MM-DD" */
  data: string;
  titulo: string;
  detalhe: string | null;
  href: string;
}

/** Quantos itens a lista mostra; passando disso, "Ver todos" abre as Pendências (que juntam os mesmos avisos) */
export const MAX_VENCIMENTOS = 6;

/**
 * O que vence de hoje até o fim do aviso de cada módulo (os dias que a empresa configurou, os mesmos das listas e do
 * sino), em data: planos de PMOC, documentos da empresa, garantias de equipamentos, documentos, seguro e revisão da
 * frota, e contratos. `ver`: as fontes que o perfil vê (e que a empresa tem ligadas).
 */
export async function dadosVencimentos(empresaId: string, ver: ReadonlySet<FonteVencimento>, agora = new Date()) {
  const hoje = hojeDiaCivil(agora);
  const hojeChave = hojeBR(agora);
  const ate = (dias: number) => hojeDiaCivil(agora, dias);
  const fontes = await Promise.all([
    ver.has("pmoc") ? avisosAtivos(empresaId, agora).then((xs) => xs
      .filter((a) => a.tipo === "VENCENDO" && a.dataExpiracao >= hojeChave)
      .map((a): ItemVencimento => ({ fonte: "pmoc", data: a.dataExpiracao, titulo: `PMOC ${a.nome}`, detalhe: a.cliente, href: `/pmoc/${a.pmocId}` }))) : [],
    ver.has("documentosEmpresa") ? configDocumentos(empresaId).then(({ avisoDias }) => prisma.documentoEmpresa.findMany({
      where: { empresaId, substituidoPorId: null, validoAte: { gte: hoje, lte: ate(avisoDias) } },
      orderBy: { validoAte: "asc" }, select: { id: true, nome: true, validoAte: true },
    })).then((xs) => xs.map((d): ItemVencimento => ({ fonte: "documentosEmpresa", data: chaveDiaCivil(d.validoAte!), titulo: d.nome, detalhe: "Documento da empresa", href: "/documentos-empresa" }))) : [],
    ver.has("equipamentos") ? prazosAvisoDaEmpresa(empresaId).then((p) => prisma.equipamento.findMany({
      where: { empresaId, ativo: true, garantiaAte: { gte: hoje, lte: ate(p.garantiaEquipamento) } },
      orderBy: { garantiaAte: "asc" },
      select: { id: true, nome: true, marca: true, modelo: true, garantiaAte: true, unidade: { select: { cliente: { select: { nome: true, nomeFantasia: true } } } } },
    })).then((xs) => xs.map((e): ItemVencimento => ({
      fonte: "equipamentos", data: chaveDiaCivil(e.garantiaAte!), titulo: `Garantia · ${e.nome || [e.marca, e.modelo].filter(Boolean).join(" ")}`,
      detalhe: nomeCliente(e.unidade?.cliente), href: `/equipamentos/${e.id}`,
    }))) : [],
    ver.has("veiculos") ? Promise.all([diasAvisoVeiculoDaEmpresa(empresaId), documentosQuitados(empresaId)]).then(async ([dias, quitados]) => {
      const janela = { gte: hoje, lte: ate(dias) };
      const [docs, veiculos] = await Promise.all([
        prisma.veiculoDocumento.findMany({
          where: { veiculo: { empresaId, status: { not: "INATIVO" } }, dataVencimento: janela, id: { notIn: quitados } }, orderBy: { dataVencimento: "asc" },
          select: { nome: true, dataVencimento: true, veiculo: { select: { id: true, placa: true } } },
        }),
        prisma.veiculo.findMany({
          where: { empresaId, status: { not: "INATIVO" }, OR: [{ seguroVencimento: janela }, { proximaRevisaoData: janela }] },
          select: { id: true, placa: true, modelo: true, seguroVencimento: true, proximaRevisaoData: true },
        }),
      ]);
      const dentro = (d: Date | null) => !!d && d >= hoje && d <= ate(dias);
      return [
        ...docs.map((d): ItemVencimento => ({ fonte: "veiculos", data: chaveDiaCivil(d.dataVencimento!), titulo: `${d.nome} · ${d.veiculo.placa}`, detalhe: "Frota", href: `/veiculos/${d.veiculo.id}/editar?aba=documentos` })),
        ...veiculos.flatMap((v) => [
          ...(dentro(v.seguroVencimento) ? [{ fonte: "veiculos" as const, data: chaveDiaCivil(v.seguroVencimento!), titulo: `Seguro · ${v.placa}`, detalhe: v.modelo, href: `/veiculos/${v.id}/editar?aba=documentos` }] : []),
          ...(dentro(v.proximaRevisaoData) ? [{ fonte: "veiculos" as const, data: chaveDiaCivil(v.proximaRevisaoData!), titulo: `Revisão · ${v.placa}`, detalhe: v.modelo, href: `/veiculos/${v.id}/editar?aba=manutencoes` }] : []),
        ]),
      ];
    }) : [],
    ver.has("contratos") ? diasAvisoContratoDaEmpresa(empresaId).then((dias) => prisma.contrato.findMany({
      where: { empresaId, ...condContratoVencendo(dias, agora) }, orderBy: { dataFim: "asc" },
      select: { id: true, numero: true, dataFim: true, cliente: { select: { nome: true, nomeFantasia: true } } },
    })).then((xs) => xs.map((c): ItemVencimento => ({ fonte: "contratos", data: chaveDiaCivil(c.dataFim!), titulo: `Contrato ${c.numero}`, detalhe: nomeCliente(c.cliente), href: `/contratos/${c.id}` }))) : [],
  ]);
  const todos = fontes.flat().sort((a, b) => a.data.localeCompare(b.data) || a.titulo.localeCompare(b.titulo, "pt-BR"));
  return { itens: todos.slice(0, MAX_VENCIMENTOS), total: todos.length, hoje: hojeChave };
}

/* ───────── Carregar as seções ───────── */

export type DadosBloco = {
  "receber-pagar": Awaited<ReturnType<typeof dadosReceberPagar>>;
  atencao: Awaited<ReturnType<typeof dadosAtencao>>;
  operacao: Awaited<ReturnType<typeof dadosOperacao>>;
  saldo: Awaited<ReturnType<typeof dadosSaldo>>;
  fluxo: Awaited<ReturnType<typeof dadosFluxo>>;
  faturamento: Awaited<ReturnType<typeof dadosFaturamento>>;
  equipe: Awaited<ReturnType<typeof dadosEquipe>>;
  vencimentos: Awaited<ReturnType<typeof dadosVencimentos>>;
};

export interface ContextoUsuario {
  empresaId: string;
  podeVer: (modulo: string, acao?: string) => boolean;
  /** COM-1: quem vê ("Ver só os próprios") */
  quem?: QuemVe;
  /** As fontes de "Vence nos próximos dias" que o perfil vê e a empresa tem ligadas (sem isso: as que o perfil vê) */
  fontesVencimento?: ReadonlySet<FonteVencimento>;
  /** O dia de "Operação do dia" (AAAA-MM-DD; sem ele, hoje) */
  dia?: string;
}

/** Carrega só as seções pedidas; uma seção que falha não derruba o painel. */
export async function carregarBlocos(ids: BlocoId[], ctx: ContextoUsuario, agora = new Date()) {
  const { empresaId, podeVer } = ctx;
  const eo = filtroOrdens(ctx.quem);
  const fontes = ctx.fontesVencimento ?? new Set(FONTES_VENCIMENTOS.filter((m) => podeVer(m)));
  const carregadores: { [K in BlocoId]: () => Promise<DadosBloco[K]> } = {
    "receber-pagar": () => dadosReceberPagar(empresaId, { receber: podeVer("financeiro", "contasReceber") }, agora),
    atencao: () => dadosAtencao(empresaId, ctx.quem, agora),
    operacao: () => dadosOperacao(empresaId, ctx.quem, ctx.dia ?? hojeBR(agora), agora),
    saldo: () => dadosSaldo(empresaId, agora),
    fluxo: () => dadosFluxo(empresaId, agora),
    faturamento: () => dadosFaturamento(empresaId, agora),
    equipe: () => dadosEquipe(empresaId, agora, eo),
    vencimentos: () => dadosVencimentos(empresaId, fontes, agora),
  };
  const resultados = await Promise.allSettled(ids.map((id) => carregadores[id]()));
  const dados: Partial<{ [K in BlocoId]: DadosBloco[K] | { erro: true } }> = {};
  ids.forEach((id, i) => {
    const r = resultados[i];
    if (r.status === "fulfilled") (dados as Record<string, unknown>)[id] = r.value;
    else {
      console.error(`[dashboard] falha ao carregar a seção ${id}:`, r.reason);
      (dados as Record<string, unknown>)[id] = { erro: true };
    }
  });
  return dados;
}
