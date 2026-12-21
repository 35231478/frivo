/**
 * Reforma tributária (IBS/CBS): a consulta do aviso fino do topo do sistema. Empresa SEMPRE a da sessão
 * (quem chama passa); uma leitura de uma linha por navegação, só para quem cuida dos dados fiscais.
 */
import { prisma } from "@/lib/prisma";
import { mostraAvisoIbsCbs } from "@/lib/nfse/ibscbs";

export async function avisoIbsCbsDaEmpresa(empresaId: string): Promise<boolean> {
  const f = await prisma.empresaFiscal.findUnique({
    where: { empresaId },
    select: { emitenteCnpj: true, regimeTributario: true, ibscbsRegimeRegular: true, codigoAtividadeSn: true },
  });
  return mostraAvisoIbsCbs(f);
}
