/**
 * Movimentos de dinheiro no servidor: busca no banco, só da empresa, os recebimentos, as recebidas antigas, os
 * pagamentos e as transferências entre contas, e passa pelas regras puras de lib/financeiro/movimentos (as mesmas dos testes). Daqui saem o Realizado
 * do fluxo de caixa (fluxo-caixa-server) e o saldo das contas bancárias (contas-bancarias-server): uma regra só.
 *
 * Datas: o período é o da casa (lib/periodo). A coluna pode ter só o dia (meia-noite UTC) ou o instante, e os dois
 * caem no dia de Brasília.
 */
import { Prisma } from "@prisma/client";
import { SELECT_SERIE_RECEBER } from "@/lib/financeiro/serie";
import { prisma } from "@/lib/prisma";
import { faixasDiaOuInstante, hojeBR, lerPeriodo, type Periodo } from "@/lib/periodo";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import { PAGAMENTO_VALENDO } from "@/lib/financeiro/pagamento-pagar";
import { fornecedorDaConta } from "@/lib/financeiro/fornecedor";
import { dinheiroDoRecebimento } from "@/lib/financeiro/boleto-situacao";
import { chaveDiaCivil } from "@/lib/fuso";
import { saldosNoDia, somaSaldos, type DiasPeriodo, type FontesRealizado, type Movimento } from "@/lib/financeiro/movimentos";
import { nomeDoCliente } from "@/lib/financeiro/sem-cliente";

export type Db = Prisma.TransactionClient | typeof prisma;
export type PeriodoDias = Pick<Periodo, "dias" | "gte" | "lt">;

const nomeCliente = nomeDoCliente;

/** A condição do período numa coluna que guarda dia civil ou instante (o dia de Brasília); todo o período = nenhuma */
export function faixaDaColuna(periodo: PeriodoDias) {
  const faixas = faixasDiaOuInstante(periodo as Periodo);
  return (coluna: string) => (faixas ? { OR: faixas.map((f) => ({ [coluna]: f })) } : {});
}

/**
 * A busca larga da conta a receber pela competência (o dia exato é o de `diaDaReceita`): a data de competência; sem ela,
 * o mês de referência da cobrança do contrato (refAno/refMes) — a mensalidade de janeiro é receita de janeiro, mesmo
 * faturada em fevereiro, como a despesa recorrente já é (diaDaDespesa); sem nenhum dos dois, o vencimento e a criação.
 */
export function ondeCompetenciaDaReceita(periodo: PeriodoDias) {
  const faixa = faixaDaColuna(periodo);
  const dias = (periodo as Periodo).dias;
  const anos = { ...(dias?.de && { gte: Number(dias.de.slice(0, 4)) }), ...(dias?.ate && { lte: Number(dias.ate.slice(0, 4)) }) };
  const semRef = { OR: [{ refAno: null }, { refMes: null }] };
  return {
    OR: [
      faixa("dataCompetencia"),
      { AND: [{ dataCompetencia: null }, { refAno: { not: null, ...anos }, refMes: { not: null } }] },
      { AND: [{ dataCompetencia: null }, semRef, faixa("dataVencimento")] },
      { AND: [{ dataCompetencia: null }, semRef, { dataVencimento: null }, faixa("criadoEm")] },
    ],
  };
}

export const FORNECEDOR_DA_CONTA = {
  fornecedorId: true, fornecedor: true, fornecedorCnpj: true,
  fornecedorCadastro: { select: { id: true, nome: true, documento: true, ativo: true } },
} as const;

/** Categoria, centro de custo e parcela da conta a receber (o nome em texto é o das contas antigas sem vínculo) */
// Número da parcela (18/12): a série inteira (parcelado, repetição e contrato), não só a parcela
export const CLASSIFICACAO_RECEBER = { categoriaId: true, categoria: true, centroCustoId: true, ...SELECT_SERIE_RECEBER } as const;

/** As fontes do dinheiro que se mexeu no período, só da empresa (o filtro fino do dia é o das regras puras) */
export async function fontesDoRealizado(
  empresaId: string, periodo: PeriodoDias, db: Db = prisma,
  /**
   * Só os recebimentos e pagamentos desta conta (C6, a fatura do cartão); a recebida antiga não tem conta e fica fora.
   * As transferências vêm todas (são poucas): quem chama fica com o lado da conta (Movimento.contaBancariaId)
   */
  opcoes: { contaBancariaId?: string } = {},
): Promise<FontesRealizado> {
  const naFaixa = faixaDaColuna(periodo);
  const conta = opcoes.contaBancariaId;
  const daConta = conta ? { contaBancariaId: conta } : {};
  const [recebimentos, antigas, pagamentos, transferencias] = await Promise.all([
    db.contaReceberRecebimento.findMany({
      // Estornado não entrou; conta cancelada ou excluída fica fora
      where: { empresaId, estornadoEm: null, contaReceber: { empresaId, excluidaEm: null, status: { not: "CANCELADO" } }, ...naFaixa("data"), ...daConta },
      select: {
        id: true, valor: true, jurosMulta: true, desconto: true, tarifa: true, data: true, estornadoEm: true, contaBancariaId: true,
        contaReceber: { select: { id: true, numero: true, descricao: true, valor: true, status: true, excluidaEm: true, ...CLASSIFICACAO_RECEBER, cliente: { select: { nome: true, nomeFantasia: true } } } },
      },
    }),
    // A recebida antiga (antes dos recebimentos): a mesma regra do "Recebido no mês" do painel (recebidoNoPeriodo)
    conta ? Promise.resolve([]) : db.contaReceber.findMany({
      where: { empresaId, status: "RECEBIDO", valorRecebido: 0, excluidaEm: null, dataRecebimento: { not: null }, ...naFaixa("dataRecebimento") },
      select: { id: true, numero: true, descricao: true, valor: true, status: true, valorRecebido: true, dataRecebimento: true, excluidaEm: true, ...CLASSIFICACAO_RECEBER, cliente: { select: { nome: true, nomeFantasia: true } } },
    }),
    db.pagamentoContaPagar.findMany({
      where: { ...PAGAMENTO_VALENDO, contaPagar: { empresaId, status: { not: "CANCELADO" } }, ...naFaixa("dataPagamento"), ...daConta },
      select: {
        id: true, valor: true, dataPagamento: true, estornadoEm: true, contaBancariaId: true,
        contaPagar: { select: { id: true, numero: true, descricao: true, valorTotal: true, status: true, categoriaId: true, centroCustoId: true, ...FORNECEDOR_DA_CONTA } },
      },
    }),
    // Transferência excluída sai de todas as somas
    db.transferenciaConta.findMany({
      // Com o filtro da conta, as transferências vêm todas: o lado da conta sai nas regras puras (contaBancariaId)
      where: { empresaId, excluidaEm: null, ...naFaixa("data") },
      select: {
        id: true, valor: true, data: true, descricao: true, excluidaEm: true, contaOrigemId: true, contaDestinoId: true,
        contaOrigem: { select: { nome: true } }, contaDestino: { select: { nome: true } },
      },
    }),
  ]);
  return {
    recebimentos: recebimentos.map((r) => ({
      // O dinheiro que entrou: boleto pago com atraso traz juros e multa; com desconto, menos
      id: r.id, valor: dinheiroDoRecebimento(r), tarifa: Number(r.tarifa ?? 0), data: r.data, estornadoEm: r.estornadoEm, contaBancariaId: r.contaBancariaId,
      conta: { ...r.contaReceber, nome: nomeCliente(r.contaReceber.cliente) },
    })),
    antigas: antigas.map((c) => ({ ...c, nome: nomeCliente(c.cliente) })),
    pagamentos: pagamentos.map((p) => ({
      id: p.id, valor: p.valor, dataPagamento: p.dataPagamento, estornadoEm: p.estornadoEm, contaBancariaId: p.contaBancariaId,
      conta: { ...p.contaPagar, nome: fornecedorDaConta(p.contaPagar).nome },
    })),
    transferencias: transferencias.map(({ contaOrigem, contaDestino, ...t }) => ({ ...t, origemNome: contaOrigem.nome, destinoNome: contaDestino.nome })),
  };
}

/** O dia de Brasília de uma coluna com instante ou dia civil: a mesma conta de chaveDiaCivil (fuso fixo UTC-3) */
const diaDaColuna = (coluna: Prisma.Sql) =>
  Prisma.sql`(CASE WHEN ${coluna} = date_trunc('day', ${coluna}) THEN ${coluna}::date ELSE (${coluna} - interval '3 hours')::date END)`;

/**
 * Os movimentos realizados SOMADOS POR CONTA E DIA, no banco: as mesmas fontes e filtros de `fontesDoRealizado` e
 * `movimentosRealizados` (recebimento não estornado de conta viva, recebida antiga, pagamento não estornado de conta
 * não cancelada, os dois lados da transferência não excluída), o mesmo dia de `chaveDiaCivil` e o mesmo dinheiro de
 * `dinheiroDoRecebimento`, em centavos. A empresa com anos de uso tem dezenas de milhares de recebimentos e
 * pagamentos, e o saldo só precisa da soma: cada linha volta como um movimento do dia (ENTRADA quando a soma é
 * positiva) para a regra de sempre (`saldosNoDia`).
 */
export async function movimentosSomadosPorDia(empresaId: string, dias: DiasPeriodo, db: Db = prisma): Promise<Pick<Movimento, "tipo" | "valor" | "dia" | "contaBancariaId">[]> {
  const linhas = await db.$queryRaw<{ conta: string | null; dia: string; centavos: bigint }[]>`
    WITH m AS (
      SELECT r.conta_bancaria_id AS conta, ${diaDaColuna(Prisma.sql`r.data`)} AS dia,
             round((r.valor + coalesce(r.juros_multa, 0) - coalesce(r.desconto, 0) - coalesce(r.tarifa, 0)) * 100)::bigint AS centavos
        FROM conta_receber_recebimentos r JOIN contas_receber c ON c.id = r.conta_receber_id
       WHERE r.empresa_id = ${empresaId} AND r.estornado_em IS NULL
         AND c.empresa_id = ${empresaId} AND c.excluida_em IS NULL AND c.status::text <> 'CANCELADO'
      UNION ALL
      SELECT NULL, ${diaDaColuna(Prisma.sql`c.data_recebimento`)}, round(c.valor * 100)::bigint
        FROM contas_receber c
       WHERE c.empresa_id = ${empresaId} AND c.status::text = 'RECEBIDO' AND c.valor_recebido = 0 AND c.excluida_em IS NULL AND c.data_recebimento IS NOT NULL
      UNION ALL
      SELECT p.conta_bancaria_id, ${diaDaColuna(Prisma.sql`p.data_pagamento`)}, -round(p.valor * 100)::bigint
        FROM pagamentos_conta_pagar p JOIN contas_pagar c ON c.id = p.conta_pagar_id
       WHERE p.estornado_em IS NULL AND c.empresa_id = ${empresaId} AND c.status::text <> 'CANCELADO'
      UNION ALL
      SELECT t.conta_origem_id, t.data, -round(t.valor * 100)::bigint FROM transferencias_contas t WHERE t.empresa_id = ${empresaId} AND t.excluida_em IS NULL
      UNION ALL
      SELECT t.conta_destino_id, t.data, round(t.valor * 100)::bigint FROM transferencias_contas t WHERE t.empresa_id = ${empresaId} AND t.excluida_em IS NULL
    )
    SELECT conta, to_char(dia, 'YYYY-MM-DD') AS dia, sum(centavos)::bigint AS centavos
      FROM m
     WHERE (${dias?.de ?? null}::date IS NULL OR dia >= ${dias?.de ?? null}::date)
       AND (${dias?.ate ?? null}::date IS NULL OR dia <= ${dias?.ate ?? null}::date)
     GROUP BY conta, dia`;
  return linhas.map((l) => {
    const c = Number(l.centavos);
    return { tipo: c >= 0 ? "ENTRADA" : "SAIDA", valor: Math.abs(c) / 100, dia: l.dia, contaBancariaId: l.conta };
  });
}

export interface SaldosDaEmpresa {
  /** O saldo de hoje de cada conta da empresa (ativa ou não) */
  porConta: Map<string, number>;
  /** Os movimentos sem conta ("(Em branco)") */
  emBranco: number;
  /** A soma das contas ativas */
  ativas: number;
  /** Contas ativas mais o "(Em branco)": o "Selecionar todas" do fluxo e do extrato */
  total: number;
}

/**
 * O saldo de hoje (fim do dia de Brasília) de cada conta da empresa, pela regra de lib/financeiro/movimentos. Busca
 * só o necessário: com todas as contas com data de saldo inicial, a partir da mais antiga delas.
 */
export async function saldosDaEmpresa(empresaId: string, agora: Date = new Date(), db: Db = prisma): Promise<SaldosDaEmpresa> {
  const contas = await db.contaBancaria.findMany({ where: { empresaId }, select: { id: true, ativo: true, saldoInicial: true, saldoInicialEm: true } });
  const hoje = hojeBR(agora);
  const datas = contas.map((c) => (c.saldoInicialEm ? chaveDiaCivil(c.saldoInicialEm) : null));
  const desde = contas.length && datas.every(Boolean) ? (datas as string[]).sort()[0] : undefined;
  const periodo = lerPeriodo({ de: desde, ate: hoje }, agora);
  // A soma por conta e dia vem pronta do banco (movimentosSomadosPorDia): o saldo é o mesmo de somar movimento a movimento
  const s = saldosNoDia(contas, await movimentosSomadosPorDia(empresaId, periodo.dias, db), hoje);
  const ativas = somaSaldos(contas.filter((c) => c.ativo).map((c) => s.porConta.get(c.id) ?? 0));
  return { porConta: s.porConta, emBranco: s.emBranco, ativas, total: somaSaldos([ativas, s.emBranco]) };
}
