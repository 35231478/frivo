/**
 * O escritório mudou o checklist com a visita já no celular. O técnico sem sinal respondeu tudo o que o aparelho dele
 * mostrava, e o aparelho só deixa concluir assim: o item que entrou ou mudou depois não segura a conclusão. Ele fica sem
 * resposta, e o histórico da OS diz qual é.
 *
 * O corte é `vistoEm`, a hora do servidor em que a visita desceu para o aparelho. Ele fica guardado no checklist congelado
 * da atividade (atividade_checklist_modelos.criado_em): a conclusão da OS, que confere tudo de novo, usa o mesmo corte.
 */
import { prisma } from "@/lib/prisma";
import type { Execucao } from "@/lib/execucao/dados";
import { completo, faltasEquipamento, paraPendencia, verificarConclusao, type ResultadoConclusao } from "@/lib/execucao/pendencias";
import { variosLocais } from "@/lib/listagem/em-lotes";

export const ACAO_CHECKLIST_MUDOU = "Checklist alterado durante a visita";

/** Quando cada item cobrado nos equipamentos com falta entrou ou mudou pela última vez (uma consulta para todas as visitas) */
async function mudancas(empresaId: string, execs: readonly Execucao[]): Promise<Map<string, number>> {
  const ids = new Set<string>();
  for (const x of execs) {
    const comFalta = new Set(x.conclusao.pendencias.map((p) => p.equipamentoId));
    for (const e of x.equipamentos) if (comFalta.has(e.equipamento.id)) for (const i of e.itens) if (i.ativo) ids.add(i.id);
  }
  if (!ids.size) return new Map();
  const itens = await prisma.checklistTipoItem.findMany({ where: { id: { in: [...ids] }, empresaId }, select: { id: true, criadoEm: true, atualizadoEm: true } });
  return new Map(itens.map((i) => [i.id, Math.max(i.criadoEm.getTime(), i.atualizadoEm.getTime())]));
}

/** O que falta para concluir sem contar o que o checklist ganhou depois de `vistoEm`, e os itens que ficam sem resposta */
function semOQueMudou(exec: Execucao, quando: Map<string, number>, vistoEm: Date): { conclusao: ResultadoConclusao; itens: string[] } {
  const mudou = (id: string) => (quando.get(id) ?? 0) > vistoEm.getTime();
  if (![...quando.keys()].some(mudou)) return { conclusao: exec.conclusao, itens: [] };
  const comLocal = variosLocais(exec.equipamentos.map((e) => e.equipamento.unidade));
  const entradas = exec.equipamentos.map((e) => paraPendencia(e, comLocal));
  const itens = new Set<string>();
  for (const e of entradas) if (e.feito) for (const i of e.itens) {
    if (mudou(i.id) && !completo(faltasEquipamento({ ...e, itens: [i], formulario: null }))) itens.add(i.texto);
  }
  const conclusao = verificarConclusao(entradas.map((e) => ({ ...e, itens: e.itens.filter((i) => !mudou(i.id)) })), exec.dispensaEquipamento, exec.formulariosAtividade);
  return { conclusao, itens: [...itens] };
}

export const conclusaoDoQueViu = async (empresaId: string, exec: Execucao, vistoEm: Date) => semOQueMudou(exec, await mudancas(empresaId, [exec]), vistoEm);

/** Concluiu com itens que o aparelho não conhecia: o corte fica guardado e o histórico da OS diz o que ficou sem resposta */
export async function registrarChecklistMudou(a: { empresaId: string; id: string; titulo: string; ordemServicoId: string; usuarioId: string }, itens: string[], vistoEm: Date, quando: Date): Promise<void> {
  if (!itens.length) return;
  await prisma.atividadeChecklistModelo.updateMany({ where: { empresaId: a.empresaId, atividadeId: a.id, criadoEm: { gt: vistoEm } }, data: { criadoEm: vistoEm } });
  await prisma.osHistorico.create({ data: {
    ordemServicoId: a.ordemServicoId, usuarioId: a.usuarioId, acao: ACAO_CHECKLIST_MUDOU, criadoEm: quando,
    detalhes: `"${a.titulo}": a visita já estava no celular. Sem resposta: ${itens.join("; ")}.`,
  } });
}

/** As atividades já concluídas, com a mesma medida da conclusão delas (o corte guardado no checklist congelado) */
export async function conferirConcluidas(empresaId: string, execs: Execucao[]): Promise<Execucao[]> {
  const rever = execs.filter((x) => x.atividade.status === "CONCLUIDA" && x.conclusao.pendencias.length);
  if (!rever.length) return execs;
  const [cortes, quando] = await Promise.all([
    prisma.atividadeChecklistModelo.groupBy({ by: ["atividadeId"], where: { empresaId, atividadeId: { in: rever.map((x) => x.atividade.id) } }, _min: { criadoEm: true } })
      .then((gs) => new Map(gs.map((g) => [g.atividadeId, g._min.criadoEm]))),
    mudancas(empresaId, rever),
  ]);
  return execs.map((x) => {
    const corte = rever.includes(x) ? cortes.get(x.atividade.id) : null;
    return corte ? { ...x, conclusao: semOQueMudou(x, quando, corte).conclusao } : x;
  });
}
