import { prisma } from "@/lib/prisma";
import { SELECT_EMPRESA_TIMBRE, type EmpresaDoTimbre } from "@/lib/pdf/timbre";

/** A empresa como o timbre dos documentos precisa dela */
export const empresaDoTimbre = (empresaId: string): Promise<EmpresaDoTimbre | null> =>
  prisma.empresa.findUnique({ where: { id: empresaId }, select: SELECT_EMPRESA_TIMBRE });
