import { PageHeader } from "@/components/ui/page-header";
import { WhatsappConfigClient } from "@/components/config/whatsapp-config-client";
import { WhatsappPreferencias } from "@/components/config/whatsapp-preferencias";
import { WhatsappModelos } from "@/components/config/whatsapp-modelos";

/** Configurações › Conta › Integrações › WhatsApp (módulo Atendimento pelo WhatsApp) */
export function TelaWhatsapp() {
  return (
    <div className="max-w-3xl mx-auto">
      <PageHeader
        title="WhatsApp"
        description="O número de WhatsApp da empresa, ligado direto à Meta"
        dica="As mensagens que os clientes mandam para este número caem na caixa de Solicitações, canal WhatsApp. Cada empresa conecta o próprio número; os segredos ficam cifrados e nunca aparecem de novo."
        backHref="/configuracoes?aba=clientes"
      />
      <div className="bg-white rounded-card border border-surface-border p-4 sm:p-6">
        <WhatsappConfigClient />
      </div>
      {/* PR 5: os alarmes e a resposta automática (só aparecem com o número conectado) */}
      <div className="mt-4 bg-white rounded-card border border-surface-border p-4 sm:p-6 empty:hidden">
        <WhatsappPreferencias />
      </div>
      {/* PR 5: os modelos de mensagem (só cadastro; os modelos reais entram na Fase 2) */}
      <div className="mt-4 bg-white rounded-card border border-surface-border p-4 sm:p-6 empty:hidden">
        <WhatsappModelos />
      </div>
    </div>
  );
}
