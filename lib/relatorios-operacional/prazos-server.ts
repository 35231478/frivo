/**
 * RELATÓRIOS DO OPERACIONAL › PRAZOS: o Cumprimento de prazos (lib/prazos/cumprimento), que virou esta aba. A leitura e as
 * contas são as dele, as mesmas do PDF do cliente; aqui só se junta o que a aba mostra. O período é o da abertura do
 * chamado; sem chamado, o da criação da OS.
 */
import { relatorioCumprimento, type FiltroCumprimento, type RelatorioCumprimento } from "@/lib/prazos/cumprimento-server";
import {
  contarSituacoes, lerPrazo, lerSituacaoPrazo, linhaComPrazo, linhaNoRecorte, motivosDeViolacao, PRAZOS, resumoCumprimento,
  type LinhaCumprimento, type PrazoRelatado, type ResumoCumprimento, type SituacaoPrazoRelatado,
} from "@/lib/prazos/cumprimento";
import type { RecorteLista } from "./abas";
import { whereOsDosColaboradores, whereTiposDaOs, type ContextoRelatorio } from "./contexto";

/** Os filtros da tela no relatório de cumprimento: a aba, a lista, o Exportar e o PDF do cliente leem por aqui */
export function filtroDosPrazos(ctx: ContextoRelatorio): FiltroCumprimento {
  const { periodo, clienteId, unidadeId, contratoId, tecnicoIds, tipoOsIds } = ctx.filtros;
  return {
    gte: periodo.gte ?? undefined, lt: periodo.lt ?? undefined, clienteId, contratoId,
    ...((unidadeId || tecnicoIds.length || tipoOsIds.length) && { extra: { AND: [unidadeId ? { unidadeId } : {}, whereOsDosColaboradores(tecnicoIds), whereTiposDaOs(tipoOsIds)] } }),
  };
}

export const prazosDaTela = (ctx: ContextoRelatorio): Promise<RelatorioCumprimento> => relatorioCumprimento(ctx.empresaId, filtroDosPrazos(ctx), ctx.agora, ctx.quem);

const doPrazo = <T,>(f: (p: PrazoRelatado) => T) => Object.fromEntries(PRAZOS.map((p) => [p, f(p)])) as Record<PrazoRelatado, T>;

export interface PainelPrazos {
  resumo: ResumoCumprimento;
  situacoes: Record<PrazoRelatado, Record<SituacaoPrazoRelatado, number>>;
  motivos: Record<PrazoRelatado, ReturnType<typeof motivosDeViolacao>>;
  linhas: LinhaCumprimento[]; // as OS do período com algum prazo, da mais nova para a mais antiga
  /** As OS do período sem prazo nenhum */
  semPrazo: number;
}

const maisNova = (a: LinhaCumprimento, b: LinhaCumprimento) => b.abertura.getTime() - a.abertura.getTime() || a.id.localeCompare(b.id);

export async function painelPrazos(ctx: ContextoRelatorio): Promise<PainelPrazos> {
  const { todas, resumo } = await prazosDaTela(ctx);
  const linhas = todas.filter(linhaComPrazo).sort(maisNova);
  return { resumo, situacoes: doPrazo((p) => contarSituacoes(linhas, p)), motivos: doPrazo((p) => motivosDeViolacao(linhas, p)), linhas, semPrazo: todas.length - linhas.length };
}

export async function listaDePrazos(ctx: ContextoRelatorio, r: RecorteLista): Promise<{ todas: LinhaCumprimento[]; prazo: PrazoRelatado | null; resumo: ResumoCumprimento }> {
  const recorte = { prazo: lerPrazo(r.prazo), situacao: lerSituacaoPrazo(r.sit), motivo: r.motivo ?? null };
  const todas = (await prazosDaTela(ctx)).todas.filter((l) => linhaNoRecorte(l, recorte)).sort(maisNova);
  return { todas, prazo: recorte.prazo, resumo: resumoCumprimento(todas) };
}
