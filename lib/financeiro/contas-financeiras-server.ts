/**
 * Contas financeiras no servidor (docs/fluxo-extrato/proposta.md, Parte 6): a lista e o detalhe da conta. Tudo da
 * empresa de quem chama. O saldo é o da regra única (lib/financeiro/movimentos), calculado na hora.
 */
import { prisma } from "@/lib/prisma";
import { chaveDiaCivil } from "@/lib/fuso";
import { bancoDaConta, bancoDoCodigo } from "@/lib/financeiro/bancos";
import { saldosDaEmpresa } from "@/lib/financeiro/movimentos-server";
import { dadosDasContas, type SituacaoBoletoConta } from "@/lib/financeiro/contas-bancarias-server";
import { resumoConciliacaoDasContas } from "@/lib/financeiro/conciliacao-server";

/** Uma conta pronta para a tela (a lista, o seletor do detalhe e a gaveta do cadastro) */
export interface ContaFinanceiraTela {
  id: string; nome: string; ativo: boolean; padrao: boolean;
  tipo: string | null; modalidade: string | null;
  codigoBanco: string | null; banco: string | null; agencia: string | null; conta: string | null;
  /** O nome do banco (a coluna Banco, ao lado do selo de components/financeiro/logo-banco) */
  bancoNome: string;
  saldoInicial: number | null; saldoInicialEm: string | null;
  cartaoFinal: string | null; cartaoBandeira: string | null; contaPagamentoId: string | null; diaFechamento: number | null; diaVencimento: number | null;
  /** Saldo de hoje (Parte 1) */
  saldo: number;
  /** Lançamentos que usam a conta (com movimento, não se exclui) */
  movimentos: number;
  boleto: SituacaoBoletoConta | null;
  /** Conciliação bancária (Parte 7): só quando a conta já teve extrato importado; senão, a coluna fica vazia */
  conciliacao: { pendencias: number } | null;
}

export interface ContasFinanceiras {
  contas: ContaFinanceiraTela[];
  /** Os movimentos sem conta, o saldo das ativas e os dois juntos ("Saldo de todas as contas") */
  emBranco: number; ativas: number; total: number;
}

export async function contasFinanceirasDaEmpresa(empresaId: string, agora: Date = new Date()): Promise<ContasFinanceiras> {
  const [contas, saldos, conciliacao] = await Promise.all([
    prisma.contaBancaria.findMany({
      where: { empresaId },
      orderBy: [{ padrao: "desc" }, { nome: "asc" }],
      select: {
        id: true, nome: true, ativo: true, padrao: true, tipo: true, modalidade: true, codigoBanco: true, banco: true, agencia: true, conta: true,
        saldoInicial: true, saldoInicialEm: true, cartaoFinal: true, cartaoBandeira: true, contaPagamentoId: true, diaFechamento: true, diaVencimento: true,
      },
    }),
    saldosDaEmpresa(empresaId, agora),
    resumoConciliacaoDasContas(empresaId),
  ]);
  const dados = await dadosDasContas(empresaId, contas, saldos);
  return {
    contas: contas.map((c) => {
      const d = dados.get(c.id);
      return {
        ...c,
        bancoNome: bancoDoCodigo(c.codigoBanco)?.nome ?? bancoDaConta(c),
        saldoInicial: c.saldoInicial == null ? null : Number(c.saldoInicial),
        saldoInicialEm: c.saldoInicialEm ? chaveDiaCivil(c.saldoInicialEm) : null,
        saldo: d?.saldo ?? 0, movimentos: d?.movimentos ?? 0, boleto: d?.boleto ?? null,
        conciliacao: conciliacao.has(c.id) ? { pendencias: conciliacao.get(c.id)!.pendencias } : null,
      };
    }),
    emBranco: saldos.emBranco, ativas: saldos.ativas, total: saldos.total,
  };
}
