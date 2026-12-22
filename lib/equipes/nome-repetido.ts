import { prisma } from "@/lib/prisma";
import { tirarAcento } from "@/lib/busca-sem-acento";

/** Duas equipes com o mesmo nome não se distinguem na agenda nem na OS. `menosId`: a própria equipe, na edição. */
export async function erroEquipeRepetida(empresaId: string, nome: string, menosId?: string): Promise<string | null> {
  const outras = await prisma.equipe.findMany({ where: { empresaId, ...(menosId && { id: { not: menosId } }) }, select: { nome: true, status: true } });
  const igual = outras.find((e) => tirarAcento(e.nome) === tirarAcento(nome));
  return igual ? `Já existe a equipe “${igual.nome}”${igual.status === "INATIVA" ? " (inativa: reative-a)" : ""}.` : null;
}
