import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { pode } from "@/lib/permissoes";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { TITULO_CATEGORIAS_MES } from "@/lib/financeiro/categorias-mensal";
import { categoriasMensalDaEmpresa } from "@/lib/financeiro/categorias-mensal-server";
import { CategoriasMensalView } from "@/components/financeiro/categorias-mensal-view";

export const metadata: Metadata = { title: TITULO_CATEGORIAS_MES };

/**
 * Gráfico de receitas e despesas por categoria (Relatórios › Análise financeira; Frente E, item 13): cada categoria
 * mês a mês, realizado ou previsto. A permissão é a da Análise por categorias (Fluxo de caixa). Só a empresa de quem chama.
 */
export default async function CategoriasMensalPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const session = await exigirModuloNaPagina("financeiro");
  const u = session.user;
  if (!pode(u.permissoes, "financeiro", "fluxoCaixa", u.role)) redirect("/sem-permissao");
  const c = await categoriasMensalDaEmpresa(u.empresaId, sp);
  return (
    <CategoriasMensalView periodo={c.periodo} tipo={c.tipo} lado={c.lado} meses={c.meses} linhas={c.linhas} total={c.total}
      contas={c.contas} escolhidas={c.escolhidas} contasParam={c.contasParam} />
  );
}
