import { PowerOff } from "lucide-react";
import { PortalVazio } from "@/components/portal/portal-ui";

/**
 * Loja de Módulos: o portal (ou só uma seção dele) está desligado pela empresa. Mensagem clara, no lugar da tela —
 * nada foi apagado, e religando tudo volta como estava.
 */
export function PortalDesligado({ secao = false }: { secao?: boolean }) {
  return (
    <div className="bg-white rounded-card border border-surface-border shadow-card" data-portal-desligado={secao ? "secao" : "portal"}>
      {secao ? (
        <PortalVazio icone={PowerOff} titulo="Esta seção não está disponível." texto="A empresa não está usando esta parte do portal no momento. Se precisar de algo daqui, fale com ela pelos canais de sempre." />
      ) : (
        <PortalVazio icone={PowerOff} titulo="O portal do cliente não está disponível no momento." texto="A empresa desligou o portal. Para chamados, visitas e documentos, fale com ela pelos canais de sempre — nada do seu histórico foi apagado." />
      )}
    </div>
  );
}
