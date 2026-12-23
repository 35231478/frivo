/**
 * Movimentos de dinheiro no servidor: busca no banco, só da empresa, os recebimentos, as recebidas antigas, os
 * pagamentos e as transferências entre contas, e passa pelas regras puras de lib/financeiro/movimentos (as mesmas dos testes). Daqui saem o Realizado
 * do fluxo de caixa (fluxo-caixa-server) e o saldo das contas bancárias (contas-bancarias-server): uma regra só.
 *
 * Datas: o período é o da casa (lib/periodo). A coluna pode ter só o dia (meia-noite UTC) ou o instante, e os dois
 * caem no dia de Brasília.
 */
import type { Prisma } from "@prisma/client";
import { SELECT_SERIE_RECEBER } from "@/lib/financeiro/serie";
import { prisma } from "@/lib/prisma";
import { faixasDiaOuInstante, hojeBR, lerPeriodo, type Periodo } from "@/lib/periodo";
import { PAGAMENTO_VALENDO } from "@/lib/financeiro/pagamento-pagar";
import { fornecedorDaConta } from "@/lib/financeiro/fornecedor";
import { dinheiroDoRecebimento } from "@/lib/financeiro/boleto-situacao";
import { chaveDiaCivil } from "@/lib/fuso";
import { movimentosRealizados, saldosNoDia, somaSaldos, type FontesRealizado } from "@/lib/financeiro/movimentos";

export type Db = Prisma.TransactionClient | typeof prisma;
export type PeriodoDias = Pick<Periodo, "dias" | "gte" | "lt">;

const nomeCliente = (c: { nome: string; nomeFantasia: string | null }) => c.nomeFantasia ?? c.nome;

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
  const movimentos = movimentosRealizados(await fontesDoRealizado(empresaId, periodo, db), periodo.dias);
  const s = saldosNoDia(contas, movimentos, hoje);
  const ativas = somaSaldos(contas.filter((c) => c.ativo).map((c) => s.porConta.get(c.id) ?? 0));
  return { porConta: s.porConta, emBranco: s.emBranco, ativas, total: somaSaldos([ativas, s.emBranco]) };
}
