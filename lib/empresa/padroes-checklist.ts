/**
 * O checklist com que a empresa NOVA nasce: os tipos de equipamento de fábrica (split, piso-teto, cassete, VRF, chiller,
 * self, fancoil, câmara fria e condensadora), cada um com o checklist geral da preventiva: a mesma lista do botão "Usar
 * checklist sugerido". São registros da empresa, sem ligação com o código: editar, excluir o item ou excluir o tipo é
 * com ela. Só em criarEmpresa: empresa que já existe não recebe nada.
 *
 * O checklist geral vale para todo tipo de OS sem modelo próprio. Como a lista é de preventiva, os tipos de OS que não
 * são de manutenção programada nascem sem ele (a mesma sugestão pelo nome do cadastro): instalação, corretiva e visita
 * seguem abrindo sem checklist, como hoje, até a empresa escolher um.
 */
import { randomUUID } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { grandezaDoItem } from "@/lib/checklist/faixas";
import { ITEM_FLUIDO, ITEM_GAS_ANTIGO, TIPOS_DE_FABRICA } from "@/lib/checklist/padrao";
import { sugestaoPorNome } from "@/lib/os/perfil-tipo-os";

export async function criarChecklistsPadrao(tx: Prisma.TransactionClient, empresaId: string) {
  const tipos = TIPOS_DE_FABRICA.map((t) => ({ ...t, id: randomUUID() as string }));
  await tx.tipoEquipamentoCustom.createMany({ data: tipos.map((t) => ({ id: t.id, empresaId, nome: t.nome, chaveEnum: t.chave })) });
  await tx.checklistTipoItem.createMany({
    data: tipos.flatMap((t) => t.itens.map((i, n) => {
      // O texto antigo ("gás") só continua no que os SQLs já gravaram; a empresa nova nasce com o termo de hoje
      const texto = i.texto === ITEM_GAS_ANTIGO.texto ? ITEM_FLUIDO.texto : i.texto;
      const tipoResposta = i.tipoResposta ?? "OK_ATENCAO_NA";
      return {
        empresaId, tipoEquipamentoId: t.id, texto, tipoResposta, pedirFoto: !!i.pedirFoto, pedirObservacao: !!i.pedirObservacao,
        unidade: i.unidade ?? null, grandeza: grandezaDoItem({ texto, tipoResposta }), ordem: n + 1,
      };
    })),
  });
  const deOs = await tx.tipoOs.findMany({ where: { empresaId }, select: { id: true, nome: true } });
  await tx.tipoOs.updateMany({ where: { empresaId, id: { in: deOs.filter((t) => !sugestaoPorNome(t.nome).checklistGeral).map((t) => t.id) } }, data: { checklistGeral: false } });
}
