import { pode, type Permissoes } from "@/lib/permissoes";
import { prisma } from "@/lib/prisma";

type Usuario = { id: string; empresaId: string; role?: string | null; permissoes?: Permissoes | null; tecnicoId?: string | null };

/**
 * Os colaboradores cujas despesas esta pessoa NÃO aprova: ela mesma, quando aprova só por "Equipes › Aprovar despesas de
 * campo" (decisão de 24/12). Quem lança contas a pagar (Fluxo de caixa) e o administrador aprovam todas: lista vazia.
 * Vale o colaborador da sessão e todo cadastro com o e-mail do usuário, também o inativo.
 */
export async function colaboradoresQueNaoAprova(u: Usuario): Promise<string[]> {
  if (pode(u.permissoes, "financeiro", "fluxoCaixa", u.role ?? undefined)) return [];
  const usuario = await prisma.usuario.findFirst({ where: { id: u.id, empresaId: u.empresaId }, select: { email: true } });
  const email = (usuario?.email ?? "").trim();
  const ou = [...(u.tecnicoId ? [{ id: u.tecnicoId }] : []), ...(email ? [{ email: { equals: email, mode: "insensitive" as const } }] : [])];
  if (!ou.length) return [];
  return (await prisma.tecnico.findMany({ where: { empresaId: u.empresaId, OR: ou }, select: { id: true } })).map((t) => t.id);
}
