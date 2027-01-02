/**
 * Exceção da trava de equipamento — o NÚCLEO, um jeito só para a rota da OS (`/api/ordens/[id]/concluir-sem-equipamento`)
 * e para a fila do app do técnico (N13: o motivo vai junto do "concluir", também sem sinal). Grava o motivo na OS e no
 * histórico (quem/quando) e conclui a atividade que travou; se ela travar por outro motivo (equipamento atendido
 * incompleto), desfaz a autorização. A permissão (OS › Concluir) e o escopo são de quem chama.
 */
import { prisma } from "@/lib/prisma";
import { concluirAtividade, type concluirSchema, type ResultadoAcao } from "@/lib/execucao/acoes";
import type { ContextoExecucao, Falha } from "@/lib/execucao/contexto";
import { momentoDaConclusao, type RelogioDaConclusao } from "@/lib/os/conclusao-atividade";
import { sincronizarStatusOs } from "@/lib/os/sincronizar-status";
import type { z } from "zod";

export interface ConclusaoSemEquipamento { status: string | null; semEquipamentoMotivo: string | null; jaEstava?: boolean }

export async function concluirSemEquipamento(p: {
  empresaId: string; usuarioId: string; osId: string; motivo: string;
  /**
   * A atividade a concluir junto (desta OS, da empresa, no escopo — carregarContexto), lida DEPOIS de conferir a OS;
   * null = só autoriza
   */
  contexto: () => Promise<ContextoExecucao | Falha | null>;
  /** Resumo, término e quantidade da obra (o "concluir" do app); a rota da OS não manda */
  dados?: z.infer<typeof concluirSchema>; relogio?: RelogioDaConclusao & Parameters<typeof concluirAtividade>[2];
}): Promise<ResultadoAcao<ConclusaoSemEquipamento>> {
  const { empresaId, usuarioId, osId, motivo } = p;
  const os = await prisma.ordemServico.findFirst({ where: { id: osId, empresaId }, select: { id: true, status: true, semEquipamentoMotivo: true } });
  if (!os) return { ok: false, status: 404, erro: "Ordem de serviço não encontrada. Atualize a página." };
  if (os.status === "CANCELADA") return { ok: false, status: 409, erro: "OS cancelada: reabra antes de concluir." };
  const ctx = await p.contexto();
  if (ctx && !ctx.ok) return { ok: false, status: ctx.status, erro: ctx.erro };
  // A fila chegou depois de outra pessoa concluir: nada a autorizar (a conclusão já vale; o motivo não é gravado)
  if (ctx?.atividade.status === "CONCLUIDA") return { ok: true, status: 200, dados: { status: os.status, semEquipamentoMotivo: os.semEquipamentoMotivo, jaEstava: true } };

  await prisma.ordemServico.update({ where: { id: osId }, data: { semEquipamentoMotivo: motivo } });
  const registro = await prisma.osHistorico.create({
    data: { ordemServicoId: osId, usuarioId, acao: "Conclusão sem equipamento autorizada", detalhes: motivo, criadoEm: momentoDaConclusao(p.relogio) },
  });
  if (ctx) {
    const r = await concluirAtividade(ctx, p.dados ?? {}, p.relogio);
    if (!r.ok) {
      // Travou por outro motivo (equipamento atendido incompleto): desfaz a autorização
      await prisma.ordemServico.update({ where: { id: osId }, data: { semEquipamentoMotivo: os.semEquipamentoMotivo } });
      await prisma.osHistorico.delete({ where: { id: registro.id } });
      return r;
    }
  }
  const status = await sincronizarStatusOs(osId, empresaId, usuarioId);
  return { ok: true, status: 200, dados: { status, semEquipamentoMotivo: motivo } };
}
