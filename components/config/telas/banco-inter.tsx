import { PageHeader } from "@/components/ui/page-header";
import { InterConfigClient } from "@/components/config/inter-config-client";
import { BoletoEncargosConfig } from "@/components/config/boleto-encargos-config";

export function TelaBancoInter() {
  return (
    <div className="max-w-3xl mx-auto">
      <PageHeader title="Integração bancária" description="Uma integração por conta. Os boletos saem pelo banco da conta escolhida na cobrança." backHref="/configuracoes" />
      {/* Um cartão por conta (o próprio componente desenha os cartões) */}
      <InterConfigClient />
      <div className="bg-white rounded-card border border-surface-border p-6 mt-6">
        <BoletoEncargosConfig />
      </div>
    </div>
  );
}
