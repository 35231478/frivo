import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { exigirSessao } from "@/lib/acesso/exigir-sessao";
import { pode } from "@/lib/permissoes";
import { carregarAtividades } from "@/lib/atividades/lista-server";
import { AtividadesListaClient } from "@/components/atividades/atividades-lista-client";

export const metadata: Metadata = { title: "Atividades" };

type SP = Record<string, string | string[] | undefined>;

/**
 * OPERACIONAL › ATIVIDADES, igual ao Field (op01, op02): uma linha por atividade de OS. O Editar abre a OS por cima
 * da lista (app/(dashboard)/atividades/layout.tsx); o X volta para cá como estava.
 *
 * Permissão: a da lista de OS (OS › Visualizar), conferida aqui (o endereço não está no mapa de módulos do
 * middleware); o "Ver só os próprios" de OS vale também.
 */
export default async function AtividadesPage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const session = await exigirSessao();
  const u = session.user;
  if (!u) redirect("/login");
  if (!pode(u.permissoes, "ordens", "visualizar", u.role)) redirect("/sem-permissao");
  const { linhas, total, pagina, porPagina, opcoes } = await carregarAtividades(u.empresaId, sp, new Date(), u);
  return <AtividadesListaClient atividades={linhas} total={total} pagina={pagina} porPagina={porPagina} opcoes={opcoes} />;
}
