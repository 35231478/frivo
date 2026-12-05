import { auth } from "@/lib/auth";
import { getContatoDaEmpresaQr, getQrConfig } from "@/lib/qr-config";
import { PageHeader } from "@/components/ui/page-header";
import { QrConfigClient } from "@/components/config/qr-config-client";

export async function TelaQrCode() {
  const session = await auth();
  const empresaId = session!.user!.empresaId;
  // D5 (05/12): o celular e o site dos Dados da empresa são o padrão do WhatsApp e do site do QR
  const [config, contatoEmpresa] = await Promise.all([getQrConfig(empresaId), getContatoDaEmpresaQr(empresaId)]);

  return (
    <div className="max-w-3xl mx-auto">
      <PageHeader
        title="QR Code"
        description="Página pública aberta pelo QR Code dos equipamentos"
        backHref="/configuracoes"
      />
      <QrConfigClient inicial={config} contatoEmpresa={contatoEmpresa} />
    </div>
  );
}
