import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { pode } from "@/lib/permissoes";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { TITULO_CENTROS } from "@/lib/financeiro/centros-analise";
import { TITULO_LANCAMENTOS_CENTROS } from "@/lib/financeiro/centros-lancamentos";
import { analiseCentrosDaEmpresa, lancamentosCentrosDaEmpresa } from "@/lib/financeiro/centros-analise-server";
import { semFolhaPara } from "@/lib/financeiro/sigilo-folha-server";
import { CentrosAnaliseView } from "@/components/financeiro/centros-analise-view";
import { CentrosLancamentosView } from "@/components/financeiro/centros-lancamentos-view";

export async function generateMetadata({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }): Promise<Metadata> {
  return { title: (await searchParams).visao === "lancamentos" ? TITULO_LANCAMENTOS_CENTROS : TITULO_CENTROS };
}

/**
 * Análise por centros de custo (Relatórios › Análise financeira; Frente E, item 5): as receitas, as despesas e o saldo
 * de cada centro, o saldo mês a mês e o gráfico; com ?visao=lancamentos, a lista dos lançamentos por categoria e centro.
 * A permissão é a da DRE (Fluxo de caixa). Só a empresa de quem chama.
 */
export default async function CentrosAnalisePage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const session = await exigirModuloNaPagina("financeiro");
  const u = session.user;
  if (!pode(u.permissoes, "financeiro", "fluxoCaixa", u.role)) redirect("/sem-permissao");
  if (sp.visao === "lancamentos") {
    const l = await lancamentosCentrosDaEmpresa(u.empresaId, sp, { semFolha: semFolhaPara(u) });
    return <CentrosLancamentosView {...l} />;
  }
  const a = await analiseCentrosDaEmpresa(u.empresaId, sp);
  return <CentrosAnaliseView periodo={a.periodo} linhas={a.linhas} total={a.total} meses={a.meses} centro={a.centro} opcoes={a.opcoes} comRateio={a.comRateio} />;
}
