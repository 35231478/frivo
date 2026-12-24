/**
 * O aviso de conflito de horário (Nova OS, Agenda, Linha do tempo) fala das visitas de quem executa, e nem toda pessoa vê
 * todas: "Ver só os próprios" e o modo técnico valem aqui como na Agenda. O choque continua avisado, para ninguém marcar
 * duas visitas na mesma hora; o que está fora do alcance da pessoa aparece sem o número da OS e sem a hora.
 */
import type { Prisma } from "@prisma/client";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { daOs, filtroOrdensQueVe } from "@/lib/escopo/proprios";
import { escopoDaSessao, filtroEscopo } from "@/lib/tecnico/escopo";
import { textoDoConflito, type VisitaMarcada } from "@/lib/linha-do-tempo/regras";

export const TEXTO_FORA_DO_ALCANCE = "outro atendimento no horário";

/** O texto de cada conflito para a pessoa da sessão, na mesma ordem */
export async function textosDosConflitos(empresaId: string, conflitos: VisitaMarcada[]): Promise<string[]> {
  if (!conflitos.length) return [];
  const session = await auth();
  if (!session?.user) return conflitos.map(() => TEXTO_FORA_DO_ALCANCE);
  const limites: Prisma.AtividadeOsWhereInput[] = [daOs(filtroOrdensQueVe(session.user)), filtroEscopo(escopoDaSessao(session))];
  if (limites.every((l) => !Object.keys(l).length)) return conflitos.map(textoDoConflito);
  const ve = new Set((await prisma.atividadeOs.findMany({
    where: { empresaId, id: { in: conflitos.map((c) => c.id) }, AND: limites }, select: { id: true },
  })).map((a) => a.id));
  return conflitos.map((c) => (ve.has(c.id) ? textoDoConflito(c) : TEXTO_FORA_DO_ALCANCE));
}

/** Para a frase da recusa: o que não dá para identificar aparece uma vez só */
export const semRepetir = (textos: string[]) => [...new Set(textos)];
