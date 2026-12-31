/**
 * A Nova despesa (POST /api/contas-pagar) e a importação de despesas por planilha (lib/importacao/despesas-server)
 * gravam a conta pelo MESMO caminho: o número CP- da empresa e os mesmos campos. A rota confere as referências antes
 * (fornecedor, categoria, centro, conta, obra), e a importação também, com as mesmas funções (lib/ref-empresa).
 */
import type { FormaPagamento, Prisma } from "@prisma/client";
import { proximoNumeroContaPagar } from "@/lib/financeiro-server";
import { exigirMesAberto, type MesesAceitos } from "@/lib/financeiro/mes-fechado-server";

type Tx = Prisma.TransactionClient;

export interface EntradaNovaDespesa {
  fornecedorId?: string | null;
  /** O nome do favorecido (texto da conta): o do fornecedor ou o do colaborador; vazio sem nenhum */
  favorecido: string;
  fornecedorCnpj?: string | null;
  tecnicoId?: string | null;
  descricao: string;
  valor: number;
  /** "AAAA-MM-DD" (ou ISO); vazio = sem vencimento */
  dataVencimento?: string | null;
  /** "AAAA-MM-DD"; vazio = sem competência (a tela usa o vencimento) */
  dataCompetencia?: string | null;
  formaPagamento?: FormaPagamento | null;
  /** O banco do fornecedor (texto); de onde o dinheiro sai é `contaBancariaId` */
  banco?: string | null;
  contaBancariaId?: string | null;
  pedidoCompraId?: string | null;
  observacao?: string | null;
  categoriaId?: string | null;
  centroCustoId?: string | null;
  projetoId?: string | null;
  codigoReferencia?: string | null;
  /** Lidos do documento (Importações): o boleto, já conferido, e a chave da NF-e */
  boleto?: { linhaDigitavel: string; codigoBarrasBoleto: string } | null;
  chaveNfe?: string | null;
  /** Financeiro › Histórico: quem adicionou */
  criadoPorId?: string | null;
}

/** Os campos da conta a pagar que nasce em aberto, com o número já reservado */
export function dadosDaNovaDespesa(empresaId: string, numero: string, e: EntradaNovaDespesa) {
  return {
    empresaId,
    numero,
    // Vínculo pelo ID; nome/CNPJ copiados do cadastro só como histórico
    fornecedorId: e.fornecedorId ?? undefined,
    fornecedor: e.favorecido,
    fornecedorCnpj: e.fornecedorCnpj ?? null,
    tecnicoId: e.tecnicoId ?? null,
    descricao: e.descricao,
    valorTotal: e.valor,
    valorPago: 0,
    saldoRestante: e.valor,
    status: "PENDENTE" as const,
    dataVencimento: e.dataVencimento ? new Date(e.dataVencimento) : null,
    formaPagamento: e.formaPagamento || null,
    banco: e.banco || null,
    contaBancariaId: e.contaBancariaId ?? null,
    pedidoCompraId: e.pedidoCompraId || null,
    observacao: e.observacao || null,
    categoriaId: e.categoriaId ?? null,
    centroCustoId: e.centroCustoId ?? null,
    projetoId: e.projetoId ?? null,
    dataCompetencia: e.dataCompetencia ? new Date(e.dataCompetencia.slice(0, 10)) : null,
    codigoReferencia: e.codigoReferencia || null,
    criadoPorId: e.criadoPorId ?? null,
    ...e.boleto,
    ...(e.chaveNfe && { chaveNfe: e.chaveNfe }),
  };
}

/** Cria UMA despesa à vista (sem rateio, parcela, repetição nem boleto), dentro da transação de quem chama */
export async function criarDespesa(tx: Tx, p: { empresaId: string; entrada: EntradaNovaDespesa; /** Já reservado por quem chama (importação por planilha) */ numero?: string; /** Só a tela e a planilha, que avisam antes (mes-fechado-server) */ mesesAceitos?: MesesAceitos }) {
  await exigirMesAberto(tx, p.empresaId, [p.entrada.dataCompetencia || p.entrada.dataVencimento], p.mesesAceitos);
  const numero = p.numero ?? await proximoNumeroContaPagar(p.empresaId, tx);
  return tx.contaPagar.create({ data: dadosDaNovaDespesa(p.empresaId, numero, p.entrada) });
}
