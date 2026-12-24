import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { pode } from "@/lib/permissoes";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { TITULO_CATEGORIAS_MES } from "@/lib/financeiro/categorias-mensal";
import { categoriasMensalDaEmpresa } from "@/lib/financeiro/categorias-mensal-server";
import { semFolhaPara } from "@/lib/financeiro/sigilo-folha-server";
import { CategoriasMensalView } from "@/components/financeiro/categorias-mensal-view";

export const metadata: Metadata = { title: TITULO_CATEGORIAS_MES };

/**
 * Gráfico de receitas e despesas por categoria (Relatórios › Análise financeira; Frente E, item 13): cada categoria
 * mês a mês, pela data de "Filtrar período por" e pelas pílulas. A permissão é a da Análise por categorias (Fluxo de caixa). Só a empresa de quem chama.
 */
export default async function CategoriasMensalPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const session = await exigirModuloNaPagina("financeiro");
  const u = session.user;
  if (!pode(u.permissoes, "financeiro", "fluxoCaixa", u.role)) redirect("/sem-permissao");
  const c = await categoriasMensalDaEmpresa(u.empresaId, sp, undefined, undefined, semFolhaPara(u));
  return <CategoriasMensalView periodo={c.periodo} tipo={c.tipo} base={c.base} filtros={c.filtros} meses={c.meses} linhas={c.linhas} total={c.total} />;
}
