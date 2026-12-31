import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { escopoDoLocal, type ContatoComLocais } from "@/lib/portal/escopo-local";

type ContatoDoPortal = ContatoComLocais & { id: string; empresaId: string; clienteId: string };

/** "Aprovar orçamento do local" está ligado neste cliente? (aba Portal da ficha; desligado por padrão) */
export async function localAprovaOrcamento(empresaId: string, clienteId: string): Promise<boolean> {
  const c = await prisma.cliente.findFirst({ where: { id: clienteId, empresaId }, select: { portalLocalAprovaOrcamento: true } });
  return c?.portalLocalAprovaOrcamento === true;
}

/**
 * Os orçamentos ENVIADOS que o portal oferece para o contato aprovar ("Para aprovar ou assinar"), como filtro do Prisma.
 * null = nenhum. Quem não tem papel e o Administrador: como sempre foi (todos, se vê valores; senão, os enviados a
 * ele). O Usuário de local: os dos locais dele, só com "Aprovar orçamento do local" ligado.
 */
export async function orcamentosQueOContatoAprova(u: ContatoDoPortal, verValores: boolean): Promise<Prisma.OrcamentoWhereInput | null> {
  const base: Prisma.OrcamentoWhereInput = { empresaId: u.empresaId, clienteId: u.clienteId, status: "ENVIADO" };
  if (u.papel !== "LOCAL") return { ...base, ...(verValores ? {} : { contatoClienteId: u.id }) };
  if (!(await localAprovaOrcamento(u.empresaId, u.clienteId))) return null;
  return { ...base, ...escopoDoLocal(u) };
}

/** PC2-14: o que a aba Orçamentos do portal mostra (o histórico): enviados, aprovados e recusados */
export const STATUS_DO_HISTORICO = ["ENVIADO", "APROVADO", "CONVERTIDA", "REPROVADO"] as const;

/**
 * Os orçamentos da aba Orçamentos (o histórico), como filtro do Prisma. null = a aba não é do contato. A mesma regra
 * de quem aprova (orcamentosQueOContatoAprova), com os aprovados e os recusados além dos enviados: o Usuário de local
 * só vê com "Aprovar orçamento do local" ligado, e só os dos locais dele.
 */
export async function orcamentosDoHistorico(u: ContatoDoPortal, verValores: boolean): Promise<Prisma.OrcamentoWhereInput | null> {
  const w = await orcamentosQueOContatoAprova(u, verValores);
  return w ? { ...w, status: { in: [...STATUS_DO_HISTORICO] } } : null;
}

/**
 * Quem aprovou pelo portal: o contato logado no portal na hora da aprovação, se ele é do mesmo cliente (e da mesma
 * empresa) do orçamento e o acesso dele ainda vale (ativo, com senha). Senão, null: a aprovação pelo link continua
 * valendo, só fica sem o acesso anotado. Nunca impede a aprovação.
 */
export async function contatoQueAprovou(
  sessao: { id?: string; empresaId?: string; clienteId?: string } | null | undefined,
  orcamento: { empresaId: string; clienteId: string },
): Promise<string | null> {
  if (!sessao?.id || sessao.empresaId !== orcamento.empresaId || sessao.clienteId !== orcamento.clienteId) return null;
  const c = await prisma.contatoCliente.findFirst({
    where: { id: sessao.id, empresaId: orcamento.empresaId, clienteId: orcamento.clienteId, ativo: true, senha: { not: null } },
    select: { id: true },
  });
  return c?.id ?? null;
}
