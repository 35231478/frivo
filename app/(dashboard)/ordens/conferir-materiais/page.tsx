import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { pode } from "@/lib/permissoes";
import { escopoDaSessao } from "@/lib/tecnico/escopo";
import { configConferencia } from "@/lib/materiais/conferencia-server";
import { ConferirMateriaisClient } from "@/components/materiais/conferir-materiais-client";

export const metadata: Metadata = { title: "Conferir materiais" };
export const dynamic = "force-dynamic";

/**
 * A17: Operacional › Conferir materiais. As OS concluídas com material lançado em campo (ou sem material quando era
 * esperado), com os destaques, para aprovar em lote ou corrigir. Permissão OS › Conferir materiais; corrigir pede
 * também OS › Editar. Desligada em Configurações › Preferências: a página diz que está desligada.
 */
export default async function ConferirMateriaisPage() {
  const session = await auth();
  if (!session?.user) redirect("/sessao-encerrada");
  const u = session.user;
  if (!pode(u.permissoes, "ordens", "conferirMateriais", u.role)) redirect("/sem-permissao");
  const cfg = await configConferencia(u.empresaId);
  const podeCorrigir = pode(u.permissoes, "ordens", "editar", u.role) && !escopoDaSessao(session).restrito;
  const podeConfigurar = pode(u.permissoes, "configuracoes", "gerenciar", u.role);
  return <ConferirMateriaisClient ligada={cfg.ligada} toleranciaPct={cfg.toleranciaPct} podeCorrigir={podeCorrigir} podeConfigurar={podeConfigurar} />;
}
