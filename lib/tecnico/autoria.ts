/**
 * QUEM MEXE no que foi lançado na atividade — regra PURA, a mesma no servidor, no aparelho e nos testes
 * (decisões N8 e N10 do app do técnico, docs/auditoria-pontas-soltas-app-05-12.md).
 *
 *  - N10: serviço extra (e as fotos dele) e foto do serviço (e a legenda dela): edita/apaga QUEM LANÇOU ou o
 *    LÍDER da atividade (o líder da equipe dela ou o responsável — lib/execucao/autoria › ehLiderDaAtividade).
 *  - N8: foto do equipamento: só QUEM TIROU apaga (sem o líder).
 *  - Material usado em campo: só quem lançou (a regra antiga, "conferido e certo" na auditoria) — a mesma função,
 *    sem o líder.
 * O escritório (rotas da OS) não passa por aqui: lá vale a permissão da OS.
 */
import { horaBR } from "@/lib/fuso";
import type { OperacaoFila } from "@/lib/tecnico/offline/tipos";
import { horaDoToque } from "@/lib/tecnico/relogio";

/** Quem quer mexer: o usuário do aparelho e, quando a regra aceita, se ele é o líder da atividade */
export interface QuemMexe { usuarioId: string; lider?: boolean }

/** Pode mexer no que `criadoPorId` lançou? Quem lançou, ou o líder (quando a regra o inclui). Sem autor: só o líder. */
export function podeMexerNoQueLancou(quem: QuemMexe, criadoPorId: string | null | undefined): boolean {
  return !!quem.lider || (!!criadoPorId && criadoPorId === quem.usuarioId);
}

export const MSG_SO_QUEM_LANCOU = "Só quem lançou ou o líder da atividade pode editar ou remover. Fale com o escritório.";
export const MSG_SO_QUEM_TIROU = "Só quem tirou a foto pode excluir. Fale com o escritório.";

/** No aparelho: o sinal do retrato (`podeMexer`). Ausente = retrato antigo ou gravado neste aparelho: pode. */
export const podeMexerNaTela = (x: { podeMexer?: boolean } | null | undefined): boolean => x?.podeMexer !== false;

/** A linha curta do que é de outro (e não se mexe daqui): "Lançado por Fulano" */
export const textoLancadoPor = (nome: string | null | undefined): string | null => ((nome ?? "").trim() ? `Lançado por ${nome!.trim()}` : null);

/* ───────── N8: o colega também mexeu no equipamento ───────── */

/** A última gravação de OUTRA pessoa no checklist deste equipamento, depois da última deste técnico no servidor */
export interface ColegaNoEquipamento { nome: string; em: string }

const instante = (v: string | number | Date | null | undefined): number | null => {
  if (v === null || v === undefined) return null;
  const t = new Date(v).getTime();
  return Number.isFinite(t) ? t : null;
};

/**
 * A última vez que ESTE aparelho mexeu no equipamento (respostas, áudio, "tudo normal", fotos, formulário, atendido):
 * as gravações da fila — ainda a enviar ou já enviadas e não refletidas num retrato novo. null = nenhuma.
 */
export function ultimoToqueNoAparelho(fila: readonly OperacaoFila[], atividadeId: string, equipamentoId: string): number | null {
  let ultimo: number | null = null;
  for (const o of fila) {
    if (o.atividadeId !== atividadeId || !("equipamentoId" in o) || o.equipamentoId !== equipamentoId) continue;
    const t = instante(horaDoToque(o));
    if (t !== null && (ultimo === null || t > ultimo)) ultimo = t;
  }
  return ultimo;
}

/**
 * "Fulano também mexeu neste equipamento às HH:MM" — quando a gravação do colega (o retrato já compara com a
 * última deste técnico no servidor) é também mais nova que a última deste aparelho. Só avisa: a última gravação vale.
 */
export function avisoColega(colega: ColegaNoEquipamento | null | undefined, ultimoMeu: number | null): string | null {
  if (!colega || !(colega.nome ?? "").trim()) return null;
  const em = instante(colega.em);
  if (em === null || (ultimoMeu !== null && ultimoMeu >= em)) return null;
  return `${colega.nome.trim()} também mexeu neste equipamento às ${horaBR(em)}`;
}
