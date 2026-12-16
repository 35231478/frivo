import { PageHeader } from "@/components/ui/page-header";
import { IntegracoesBancarias } from "@/components/config/integracoes-bancarias";
import { BoletoEncargosConfig } from "@/components/config/boleto-encargos-config";

/** Configurações › Integrações bancárias: um cartão por banco e a multa e os juros do boleto da empresa */
export function TelaBancoInter() {
  return (
    <div className="max-w-4xl mx-auto">
      <PageHeader
        title="Integrações bancárias"
        description="Bancos que emitem boleto e dão baixa sozinhos"
        dica="Cada banco ligado emite o boleto com Pix, avisa o pagamento e dá a baixa na conta a receber e no caixa. Configurar o banco é de quem gerencia as Configurações; emitir boleto é do Financeiro."
        backHref="/configuracoes"
      />
      <IntegracoesBancarias />
      <div className="bg-white rounded-card border border-surface-border p-5 mt-6">
        <BoletoEncargosConfig />
      </div>
    </div>
  );
}
