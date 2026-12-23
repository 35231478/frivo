/**
 * Quem entra numa empresa inativa: só o ADMINISTRADOR dela, e só com um encerramento em andamento dentro do prazo
 * (lib/encerramento). Login, sessão e "Esqueci minha senha" usam esta mesma regra. Sem encerramento (a empresa que o dono
 * do Frivo inativou), ninguém entra, como sempre foi.
 */
import { prisma } from "@/lib/prisma";
import { hojeDiaCivil } from "@/lib/fuso";
import { EM_ANDAMENTO } from "@/lib/encerramento/regras";

export const ondeVigente = (agora: Date = new Date()) => ({ situacao: EM_ANDAMENTO, reativarAte: { gte: hojeDiaCivil(agora) } });

/** A empresa inativa abre para esta pessoa (em somente leitura)? Só consulta o banco quando pode ser sim. */
export async function entraNoEncerramento(u: { role: string; empresaId: string; empresaAtiva: boolean }, agora: Date = new Date()): Promise<boolean> {
  if (u.empresaAtiva || u.role !== "ADMIN") return false;
  return !!(await prisma.empresaEncerramento.findFirst({ where: { empresaId: u.empresaId, ...ondeVigente(agora) }, select: { id: true } }));
}
