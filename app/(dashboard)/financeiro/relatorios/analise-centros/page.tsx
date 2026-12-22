import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { pode } from "@/lib/permissoes";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { TITULO_CENTROS } from "@/lib/financeiro/centros-analise";
import { analiseCentrosDaEmpresa } from "@/lib/financeiro/centros-analise-server";
import { CentrosAnaliseView } from "@/components/financeiro/centros-analise-view";

export const metadata: Metadata = { title: TITULO_CENTROS };

/**
 * Análise por centros de custo (Relatórios › Análise financeira; Frente E, item 5): as receitas, as despesas e o saldo
 * de cada centro, o saldo mês a mês e o gráfico. A permissão é a da DRE (Fluxo de caixa). Só a empresa de quem chama.
 */
export default async function CentrosAnalisePage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const session = await exigirModuloNaPagina("financeiro");
  const u = session.user;
  if (!pode(u.permissoes, "financeiro", "fluxoCaixa", u.role)) redirect("/sem-permissao");
  const a = await analiseCentrosDaEmpresa(u.empresaId, sp);
  return <CentrosAnaliseView periodo={a.periodo} linhas={a.linhas} total={a.total} meses={a.meses} centro={a.centro} opcoes={a.opcoes} comRateio={a.comRateio} />;
}
