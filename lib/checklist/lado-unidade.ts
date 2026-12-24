/**
 * Cada tipo de serviço (24/12): o checklist de quem é só a unidade INTERNA ou só a EXTERNA de um multi-split ou VRF.
 *
 * O tipo de equipamento "VRF/VRV" tem um checklist só, e a OS com 1 condensadora e 24 evaporadoras repetia em cada
 * evaporadora a corrente do compressor, as pressões e a serpentina condensadora (24 vezes a mesma máquina), e pedia
 * filtro e bandeja na condensadora. Com a ligação "Ligada a" do cadastro (lib/equipamento-externa), cada unidade
 * responde só o que é dela:
 *  - INTERNA: ligada a uma condensadora que atende DUAS ou mais internas. Sai o que se mede ou se limpa na externa.
 *  - EXTERNA: a condensadora com uma ou mais internas ligadas. Sai o que se mede ou se limpa na interna.
 *  - Sem ligação no cadastro, ou split 1 para 1 em dois cadastros: tudo como antes (senão ninguém mediria o compressor).
 *
 * O item é reconhecido pela grandeza da medição ou pelo texto de fábrica; o que a empresa escreveu e o Frivo não
 * reconhece fica nas duas. O que já foi respondido nunca some. Puro (servidor, app sem sinal e testes).
 */
import { grandezaDoItem, type Grandeza } from "@/lib/checklist/faixas";

export type LadoUnidade = "INTERNA" | "EXTERNA";

const GRANDEZAS_DO_LADO: Partial<Record<Grandeza, LadoUnidade>> = {
  SUCCAO: "EXTERNA", DESCARGA: "EXTERNA", SUPERAQUECIMENTO: "EXTERNA", CORRENTE_COMPRESSOR: "EXTERNA",
  INSUFLAMENTO: "INTERNA", RETORNO: "INTERNA", DELTA_T: "INTERNA",
};
const TEXTOS_DO_LADO: readonly [LadoUnidade, RegExp][] = [
  ["EXTERNA", /\bserpentina condensadora\b|\bpress(ao|oes) por circuito\b|\bpress(ao|oes) de (succao|descarga)\b|\bcompressor(es)?\b|\bcontrolador central\b|\bpressostatos?\b|\bunidade externa\b/],
  ["INTERNA", /\bfiltros? de ar\b|\bserpentina evaporadora\b|\bbandeja\b|\bbomba de (drenagem|dreno)\b|\baletas\b|\binsuflamento\b|\bunidade interna\b/],
];
const normal = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLocaleLowerCase("pt-BR").replace(/\s+/g, " ").trim();

/** De qual unidade é o item (null = das duas, ou não reconhecido). Texto que fala das duas também fica nas duas. */
export function ladoDoItem(item: { texto: string; tipoResposta?: string; grandeza?: string | null }): LadoUnidade | null {
  const g = grandezaDoItem({ texto: item.texto, tipoResposta: item.tipoResposta, grandeza: item.grandeza });
  if (g && GRANDEZAS_DO_LADO[g]) return GRANDEZAS_DO_LADO[g]!;
  const t = normal(item.texto);
  const lados = TEXTOS_DO_LADO.filter(([, re]) => re.test(t)).map(([l]) => l);
  return lados.length === 1 ? lados[0] : null;
}

/** O lado de cada equipamento, pelas ligações do cadastro: id → lado (quem não aparece responde tudo) */
export function ladosDasUnidades(ligacoes: readonly { id: string; ligadaAId: string | null }[]): Map<string, LadoUnidade> {
  const internas = new Map<string, string[]>();
  for (const l of ligacoes) if (l.ligadaAId && l.ligadaAId !== l.id) internas.set(l.ligadaAId, [...(internas.get(l.ligadaAId) ?? []), l.id]);
  const lados = new Map<string, LadoUnidade>();
  for (const [externa, ids] of internas) {
    if (ids.length > 1) for (const id of ids) lados.set(id, "INTERNA");
    lados.set(externa, "EXTERNA");
  }
  return lados;
}

/** Os itens que o equipamento responde. `respondido`: o que já tem resposta fica, mesmo sendo do outro lado. */
export function itensDoLado<T extends { id: string; texto: string; tipoResposta?: string; grandeza?: string | null }>(
  itens: readonly T[], lado: LadoUnidade | null | undefined, respondido: (id: string) => boolean = () => false,
): T[] {
  if (!lado) return [...itens];
  return itens.filter((i) => { const l = ladoDoItem(i); return !l || l === lado || respondido(i.id); });
}
