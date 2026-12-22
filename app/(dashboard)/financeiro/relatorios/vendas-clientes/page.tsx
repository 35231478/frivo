import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { pode } from "@/lib/permissoes";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { TITULO_VENDAS_CLIENTES } from "@/lib/financeiro/vendas-relatorios";
import { vendasClientesDaEmpresa } from "@/lib/financeiro/vendas-relatorios-server";
import { VendasClientesView } from "@/components/financeiro/vendas-clientes-view";

export const metadata: Metadata = { title: TITULO_VENDAS_CLIENTES };

/**
 * Vendas por cliente (Relatórios › Vendas; Frente E, item 7): os maiores clientes do período e os que estão há mais
 * tempo sem comprar. A permissão do Contas a receber; só a empresa de quem chama.
 */
export default async function VendasClientesPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const session = await exigirModuloNaPagina("financeiro");
  const u = session.user;
  if (!pode(u.permissoes, "financeiro", "contasReceber", u.role)) redirect("/sem-permissao");
  const r = await vendasClientesDaEmpresa(u.empresaId, sp);
  return <VendasClientesView visao={r.visao} periodo={r.periodo} maiores={r.maiores} semComprar={r.semComprar} minimo={r.minimo} />;
}
