import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { um, type ParamsUrl } from "@/lib/listagem";
import { pode } from "@/lib/permissoes";
import { comMesPadrao, hrefAba } from "@/lib/relatorios-operacional/abas";

export const metadata: Metadata = { title: "Cumprimento de prazos" };

/**
 * O endereço antigo do CUMPRIMENTO DE PRAZOS, que virou a aba Prazos dos Relatórios do Operacional: abre a aba com o mesmo
 * período (sem período, o mês de hoje, como antes), cliente e contrato. `voltar=relatorios` (a página Relatórios do
 * Financeiro) segue junto: a seta volta para ela.
 *
 * Permissão: a da aba, Relatórios › Visualizar. Sem ela, volta para a lista de OS.
 */
export default async function CumprimentoPage({ searchParams }: { searchParams: Promise<ParamsUrl> }): Promise<null> {
  const sp = await searchParams;
  const u = (await exigirModuloNaPagina("relatorios")).user;
  if (!pode(u.permissoes, "relatorios", "visualizar", u.role)) redirect("/ordens");
  redirect(`${hrefAba("prazos", comMesPadrao(sp, new Date()))}${um(sp.voltar) === "relatorios" ? "&voltar=relatorios" : ""}`);
}
