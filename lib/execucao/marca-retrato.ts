import { createHash } from "node:crypto";
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@prisma/client";

/**
 * 23/12, dois técnicos na mesma OS: a MARCA do que já foi gravado na atividade. O app com a OS aberta pergunta só por
 * ela (GET /api/tecnico/atividades/[id]?marca=1, algumas centenas de bytes) e baixa a OS inteira (perto de 400 KB com 45
 * equipamentos) apenas quando ela muda. null = a atividade não existe ou está fora do escopo de quem pergunta.
 */
export async function marcaDaAtividade(empresaId: string, atividadeId: string, filtro: Prisma.AtividadeOsWhereInput = {}): Promise<string | null> {
  const [a, respostas, fotos, materiais, pausas, formularios, adicionais, daAtividade] = await Promise.all([
    prisma.atividadeOs.findFirst({
      where: { id: atividadeId, empresaId, ...filtro },
      select: {
        status: true, dataAgendada: true, tecnicoId: true, presentesEm: true, ordemServico: { select: { status: true } },
        equipamentos: { orderBy: { equipamentoId: "asc" }, select: { equipamentoId: true, feito: true, observacao: true, situacao: true, necessidade: true, limpezaIniciadaEm: true } },
      },
    }),
    prisma.checklistResposta.aggregate({ where: { atividadeId }, _count: true, _max: { atualizadoEm: true } }),
    prisma.fotoAtendimento.aggregate({ where: { atividadeId }, _count: true, _max: { criadoEm: true } }),
    prisma.atividadeMaterial.aggregate({ where: { atividadeId, removidoEm: null }, _count: true, _max: { atualizadoEm: true } }),
    prisma.atividadePausa.findMany({ where: { atividadeId }, orderBy: { inicio: "asc" }, select: { id: true, fim: true } }),
    prisma.respostaFormularioEquipamento.count({ where: { atividadeId } }),
    prisma.servicoAdicional.count({ where: { atividadeId } }),
    prisma.atividadeResposta.aggregate({ where: { atividadeId }, _count: true, _max: { respondidoEm: true } }),
  ]);
  if (!a) return null;
  return createHash("sha1").update(JSON.stringify([a, respostas, fotos, materiais, pausas, formularios, adicionais, daAtividade])).digest("hex").slice(0, 16);
}
