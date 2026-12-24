import { prisma } from "@/lib/prisma";
import { chaveFormularioAtividade, chaveFormularioEquipamento } from "@/lib/os/ficha/formularios-field";

/** Banco sem a tabela do estado (antes da parte 3): não há card marcado Privado */
const semTabela = (e: unknown) => (e as { code?: string } | null)?.code === "P2021";

/**
 * Os formulários da OS que não saem em nada que o cliente vê:
 *  - o card marcado Privado na aba Formulários da OS (parte 6);
 *  - o formulário com "Visibilidade: Interno" em Configurações › Formulários (as chaves das respostas dele nesta OS).
 * Falha de leitura sobe: sem saber o que é privado, o relatório não sai.
 */
export async function chavesPrivadas(osId: string, empresaId: string): Promise<Set<string>> {
  const doInterno = { atividade: { ordemServicoId: osId, empresaId }, formulario: { empresaId, visibilidade: "INTERNO" as const } };
  const [linhas, daAtividade, doEquipamento] = await Promise.all([
    prisma.osFormularioEstado.findMany({ where: { ordemServicoId: osId, empresaId, privado: true }, select: { chave: true } })
      .catch((e) => { if (semTabela(e)) return []; throw e; }),
    prisma.atividadeResposta.findMany({ where: doInterno, distinct: ["atividadeId", "formularioId"], select: { atividadeId: true, formularioId: true } }),
    prisma.respostaFormularioEquipamento.findMany({
      where: { empresaId, ...doInterno }, distinct: ["atividadeId", "equipamentoId", "formularioId"], select: { atividadeId: true, equipamentoId: true, formularioId: true },
    }),
  ]);
  return new Set([
    ...linhas.map((l) => l.chave),
    ...daAtividade.map((r) => chaveFormularioAtividade(r.atividadeId, r.formularioId)),
    ...doEquipamento.map((r) => chaveFormularioEquipamento(r.atividadeId, r.equipamentoId, r.formularioId)),
  ]);
}
