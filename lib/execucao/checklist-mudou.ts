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
import { camposDispensados } from "@/lib/execucao/exigencia-nova";
import { completo, faltasDosFormularios, faltasEquipamento, paraPendencia, textoFaltaFormulario, verificarConclusao, type ResultadoConclusao } from "@/lib/execucao/pendencias";
import { variosLocais } from "@/lib/listagem/em-lotes";
import { soOsVistos } from "@/lib/tecnico/exigencias-vistas";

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

export interface ConclusaoDoQueViu {
  conclusao: ResultadoConclusao;
  /** Os itens do checklist que ficam sem resposta */
  itens: string[];
  /** D-81: as perguntas que não eram cobradas quando a visita desceu, e o que falta delas, por formulário */
  campos: string[]; formularios: string[];
}
/** `vistoEm`: o corte do checklist; `cobrava`: a pergunta do formulário já era obrigatória para o técnico (ausente = todas) */
interface Medida { vistoEm: Date | null; cobrava?: (campoId: string) => boolean }

/** O que falta para concluir sem contar o que o escritório passou a pedir depois, e o que fica sem resposta */
function semOQueMudou(exec: Execucao, quando: Map<string, number>, { vistoEm, cobrava }: Medida): ConclusaoDoQueViu {
  const mudou = (id: string) => !!vistoEm && (quando.get(id) ?? 0) > vistoEm.getTime();
  const daVisita = (exec.formulariosAtividade ?? []).filter((f) => f.obrigatorioConcluir || f.obrigatorioIniciar);
  const dosEquipamentos = exec.equipamentos.flatMap((e) => (e.formulario?.obrigatorioConcluir ? [e.formulario] : []));
  const campos = !cobrava ? [] : [...new Set([...daVisita, ...dosEquipamentos].flatMap((f) => f.campos.filter((c) => c.ativo && c.obrigatorio !== false && !cobrava(c.id)).map((c) => c.id)))];
  if (!campos.length && ![...quando.keys()].some(mudou)) return { conclusao: exec.conclusao, itens: [], campos, formularios: [] };
  const comLocal = variosLocais(exec.equipamentos.map((e) => e.equipamento.unidade));
  const entradas = exec.equipamentos.map((e) => paraPendencia(e, comLocal));
  const novos = new Set(campos), antigos = new Set([...daVisita, ...dosEquipamentos].flatMap((f) => f.campos.map((c) => c.id)).filter((c) => !novos.has(c)));
  const itens = new Set<string>();
  const formularios = campos.length ? faltasDosFormularios(daVisita.map((f) => soOsVistos(f, novos)), "concluir").map(textoFaltaFormulario) : [];
  for (const e of entradas) if (e.feito) {
    for (const i of e.itens) if (mudou(i.id) && !completo(faltasEquipamento({ ...e, itens: [i], formulario: null }))) itens.add(i.texto);
    const falta = campos.length && e.formulario ? faltasEquipamento({ ...e, itens: [], formulario: soOsVistos(e.formulario, novos) }).formulario : null;
    if (falta) formularios.push(`${e.titulo}, ${textoFaltaFormulario(falta)}`);
  }
  const conclusao = verificarConclusao(
    entradas.map((e) => ({ ...e, itens: e.itens.filter((i) => !mudou(i.id)), formulario: e.formulario && soOsVistos(e.formulario, antigos) })),
    exec.dispensaEquipamento, exec.formulariosAtividade?.map((f) => soOsVistos(f, antigos)),
  );
  return { conclusao, itens: [...itens], campos, formularios };
}

/** `camposVistos`: as perguntas obrigatórias que o aparelho cobrou (lib/tecnico/exigencias-vistas); ausente = as de hoje */
export const conclusaoDoQueViu = async (empresaId: string, exec: Execucao, vistoEm: Date | null, camposVistos?: readonly string[]) => {
  const vistos = camposVistos && new Set(camposVistos);
  return semOQueMudou(exec, vistoEm ? await mudancas(empresaId, [exec]) : new Map(), { vistoEm, ...(vistos && { cobrava: (c: string) => vistos.has(c) }) });
};

/** Concluiu com itens que o aparelho não conhecia: o corte fica guardado e o histórico da OS diz o que ficou sem resposta */
export async function registrarChecklistMudou(a: { empresaId: string; id: string; titulo: string; ordemServicoId: string; usuarioId: string }, itens: string[], vistoEm: Date, quando: Date): Promise<void> {
  if (!itens.length) return;
  await prisma.atividadeChecklistModelo.updateMany({ where: { empresaId: a.empresaId, atividadeId: a.id, criadoEm: { gt: vistoEm } }, data: { criadoEm: vistoEm } });
  await prisma.osHistorico.create({ data: {
    ordemServicoId: a.ordemServicoId, usuarioId: a.usuarioId, acao: ACAO_CHECKLIST_MUDOU, criadoEm: quando,
    detalhes: `"${a.titulo}": a visita já estava no celular. Sem resposta: ${itens.join("; ")}.`,
  } });
}

/** As atividades já concluídas, com a mesma medida da conclusão delas (o corte do checklist congelado e as perguntas dispensadas) */
export async function conferirConcluidas(empresaId: string, execs: Execucao[]): Promise<Execucao[]> {
  const rever = execs.filter((x) => x.atividade.status === "CONCLUIDA" && x.conclusao.pendencias.length);
  if (!rever.length) return execs;
  const [cortes, dispensados, quando] = await Promise.all([
    prisma.atividadeChecklistModelo.groupBy({ by: ["atividadeId"], where: { empresaId, atividadeId: { in: rever.map((x) => x.atividade.id) } }, _min: { criadoEm: true } })
      .then((gs) => new Map(gs.map((g) => [g.atividadeId, g._min.criadoEm]))),
    camposDispensados([...new Set(rever.map((x) => x.os.id))]),
    mudancas(empresaId, rever),
  ]);
  return execs.map((x) => {
    if (!rever.includes(x)) return x;
    const vistoEm = cortes.get(x.atividade.id) ?? null, fora = dispensados.get(x.atividade.id);
    return vistoEm || fora ? { ...x, conclusao: semOQueMudou(x, quando, { vistoEm, ...(fora && { cobrava: (c: string) => !fora.has(c) }) }).conclusao } : x;
  });
}
