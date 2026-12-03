import { PageHeader } from "@/components/ui/page-header";
import { WhatsappConfigClient } from "@/components/config/whatsapp-config-client";

/** Configurações › Conta › Integrações › WhatsApp (módulo Atendimento pelo WhatsApp) */
export function TelaWhatsapp() {
  return (
    <div className="max-w-3xl mx-auto">
      <PageHeader
        title="WhatsApp"
        description="O número de WhatsApp da empresa, ligado direto à Meta"
        dica="As mensagens que os clientes mandam para este número caem na caixa de Solicitações, canal WhatsApp. Cada empresa conecta o próprio número; os segredos ficam cifrados e nunca aparecem de novo."
        backHref="/configuracoes?aba=conta"
      />
      <div className="bg-white rounded-card border border-surface-border p-4 sm:p-6">
        <WhatsappConfigClient />
      </div>
    </div>
  );
}
