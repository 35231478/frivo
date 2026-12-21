import { PageHeader } from "@/components/ui/page-header";
import { CobrancasConfig } from "@/components/config/cobrancas-config";
import { MSG_COBRANCAS } from "@/lib/financeiro/cobranca-encargos";

/** Configurações › Comercial e financeiro › Configurar cobranças: a multa e os juros padrão do boleto e do Pix */
export function TelaCobrancas() {
  return (
    <div className="max-w-3xl mx-auto">
      <PageHeader title={MSG_COBRANCAS.titulo} description={MSG_COBRANCAS.descricao} dica={MSG_COBRANCAS.dica} backHref="/configuracoes" />
      <CobrancasConfig />
    </div>
  );
}
