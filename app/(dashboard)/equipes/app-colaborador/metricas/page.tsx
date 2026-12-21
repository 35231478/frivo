import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { exigirSessao } from "@/lib/acesso/exigir-sessao";
import { pode } from "@/lib/permissoes";
import { temModulo } from "@/lib/modulos/servidor";
import { periodoDias } from "@/lib/metricas-app/painel";
import { carregarPainelMetricas } from "@/lib/metricas-app/painel-server";
import { medindoUso } from "@/lib/metricas-app/uso-server";
import { MetricasApp } from "@/components/equipes/metricas-app";

export const metadata: Metadata = { title: "Métricas do app" };

/**
 * ITEM 9 (2ª rodada): o painel interno de métricas do app do técnico. Quem vê: quem configura o App do colaborador
 * (Configurações › Gerenciar), como a tela de onde ele abre. Com o App do colaborador desligado (Módulos) ou "Medir o uso
 * do app" desligado, a tela não existe: volta para o App do colaborador. Tudo pelo empresaId.
 */
export default async function MetricasAppPage({ searchParams }: { searchParams: Promise<{ dias?: string }> }) {
  const session = await exigirSessao();
  const u = session.user;
  if (!pode(u.permissoes, "configuracoes", "gerenciar", u.role)) redirect("/sem-permissao");
  const [appLigado, medindo] = await Promise.all([temModulo(u.empresaId, "app-tecnico"), medindoUso(u.empresaId)]);
  if (!appLigado || !medindo) redirect("/equipes/app-colaborador");
  const dias = periodoDias((await searchParams).dias);
  return <MetricasApp painel={await carregarPainelMetricas(u.empresaId, dias)} />;
}
