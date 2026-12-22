import { PageHeader } from "@/components/ui/page-header";
import { IntegracoesBancarias } from "@/components/config/integracoes-bancarias";
import Link from "next/link";
import { hrefSecaoConfig } from "@/lib/navegacao/configuracoes";
import { MSG_COBRANCAS } from "@/lib/financeiro/cobranca-encargos";

/** Configurações › Integrações bancárias: um cartão por banco. A multa e os juros do boleto mudaram para Configurar cobranças */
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
      <p className="mt-6 text-sm text-ink-muted" data-encargos-em-cobrancas>
        {MSG_COBRANCAS.bancoInter}{" "}
        <Link href={hrefSecaoConfig("cobrancas")} className="font-semibold text-acento hover:underline">Abrir Configurar cobranças</Link>
      </p>
    </div>
  );
}
