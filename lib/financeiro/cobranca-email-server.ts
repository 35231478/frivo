import { prisma } from "@/lib/prisma";

/**
 * O e-mail da empresa está pronto para enviar? (ligado, com a chave e o remetente). A tela usa para mostrar o "Enviar"
 * da cobrança por e-mail (prova de 22/12). Só lê a configuração, sem abrir a chave: a rota do envio confere de novo
 * com o lib/email (emailConfigAtiva) antes de mandar.
 */
export async function emailDaEmpresaPronto(empresaId: string): Promise<boolean> {
  const c = await prisma.emailConfig.findUnique({ where: { empresaId }, select: { ativo: true, apiKey: true, remetente: true } });
  return !!(c?.ativo && c.apiKey && c.remetente);
}
