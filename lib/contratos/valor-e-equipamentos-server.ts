import { prisma } from "@/lib/prisma";
import { hojeDiaCivil } from "@/lib/fuso";
import { PREFIXO_HISTORICO_VALOR } from "@/lib/contratos/valor-contrato";
import { ACOES_DE_EQUIPAMENTO, DIAS_DO_ADITIVO, oQueMudouSo, type MudouSo } from "@/lib/contratos/valor-e-equipamentos";

/** O aditivo pela metade deste contrato. null = nada a avisar, contrato fora de vigor ou sem plano publicado */
export async function avisoDoAditivo(empresaId: string, contratoId: string, agora = new Date()): Promise<MudouSo | null> {
  // O dobro da janela: a outra metade pode ter mudado até 30 dias antes da que ainda aparece
  const desde = new Date(agora.getTime() - 2 * DIAS_DO_ADITIVO * 86_400_000);
  const c = await prisma.contrato.findFirst({
    where: { id: contratoId, empresaId, status: "ATIVO", pmocs: { some: { ativo: true, status: "PUBLICADO" } } },
    select: {
      historicoStatus: { where: { createdAt: { gte: desde }, motivo: { startsWith: `${PREFIXO_HISTORICO_VALOR}: ` } }, select: { motivo: true, createdAt: true } },
      pmocs: { where: { ativo: true }, select: { criadoEm: true, historico: { where: { criadoEm: { gte: desde }, OR: ACOES_DE_EQUIPAMENTO.map((a) => ({ acao: { startsWith: a } })) }, select: { criadoEm: true } } } },
    },
  });
  if (!c) return null;
  return oQueMudouSo({
    historico: c.historicoStatus.map((h) => ({ motivo: h.motivo, quando: h.createdAt })),
    equipamentos: c.pmocs.flatMap((p) => p.historico.map((h) => h.criadoEm)),
    planos: c.pmocs.map((p) => p.criadoEm),
  }, agora);
}

/** Os equipamentos nos planos em vigor do contrato (e nos que ainda vão começar), para conferir com o termo aditivo */
export async function equipamentosNosPlanos(empresaId: string, contratoId: string): Promise<string[] | null> {
  const planos = await prisma.pmoc.findMany({ where: { empresaId, contratoId, ativo: true, dataExpiracao: { gte: hojeDiaCivil() } }, select: { equipamentos: { select: { equipamentoId: true } } } });
  return planos.length ? [...new Set(planos.flatMap((p) => p.equipamentos.map((e) => e.equipamentoId)))] : null;
}
