import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { pode } from "@/lib/permissoes";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { regimeDaUrl, tituloDreCentros } from "@/lib/financeiro/dre-centros";
import { dreCentrosDaEmpresa } from "@/lib/financeiro/dre-centros-server";
import { semFolhaPara } from "@/lib/financeiro/sigilo-folha-server";
import { DreCentrosView } from "@/components/financeiro/dre-centros-view";

export async function generateMetadata({ searchParams }: { searchParams: Promise<{ regime?: string }> }): Promise<Metadata> {
  return { title: tituloDreCentros(regimeDaUrl((await searchParams).regime)) };
}

/**
 * DRE por centro de custo e resultado por obra (Relatórios › DRE; fila do Edione, 21/12, item 1): a DRE do período
 * com um centro de custo por coluna, com o rateio das contas. A permissão é a da DRE (Fluxo de caixa). Só a empresa
 * de quem chama.
 */
export default async function DreCentrosPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const session = await exigirModuloNaPagina("financeiro");
  const u = session.user;
  if (!pode(u.permissoes, "financeiro", "fluxoCaixa", u.role)) redirect("/sem-permissao");
  const d = await dreCentrosDaEmpresa(u.empresaId, sp, new Date(), undefined, { semFolha: semFolhaPara(u) });
  return (
    <DreCentrosView periodo={d.periodo} colunas={d.colunas} linhas={d.linhas} receitaBruta={d.receitaBruta}
      resumo={d.resumo} quantidade={d.quantidade} comRateio={d.comRateio} base={d.base} filtros={d.filtros} />
  );
}
