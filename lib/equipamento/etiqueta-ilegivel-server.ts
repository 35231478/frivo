/** "Etiqueta ilegível", o lado do SERVIDOR (o puro está em lib/equipamento/etiqueta-ilegivel). Sempre restrito à empresa. */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { temModulo } from "@/lib/modulos/servidor";
import { MSG_MODULO_DESLIGADO } from "@/lib/modulos/catalogo";
import { DO_APP } from "@/lib/colaborador/app";
import { nomeOuFabricante } from "@/lib/equipamento-descricao";
import { faltaDaEtiqueta } from "@/lib/tecnico/cadastro-equipamento";
import { horaDaGravacao, type ContextoExecucao } from "@/lib/execucao/contexto";
import type { ResultadoAcao } from "@/lib/execucao/acoes";
import { ACAO_ETIQUETA_ILEGIVEL, CAMPO_ILEGIVEL, ORIGEM_ILEGIVEL, VALOR_ILEGIVEL } from "@/lib/equipamento/etiqueta-ilegivel";

type Cliente = Prisma.TransactionClient | typeof prisma;

/**
 * App (fila): o técnico avisa que a etiqueta não dá para ler. Não depende do "O técnico corrige dados do equipamento":
 * é aviso, nada muda no cadastro. Reenvio e aviso repetido não duplicam; ficha já completa não gera aviso.
 */
export async function avisarEtiquetaIlegivel(ctx: ContextoExecucao, equipamentoId: string): Promise<ResultadoAcao<{ equipamentoId: string; avisado: boolean }>> {
  const { empresaId, usuarioId } = ctx;
  if (!(await temModulo(empresaId, "equipamentos"))) return { ok: false, status: 403, erro: MSG_MODULO_DESLIGADO("equipamentos") };
  const eq = await prisma.equipamento.findFirst({
    where: { id: equipamentoId, empresaId },
    select: { nome: true, tipo: true, marca: true, modelo: true, capacidade: true, tipoEquipamento: { select: { nome: true } } },
  });
  if (!eq) return { ok: false, status: 404, erro: "Equipamento não encontrado. Atualize a página." };
  const feito = (avisado: boolean) => ({ ok: true as const, status: 200, dados: { equipamentoId, avisado } });
  if (!faltaDaEtiqueta(eq).length) return feito(false);
  const ja = await prisma.equipamentoAlteracaoCampo.count({ where: { empresaId, equipamentoId, origem: ORIGEM_ILEGIVEL, situacao: "PENDENTE" } });
  if (ja) return feito(false);
  const ordemServicoId = ctx.atividade.ordemServico.id;
  await prisma.$transaction([
    prisma.equipamentoAlteracaoCampo.create({
      data: { empresaId, equipamentoId, campo: CAMPO_ILEGIVEL, valorAntes: null, valorDepois: VALOR_ILEGIVEL, origem: ORIGEM_ILEGIVEL, aplicada: true, situacao: "PENDENTE", porId: usuarioId, ordemServicoId },
    }),
    prisma.osHistorico.create({ data: { ordemServicoId, usuarioId, acao: ACAO_ETIQUETA_ILEGIVEL, detalhes: `${nomeOuFabricante(eq)} ${DO_APP}.`, criadoEm: horaDaGravacao(ctx) } }),
  ]);
  return feito(true);
}

/** A marca e o modelo entraram na ficha: o aviso perdeu o motivo e sai da lista a conferir */
export async function fecharAvisoDeEtiqueta(empresaId: string, equipamentoId: string, usuarioId: string | null, db: Cliente = prisma): Promise<void> {
  const aberto = { empresaId, equipamentoId, origem: ORIGEM_ILEGIVEL, situacao: "PENDENTE" };
  if (!(await db.equipamentoAlteracaoCampo.count({ where: aberto }))) return;
  const eq = await db.equipamento.findFirst({ where: { id: equipamentoId, empresaId }, select: { marca: true, modelo: true } });
  if (!eq || faltaDaEtiqueta(eq).length) return;
  await db.equipamentoAlteracaoCampo.updateMany({ where: aberto, data: { situacao: "MANTIDA", decididoPorId: usuarioId, decididoEm: new Date() } });
}

/** Os equipamentos com a etiqueta já dada como ilegível em alguma visita: o app não cobra de novo a marca e o modelo */
export async function comEtiquetaIlegivel(empresaId: string, ids: readonly string[]): Promise<Set<string>> {
  if (!ids.length) return new Set();
  const l = await prisma.equipamentoAlteracaoCampo.findMany({ where: { empresaId, equipamentoId: { in: [...ids] }, origem: ORIGEM_ILEGIVEL }, select: { equipamentoId: true }, distinct: ["equipamentoId"] });
  return new Set(l.map((x) => x.equipamentoId));
}
