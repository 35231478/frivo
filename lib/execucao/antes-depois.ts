/**
 * A1 — o antes/depois automático, vindo da fila do app do técnico (lib/tecnico/camera-antes-depois). Chega aqui pelo
 * contexto de execução (lib/tecnico/sync › executar): a atividade da empresa de quem envia, no escopo dele — as mesmas
 * travas das outras gravações da execução (cancelada recusa; concluída: a mudança de grupo entra, como a foto — N9).
 *
 *  - `moverFotoDeGrupo`: a foto do equipamento passa de ANTES para DEPOIS (ou o contrário). Só foto desta atividade e
 *    da empresa; foto de item do checklist não tem antes/depois. Quem pode: quem pode excluir (N8 — no app, só quem
 *    tirou; o escritório não passa por aqui). O relatório lê o `momento` de sempre: a foto muda de bloco sozinha.
 *  - `iniciarLimpeza`: grava no vínculo o horário do toque (o primeiro vale; repetir não muda). O aparelho decide o
 *    grupo das fotos seguintes por ele.
 */
import { prisma } from "@/lib/prisma";
import type { ContextoExecucao } from "@/lib/execucao/contexto";
import type { ResultadoAcao } from "@/lib/execucao/acoes";
import { podeApagarFotoEquipamentoNoApp } from "@/lib/execucao/autoria";
import { horarioDoToque } from "@/lib/tecnico/aviso-cliente";
import { MSG_FOTO_DE_ITEM, MSG_SO_QUEM_TIROU_MOVE, type FotoMomento, type MomentoFoto } from "@/lib/tecnico/camera-antes-depois";

export async function moverFotoDeGrupo(ctx: ContextoExecucao, d: FotoMomento): Promise<ResultadoAcao<{ id: string; momento: MomentoFoto; movida: boolean }>> {
  const onde = { atividadeId: ctx.atividade.id, empresaId: ctx.empresaId, ...(d.id ? { id: d.id } : { clientId: d.clientId }) };
  const f = await prisma.fotoAtendimento.findFirst({ where: onde, select: { id: true, itemId: true, momento: true, criadoPorId: true } });
  if (!f) return { ok: false, status: 404, erro: "Foto não encontrada. Atualize a página." };
  if (f.itemId) return { ok: false, status: 400, erro: MSG_FOTO_DE_ITEM };
  if (!podeApagarFotoEquipamentoNoApp(ctx, f.criadoPorId)) return { ok: false, status: 403, erro: MSG_SO_QUEM_TIROU_MOVE };
  if (f.momento === d.momento) return { ok: true, status: 200, dados: { id: f.id, momento: d.momento, movida: false } };
  // Só o id de volta: sem select, o Prisma devolve a linha inteira, com a foto (fotos fora do banco, parte b)
  await prisma.fotoAtendimento.update({ where: { id: f.id }, data: { momento: d.momento }, select: { id: true } });
  return { ok: true, status: 200, dados: { id: f.id, momento: d.momento, movida: true } };
}

export async function iniciarLimpeza(ctx: ContextoExecucao, relogio: { em?: string | null; agoraAparelho?: string | null; desfazer?: boolean }): Promise<ResultadoAcao<{ limpezaIniciadaEm: Date | null }>> {
  const id = ctx.vinculo!.id;
  // O "Desfazer" do início automático (app do técnico): volta a sem início; o próximo início grava a hora dele
  if (relogio.desfazer) {
    await prisma.atividadeEquipamento.updateMany({ where: { id }, data: { limpezaIniciadaEm: null } });
    return { ok: true, status: 200, dados: { limpezaIniciadaEm: null } };
  }
  const { registradoEm } = horarioDoToque(relogio.em, Date.now(), relogio.agoraAparelho);
  await prisma.atividadeEquipamento.updateMany({ where: { id, limpezaIniciadaEm: null }, data: { limpezaIniciadaEm: registradoEm } });
  const v = await prisma.atividadeEquipamento.findUnique({ where: { id }, select: { limpezaIniciadaEm: true } });
  return { ok: true, status: 200, dados: { limpezaIniciadaEm: v?.limpezaIniciadaEm ?? null } };
}
