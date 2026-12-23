/**
 * REPETIR LANÇAMENTO no contas a receber (PR 4; docs/contas-receber/proposta.md, 1.4) — o servidor: criar a regra com
 * todas as ocorrências de uma vez, e levar uma edição ou um cancelamento para as próximas em aberto.
 *
 *  - a regra tem sempre fim (de 2 a 120 ocorrências): nascem TODAS na mesma transação da regra, sem cron nem horizonte;
 *  - cada ocorrência é uma conta a receber inteira e independente ("A_RECEBER"), com número próprio, a descrição como
 *    foi digitada, o vencimento e a competência dela, e `recorrenciaId` + `recorrenciaNumero` ("5/12"). O índice único
 *    (regra, número) do banco é a trava contra conta em dobro;
 *  - o rateio vai na regra em % e cada ocorrência grava as linhas dela, pelo valor (lib/financeiro/rateio.ts);
 *  - "esta e as próximas em aberto": a mesma mudança nas ocorrências seguintes da regra que ainda estão em aberto
 *    (ocorrenciaEmAberto: sem recebimento, sem boleto emitido, sem nota, nem cancelada). Conta recebida nunca muda. As
 *    datas não vão junto.
 *
 * As regras de data e de validação são as do módulo comum (lib/financeiro/recorrencia.ts), as mesmas da tela.
 */
import { Prisma, type FormaPagamento } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { reservarNumeros } from "@/lib/numeracao-server";
import { UNIDADES, motivoRegraComFim, ocorrenciasDaRegra, type RegraComFim } from "@/lib/financeiro/recorrencia";
import { distribuirRateio, temRateio, type LinhaRateio } from "@/lib/financeiro/rateio";
import { ocorrenciaEmAberto } from "@/lib/financeiro/conta-receber-gestao";
import { camposDoPrincipal, gravarRateio, lerRateio } from "@/lib/financeiro/rateio-receber-server";
import { comMesAberto, exigirMesAberto } from "@/lib/financeiro/mes-fechado-server";

type Db = Prisma.TransactionClient | typeof prisma;

/** A repetição que a tela manda (a competência inicial é a data de competência do lançamento) */
export const repeticaoSchema = z.object({
  unidade: z.enum(UNIDADES),
  passo: z.number().int(),
  ocorrencias: z.number().int(),
  /** "Cobrar sempre no" (mês e ano). Sem ele, o dia do 1º vencimento */
  diaVencimento: z.number().int().optional().nullable(),
  primeiroVencimento: z.string(),
  ajusteDiaNaoUtil: z.enum(["ADIANTAR", "POSTERGAR", "MANTER"]).optional().nullable(),
});
export type RepeticaoEntrada = z.infer<typeof repeticaoSchema>;

/** A regra com fim a partir do corpo; a competência inicial é a do lançamento (sem ela, o 1º vencimento) */
export function regraDaEntrada(e: RepeticaoEntrada, competencia?: string | null): RegraComFim {
  const primeiro = e.primeiroVencimento.slice(0, 10);
  return {
    unidade: e.unidade, passo: e.passo, ocorrencias: e.ocorrencias,
    diaVencimento: e.diaVencimento ?? Number(primeiro.slice(8, 10)),
    ajusteDiaNaoUtil: e.ajusteDiaNaoUtil ?? "MANTER",
    primeiroVencimento: primeiro,
    competenciaInicial: (competencia || primeiro).slice(0, 10),
  };
}

/** A regra não vale: o motivo (o mesmo da tela) ou null */
export const motivoRepeticao = (r: RegraComFim, descricao: string, valor: number) =>
  motivoRegraComFim({ ...r, descricao, valor }, "Informe a descrição.");

/** O rateio guardado na regra: só os %, da linha sobre o valor e do centro sobre a linha */
export const rateioEmPercentual = (linhas: readonly LinhaRateio[]) => linhas.map((l) => ({
  categoriaId: l.categoriaId, percentual: l.percentual,
  centros: l.centros.map((c) => ({ centroCustoId: c.centroCustoId, percentual: c.percentual })),
}));

/** "Repetição 5/12": o evento de criação de cada ocorrência */
export const detalheDaOcorrencia = (n: number, total: number) => `Repetição ${n}/${total}`;

/** O que cada ocorrência herda (os campos de sempre da conta) */
export interface DadosDaRepeticao {
  clienteId: string;
  clienteCnpj: string | null;
  descricao: string;
  valor: number;
  categoriaId: string | null;
  categoria: string | null;
  centroCustoId: string | null;
  contaBancariaId: string | null;
  banco: string | null;
  formaPagamento: FormaPagamento | null;
  codigoReferencia: string | null;
  observacao: string | null;
  nsu: string | null;
}

/**
 * Cria a regra e TODAS as ocorrências, dentro da transação de quem chama: números reservados de uma vez sob a trava da
 * numeração, as contas, as linhas do rateio de cada uma e o evento "Repetição n/N". Devolve a regra e as contas.
 */
export async function criarRepeticao(tx: Prisma.TransactionClient, p: {
  empresaId: string; usuarioId: string | null; regra: RegraComFim; dados: DadosDaRepeticao; rateio: LinhaRateio[] | null;
}) {
  const { empresaId, regra, dados } = p;
  const rateio = p.rateio && temRateio(p.rateio) ? p.rateio : null;
  const ocorrencias = ocorrenciasDaRegra(regra);
  await exigirMesAberto(tx, empresaId, ocorrencias.map((o) => o.competencia));
  const recorrencia = await tx.contaReceberRecorrencia.create({
    data: {
      empresaId, clienteId: dados.clienteId, descricao: dados.descricao, valor: dados.valor,
      categoriaId: dados.categoriaId, centroCustoId: dados.centroCustoId, contaBancariaId: dados.contaBancariaId,
      formaPagamento: dados.formaPagamento, codigoReferencia: dados.codigoReferencia, observacao: dados.observacao,
      rateio: rateio ? rateioEmPercentual(rateio) : undefined,
      frequencia: regra.unidade, passo: regra.passo, diaVencimento: regra.diaVencimento, ajusteDiaNaoUtil: regra.ajusteDiaNaoUtil ?? "MANTER",
      primeiroVencimento: new Date(regra.primeiroVencimento), competenciaInicial: new Date(regra.competenciaInicial),
      ocorrencias: regra.ocorrencias, criadoPorId: p.usuarioId,
    },
  });
  const numeros = await reservarNumeros(tx, empresaId, "conta_receber", ocorrencias.length);
  const contas = await tx.contaReceber.createManyAndReturn({
    data: ocorrencias.map((o, i) => ({
      empresaId, clienteId: dados.clienteId, numero: numeros[i], descricao: dados.descricao, valor: dados.valor,
      status: "A_RECEBER" as const, dataVencimento: new Date(o.vencimento), dataCompetencia: new Date(o.competencia),
      categoriaId: dados.categoriaId, categoria: dados.categoria, centroCustoId: dados.centroCustoId,
      contaBancariaId: dados.contaBancariaId, banco: dados.banco, formaPagamento: dados.formaPagamento,
      codigoReferencia: dados.codigoReferencia, observacao: dados.observacao, nsu: dados.nsu, clienteCnpj: dados.clienteCnpj,
      recorrenciaId: recorrencia.id, recorrenciaNumero: o.numero,
    })),
    select: { id: true, numero: true, recorrenciaNumero: true, dataVencimento: true, dataCompetencia: true },
  });
  contas.sort((a, b) => (a.recorrenciaNumero ?? 0) - (b.recorrenciaNumero ?? 0));

  // O rateio de cada ocorrência: as mesmas linhas (o valor é o mesmo em todas), centros dentro de cada linha
  if (rateio) {
    const linhas = await tx.contaReceberRateio.createManyAndReturn({
      data: contas.flatMap((c) => rateio.map((l, ordem) => ({
        empresaId, contaReceberId: c.id, categoriaId: l.categoriaId, valor: l.valor, percentual: l.percentual, ordem,
      }))),
      select: { id: true, ordem: true },
    });
    const centros = linhas.flatMap((r) => rateio[r.ordem].centros.map((c) => ({
      empresaId, rateioId: r.id, centroCustoId: c.centroCustoId, valor: c.valor, percentual: c.percentual,
    })));
    if (centros.length) await tx.contaReceberRateioCentro.createMany({ data: centros });
  }

  await tx.contaReceberEvento.createMany({
    data: contas.map((c) => ({
      empresaId, contaReceberId: c.id, tipo: "CRIADA", detalhe: detalheDaOcorrencia(c.recorrenciaNumero ?? 0, ocorrencias.length), usuarioId: p.usuarioId,
    })),
  });
  return { recorrencia, contas };
}

/* ───────── esta e as próximas em aberto ───────── */

/** As ocorrências SEGUINTES da mesma regra que ainda estão em aberto (a conta de origem fica de fora) */
export async function proximasEmAberto(db: Db, p: { empresaId: string; recorrenciaId: string; depoisDe: number }) {
  const contas = await db.contaReceber.findMany({
    where: { empresaId: p.empresaId, recorrenciaId: p.recorrenciaId, recorrenciaNumero: { gt: p.depoisDe }, excluidaEm: null },
    include: { notasFiscais: { select: { status: true } }, _count: { select: { renegociadas: true } } },
    orderBy: { recorrenciaNumero: "asc" },
  });
  return contas.filter((c) => ocorrenciaEmAberto({ ...c, notas: c.notasFiscais, renegociacao: c._count.renegociadas > 0 }));
}

/**
 * Para a lista: quantas ocorrências seguintes em aberto cada conta (ocorrência) tem. É o que decide se Editar e
 * Cancelar perguntam o alcance. Uma consulta só para a página.
 */
export async function contarProximasEmAberto(db: Db, empresaId: string, contas: readonly { id: string; recorrenciaId: string | null; recorrenciaNumero: number | null }[]) {
  const regras = [...new Set(contas.map((c) => c.recorrenciaId).filter((x): x is string => !!x))];
  const resultado = new Map<string, number>();
  if (!regras.length) return resultado;
  const abertas = await db.contaReceber.findMany({
    where: {
      empresaId, recorrenciaId: { in: regras }, excluidaEm: null, status: { in: ["PREVISTO", "A_RECEBER", "ATRASADO"] },
      valorRecebido: 0,
    },
    select: { recorrenciaId: true, recorrenciaNumero: true, status: true, boletoStatus: true, valorRecebido: true, notasFiscais: { select: { status: true } } },
  });
  const emAberto = abertas.filter((c) => ocorrenciaEmAberto({ ...c, notas: c.notasFiscais }));
  for (const c of contas) {
    if (!c.recorrenciaId || c.recorrenciaNumero == null) continue;
    resultado.set(c.id, emAberto.filter((x) => x.recorrenciaId === c.recorrenciaId && (x.recorrenciaNumero ?? 0) > c.recorrenciaNumero!).length);
  }
  return resultado;
}

/** O que muda junto (nunca as datas, o cliente ou o NSU). Ausente = não muda. */
export interface MudancasDaOcorrencia {
  descricao?: string;
  valor?: number;
  categoriaId?: string | null;
  categoria?: string | null;
  centroCustoId?: string | null;
  contaBancariaId?: string | null;
  banco?: string | null;
  formaPagamento?: FormaPagamento | null;
  codigoReferencia?: string | null;
  observacao?: string | null;
  /** As linhas novas do rateio (pelo valor da conta de origem; cada uma recebe na proporção do valor dela); [] tira */
  rateio?: LinhaRateio[];
}

const ROTULOS: Partial<Record<keyof MudancasDaOcorrencia, string>> = {
  descricao: "descrição", valor: "valor", categoriaId: "categoria", centroCustoId: "centro de custo", contaBancariaId: "conta bancária",
  formaPagamento: "forma de pagamento", codigoReferencia: "código de referência", observacao: "observações", rateio: "rateio",
};
/** "descrição, valor": o que mudou, para o evento das próximas */
export const textoDasMudancas = (m: MudancasDaOcorrencia) =>
  (Object.keys(m) as (keyof MudancasDaOcorrencia)[]).map((k) => ROTULOS[k]).filter(Boolean).join(", ");

/**
 * Leva as mudanças para as próximas em aberto da regra, e para a própria regra (que passa a valer daqui em diante).
 * Na transação de quem chama. Devolve as contas alteradas.
 */
export function aplicarNasProximas(tx: Prisma.TransactionClient, p: {
  empresaId: string; usuarioId: string | null; origem: { numero: string; recorrenciaId: string; recorrenciaNumero: number };
  mudancas: MudancasDaOcorrencia;
}) {
  return comMesAberto(tx, p.empresaId, { receber: { recorrenciaId: p.origem.recorrenciaId } }, () => aplicarNasProximasSemTrava(tx, p));
}

async function aplicarNasProximasSemTrava(tx: Prisma.TransactionClient, p: {
  empresaId: string; usuarioId: string | null; origem: { numero: string; recorrenciaId: string; recorrenciaNumero: number };
  mudancas: MudancasDaOcorrencia;
}) {
  const { empresaId, mudancas: m } = p;
  const texto = textoDasMudancas(m);
  if (!texto) return [];
  const proximas = await proximasEmAberto(tx, { empresaId, recorrenciaId: p.origem.recorrenciaId, depoisDe: p.origem.recorrenciaNumero });
  const campos = {
    descricao: m.descricao, valor: m.valor, formaPagamento: m.formaPagamento, observacao: m.observacao, codigoReferencia: m.codigoReferencia,
    contaBancariaId: m.contaBancariaId, banco: m.banco, categoriaId: m.categoriaId, categoria: m.categoria, centroCustoId: m.centroCustoId,
  };
  for (const c of proximas) {
    const valor = m.valor ?? Number(c.valor);
    let principal: { categoriaId: string | null; categoria: string | null; centroCustoId: string | null } | null = null;
    if (m.rateio !== undefined) {
      const linhas = temRateio(m.rateio) ? distribuirRateio(m.rateio, valor) : [];
      await gravarRateio(tx, { empresaId, contaId: c.id, linhas });
      if (linhas.length) principal = await camposDoPrincipal(tx, linhas);
    } else if (m.valor !== undefined) {
      const atuais = await lerRateio(tx, c.id);
      if (temRateio(atuais)) {
        const linhas = distribuirRateio(atuais, valor);
        await gravarRateio(tx, { empresaId, contaId: c.id, linhas });
        principal = await camposDoPrincipal(tx, linhas);
      }
    }
    await tx.contaReceber.update({ where: { id: c.id }, data: { ...campos, ...(principal ?? {}) } });
    await tx.contaReceberEvento.create({
      data: { empresaId, contaReceberId: c.id, tipo: "EDITADA", detalhe: `Alterada junto com a ${p.origem.numero} (esta e as próximas em aberto): ${texto}`, usuarioId: p.usuarioId },
    });
  }
  // A regra passa a valer com a mudança (as próximas que ainda vão ser lidas por ela, e o histórico)
  await tx.contaReceberRecorrencia.update({
    where: { id: p.origem.recorrenciaId },
    data: {
      descricao: m.descricao, valor: m.valor, formaPagamento: m.formaPagamento, observacao: m.observacao, codigoReferencia: m.codigoReferencia,
      contaBancariaId: m.contaBancariaId, categoriaId: m.categoriaId, centroCustoId: m.centroCustoId,
      ...(m.rateio !== undefined && { rateio: temRateio(m.rateio) ? rateioEmPercentual(m.rateio) : Prisma.DbNull }),
    },
  });
  return proximas;
}

/** Cancela as próximas em aberto da regra, com o mesmo motivo. Devolve quantas. */
export function cancelarProximas(tx: Prisma.TransactionClient, p: {
  empresaId: string; usuarioId: string | null; origem: { numero: string; recorrenciaId: string; recorrenciaNumero: number }; motivo: string;
}) {
  return comMesAberto(tx, p.empresaId, { receber: { recorrenciaId: p.origem.recorrenciaId } }, () => cancelarProximasSemTrava(tx, p));
}

async function cancelarProximasSemTrava(tx: Prisma.TransactionClient, p: {
  empresaId: string; usuarioId: string | null; origem: { numero: string; recorrenciaId: string; recorrenciaNumero: number }; motivo: string;
}) {
  const proximas = await proximasEmAberto(tx, { empresaId: p.empresaId, recorrenciaId: p.origem.recorrenciaId, depoisDe: p.origem.recorrenciaNumero });
  if (!proximas.length) return 0;
  const virou = await tx.contaReceber.updateMany({
    where: { id: { in: proximas.map((c) => c.id) }, status: { notIn: ["RECEBIDO", "CANCELADO", "PARCELADO", "PERDA", "RENEGOCIADO"] }, valorRecebido: 0 },
    data: { status: "CANCELADO", canceladaEm: new Date(), motivoCancelamento: p.motivo },
  });
  await tx.contaReceberEvento.createMany({
    data: proximas.map((c) => ({
      empresaId: p.empresaId, contaReceberId: c.id, tipo: "CANCELADA", usuarioId: p.usuarioId,
      detalhe: `${p.motivo} (cancelada junto com a ${p.origem.numero}: esta e as próximas em aberto)`,
    })),
  });
  return virou.count;
}
