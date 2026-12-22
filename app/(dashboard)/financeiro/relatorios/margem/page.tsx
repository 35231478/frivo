import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { pode } from "@/lib/permissoes";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { TITULO_MARGEM } from "@/lib/financeiro/margem";
import { margemDaEmpresa } from "@/lib/financeiro/margem-server";
import { MargemView } from "@/components/financeiro/margem-view";

export const metadata: Metadata = { title: TITULO_MARGEM };

/**
 * Margem por OS, obra e contrato (Relatórios › Análise financeira; fila do Edione, 21/12, item 2): a receita menos o
 * material, a mão de obra e a despesa de campo; o lucro bruto e a margem, no total e mês a mês. A permissão é a da DRE
 * (Fluxo de caixa). Só a empresa de quem chama.
 */
export default async function MargemPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const session = await exigirModuloNaPagina("financeiro");
  const u = session.user;
  if (!pode(u.permissoes, "financeiro", "fluxoCaixa", u.role)) redirect("/sem-permissao");
  const m = await margemDaEmpresa(u.empresaId, sp);
  return <MargemView periodo={m.periodo} visao={m.visao} linhas={m.linhas} total={m.total} meses={m.meses} item={m.item} />;
}
