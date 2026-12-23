import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { pode } from "@/lib/permissoes";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { partesBR } from "@/lib/fuso";
import { competenciaAnterior, competenciaDe, competenciaValida } from "@/lib/folha/calculo";
import { competenciasFechadas } from "@/lib/folha/server";
import { previaDaFolha } from "@/lib/folha/financeiro-server";
import { LancarFolhaView } from "@/components/folha/lancar-folha-view";

export const metadata: Metadata = { title: "Lançar a folha no financeiro" };

/** ?competencia=AAAA-MM; sem ela, o último mês com a folha fechada (nenhum: o mês anterior) */
export default async function LancarFolhaPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const session = await exigirModuloNaPagina("folha");
  const u = session.user;
  if (!pode(u.permissoes, "financeiro", "folha", u.role)) redirect("/sem-permissao");
  const { ano, mes } = partesBR();
  const atual = competenciaDe(ano, mes);
  const pedida = (await searchParams).competencia ?? "";
  const competencia = competenciaValida(pedida) && pedida <= atual ? pedida : (await competenciasFechadas(u.empresaId))[0] ?? competenciaAnterior(atual);
  return <LancarFolhaView dados={await previaDaFolha(u.empresaId, competencia)} atual={atual} />;
}
