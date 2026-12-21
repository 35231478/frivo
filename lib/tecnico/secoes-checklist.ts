/**
 * Direção A (tela do equipamento): o checklist em seções que abrem e fecham — "Checklist" (os itens de responder:
 * OK/Atenção/N/A e texto) e "Medições" (os números). A primeira pendente abre; as resolvidas ficam recolhidas, com
 * a contagem à vista. As seções saem do tipo de resposta de cada item (o cadastro não tem seção): nada muda no banco.
 * Puro (sem React): vale no aparelho, sem sinal.
 */
import type { ItemExecucao, RespostaItem } from "@/lib/execucao/pendencias";
import { progressoDoChecklist } from "@/lib/execucao/pendencias";

export type ChaveSecaoChecklist = "checklist" | "medicoes";

export const TITULO_SECAO_CHECKLIST: Record<ChaveSecaoChecklist, string> = { checklist: "Checklist", medicoes: "Medições" };

export interface SecaoChecklist<I> {
  chave: ChaveSecaoChecklist;
  titulo: string;
  /** Os itens da seção, na ordem do checklist (os inativos também: aparecem apagados, como antes) */
  itens: I[];
  /** Respondidos e total (os mesmos números do progresso do equipamento: sem os calculados, sem os inativos) */
  feitos: number;
  total: number;
  /** Tudo respondido e nada pedido faltando (foto ou observação de algum item) */
  resolvida: boolean;
}

export const secaoDoItem = (it: Pick<ItemExecucao, "tipoResposta">): ChaveSecaoChecklist => (it.tipoResposta === "MEDICAO" ? "medicoes" : "checklist");

/**
 * As seções do checklist, na ordem em que aparecem no checklist (a do primeiro item vem primeiro). `faltando` são os
 * textos dos itens com alguma falta (sem resposta, sem a foto ou a observação pedida: e.faltas).
 */
export function secoesDoChecklist<I extends ItemExecucao & { texto: string }>(
  itens: readonly I[], respostas: Record<string, RespostaItem | undefined>, faltando: ReadonlySet<string>,
): SecaoChecklist<I>[] {
  const ordem: ChaveSecaoChecklist[] = [];
  const porSecao = new Map<ChaveSecaoChecklist, I[]>();
  for (const it of itens) {
    const k = secaoDoItem(it);
    if (!porSecao.has(k)) { porSecao.set(k, []); ordem.push(k); }
    porSecao.get(k)!.push(it);
  }
  return ordem.map((chave) => {
    const doGrupo = porSecao.get(chave)!;
    const { feitos, total } = progressoDoChecklist(doGrupo, respostas);
    const comFalta = doGrupo.some((it) => it.ativo && faltando.has(it.texto));
    return { chave, titulo: TITULO_SECAO_CHECKLIST[chave], itens: doGrupo, feitos, total, resolvida: feitos === total && !comFalta };
  });
}

/** A seção que abre quando a tela abre: a primeira pendente (tudo resolvido: nenhuma, todas recolhidas) */
export const secaoAbertaAoAbrir = (secoes: readonly Pick<SecaoChecklist<unknown>, "chave" | "resolvida">[]): ChaveSecaoChecklist | null =>
  secoes.find((s) => !s.resolvida)?.chave ?? null;
