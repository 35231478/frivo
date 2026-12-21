import { getPortalSession } from "@/lib/auth-portal";

/**
 * SEG-11: o "Ver valores" do contato do portal. Os documentos que o portal lista são links públicos (o mesmo token
 * abre o relatório em mais de um endereço), então a página do link confere quem abre: o contato do portal, do mesmo
 * cliente, SEM "Ver valores" vê o documento sem o valor. Quem abre sem estar logado no portal recebeu o link da
 * empresa e vê como sempre.
 */
export async function portalSemValores(empresaId: string, clienteId: string | null | undefined): Promise<boolean> {
  const sessao = await getPortalSession().catch(() => null);
  const u = sessao?.user;
  if (!u || u.empresaId !== empresaId || !clienteId || u.clienteId !== clienteId) return false;
  return !u.permissoes?.verValores;
}
