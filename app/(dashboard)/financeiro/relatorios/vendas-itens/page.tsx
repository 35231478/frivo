import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { pode } from "@/lib/permissoes";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { TITULO_ITENS, tipoItemDaUrl } from "@/lib/financeiro/vendas-detalhe";
import { itensVendidosDaEmpresa } from "@/lib/financeiro/vendas-relatorios-server";
import { ItensVendidosView } from "@/components/financeiro/itens-vendidos-view";

export async function generateMetadata({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }): Promise<Metadata> {
  return { title: TITULO_ITENS[tipoItemDaUrl((await searchParams).tipo)] };
}

/**
 * Serviços prestados e Produtos vendidos (Relatórios › Vendas): os itens das vendas do período, com a parte de cada um
 * no valor e na situação financeira. A permissão do Contas a receber; só a empresa de quem chama.
 */
export default async function ItensVendidosPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const session = await exigirModuloNaPagina("financeiro");
  const u = session.user;
  if (!pode(u.permissoes, "financeiro", "contasReceber", u.role)) redirect("/sem-permissao");
  const r = await itensVendidosDaEmpresa(u.empresaId, sp);
  return <ItensVendidosView {...r} />;
}
