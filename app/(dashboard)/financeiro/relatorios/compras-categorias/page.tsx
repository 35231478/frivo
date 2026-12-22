import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { pode } from "@/lib/permissoes";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { TITULO_COMPRAS } from "@/lib/financeiro/compras-relatorio";
import { comprasDaEmpresa } from "@/lib/financeiro/compras-relatorio-server";
import { ComprasView } from "@/components/financeiro/compras-view";

export const metadata: Metadata = { title: TITULO_COMPRAS };

/**
 * Compras por categoria e por mês (Relatórios › Compras; Frente E, item 11): as notas de compra lançadas no período,
 * por categoria financeira e mês. A permissão das contas a pagar (Financeiro › visualizar); só a empresa de quem chama.
 */
export default async function ComprasPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const session = await exigirModuloNaPagina("financeiro");
  const u = session.user;
  if (!pode(u.permissoes, "financeiro", "visualizar", u.role)) redirect("/sem-permissao");
  const r = await comprasDaEmpresa(u.empresaId, sp);
  return <ComprasView periodo={r.periodo} meses={r.meses} linhas={r.linhas} total={r.total} />;
}
