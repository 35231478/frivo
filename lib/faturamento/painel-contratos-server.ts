/**
 * Tela "Faturamento de contratos": uma linha por contrato com faturamento automático (e por execução
 * da competência de contrato que já foi automático). Mostra a etapa, a medição, a NF, o boleto e o erro.
 * Sempre da empresa da sessão.
 */
import { pedidoNaTela } from "@/lib/financeiro/boleto-pedido";
import { prisma } from "@/lib/prisma";
import { contratoCobraNaCompetencia, passoCobranca, textoFrequencia, valorMensalDe } from "@/lib/financeiro/contrato-previsao";
import { contratosNaCompetencia } from "@/lib/contratos/troca-repeticao-server";
import { valoresDaCompetencia } from "@/lib/contratos/valor-parcela-server";
import { diaDeFaturar } from "@/lib/faturamento/rotina-contratos";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import { rotuloStatusMedicao } from "@/lib/faturamento/fatura";
import { faturaSemAprovacao } from "@/lib/faturamento/fatura-detalhe";
import { LABELS_STATUS_CONTA_RECEBER, LABELS_STATUS_MEDICAO } from "@/lib/utils";
import { textoDaPendencia } from "@/lib/contratos/materiais-campo";

/** O que a tela lê da fatura para dar a situação como no detalhe ("Liberada" no cliente sem aprovação) */
const SELECT_SITUACAO_FATURA = {
  status: true, avulsa: true, dataEnvio: true, dataAprovacao: true, assinadoPor: true, cliente: { select: { tipoFaturamento: true } },
} as const;
type FaturaSituacao = Parameters<typeof faturaSemAprovacao>[0] & { cliente: { tipoFaturamento: string | null } };
const situacaoDaFatura = (m: FaturaSituacao) =>
  rotuloStatusMedicao({ ...m, semAprovacao: faturaSemAprovacao({ ...m, tipoFaturamento: m.cliente.tipoFaturamento }) }, LABELS_STATUS_MEDICAO);

export type NfTela = null | { numero: string | null; situacao: "AUTORIZADA" | "PREFEITURA" | "NAO_ACEITA" | "MANUAL" };

export type LinhaFaturamentoContrato = {
  contratoId: string; contratoNumero: string; cliente: string; valor: number; frequencia: string; aprovacaoAutomatica: boolean;
  /** Sem execução: o que esperar ("Fatura no dia 10", "Sem cobrança neste mês") */
  previsto: string | null;
  execucao: null | {
    id: string; etapa: string; situacao: string; erro: string | null; tentativas: number; atualizadoEm: string;
    medicao: null | { id: string; numero: string; status: string; nfNumero: string | null; situacao: string };
    /** A NFS-e da medição: a mais recente (nº quando autorizada; na prefeitura; não aceita) ou a NF registrada à mão */
    nf: NfTela;
    /** As cobranças da medição (conta ou parcelas) com o boleto de cada uma */
    cobrancas: { id: string; numero: string; boleto: string | null; /** O pedido que o banco ainda não resolveu ("Nova tentativa às 09:15") */ pedido?: string | null }[];
  };
};

/** A NF que a tela mostra: a autorizada mais recente; senão a que está na prefeitura; senão a não aceita; senão a registrada à mão (sem nota emitida aqui) */
export function nfDaMedicao(notas: { status: string; numero: string | null }[], nfManual: string | null): NfTela {
  const autorizada = notas.find((n) => n.status === "CONCLUIDO");
  if (autorizada) return { numero: autorizada.numero, situacao: "AUTORIZADA" };
  if (notas.some((n) => n.status === "ENVIANDO" || n.status === "PROCESSANDO")) return { numero: null, situacao: "PREFEITURA" };
  if (notas.some((n) => n.status === "REJEITADO" || n.status === "INTERROMPIDO")) return { numero: null, situacao: "NAO_ACEITA" };
  // NF registrada à mão: só quando nenhuma nota foi emitida aqui (o nº de uma nota cancelada não vira "manual")
  return nfManual && !notas.length ? { numero: nfManual, situacao: "MANUAL" } : null;
}

/** O contrato automático que não cobra na competência (trimestral, anual, fora da vigência) */
const SEM_COBRANCA = "Sem cobrança neste mês";

type Cartao = { q: number; v: number };
export type ResumoFaturamentoContratos = { contratos: Cartao; concluidas: Cartao; andamento: Cartao; atencao: Cartao };

export async function painelFaturamentoContratos(empresaId: string, ano: number, mes: number) {
  const [contratos, execucoes] = await Promise.all([
    prisma.contrato.findMany({
      where: { empresaId, status: "ATIVO", faturamentoAutomatico: true },
      select: {
        id: true, numero: true, valorMensal: true, periodicidade: true, intervaloMeses: true, aprovacaoAutomatica: true, dataInicio: true, dataFim: true,
        diaFaturamento: true, diaFixoMes: true, diaVencimento: true, cliente: { select: { nome: true, nomeFantasia: true, diaFaturamento: true } },
      },
      orderBy: { numero: "asc" },
    }),
    prisma.faturamentoContratoExecucao.findMany({
      where: { empresaId, refAno: ano, refMes: mes },
      include: {
        contrato: {
          select: {
            id: true, numero: true, valorMensal: true, periodicidade: true, intervaloMeses: true, aprovacaoAutomatica: true,
            cliente: { select: { nome: true, nomeFantasia: true } },
          },
        },
        medicao: {
          select: {
            id: true, numero: true, nfNumero: true, ...SELECT_SITUACAO_FATURA,
            notasFiscais: { select: { status: true, numero: true }, orderBy: { criadoEm: "desc" } },
          },
        },
      },
    }),
  ]);

  // As cobranças das medições (a conta, ou as parcelas dela) com o boleto de cada uma
  const medicaoIds = execucoes.map((e) => e.medicaoId).filter(Boolean) as string[];
  const contas = medicaoIds.length ? await prisma.contaReceber.findMany({
    where: {
      empresaId, excluidaEm: null, status: { notIn: ["PREVISTO", "CANCELADO", "PARCELADO"] }, // previsão ainda não se cobra
      OR: [{ medicaoId: { in: medicaoIds } }, { lancamento: { medicaoId: { in: medicaoIds } } }],
    },
    select: { id: true, numero: true, boletoStatus: true, boletoPedidoSituacao: true, boletoPedidoEm: true, boletoPedidoAte: true, boletoPedidoProxima: true, boletoPedidoAviso: true, medicaoId: true, lancamento: { select: { medicaoId: true } } },
    orderBy: [{ parcelaNumero: "asc" }, { criadoEm: "asc" }],
  }) : [];
  const cobrancasDe = (medicaoId: string | null) => contas
    .filter((c) => medicaoId && (c.medicaoId === medicaoId || c.lancamento?.medicaoId === medicaoId))
    .map((c) => {
      const pedido = pedidoNaTela(c)?.rotulo;
      return { id: c.id, numero: c.numero, boleto: c.boletoStatus ?? null, ...(pedido ? { pedido } : {}) };
    });

  // Caçada 29ª volta: a cobrança do mês, e não o valor de hoje do contrato (reajustado, ou com valor só desta parcela)
  const valores = await valoresDaCompetencia(prisma, [...contratos, ...execucoes.map((e) => e.contrato)], ano, mes);
  const porContrato = new Map(execucoes.map((e) => [e.contratoId, e]));
  const linhas: LinhaFaturamentoContrato[] = [];
  const vistos = new Set<string>();
  const linhaDe = (c: { id: string; numero: string; valorMensal: unknown; periodicidade: string | null; intervaloMeses: number | null; aprovacaoAutomatica: boolean; cliente: { nome: string; nomeFantasia: string | null } }, previsto: string | null) => {
    const e = porContrato.get(c.id);
    vistos.add(c.id);
    linhas.push({
      contratoId: c.id, contratoNumero: c.numero, cliente: nomeExibido(c.cliente), valor: valores.get(c.id) ?? 0,
      frequencia: textoFrequencia(passoCobranca(c)), aprovacaoAutomatica: c.aprovacaoAutomatica,
      previsto: e ? null : previsto,
      execucao: e ? {
        id: e.id, etapa: e.etapa, situacao: e.situacao, erro: textoDaPendencia(e.erro), tentativas: e.tentativas, atualizadoEm: e.atualizadoEm.toISOString(),
        medicao: e.medicao ? { id: e.medicao.id, numero: e.medicao.numero, status: e.medicao.status, nfNumero: e.medicao.nfNumero, situacao: situacaoDaFatura(e.medicao) } : null,
        nf: e.medicao ? nfDaMedicao(e.medicao.notasFiscais, e.medicao.nfNumero) : null,
        cobrancas: cobrancasDe(e.medicaoId),
      } : null,
    });
  };

  // Trocou a repetição no meio da vigência: vale como ele cobra neste mês (lib/contratos/troca-repeticao)
  const noMes = new Map((await contratosNaCompetencia(prisma, contratos, ano, mes)).map((c) => [c.id, c]));
  for (const c of contratos) {
    const ct = noMes.get(c.id);
    const cobra = !!ct && contratoCobraNaCompetencia(ct.dataInicio, ct.dataFim, ano, mes, passoCobranca(ct));
    linhaDe(ct ?? c, cobra ? `Fatura no dia ${diaDeFaturar(c, ano, mes, c.cliente.diaFaturamento)}` : SEM_COBRANCA);
  }
  // Execuções de contratos que deixaram de ser automáticos (ou de estar ativos) continuam visíveis
  for (const e of execucoes) if (!vistos.has(e.contratoId)) linhaDe(e.contrato, null);

  // O valor é o que a competência cobra: o anual fora do mês dele conta na quantidade, e não em reais
  const cartao = (f: (l: LinhaFaturamentoContrato) => boolean): Cartao => {
    const ls = linhas.filter(f);
    return { q: ls.length, v: Math.round(ls.reduce((a, l) => a + (l.previsto === SEM_COBRANCA ? 0 : l.valor), 0) * 100) / 100 };
  };
  const resumo: ResumoFaturamentoContratos = {
    contratos: cartao(() => true),
    concluidas: cartao((l) => l.execucao?.situacao === "CONCLUIDA"),
    andamento: cartao((l) => !!l.execucao && ["PENDENTE", "AGUARDANDO"].includes(l.execucao.situacao)),
    atencao: cartao((l) => !!l.execucao && ["FALHA", "PENDENCIA"].includes(l.execucao.situacao)),
  };
  return { ano, mes, linhas, resumo, manuais: await contratosManuaisDoMes(empresaId, ano, mes) };
}

/**
 * QA-40: os contratos ativos SEM faturamento automático que cobram nesta competência. Eles são cobrados pelo
 * "Faturar o mês"; a tela mostra cada um com a fatura que já o cobra, a conta já lançada, ou "Falta gerar".
 * Ajustes (ponto 7): a fatura e a conta no mesmo padrão, o documento e a situação ("Fatura 15 · Liberada", "CR-940 · Recebido").
 */
export type ContratoManualDoMes = {
  contratoId: string; contratoNumero: string; cliente: string; valor: number;
  medicao: null | { id: string; numero: string; status: string; situacao: string };
  conta: null | { id: string; numero: string; situacao: string };
};

export async function contratosManuaisDoMes(empresaId: string, ano: number, mes: number): Promise<ContratoManualDoMes[]> {
  const manuais = await prisma.contrato.findMany({
    where: { empresaId, status: "ATIVO", faturamentoAutomatico: false },
    select: { id: true, numero: true, valorMensal: true, periodicidade: true, intervaloMeses: true, dataInicio: true, dataFim: true, cliente: { select: { nome: true, nomeFantasia: true } } },
    orderBy: { numero: "asc" },
  });
  const contratos = (await contratosNaCompetencia(prisma, manuais, ano, mes)).filter((c) => valorMensalDe(c) > 0 && contratoCobraNaCompetencia(c.dataInicio, c.dataFim, ano, mes, passoCobranca(c)));
  if (!contratos.length) return [];
  const ids = contratos.map((c) => c.id);
  const viva = { status: { not: "CANCELADA" as const } };
  const [valores, diretas, contas] = await Promise.all([
    valoresDaCompetencia(prisma, contratos, ano, mes),
    prisma.medicao.findMany({
      where: { empresaId, contratoId: { in: ids }, ano, mes, tipo: { in: ["MENSAL_FIXO", "FATURA_UNICA"] }, ...viva },
      select: { id: true, numero: true, contratoId: true, ...SELECT_SITUACAO_FATURA }, orderBy: { criadoEm: "asc" },
    }),
    prisma.contaReceber.findMany({
      where: { empresaId, contratoId: { in: ids }, refAno: ano, refMes: mes, excluidaEm: null, status: { not: "CANCELADO" } },
      select: { id: true, numero: true, status: true, contratoId: true, medicao: { select: { id: true, numero: true, ...SELECT_SITUACAO_FATURA } } },
      orderBy: { criadoEm: "asc" },
    }),
  ]);
  return contratos.map((c) => {
    const conta = contas.find((x) => x.contratoId === c.id);
    const pelaConta = conta?.medicao && conta.medicao.status !== "CANCELADA" ? conta.medicao : null;
    const medicao = diretas.find((m) => m.contratoId === c.id) ?? pelaConta;
    return {
      contratoId: c.id, contratoNumero: c.numero, cliente: nomeExibido(c.cliente), valor: valores.get(c.id) ?? 0,
      medicao: medicao ? { id: medicao.id, numero: medicao.numero, status: medicao.status, situacao: situacaoDaFatura(medicao) } : null,
      // Conta lançada sem medição (recebida direto ou lançada à mão): já está cobrado
      conta: !medicao && conta && conta.status !== "PREVISTO"
        ? { id: conta.id, numero: conta.numero, situacao: LABELS_STATUS_CONTA_RECEBER[conta.status] ?? conta.status } : null,
    };
  });
}

/** Sino: execuções que pedem alguém (falhou 3× ou pendência) — de qualquer competência */
export const contarAtencaoFaturamento = (empresaId: string) =>
  prisma.faturamentoContratoExecucao.count({ where: { empresaId, situacao: { in: ["FALHA", "PENDENCIA"] } } });
