import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { ehFiltro, entraNoAtendimento, papelNoAtendimento } from "@/lib/whatsapp/atendimento";
import { AtendimentoTela } from "@/components/atendimento/atendimento-tela";
import { Dica } from "@/components/ui/dica";

export const metadata: Metadata = { title: "Atendimento" };

const AJUDA = "As conversas do WhatsApp da empresa. Cada uma tem um dono por vez: só ele responde. "
  + "Quem responde uma conversa sem dono vira o dono dela. Atualiza sozinha enquanto a tela está aberta.";

/**
 * ATENDIMENTO WHATSAPP — a tela de quem atende o WhatsApp da empresa (3 colunas). O portão do módulo é o middleware
 * (a rota é do módulo "whatsapp"); aqui só entra quem atende ou vê todas. A conversa aberta vem no endereço (?c=), e o
 * filtro também pode vir (?filtro=alarmes: o toque nas Pendências e no sino).
 */
export default async function AtendimentoPage({ searchParams }: { searchParams: Promise<{ c?: string; filtro?: string }> }) {
  const session = await auth();
  const u = session!.user!;
  if (!entraNoAtendimento(papelNoAtendimento({ id: u.id!, permissoes: u.permissoes, role: u.role }))) redirect("/sem-permissao");
  const { c, filtro } = await searchParams;
  return (
    <div className="space-y-3">
      <h1 className="page-title flex items-center gap-1.5">Atendimento <Dica texto={AJUDA} rotulo="Atendimento" lado="direita" /></h1>
      <AtendimentoTela conversaInicial={c && /^[\w-]{1,40}$/.test(c) ? c : null} filtroInicial={ehFiltro(filtro) ? filtro : "abertas"} />
    </div>
  );
}
