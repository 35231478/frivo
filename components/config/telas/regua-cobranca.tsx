import { PageHeader } from "@/components/ui/page-header";
import { ReguaCobrancaConfig } from "@/components/config/regua-cobranca-config";
import { MSG_REGUA } from "@/lib/financeiro/regua-cobranca";

/** Configurações › Comercial e financeiro › Régua de cobrança (Cobrança C2): os lembretes automáticos por e-mail */
export function TelaReguaCobranca() {
  return (
    <div className="max-w-3xl mx-auto">
      <PageHeader title={MSG_REGUA.titulo} description={MSG_REGUA.descricao} dica={MSG_REGUA.dica} backHref="/configuracoes" />
      <ReguaCobrancaConfig />
    </div>
  );
}
