/**
 * PARAR DE RECEBER, no banco: uma linha por empresa, e-mail e assunto. A linha existe = parou; voltar a receber apaga a
 * linha. Sem a tabela (SQL ainda não aplicado), ninguém parou e o e-mail sai como antes, sem o link.
 */
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { chaveEmail, ehGrupo, type GrupoOpcional } from "@/lib/mensagens/parar";

const semTabela = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && (e.code === "P2021" || e.code === "P2022");

/** Quem parou deste assunto, entre os e-mails dados. null = não dá para saber (sem a tabela): o e-mail sai sem o link */
export async function quemParou(empresaId: string, grupo: GrupoOpcional, emails: string[]): Promise<Set<string> | null> {
  try {
    const linhas = await prisma.avisoParado.findMany({ where: { empresaId, grupo, email: { in: emails.map(chaveEmail) } }, select: { email: true } });
    return new Set(linhas.map((l) => l.email));
  } catch (e) {
    if (!semTabela(e)) console.error("[parar de receber] leitura", (e as Error)?.message);
    return null;
  }
}

/** Todos os e-mails da empresa que pararam de receber o assunto (sem a tabela: ninguém) */
export async function todosQuePararam(empresaId: string, grupo: GrupoOpcional): Promise<Set<string>> {
  try {
    return new Set((await prisma.avisoParado.findMany({ where: { empresaId, grupo }, select: { email: true } })).map((l) => l.email));
  } catch (e) { if (semTabela(e)) return new Set(); throw e; }
}

/** Os assuntos que cada e-mail parou de receber */
export async function assuntosParados(empresaId: string, emails: string[]): Promise<{ email: string; grupo: GrupoOpcional }[]> {
  const chaves = [...new Set(emails.map(chaveEmail).filter(Boolean))];
  if (!chaves.length) return [];
  try {
    const linhas = await prisma.avisoParado.findMany({ where: { empresaId, email: { in: chaves } }, select: { email: true, grupo: true }, orderBy: [{ email: "asc" }, { grupo: "asc" }] });
    return linhas.flatMap((l) => (ehGrupo(l.grupo) ? [{ email: l.email, grupo: l.grupo }] : []));
  } catch (e) { if (semTabela(e)) return []; throw e; }
}

/** Liga ou desliga um assunto para um e-mail. Repetir não muda nada. false = o SQL ainda não foi aplicado */
export async function definirAviso(p: { empresaId: string; email: string; grupo: GrupoOpcional; receber: boolean }): Promise<boolean> {
  const chave = { empresaId: p.empresaId, email: chaveEmail(p.email), grupo: p.grupo };
  try {
    if (p.receber) await prisma.avisoParado.deleteMany({ where: chave });
    else await prisma.avisoParado.createMany({ data: [chave], skipDuplicates: true });
    return true;
  } catch (e) { if (semTabela(e)) return false; throw e; }
}
