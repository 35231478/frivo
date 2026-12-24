import { prisma } from "@/lib/prisma";
import { MSG_EXCLUIR_IMPORTADA, MSG_EXCLUIR_NOTA, ORIGEM_IMPORTADA, STATUS_NOTA_EXCLUIVEL } from "@/lib/nfse/central";
import { registrarTrilha } from "@/lib/auditoria/trilha-server";

/**
 * "Excluir nota com falha" da central de notas (lacuna do Conta Azul: o CA exclui a nota que falhou). Só a nota
 * REJEITADA ou INTERROMPIDA: ela não foi autorizada, então não existe na prefeitura e não tem número a guardar. Os
 * serviços dela já ficam livres para uma nota nova desde a rejeição (a emissão ignora as notas com falha), então a
 * exclusão não muda a medição nem a conta a receber: só tira a linha da lista e do card "Com falha".
 *
 * Multiempresa: a nota é procurada pela empresa de quem chama (de outra empresa = não encontrada). A exclusão confere o
 * status de novo no próprio DELETE, para a consulta ou o webhook que autorizasse a nota no mesmo instante não perder a
 * nota autorizada. A OS da nota (se houver) ganha a linha no histórico, com o motivo da falha, para não sumir o rastro.
 */
export type ResultadoExcluirNota = { ok: true } | { ok: false; status: 404 | 409; erro: string };

export async function excluirNotaComFalha(empresaId: string, notaId: string, usuarioId: string | null): Promise<ResultadoExcluirNota> {
  const nota = await prisma.notaFiscal.findFirst({
    where: { id: notaId, empresaId },
    select: {
      id: true, status: true, origem: true, medicaoId: true, numero: true, motivo: true, tomadorNome: true, ordemServicoId: true,
      itens: { select: { medicaoItem: { select: { ordemServicoId: true } } } },
    },
  });
  if (!nota) return { ok: false, status: 404, erro: "Nota não encontrada. Atualize a página." };
  if (nota.origem === ORIGEM_IMPORTADA && nota.status === "CONCLUIDO") {
    const saiu = nota.medicaoId ? 0 : await prisma.$transaction(async (tx) => {
      const { count } = await tx.notaFiscal.deleteMany({ where: { id: nota.id, empresaId, origem: ORIGEM_IMPORTADA, status: "CONCLUIDO", medicaoId: null } });
      if (count) await registrarTrilha({ empresaId, usuarioId, grupo: "NOTA", acao: `Excluiu a NFS-e ${nota.numero ?? ""} importada de`, nome: nota.tomadorNome, mudancas: [] }, tx);
      return count;
    });
    return saiu ? { ok: true } : { ok: false, status: 409, erro: MSG_EXCLUIR_IMPORTADA.comFatura };
  }
  const excluiveis: readonly string[] = STATUS_NOTA_EXCLUIVEL;
  if (!excluiveis.includes(nota.status)) return { ok: false, status: 409, erro: MSG_EXCLUIR_NOTA.soComFalha };

  const osIds = [...new Set([nota.ordemServicoId, ...nota.itens.map((i) => i.medicaoItem?.ordemServicoId)].filter(Boolean))] as string[];
  const apagou = await prisma.$transaction(async (tx) => {
    const { count } = await tx.notaFiscal.deleteMany({ where: { id: nota.id, empresaId, status: { in: [...STATUS_NOTA_EXCLUIVEL] } } });
    if (count && usuarioId && osIds.length) {
      const detalhes = `${nota.tomadorNome}${nota.motivo ? `. Motivo da falha: ${nota.motivo}` : ""}`.slice(0, 1000);
      await tx.osHistorico.createMany({ data: osIds.map((ordemServicoId) => ({ ordemServicoId, usuarioId, acao: MSG_EXCLUIR_NOTA.historico, detalhes })) });
    }
    if (count) await registrarTrilha({
      empresaId, usuarioId, grupo: "NOTA", acao: "Excluiu a NFS-e com falha de", nome: nota.tomadorNome,
      mudancas: nota.motivo ? [`Motivo da falha: ${nota.motivo}`] : [],
    }, tx);
    return count;
  });
  if (!apagou) return { ok: false, status: 409, erro: MSG_EXCLUIR_NOTA.soComFalha };
  return { ok: true };
}
