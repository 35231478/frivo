import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { pode } from "@/lib/permissoes";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { aFaturarDoMes } from "@/lib/faturamento/faturar-mes-server";
import { compactarAFaturar, lerCompetencia } from "@/lib/faturamento/faturar-mes";
import { aFaturarAoAbrir } from "@/lib/faturamento/faturar-mes-auto-server";
import { temModulo } from "@/lib/modulos/servidor";
import { FaturarMesTela } from "@/components/financeiro/faturar-mes-view";

export const metadata: Metadata = { title: "Faturar o mês" };

/** Faturar o mês (docs/faturar-o-mes.md): o "A faturar" da competência (?competencia=AAAA-MM; sem ela, a padrão ou, já faturada, a atual) */
export default async function AFaturarPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const session = await exigirModuloNaPagina("financeiro");
  if (!pode(session.user.permissoes, "financeiro", "medicoes", session.user.role)) redirect("/sem-permissao");
  const comp = lerCompetencia(sp.competencia);
  const [dados, fiscal] = await Promise.all([comp ? aFaturarDoMes(session.user.empresaId, comp) : aFaturarAoAbrir(session.user.empresaId), temModulo(session.user.empresaId, "fiscal")]);
  return <FaturarMesTela compacto={compactarAFaturar(dados)} notaJunto={fiscal && pode(session.user.permissoes, "financeiro", "fiscal", session.user.role)} />;
}
