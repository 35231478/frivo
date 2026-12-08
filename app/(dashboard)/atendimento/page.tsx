import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { ehFiltro, entraNoAtendimento, papelNoAtendimento } from "@/lib/whatsapp/atendimento";
import { AtendimentoTela } from "@/components/atendimento/atendimento-tela";
import { Dica } from "@/components/ui/dica";
import { AtendimentoDesligado } from "@/components/atendimento/atendimento-desligado";
import { temModulo } from "@/lib/modulos/servidor";
import { rotuloModulo } from "@/lib/modulos/catalogo";
import { hrefSecaoConfig, itemConfig, podeVerItemConfig } from "@/lib/navegacao/configuracoes";

export const metadata: Metadata = { title: "Atendimento" };

/** O id do módulo no catálogo (lib/modulos/catalogo.ts): o mesmo que a API confere */
const MODULO_ATENDIMENTO = "whatsapp";

const AJUDA = "As conversas do WhatsApp da empresa. Cada uma tem um dono por vez: só ele responde. "
  + "Quem responde uma conversa sem dono vira o dono dela. Atualiza sozinha enquanto a tela está aberta.";

/**
 * ATENDIMENTO WHATSAPP — a tela de quem atende o WhatsApp da empresa (3 colunas). O middleware confere o perfil; o
 * módulo da empresa ("whatsapp") é conferido aqui (QA-08); aqui só entra quem atende ou vê todas. A conversa aberta vem no endereço (?c=), e o
 * filtro também pode vir (?filtro=alarmes: o toque nas Pendências e no sino).
 */
export default async function AtendimentoPage({ searchParams }: { searchParams: Promise<{ c?: string; filtro?: string }> }) {
  const session = await auth();
  const u = session!.user!;
  if (!entraNoAtendimento(papelNoAtendimento({ id: u.id!, permissoes: u.permissoes, role: u.role }))) redirect("/sem-permissao");
  // QA-08: o middleware não lê os módulos da empresa (só o perfil), e a API do Atendimento barra o módulo desligado.
  // Sem esta conferência, a tela abria inteira e cada filtro dava 403. Desligado: o aviso, e o caminho até Módulos.
  if (!(await temModulo(u.empresaId as string, MODULO_ATENDIMENTO))) {
    const modulos = itemConfig("modulos");
    const hrefModulos = modulos && podeVerItemConfig(modulos, u.permissoes, u.role) ? hrefSecaoConfig("modulos") : null;
    return (
      <div className="space-y-3">
        <h1 className="page-title">Atendimento</h1>
        <AtendimentoDesligado nomeModulo={rotuloModulo(MODULO_ATENDIMENTO)} hrefModulos={hrefModulos} />
      </div>
    );
  }
  const { c, filtro } = await searchParams;
  return (
    <div className="space-y-3">
      <h1 className="page-title flex items-center gap-1.5">Atendimento <Dica texto={AJUDA} rotulo="Atendimento" lado="direita" /></h1>
      <AtendimentoTela conversaInicial={c && /^[\w-]{1,40}$/.test(c) ? c : null} filtroInicial={ehFiltro(filtro) ? filtro : "abertas"} />
    </div>
  );
}
