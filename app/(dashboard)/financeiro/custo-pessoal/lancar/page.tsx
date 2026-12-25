import { redirect } from "next/navigation";
import { competenciaValida } from "@/lib/folha/calculo";
import { hrefFolhaDoMes } from "@/lib/folha/mes";

/** O endereço antigo: a folha é gerada na Folha do mês, no mesmo mês */
export default async function LancarFolhaPage({ searchParams }: { searchParams: Promise<{ competencia?: string }> }) {
  const { competencia } = await searchParams;
  redirect(hrefFolhaDoMes(competencia && competenciaValida(competencia) ? competencia : undefined));
}
