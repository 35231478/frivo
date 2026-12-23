import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { pode } from "@/lib/permissoes";
import { listarAplicados, listarReajustes, resumoDosReajustesLigados } from "@/lib/contratos/reajuste-server";
import { ReajustesView } from "@/components/contratos/reajustes-view";

export const metadata: Metadata = { title: "Reajustes a aplicar" };

/**
 * "Reajustes a aplicar" (PR4, D8): quem vê e decide é quem edita contrato ("Contratos › Editar").
 * Empresa sempre da sessão.
 */
export default async function ReajustesPage() {
  const session = await exigirModuloNaPagina("contratos"); // Loja de Módulos: desligado, redireciona e explica
  if (!pode(session.user.permissoes, "contratos", "editar", session.user.role)) redirect("/sem-permissao");
  const [linhas, aplicados] = await Promise.all([listarReajustes(session.user.empresaId), listarAplicados(session.user.empresaId)]);
  // Lista vazia: diz o próximo aniversário (em vez de mandar ligar o reajuste que já está ligado)
  const ligados = linhas.length ? null : await resumoDosReajustesLigados(session.user.empresaId);
  return <ReajustesView linhas={linhas} ligados={ligados} aplicados={aplicados} />;
}
