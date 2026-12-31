/**
 * Nova receita — o caminho ÚNICO da conta a receber avulsa (à vista, sem rateio): o número da empresa (CR-…), a conta
 * em aberto e o evento "Criada" na linha do tempo, na mesma transação. Usam: a rota POST /api/contas-receber (o
 * formulário da Nova receita) e a importação de receitas por planilha (Contas a receber, PR 9: Importar ▾ › Por
 * planilha manualmente). As referências (cliente, categoria de receita, centro, conta) são conferidas ANTES, por quem
 * chama, com as funções de lib/ref-empresa.
 */
import type { FormaPagamento, Prisma } from "@prisma/client";
import { proximoNumeroContaReceber } from "@/lib/financeiro-server";
import { registrarEventoCR } from "@/lib/financeiro/conta-receber-server";
import type { CamposRetencaoAvulsa } from "@/lib/financeiro/retencao-avulsa";
import { exigirMesAberto, type MesesAceitos } from "@/lib/financeiro/mes-fechado-server";

/** O detalhe do evento "Criada" da Nova receita */
export const DETALHE_LANCAMENTO_MANUAL = "Lançamento manual";

/** O que a conta grava, já conferido (as referências são da empresa) */
export interface EntradaReceita {
  /** null: a receita lançada pela conciliação bancária sem cliente */
  clienteId: string | null;
  /** O documento do cliente (cópia, como a Nova receita grava) */
  clienteCnpj: string | null;
  descricao: string;
  valor: number;
  dataVencimento: Date | null;
  dataCompetencia: Date | null;
  categoriaId: string | null;
  /** O nome da categoria (cópia de histórico) */
  categoria: string | null;
  centroCustoId: string | null;
  contaBancariaId: string | null;
  /** O nome da conta bancária (cópia de histórico) */
  banco: string | null;
  formaPagamento: FormaPagamento | null;
  observacao: string | null;
  codigoReferencia: string | null;
  nsu: string | null;
  /** Retenções na fonte (já conferidas): alíquotas, total retido e valor da nota. `valor` é o líquido */
  retencao?: CamposRetencaoAvulsa | null;
}

/** Os dados da conta da Nova receita: em aberto (A_RECEBER), com o número dado */
export function dadosDaReceita(empresaId: string, numero: string, e: EntradaReceita) {
  const { retencao, ...campos } = e;
  return { empresaId, numero, status: "A_RECEBER" as const, ...campos, ...retencao };
}

/** Cria a conta (número da empresa + conta + evento "Criada"), dentro da transação de quem chama */
export async function criarReceita(
  tx: Prisma.TransactionClient,
  p: { empresaId: string; usuarioId?: string | null; entrada: EntradaReceita; detalhe?: string; /** Já reservado por quem chama (importação por planilha) */ numero?: string; /** Só a tela e a planilha, que avisam antes (mes-fechado-server) */ mesesAceitos?: MesesAceitos },
) {
  await exigirMesAberto(tx, p.empresaId, [p.entrada.dataCompetencia ?? p.entrada.dataVencimento], p.mesesAceitos);
  const numero = p.numero ?? await proximoNumeroContaReceber(p.empresaId, tx);
  const conta = await tx.contaReceber.create({ data: dadosDaReceita(p.empresaId, numero, p.entrada) });
  await registrarEventoCR({ empresaId: p.empresaId, contaReceberId: conta.id, tipo: "CRIADA", detalhe: p.detalhe ?? DETALHE_LANCAMENTO_MANUAL, usuarioId: p.usuarioId ?? null }, tx);
  return conta;
}
