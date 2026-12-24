import { prisma } from "@/lib/prisma";
import type { RegistroDaAtividade } from "@/lib/os/registro-atividade";

/** O registro da atividade no banco (null = não é desta OS ou desta empresa) */
export async function registroDaAtividade(empresaId: string, osId: string, atividadeId: string): Promise<{ titulo: string; status: string; registro: RegistroDaAtividade } | null> {
  const a = await prisma.atividadeOs.findFirst({
    where: { id: atividadeId, ordemServicoId: osId, empresaId },
    select: {
      titulo: true, status: true,
      _count: {
        select: {
          respostas: true, respostasEquipamento: true, checklistRespostas: true, fotosAtendimento: true, anexosOs: true, servicosAdicionais: true, despesasCampo: true,
          relatorios: true, relatorioEnvios: true,
          equipamentos: { where: { feito: true } },
          materiaisCampo: { where: { removidoEm: null } },
        },
      },
    },
  });
  if (!a) return null;
  const c = a._count;
  return {
    titulo: a.titulo, status: a.status,
    registro: {
      concluida: a.status === "CONCLUIDA", equipamentosAtendidos: c.equipamentos,
      respostas: c.respostas + c.respostasEquipamento + c.checklistRespostas,
      fotos: c.fotosAtendimento + c.anexosOs, materiais: c.materiaisCampo, servicosAdicionais: c.servicosAdicionais, despesas: c.despesasCampo,
      relatorios: c.relatorios || (c.relatorioEnvios ? 1 : 0),
    },
  };
}
