import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { pode } from "@/lib/permissoes";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { usuarioVeCustoDeCompra } from "@/lib/estoque/custo-acesso";
import { TITULO_MOVIMENTACOES } from "@/lib/estoque/relatorios-estoque";
import { movimentacoesDaEmpresa } from "@/lib/estoque/relatorios-estoque-server";
import { MovimentacoesView } from "@/components/estoque/movimentacoes-view";

export const metadata: Metadata = { title: TITULO_MOVIMENTACOES };

/**
 * Movimentações de estoque (Relatórios › Estoque; Frente E, item 12): o razão de todos os produtos no período, com o
 * tipo e a origem. Estoque › visualizar; o custo só para quem pode ver custo; só a empresa de quem chama.
 */
export default async function MovimentacoesPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const session = await exigirModuloNaPagina("estoque");
  const u = session.user;
  if (!pode(u.permissoes, "estoque", "visualizar", u.role)) redirect("/sem-permissao");
  const comCusto = usuarioVeCustoDeCompra(u);
  const r = await movimentacoesDaEmpresa(u.empresaId, sp, { comCusto });
  return <MovimentacoesView {...r} comCusto={comCusto} />;
}
