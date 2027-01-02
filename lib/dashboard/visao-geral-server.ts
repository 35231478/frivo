/**
 * Consultas da Visão geral (o Painel, 18/12): uma por seção, só agregados ou listas curtas. Toda consulta filtra por
 * `empresaId`. Cada número conta pelo MESMO filtro da lista que ele abre (lib/dashboard/visao-geral), para o número e
 * a lista não se separarem. "Hoje" e "mês" seguem o calendário de Brasília (lib/fuso).
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { lerPeriodo, hojeBR, diaMais, inicioSemana } from "@/lib/periodo";
import { textoNaoIniciada } from "@/lib/viagens/duracao";
import { chaveDiaBR, chaveDiaCivil, diaCivilDeChave, diasAteDiaCivil, hojeDiaCivil, horaBR, inicioHojeBR } from "@/lib/fuso";
import { CARD_SO_COBRANCAS, condCardPeriodoPagar, condCardPeriodoReceber, condPeriodoVencimento } from "@/lib/listas/filtros";
import { whereAtividades } from "@/lib/atividades/lista";
import { atividadesDoDia } from "@/lib/operacao/atividades-do-dia-server";
import { whereOrdensDaLista } from "@/lib/listas/filtros-server";
import { whereImpedimentoAberto } from "@/lib/pausas/servidor";
import { pessoasDaEmpresa } from "@/lib/chat/pessoas-servidor";
import { semSinalHa } from "@/lib/dashboard/operacao-dia";
import { contarAlarmesWhatsapp } from "@/lib/whatsapp/alarmes-server";
import type { PapelAtendimento } from "@/lib/whatsapp/atendimento";
import { ondeDiaDeHoje } from "@/lib/os/em-curso-server";
import { fotosDosColaboradores } from "@/lib/colaborador/foto-server";
import type { AtividadePainel } from "@/lib/dashboard/operacao-dia";
import { saldoDoAgregado } from "@/lib/financeiro/parcelas-server";
import { saldosDaEmpresa } from "@/lib/financeiro/movimentos-server";
import { valoresDasVendas } from "@/lib/financeiro/vendas-relatorios-server";
import { resumoConciliacaoDasContas } from "@/lib/financeiro/conciliacao-server";
import { extratoDaEmpresa } from "@/lib/financeiro/extrato-server";
import { ehCompraPrevista, totaisDoFiltro } from "@/lib/financeiro/extrato";
import { fluxoDiarioDaEmpresa } from "@/lib/financeiro/fluxo-caixa-server";
import { montarFluxoDiario, type DiaFluxo } from "@/lib/financeiro/fluxo-diario";
import { bancoDaConta, bancoDoCodigo } from "@/lib/financeiro/bancos";
import { SOLICITACAO_PENDENTE, SOLICITACAO_URGENTE } from "@/lib/solicitacoes";
import { comEscopo, filtroOrcamentos, filtroOrdens, type QuemVe } from "@/lib/escopo/proprios";
import { DIAS_ORCAMENTO_PARADO, whereSemResposta } from "@/lib/orcamentos/ciclo";
import { avisosAtivos } from "@/lib/pmoc-avisos-server";
import { nomeComPmoc } from "@/lib/pmoc-cronograma";
import { configDocumentos } from "@/lib/documentos-empresa/servidor";
import { prazosAvisoDaEmpresa } from "@/lib/prazos-aviso-server";
import { diasAvisoVeiculoDaEmpresa, documentosQuitados } from "@/lib/veiculos/despesas-server";
import { diasAvisoContratoDaEmpresa } from "@/lib/contratos/renovacao-server";
import { condContratoVencendo } from "@/lib/contratos/vigencia";
import { retornosVencendo } from "@/lib/retornos/pendencia-server";
import { urlConfirmarRetorno } from "@/lib/retornos/regras";
import { rotuloEquipe } from "@/lib/atividade-equipe";
import { FILTRO_PARTE, hrefLancamentosSemConta, mesContraAnterior, type ParteFinanceira, filtroAmanha } from "@/lib/dashboard/visao-geral";
import { fabricanteModelo, nomeDoEquipamento } from "@/lib/equipamento-descricao";
import { FONTES_VENCIMENTOS, veFonte, type BlocoId, type FonteVencimento } from "@/lib/dashboard/blocos";
import { dadosOsDoDia, MAX_EQUIPE } from "@/lib/dashboard/dados";
import { totalAFaturar } from "@/lib/financeiro/a-faturar";
import { dadosInadimplentes } from "@/lib/dashboard/inadimplentes-server";

type EscopoOs = Prisma.OrdemServicoWhereInput;
const nomeCliente = (c: { nome: string; nomeFantasia: string | null } | null | undefined) => (c ? c.nomeFantasia || c.nome : "—");
const PARTES: ParteFinanceira[] = ["vencidos", "hoje", "restante"];

/* ───────── A receber / A pagar ───────── */

export interface ParteValor { valor: number; quantidade: number }
export type LadoFinanceiro = Record<ParteFinanceira, ParteValor> & {
  /** O que vence amanhã (também está no Restante do mês, menos no último dia do mês) */
  amanha: ParteValor;
};

/**
 * Vencidos, Vencem hoje, Amanhã e Restante do mês: os cards da lista de contas a receber e a pagar (o mesmo where e o mesmo
 * campo somado: o saldo do que está em aberto). `receber`: só com Financeiro › Contas a receber.
 */
export async function dadosReceberPagar(empresaId: string, ver: { receber: boolean }, agora = new Date()) {
  // A faturar (Edione, 19/12): orçamentos aprovados ainda sem fatura, a OS concluída ou não. Fica numa linha à parte
  // do A receber e NÃO entra no total: é venda ainda não cobrada. A mesma função da lista (?faturar=1)
  const amanha = diaMais(hojeBR(agora), 1);
  const filtros = [...PARTES.map((parte) => FILTRO_PARTE[parte]), filtroAmanha(amanha)];
  type Filtro = (typeof filtros)[number];
  const periodo = (f: Filtro) => condPeriodoVencimento(lerPeriodo(f, agora, { permitirTodos: true }));
  const receber = (f: Filtro) => prisma.contaReceber.aggregate({
    where: { empresaId, excluidaEm: null, AND: [CARD_SO_COBRANCAS, periodo(f) ?? {}, condCardPeriodoReceber(f.card, agora) ?? {}] as object[] },
    _sum: { valor: true, valorRecebido: true }, _count: { _all: true },
  }).then((a) => ({ valor: saldoDoAgregado(a), quantidade: a._count._all }));
  const pagar = (f: Filtro) => prisma.contaPagar.aggregate({
    where: { empresaId, AND: [periodo(f) ?? {}, condCardPeriodoPagar(f.card, agora) ?? {}] as object[] },
    _sum: { saldoRestante: true }, _count: { _all: true },
  }).then((a) => ({ valor: Number(a._sum.saldoRestante ?? 0), quantidade: a._count._all }));
  const [r, p, aFaturar] = await Promise.all([
    ver.receber ? Promise.all(filtros.map(receber)) : null,
    Promise.all(filtros.map(pagar)),
    ver.receber ? totalAFaturar(empresaId, agora) : null,
  ]);
  const lado = (xs: ParteValor[]) => Object.fromEntries([...PARTES, "amanha"].map((k, i) => [k, xs[i]])) as LadoFinanceiro;
  return { amanha, receber: r ? lado(r) : null, pagar: lado(p), aFaturar };
}

/* ───────── Precisa da sua atenção (Painel operacional) ───────── */

/**
 * As atividades atrasadas (a regra e o where da lista de Atividades com `atrasadas=1`) e o MAIOR atraso em dias, pelo
 * dia de referência mais antigo (o prazo próprio ou, sem ele, o dia agendado); as solicitações aguardando triagem,
 * com quantas vêm de cada canal (portal do cliente e QR Code; WhatsApp).
 *
 * E o que ainda dá para resolver hoje: as visitas não iniciadas no horário, as paradas por impedimento (com o motivo), as OS
 * com prazo hoje e as conversas em que o cliente espera resposta (`atendimento`: só para quem atende). E os orçamentos
 * enviados há dias sem resposta do cliente (`verOrcamentos`: só para quem vê Orçamentos, com o módulo ligado).
 */
export async function dadosAtencao(empresaId: string, quem: QuemVe | undefined, agora = new Date(), atendimento: PapelAtendimento | null = null, verOrcamentos = false) {
  const where = whereAtividades(empresaId, { atrasadas: "1" }, agora, filtroOrdens(quem));
  const paradas = { AND: [whereAtividades(empresaId, { arquivadas: "1" }, agora, filtroOrdens(quem)), whereImpedimentoAberto(empresaId)] };
  const [atrasadas, comPrazo, semPrazo, porOrigem, naoIniciadas, qtdParadas, motivos, prazoHoje, whatsappAlarmes, urgentes, pendente, orcamentosParados] = await Promise.all([
    prisma.atividadeOs.count({ where }),
    prisma.atividadeOs.aggregate({ where: { AND: [where, { prazo: { not: null } }] }, _min: { prazo: true } }),
    prisma.atividadeOs.aggregate({ where: { AND: [where, { prazo: null }] }, _min: { dataAgendada: true } }),
    prisma.ordemServico.groupBy({
      by: ["origem"], where: comEscopo({ empresaId, ...SOLICITACAO_PENDENTE } as EscopoOs, filtroOrdens(quem)), _count: { _all: true },
    }),
    prisma.atividadeOs.count({ where: whereAtividades(empresaId, { passouHorario: "1" }, agora, filtroOrdens(quem)) }),
    prisma.atividadeOs.count({ where: paradas }),
    prisma.atividadePausa.groupBy({ by: ["motivo"], where: { empresaId, fim: null, impedimento: true, atividade: paradas }, _count: { _all: true } }),
    // sem-empresa: whereOrdensDaLista já leva a empresa
    whereOrdensDaLista(empresaId, { prazo: "hoje", periodo: "todos" }, agora, quem).then((w) => prisma.ordemServico.count({ where: w })),
    // o alarme do atendimento nunca derruba a seção
    atendimento ? contarAlarmesWhatsapp(empresaId, atendimento, agora).catch((err) => { console.error("[dashboard] conversas sem resposta", err); return null; }) : null,
    prisma.ordemServico.count({ where: comEscopo({ empresaId, ...SOLICITACAO_URGENTE } as EscopoOs, filtroOrdens(quem)) }),
    prisma.ordemServico.findFirst({ where: comEscopo({ empresaId, ...SOLICITACAO_PENDENTE } as EscopoOs, filtroOrdens(quem)), orderBy: { criadoEm: "asc" }, select: { id: true } }),
    verOrcamentos ? prisma.orcamento.count({ where: { empresaId, AND: [whereSemResposta(DIAS_ORCAMENTO_PARADO, agora), filtroOrcamentos(quem)] } }) : 0,
  ]);
  const atraso = (dia: Date | null | undefined) => (dia ? Math.max(0, -(diasAteDiaCivil(dia, agora) ?? 0)) : 0);
  const maisAntigaSemPrazo = semPrazo._min?.dataAgendada;
  const maiorAtraso = Math.max(
    atraso(comPrazo._min?.prazo),
    atraso(maisAntigaSemPrazo ? diaCivilDeChave(chaveDiaBR(maisAntigaSemPrazo)) : null),
  );
  const origem = (o: string) => porOrigem.find((g) => g.origem === o)?._count._all ?? 0;
  const portal = origem("PORTAL_CLIENTE"), whatsapp = origem("WHATSAPP");
  return { atrasadas, maiorAtraso: atrasadas ? maiorAtraso : 0, solicitacoes: portal + whatsapp, solicitacaoId: pendente?.id ?? null, urgentes, origem: { portal, whatsapp },
    naoIniciadas, prazoHoje, paradas: { total: qtdParadas, motivos: motivos.map((m) => ({ motivo: m.motivo, quantidade: m._count._all })) },
    esperando: { total: whatsappAlarmes?.whatsappSemResposta ?? 0, conversaId: whatsappAlarmes?.whatsappSemRespostaId ?? null },
    orcamentosParados,
  };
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
    dia, hoje: hojeBR(agora), agora: agora.toISOString(), atividades,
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

/** Uma semana (segunda a domingo): o que já entrou ou saiu mais o que ainda vence nela */
export interface SemanaFluxo { de: string; ate: string; receitas: number; despesas: number }

/**
 * O fluxo dos dias em volta de hoje, de todas as contas: a mesma conta do Fluxo de caixa (lib/financeiro/fluxo-diario).
 * A semana de hoje está sempre dentro desses dias, e soma como o Extrato de "Esta semana", que os totais abrem: a
 * transferência não conta e o Pedido de compra previsto também não (só o gráfico o mostra).
 */
export async function dadosFluxo(empresaId: string, agora = new Date()): Promise<{ dias: DiaFluxo[]; semana: SemanaFluxo }> {
  const hoje = hojeBR(agora);
  const de = diaMais(hoje, -DIAS_ANTES_FLUXO), ate = diaMais(hoje, DIAS_DEPOIS_FLUXO);
  const e = await extratoDaEmpresa(empresaId, { de, ate }, agora, undefined, { comPedidosDeCompra: true, marcasDepois: true });
  const segunda = inicioSemana(hoje), semana = { de: segunda, ate: diaMais(segunda, 6) };
  const daSemana = e.linhas.filter((l) => l.dia >= semana.de && l.dia <= semana.ate && !ehCompraPrevista(l));
  const total = (tipo: "RECEITA" | "DESPESA") => totaisDoFiltro(daSemana, { tipo }).total.v;
  return { dias: montarFluxoDiario(e, { de, ate }, hoje).dias, semana: { ...semana, receitas: total("RECEITA"), despesas: 0 - total("DESPESA") } };
}

/**
 * O saldo previsto para o fim do mês: o "Saldo final" do Fluxo de caixa do mês de hoje, com todas as contas. Sai da
 * mesma função da tela, que o número abre: os dois nunca divergem.
 */
export async function dadosSaldoPrevisto(empresaId: string, agora = new Date()): Promise<{ valor: number; mes: string; ate: string }> {
  const f = await fluxoDiarioDaEmpresa(empresaId, {}, agora);
  return { valor: f.saldoFinal, mes: f.mes, ate: f.periodo.dias!.ate! };
}

/* ───────── Gráfico de vendas ───────── */

/**
 * As VENDAS de cada mês do ano corrente (o "Gráfico de vendas" da Visão geral do Conta Azul; o "vendas por mês" do
 * Edione), pela data da venda (a competência), e o mês corrente contra o anterior até o mesmo dia. A conta é a da
 * Relação de vendas, que cada número abre: o parcelado inteiro no dia do lançamento, pelo valor da nota (o imposto
 * retido na fonte conta), sem as canceladas e sem a renegociação (vale a cobrança original).
 * Em janeiro, busca também dezembro: o gráfico é do ano, a comparação é com o mês anterior.
 */
export async function dadosFaturamento(empresaId: string, agora = new Date()) {
  const hoje = hojeBR(agora), ano = hoje.slice(0, 4);
  const comparacao = mesContraAnterior(hoje);
  const de = comparacao.anterior.de < `${ano}-01-01` ? comparacao.anterior.de : `${ano}-01-01`;
  const vendas = (await valoresDasVendas(empresaId, { de, ate: `${ano}-12-31` }, agora)).map((v) => ({ dia: v.dia, centavos: Math.round(v.valor * 100) }));
  const somar = (p: { de: string; ate: string }) => vendas.reduce((t, v) => (v.dia >= p.de && v.dia <= p.ate ? t + v.centavos : t), 0) / 100;
  const meses = Array.from({ length: 12 }, (_, i) => `${ano}-${String(i + 1).padStart(2, "0")}`);
  return {
    ano: Number(ano), mesAtual: hoje.slice(0, 7),
    meses: meses.map((mes) => ({ mes, valor: somar({ de: `${mes}-01`, ate: `${mes}-31` }) })),
    atual: { ...comparacao.atual, valor: somar(comparacao.atual) },
    anterior: { ...comparacao.anterior, valor: somar(comparacao.anterior) },
  };
}

/* ───────── Equipe hoje ───────── */

/** Quando a visita começou: a hora, se foi hoje; o dia (31/12), se vem de antes. A mesma regra do "desde" da Operação do dia e da Agenda. */
const inicioCurto = (inicio: Date, agora: Date) =>
  chaveDiaBR(inicio) === chaveDiaBR(agora) ? horaBR(inicio) : chaveDiaBR(inicio).split("-").slice(1).reverse().join("/");

/**
 * Os técnicos com atividade hoje (a regra do dia da Agenda, lib/dashboard/dados › dadosOsDoDia) e, de cada um, a
 * atividade ATUAL: a que está em andamento; sem ela, a próxima ainda não concluída (null = o dia dele acabou).
 * `seguinteAtrasada`: com o técnico em outra visita, a próxima que já devia ter começado.
 * `presenca` (quem vê Conversas): há quanto tempo o app dele está calado, com visita em andamento ou com a hora já passada.
 */
export async function dadosEquipe(empresaId: string, agora = new Date(), eo: EscopoOs = {}, presenca = false) {
  const [dia, pessoas] = await Promise.all([dadosOsDoDia(empresaId, agora, eo, Infinity), presenca ? pessoasDaEmpresa(empresaId) : []]);
  const contatos = new Map(pessoas.map((p) => [p.tecnicoId, p.contatoEm]));
  const pendentes = dia.total ? await prisma.atividadeOs.findMany({
    where: {
      empresaId, AND: [await ondeDiaDeHoje(empresaId, agora)], status: { in: ["AGENDADA", "EM_ANDAMENTO"] },
      concluidaEm: null, // o que já foi feito e falta concluir não é a visita de agora
      ordemServico: comEscopo({ status: { not: "CANCELADA" } } as EscopoOs, eo),
    },
    orderBy: [{ dataAgendada: "asc" }, { id: "asc" }],
    select: {
      tecnicoId: true, status: true, dataAgendada: true, semHorario: true, iniciadaEm: true,
      // "A caminho" de hoje: quem já saiu mostra a situação dele, não o atraso
      avisosCliente: { where: { evento: "A_CAMINHO", registradoEm: { gte: inicioHojeBR(agora) } }, select: { id: true }, take: 1 },
      ordemServico: { select: { id: true, numero: true, cliente: { select: { nome: true, nomeFantasia: true } } } },
    },
  }) : [];
  const atual = new Map<string, (typeof pendentes)[number]>();
  for (const a of pendentes) {
    const chave = a.tecnicoId ?? "sem-tecnico";
    const ja = atual.get(chave);
    if (!ja || (a.status === "EM_ANDAMENTO" && ja.status !== "EM_ANDAMENTO")) atual.set(chave, a);
  }
  /** A hora já passou, ninguém começou e ninguém avisou que está a caminho */
  const atrasoDe = (a: (typeof pendentes)[number]) =>
    a.status === "AGENDADA" && !a.semHorario && a.dataAgendada && !a.avisosCliente.length ? textoNaoIniciada(a.dataAgendada, agora) : null;
  const todas = dia.linhas.map((l) => {
    const a = atual.get(l.chave);
    const atraso = a ? atrasoDe(a) : null;
    // Ocupado em uma visita (ou a caminho dela), o técnico ainda pode ter a seguinte atrasada: a primeira delas, em data
    const seguinte = a && !atraso ? pendentes.find((p) => p !== a && (p.tecnicoId ?? "sem-tecnico") === l.chave && atrasoDe(p)) : undefined;
    return {
      chave: l.chave, nome: l.nome, equipe: l.equipe ? rotuloEquipe(l.equipe) : null,
      concluidas: l.concluidas, total: l.total, aoVivoDesde: l.aoVivoDesde,
      semSinal: a && (a.status === "EM_ANDAMENTO" || (!a.semHorario && a.dataAgendada && a.dataAgendada < agora)) ? semSinalHa(contatos.get(l.chave), agora) : null,
      // a visita com a hora marcada já passada e que ninguém começou (a mesma frase de "Operação do dia")
      atraso,
      seguinteAtrasada: seguinte ? { osId: seguinte.ordemServico.id, numero: seguinte.ordemServico.numero, cliente: nomeCliente(seguinte.ordemServico.cliente), atraso: atrasoDe(seguinte)! } : null,
      atual: a ? {
        osId: a.ordemServico.id, numero: a.ordemServico.numero, cliente: nomeCliente(a.ordemServico.cliente),
        emAndamento: a.status === "EM_ANDAMENTO",
        // a hora marcada (ou a do início, quando já começou; de outro dia, o dia: "desde 31/12"); a visita "sem horário" fica sem hora
        hora: a.status === "EM_ANDAMENTO" && a.iniciadaEm ? inicioCurto(a.iniciadaEm, agora) : a.semHorario || !a.dataAgendada ? null : horaBR(a.dataAgendada),
      } : null,
    };
  });
  // Quem está sem sinal vem primeiro e nunca fica no "+ N": com 14 na rua, o corte esconderia justamente o que é urgente
  const calados = todas.filter((l) => l.semSinal);
  const linhas = [...calados, ...todas.filter((l) => !l.semSinal)].slice(0, Math.max(MAX_EQUIPE, calados.length));
  return { linhas, outros: todas.length - linhas.length };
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
 * frota, contratos e a próxima manutenção combinada com o cliente sem contrato. `ver`: as fontes que o perfil vê (e que a empresa tem ligadas).
 */
export async function dadosVencimentos(empresaId: string, ver: ReadonlySet<FonteVencimento>, agora = new Date()) {
  const hoje = hojeDiaCivil(agora);
  const hojeChave = hojeBR(agora);
  const ate = (dias: number) => hojeDiaCivil(agora, dias);
  const fontes = await Promise.all([
    ver.has("pmoc") ? avisosAtivos(empresaId, agora).then((xs) => xs
      .filter((a) => a.tipo === "VENCENDO" && a.dataExpiracao >= hojeChave)
      .map((a): ItemVencimento => ({ fonte: "pmoc", data: a.dataExpiracao, titulo: nomeComPmoc(a.nome), detalhe: a.cliente, href: `/pmoc/${a.pmocId}` }))) : [],
    ver.has("documentosEmpresa") ? configDocumentos(empresaId).then(({ avisoDias }) => prisma.documentoEmpresa.findMany({
      where: { empresaId, substituidoPorId: null, validoAte: { gte: hoje, lte: ate(avisoDias) } },
      orderBy: { validoAte: "asc" }, select: { id: true, nome: true, validoAte: true },
    })).then((xs) => xs.map((d): ItemVencimento => ({ fonte: "documentosEmpresa", data: chaveDiaCivil(d.validoAte!), titulo: d.nome, detalhe: "Documento da empresa", href: "/documentos-empresa" }))) : [],
    ver.has("equipamentos") ? prazosAvisoDaEmpresa(empresaId).then((p) => prisma.equipamento.findMany({
      where: { empresaId, ativo: true, garantiaAte: { gte: hoje, lte: ate(p.garantiaEquipamento) } },
      orderBy: { garantiaAte: "asc" },
      select: { id: true, nome: true, tipo: true, tipoEquipamento: { select: { nome: true } }, marca: true, modelo: true, capacidade: true, garantiaAte: true, unidade: { select: { cliente: { select: { nome: true, nomeFantasia: true } } } } },
    })).then((xs) => xs.map((e): ItemVencimento => ({
      fonte: "equipamentos", data: chaveDiaCivil(e.garantiaAte!), titulo: `Garantia · ${e.nome || fabricanteModelo(e) || nomeDoEquipamento(e)}`,
      detalhe: nomeCliente(e.unidade?.cliente), href: `/equipamentos/${e.id}`,
    }))) : [],
    ver.has("veiculos") ? Promise.all([diasAvisoVeiculoDaEmpresa(empresaId), documentosQuitados(empresaId)]).then(async ([dias, quitados]) => {
      const janela = { gte: hoje, lte: ate(dias) };
      const [docs, veiculos] = await Promise.all([
        prisma.veiculoDocumento.findMany({
          where: { veiculo: { empresaId, status: { not: "INATIVO" } }, dataVencimento: janela, id: { notIn: quitados } }, orderBy: { dataVencimento: "asc" },
          select: { tipo: true, nome: true, dataVencimento: true, veiculo: { select: { id: true, placa: true } } },
        }),
        prisma.veiculo.findMany({
          where: { empresaId, status: { not: "INATIVO" }, OR: [{ seguroVencimento: janela }, { proximaRevisaoData: janela }] },
          select: { id: true, placa: true, modelo: true, seguroVencimento: true, proximaRevisaoData: true },
        }),
      ]);
      const dentro = (d: Date | null) => !!d && d >= hoje && d <= ate(dias);
      // O campo do seguro acompanha a apólice: a mesma data não entra duas vezes
      const naApolice = (v: { id: string; seguroVencimento: Date | null }) => docs.some((d) => d.tipo === "SEGURO" && d.veiculo.id === v.id && d.dataVencimento!.getTime() === v.seguroVencimento?.getTime());
      return [
        ...docs.map((d): ItemVencimento => ({ fonte: "veiculos", data: chaveDiaCivil(d.dataVencimento!), titulo: `${d.nome} · ${d.veiculo.placa}`, detalhe: "Frota", href: `/veiculos/${d.veiculo.id}/editar?aba=documentos` })),
        ...veiculos.flatMap((v) => [
          ...(dentro(v.seguroVencimento) && !naApolice(v) ? [{ fonte: "veiculos" as const, data: chaveDiaCivil(v.seguroVencimento!), titulo: `Seguro · ${v.placa}`, detalhe: v.modelo, href: `/veiculos/${v.id}/editar?aba=documentos` }] : []),
          ...(dentro(v.proximaRevisaoData) ? [{ fonte: "veiculos" as const, data: chaveDiaCivil(v.proximaRevisaoData!), titulo: `Revisão · ${v.placa}`, detalhe: v.modelo, href: `/veiculos/${v.id}/editar?aba=manutencoes` }] : []),
        ]),
      ];
    }) : [],
    ver.has("contratos") ? diasAvisoContratoDaEmpresa(empresaId).then((dias) => prisma.contrato.findMany({
      where: { empresaId, ...condContratoVencendo(dias, agora) }, orderBy: { dataFim: "asc" },
      select: { id: true, numero: true, dataFim: true, cliente: { select: { nome: true, nomeFantasia: true } } },
    })).then((xs) => xs.map((c): ItemVencimento => ({ fonte: "contratos", data: chaveDiaCivil(c.dataFim!), titulo: `Contrato ${c.numero}`, detalhe: nomeCliente(c.cliente), href: `/contratos/${c.id}` }))) : [],
    ver.has("retornos") ? retornosVencendo(empresaId, agora).then((xs) => xs.map((r): ItemVencimento => ({
      fonte: "retornos", data: chaveDiaCivil(r.dataPrevista), titulo: r.tipoOs?.nome ?? "Manutenção", detalhe: nomeCliente(r.cliente), href: urlConfirmarRetorno(r.id),
    }))) : [],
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
  inadimplentes: Awaited<ReturnType<typeof dadosInadimplentes>>;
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
  /** Quem atende o WhatsApp, com o módulo ligado: as conversas em que o cliente espera resposta */
  atendimento?: PapelAtendimento | null;
  /** Vê Orçamentos, com o módulo ligado: os enviados há dias sem resposta do cliente */
  orcamentos?: boolean;
}

/** Carrega só as seções pedidas; uma seção que falha não derruba o painel. */
export async function carregarBlocos(ids: BlocoId[], ctx: ContextoUsuario, agora = new Date()) {
  const { empresaId, podeVer } = ctx;
  const eo = filtroOrdens(ctx.quem);
  const fontes = ctx.fontesVencimento ?? new Set(FONTES_VENCIMENTOS.filter((m) => veFonte(m, podeVer)));
  const carregadores: { [K in BlocoId]: () => Promise<DadosBloco[K]> } = {
    "receber-pagar": () => dadosReceberPagar(empresaId, { receber: podeVer("financeiro", "contasReceber") }, agora),
    atencao: () => dadosAtencao(empresaId, ctx.quem, agora, ctx.atendimento, !!ctx.orcamentos),
    operacao: () => dadosOperacao(empresaId, ctx.quem, ctx.dia ?? hojeBR(agora), agora),
    saldo: () => dadosSaldo(empresaId, agora),
    fluxo: () => dadosFluxo(empresaId, agora),
    faturamento: () => dadosFaturamento(empresaId, agora),
    inadimplentes: () => dadosInadimplentes(empresaId, agora),
    equipe: () => dadosEquipe(empresaId, agora, eo, podeVer("conversas")),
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
