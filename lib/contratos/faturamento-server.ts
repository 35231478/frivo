/**
 * Contratos PR2 (faturamento como no CA): a classificação (categoria financeira, centro de custo) e as informações de
 * pagamento (forma, conta de recebimento, 1º vencimento, observações) que o contrato grava para as cobranças dele.
 *
 * Multiempresa: categoria, centro de custo e conta têm de ser da empresa; a nova escolhida tem de estar ativa (a que o
 * contrato já tinha continua valendo mesmo que tenha sido desativada depois). Ausente = não mexe; null = limpa.
 */
import { validarRefEmpresa } from "@/lib/ref-empresa";

export interface EntradaFaturamento {
  categoriaId?: string | null;
  centroCustoId?: string | null;
  contaBancariaId?: string | null;
  formaPagamento?: string | null;
  primeiroVencimento?: string | null;
  observacoesPagamento?: string | null;
  observacaoNota?: string | null;
}

type FormaPagamento = "BOLETO" | "PIX" | "TRANSFERENCIA" | "DINHEIRO" | "CARTAO" | "CHEQUE";

/** O que vai para o `data` do contrato (só as chaves que vieram) */
export async function faturamentoParaGravar(
  empresaId: string, e: EntradaFaturamento,
  atual?: { categoriaId?: string | null; centroCustoId?: string | null; contaBancariaId?: string | null } | null,
) {
  await Promise.all([
    e.categoriaId ? validarRefEmpresa("categoriaFinanceira", e.categoriaId, empresaId, "Categoria financeira", { novoAtivo: true, manter: [atual?.categoriaId] }) : null,
    e.centroCustoId ? validarRefEmpresa("centroCusto", e.centroCustoId, empresaId, "Centro de custo", { novoAtivo: true, manter: [atual?.centroCustoId] }) : null,
    e.contaBancariaId ? validarRefEmpresa("contaBancaria", e.contaBancariaId, empresaId, "Conta de recebimento", { novoAtivo: true, manter: [atual?.contaBancariaId] }) : null,
  ]);
  const so = <K extends keyof EntradaFaturamento, V>(k: K, v: V) => (e[k] === undefined ? {} : { [k]: v });
  return {
    ...so("categoriaId", e.categoriaId ?? null),
    ...so("centroCustoId", e.centroCustoId ?? null),
    ...so("contaBancariaId", e.contaBancariaId ?? null),
    ...so("formaPagamento", (e.formaPagamento ?? null) as FormaPagamento | null),
    // dia civil: meia-noite UTC do dia escolhido (como as outras datas do contrato)
    ...so("primeiroVencimento", e.primeiroVencimento ? new Date(`${e.primeiroVencimento.slice(0, 10)}T00:00:00.000Z`) : null),
    ...so("observacoesPagamento", e.observacoesPagamento?.trim() || null),
    ...so("observacaoNota", e.observacaoNota?.trim() || null),
  } as {
    categoriaId?: string | null; centroCustoId?: string | null; contaBancariaId?: string | null; formaPagamento?: FormaPagamento | null;
    primeiroVencimento?: Date | null; observacoesPagamento?: string | null; observacaoNota?: string | null;
  };
}
