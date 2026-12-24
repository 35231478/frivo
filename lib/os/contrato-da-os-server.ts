import { prisma } from "@/lib/prisma";
import { temModulo } from "@/lib/modulos/servidor";

/**
 * O contrato que a OS recebe do formulário (criar, editar, aceitar o chamado).
 *  - Loja de Módulos: com Contratos DESLIGADO o campo é ignorado (`if`, nunca erro) — a OS nasce e muda
 *    normalmente, e o vínculo que ela já tinha fica como estava (é histórico);
 *  - multiempresa: o contrato tem de ser da empresa da sessão.
 * `undefined` = não mexer; `null` = sem contrato.
 */
export async function contratoDaOs(
  empresaId: string, contratoId: string | null | undefined,
): Promise<{ contratoId: string | null | undefined } | { erro: string }> {
  if (contratoId === undefined) return { contratoId: undefined };
  if (!(await temModulo(empresaId, "contratos"))) return { contratoId: undefined };
  if (!contratoId) return { contratoId: null };
  const c = await prisma.contrato.findFirst({ where: { id: contratoId, empresaId }, select: { id: true } });
  return c ? { contratoId: c.id } : { erro: "Contrato inválido. Escolha outro." };
}
