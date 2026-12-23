import { prisma } from "@/lib/prisma";

/** O aviso da tela e a recusa do servidor, o mesmo texto */
export const MSG_CNPJ_TRAVADO = "O CNPJ não pode ser alterado: já há nota fiscal autorizada com ele. Para outro CNPJ, cadastre outra empresa.";

/**
 * Como no Conta Azul: depois da primeira nota autorizada em produção (de serviço ou de produto), o CNPJ da empresa não
 * muda. A nota cancelada também conta: ela existe na prefeitura ou na SEFAZ com o CNPJ antigo.
 */
export async function cnpjTravado(empresaId: string): Promise<boolean> {
  const where = { empresaId, ambiente: "PRODUCAO", status: { in: ["CONCLUIDO", "CANCELADO"] } };
  const [servico, produto] = await Promise.all([
    prisma.notaFiscal.findFirst({ where, select: { id: true } }), prisma.notaFiscalProduto.findFirst({ where, select: { id: true } }),
  ]);
  return !!(servico ?? produto);
}
