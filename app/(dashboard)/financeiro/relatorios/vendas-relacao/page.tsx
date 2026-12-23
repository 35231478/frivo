import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { pode } from "@/lib/permissoes";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { TITULO_RELACAO_VENDAS } from "@/lib/financeiro/vendas-detalhe";
import { relacaoVendasDaEmpresa } from "@/lib/financeiro/vendas-relatorios-server";
import { RelacaoVendasView } from "@/components/financeiro/relacao-vendas-view";

export const metadata: Metadata = { title: TITULO_RELACAO_VENDAS };

/**
 * Relação de vendas (Relatórios › Vendas): cada venda do período com a situação financeira e o total por mês. A
 * permissão do Contas a receber; só a empresa de quem chama.
 */
export default async function RelacaoVendasPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const session = await exigirModuloNaPagina("financeiro");
  const u = session.user;
  if (!pode(u.permissoes, "financeiro", "contasReceber", u.role)) redirect("/sem-permissao");
  const r = await relacaoVendasDaEmpresa(u.empresaId, sp);
  return <RelacaoVendasView {...r} />;
}
