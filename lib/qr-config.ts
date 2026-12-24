import { prisma } from "@/lib/prisma";
import { contatoDaEmpresaQr, mesclarQrConfig, type ContatoQr, type QrConfig } from "@/lib/qr-config-padrao";

export * from "@/lib/qr-config-padrao";

/** Busca o celular e o site dos Dados da empresa (padrão do WhatsApp e do site do QR) */
export async function getContatoDaEmpresaQr(empresaId: string): Promise<ContatoQr> {
  const empresa = await prisma.empresa.findUnique({ where: { id: empresaId }, select: { celular: true, site: true } });
  return contatoDaEmpresaQr(empresa);
}

/** Busca a configuração de QR de uma empresa, já mesclada com os padrões. */
export async function getQrConfig(empresaId: string): Promise<QrConfig> {
  const config = await prisma.configuracao.findUnique({
    where: { empresaId },
    select: { qrConfig: true },
  });
  return mesclarQrConfig(config?.qrConfig);
}
