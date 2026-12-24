import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { exigirSessao } from "@/lib/acesso/exigir-sessao";
import { pode } from "@/lib/permissoes";
import { emModoTecnico } from "@/lib/tecnico/modo";
import { temModulo } from "@/lib/modulos/servidor";
import { entraNoAtendimento, papelNoAtendimento } from "@/lib/whatsapp/atendimento";
import { carregarSolicitacoes } from "@/lib/solicitacoes-server";
import { SolicitacoesClient } from "@/components/solicitacoes/solicitacoes-client";

export const metadata: Metadata = { title: "Solicitações" };

type SP = Record<string, string | string[] | undefined>;

/**
 * Operações › Solicitações, como no Field: o que os clientes pedem pelo portal, pelo QR Code e pelo WhatsApp. OS ›
 * Visualizar, com o "Ver só os próprios"; aceitar pede OS › Editar e recusar, OS › Excluir (as rotas conferem de novo).
 */
export default async function SolicitacoesPage({ searchParams }: { searchParams: Promise<SP> }) {
  const [session, sp] = await Promise.all([exigirSessao(), searchParams]);
  const u = session.user;
  // A caixa é do escritório: o app do colaborador não a usa (como em GET /api/solicitacoes)
  if (!pode(u.permissoes, "ordens", "visualizar", u.role) || emModoTecnico(u)) redirect("/sem-permissao");
  const [d, whatsapp] = await Promise.all([
    carregarSolicitacoes(u.empresaId, sp, u),
    entraNoAtendimento(papelNoAtendimento(u)) ? temModulo(u.empresaId, "whatsapp") : false,
  ]);
  return <SolicitacoesClient {...d} veConversas={whatsapp} />;
}
