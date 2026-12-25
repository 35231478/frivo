import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { pode } from "@/lib/permissoes";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { NomeNaTrilha } from "@/components/layout/nome-na-trilha";
import { TITULO_COMPRAS } from "@/lib/financeiro/compras-relatorio";
import { TITULO_VISAO_COMPRAS, visaoComprasDaUrl } from "@/lib/financeiro/compras-detalhe";
import { comprasDaEmpresa, comprasDetalheDaEmpresa } from "@/lib/financeiro/compras-relatorio-server";
import { ComprasView } from "@/components/financeiro/compras-view";
import { ComprasDetalheView } from "@/components/financeiro/compras-detalhe-view";

export async function generateMetadata({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }): Promise<Metadata> {
  const visao = visaoComprasDaUrl((await searchParams).visao);
  return { title: visao === "categorias" ? TITULO_COMPRAS : TITULO_VISAO_COMPRAS[visao] };
}

/**
 * Compras por categoria e por mês (Relatórios › Compras; Frente E, item 11): as notas de compra lançadas no período,
 * por categoria financeira e mês; e as visões por produto, a relação das notas e a dos itens (?visao=produtos|notas|itens).
 * A permissão das contas a pagar (Financeiro › visualizar); só a empresa de quem chama.
 */
export default async function ComprasPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const session = await exigirModuloNaPagina("financeiro");
  const u = session.user;
  if (!pode(u.permissoes, "financeiro", "visualizar", u.role)) redirect("/sem-permissao");
  if (visaoComprasDaUrl(sp.visao) !== "categorias") {
    const d = await comprasDetalheDaEmpresa(u.empresaId, sp);
    const visao = d.visao as "produtos" | "notas" | "itens";
    return <><NomeNaTrilha id="compras-categorias" nome={TITULO_VISAO_COMPRAS[visao]} /><ComprasDetalheView {...d} visao={visao} /></>;
  }
  const r = await comprasDaEmpresa(u.empresaId, sp);
  return <><NomeNaTrilha id="compras-categorias" nome={TITULO_COMPRAS} /><ComprasView periodo={r.periodo} meses={r.meses} linhas={r.linhas} total={r.total} /></>;
}
