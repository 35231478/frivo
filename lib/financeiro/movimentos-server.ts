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
import { faixasDiaOuInstante, hojeBR, type Periodo } from "@/lib/periodo";
import { PAGAMENTO_VALENDO } from "@/lib/financeiro/pagamento-pagar";
import { fornecedorDaConta } from "@/lib/financeiro/fornecedor";
import { dinheiroDoRecebimento } from "@/lib/financeiro/boleto-situacao";
import { chaveDiaCivil } from "@/lib/fuso";
import { saldosNoDia, somaSaldos, type FontesRealizado, type Movimento } from "@/lib/financeiro/movimentos";

export type Db = Prisma.TransactionClient | typeof prisma;
export type PeriodoDias = Pick<Periodo, "dias" | "gte" | "lt">;

const nomeCliente = (c: { nome: string; nomeFantasia: string | null }) => c.nomeFantasia ?? c.nome;

/** A condição do período numa coluna que guarda dia civil ou instante (o dia de Brasília); todo o período = nenhuma */
export function faixaDaColuna(periodo: PeriodoDias) {
  const faixas = faixasDiaOuInstante(periodo as Periodo);
  return (coluna: string) => (faixas ? { OR: faixas.map((f) => ({ [coluna]: f })) } : {});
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
      id: r.id, valor: dinheiroDoRecebimento(r), data: r.data, estornadoEm: r.estornadoEm, contaBancariaId: r.contaBancariaId,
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

/** O que o saldo precisa de um movimento */
export type MovimentoDoSaldo = Pick<Movimento, "tipo" | "valor" | "dia" | "contaBancariaId">;

/** O dia de uma coluna que guarda dia civil (meia-noite UTC) ou instante: a regra de chaveDiaCivil, no banco */
const diaNoBanco = (coluna: Prisma.Sql) => Prisma.sql`CASE WHEN ${coluna} = date_trunc('day', ${coluna}) THEN ${coluna}::date
  ELSE (${coluna} AT TIME ZONE 'UTC' AT TIME ZONE 'America/Sao_Paulo')::date END`;

/**
 * Os mesmos movimentos de movimentosRealizados(fontesDoRealizado(…)), somados no banco por dia, conta bancária e tipo:
 * para o saldo, que não olha cada lançamento. Uma empresa com 5 anos tem 56 mil baixas; aqui voltam só as somas dos dias.
 * `de` e `ate` ("AAAA-MM-DD") entram; sem eles, desde o começo ou até o fim.
 */
export async function movimentosPorDia(empresaId: string, dias: { de?: string | null; ate?: string | null }, db: Db = prisma): Promise<MovimentoDoSaldo[]> {
  const noDia = (coluna: Prisma.Sql) => {
    const partes = [
      ...(dias.de ? [Prisma.sql`AND ${diaNoBanco(coluna)} >= ${dias.de}::date`] : []),
      ...(dias.ate ? [Prisma.sql`AND ${diaNoBanco(coluna)} <= ${dias.ate}::date`] : []),
    ];
    return partes.length ? Prisma.join(partes, " ") : Prisma.empty;
  };
  const dataRec = Prisma.sql`r."data"`, dataAntiga = Prisma.sql`c."data_recebimento"`, dataPag = Prisma.sql`p."data_pagamento"`, dataTransf = Prisma.sql`t."data"::timestamp`;
  const linhas = await db.$queryRaw<{ tipo: "ENTRADA" | "SAIDA"; conta: string | null; dia: string; valor: Prisma.Decimal }[]>`
    SELECT m.tipo, m.conta, to_char(m.dia, 'YYYY-MM-DD') AS dia, SUM(m.valor) AS valor FROM (
      SELECT 'ENTRADA' AS tipo, r."conta_bancaria_id" AS conta, ${diaNoBanco(dataRec)} AS dia, r."valor" + r."juros_multa" - r."desconto" - r."tarifa" AS valor
        FROM "conta_receber_recebimentos" r JOIN "contas_receber" c ON c."id" = r."conta_receber_id"
       WHERE r."empresa_id" = ${empresaId} AND c."empresa_id" = ${empresaId} AND r."estornado_em" IS NULL
         AND c."excluida_em" IS NULL AND c."status"::text <> 'CANCELADO' ${noDia(dataRec)}
      UNION ALL
      SELECT 'ENTRADA', NULL, ${diaNoBanco(dataAntiga)}, c."valor"
        FROM "contas_receber" c
       WHERE c."empresa_id" = ${empresaId} AND c."status"::text = 'RECEBIDO' AND c."valor_recebido" = 0
         AND c."excluida_em" IS NULL AND c."data_recebimento" IS NOT NULL ${noDia(dataAntiga)}
      UNION ALL
      SELECT 'SAIDA', p."conta_bancaria_id", ${diaNoBanco(dataPag)}, p."valor"
        FROM "pagamentos_conta_pagar" p JOIN "contas_pagar" g ON g."id" = p."conta_pagar_id"
       WHERE g."empresa_id" = ${empresaId} AND p."estornado_em" IS NULL AND g."status"::text <> 'CANCELADO' ${noDia(dataPag)}
      UNION ALL
      SELECT l.tipo, l.conta, t."data", t."valor"
        FROM "transferencias_contas" t CROSS JOIN LATERAL (VALUES ('SAIDA', t."conta_origem_id"), ('ENTRADA', t."conta_destino_id")) AS l(tipo, conta)
       WHERE t."empresa_id" = ${empresaId} AND t."excluida_em" IS NULL ${noDia(dataTransf)}
    ) m GROUP BY m.tipo, m.conta, m.dia`;
  return linhas.map((l) => ({ tipo: l.tipo, contaBancariaId: l.conta, dia: l.dia, valor: Number(l.valor) }));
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
  const s = saldosNoDia(contas, await movimentosPorDia(empresaId, { de: desde, ate: hoje }, db), hoje);
  const ativas = somaSaldos(contas.filter((c) => c.ativo).map((c) => s.porConta.get(c.id) ?? 0));
  return { porConta: s.porConta, emBranco: s.emBranco, ativas, total: somaSaldos([ativas, s.emBranco]) };
}
