import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { pode } from "@/lib/permissoes";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { TITULO_VENDAS_VENDEDORES } from "@/lib/financeiro/vendas-relatorios";
import { vendasVendedoresDaEmpresa } from "@/lib/financeiro/vendas-relatorios-server";
import { VendasVendedoresView } from "@/components/financeiro/vendas-vendedores-view";

export const metadata: Metadata = { title: TITULO_VENDAS_VENDEDORES };

/**
 * Vendas por vendedor (Relatórios › Vendas; Frente E, item 10): o que cada vendedor vendeu no período. A permissão do
 * Contas a receber; só a empresa de quem chama.
 */
export default async function VendasVendedoresPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const session = await exigirModuloNaPagina("financeiro");
  const u = session.user;
  if (!pode(u.permissoes, "financeiro", "contasReceber", u.role)) redirect("/sem-permissao");
  const r = await vendasVendedoresDaEmpresa(u.empresaId, sp);
  return <VendasVendedoresView periodo={r.periodo} linhas={r.linhas} total={r.total} />;
}
