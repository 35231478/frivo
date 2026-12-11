import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { hrefDetalhePagar } from "@/lib/financeiro/movimentos";

export const metadata: Metadata = { title: "Conta a pagar" };

/**
 * A página antiga da conta a pagar (PR C, docs/financeiro/detalhe-do-lancamento.md): o detalhe agora é o painel
 * "Detalhes da despesa", por cima da lista, como no Contas a receber e no Conta Azul. Os links de antes (nota de
 * compra, custo da obra, despesa de campo, veículo, Extrato, Competência, Histórico) chegam aqui e vão para a lista
 * com o painel aberto. Quem não pode ver o Financeiro para na mesma barreira de antes.
 */
export default async function ContaPagarPage({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }] = await Promise.all([params, exigirModuloNaPagina("financeiro")]);
  redirect(hrefDetalhePagar(encodeURIComponent(id)));
}
