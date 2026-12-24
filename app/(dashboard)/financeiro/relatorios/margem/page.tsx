import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { pode } from "@/lib/permissoes";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { TITULO_MARGEM } from "@/lib/financeiro/margem";
import { margemDaEmpresa } from "@/lib/financeiro/margem-server";
import { podeVerFolha } from "@/lib/financeiro/sigilo-folha";
import { MargemView } from "@/components/financeiro/margem-view";
import { paginaDoRelatorio } from "@/lib/relatorios/pagina";

export const metadata: Metadata = { title: TITULO_MARGEM };

/**
 * Margem por OS, obra, contrato, cliente e técnico (Relatórios › Análise financeira; fila do Edione, 21/12, item 2): a receita menos o
 * material, a mão de obra e a despesa de campo; o lucro bruto e a margem, no total e mês a mês. A permissão é a da DRE
 * (Fluxo de caixa). Só a empresa de quem chama.
 */
export default async function MargemPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const session = await exigirModuloNaPagina("financeiro");
  const u = session.user;
  if (!pode(u.permissoes, "financeiro", "fluxoCaixa", u.role)) redirect("/sem-permissao");
  const m = await margemDaEmpresa(u.empresaId, sp, new Date(), undefined, podeVerFolha(u));
  // A tabela vai por página; o total, o mês a mês e o Exportar continuam com todas as linhas
  const pg = paginaDoRelatorio(m.linhas, sp);
  return (
    <MargemView
      periodo={m.periodo} visao={m.visao} verFolha={podeVerFolha(u)} linhas={pg.linhas} total={m.total} meses={m.meses} item={m.item}
      pagina={{ pagina: pg.pagina, porPagina: pg.porPagina, total: pg.total }}
    />
  );
}
