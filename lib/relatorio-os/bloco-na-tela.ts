/**
 * O bloco de cada equipamento NA TELA do relatório da OS (24/12, OS com 18 equipamentos: mais de 40 telas no celular).
 * Puro. O conteúdo é sempre o mesmo e a impressão e o PDF saem inteiros; aqui só se decide o que vem aberto:
 *  - OS com mais de um equipamento: o Normal vem recolhido, com a contagem de itens e fotos no botão; Atenção e Parado
 *    vêm com o formulário e as observações abertos e só as fotos atrás do botão ("Ver 16 fotos");
 *  - OS com um equipamento só: como antes (o começo do formulário, o resto no "Ver mais" e as fotos), inteiro quando há
 *    algo fora do normal.
 */
import { situacaoDoBloco } from "@/lib/relatorio-os/resumo-equipamentos";
import { comDefeito } from "@/lib/relatorio-os/situacao";
import type { BlocoEquipamento, SecaoAtividadeRelatorio } from "@/lib/relatorio-os/dados";
import type { IdiomaRelatorio } from "@/lib/relatorio-os/idioma";

export type ModoDoBloco = "recolhido" | "fotosRecolhidas" | "verMais" | "aberto";
type Secoes = readonly Pick<SecaoAtividadeRelatorio, "numero" | "equipamentos">[];

/** `recolher`: a página é de leitura na tela (a de impressão manda false: tudo aberto) */
export function modoDoBloco(b: BlocoEquipamento, secoes: Secoes, recolher: boolean): ModoDoBloco {
  if (!recolher) return "aberto";
  const varios = secoes.reduce((n, s) => n + s.equipamentos.length, 0) > 1;
  if (comDefeito(situacaoDoBloco(b))) return varios ? "fotosRecolhidas" : "aberto";
  return varios ? "recolhido" : "verMais";
}

/**
 * O id do bloco na página. O mesmo equipamento atendido em duas visitas tem dois blocos: o primeiro fica com o id de
 * sempre (`equipamento-<id>`, para onde os links apontam) e os outros levam o número da visita
 */
export function ancoraDoBloco(id: string, secao: Secoes[number], secoes: Secoes): string {
  const primeira = secoes.find((s) => s.equipamentos.some((e) => e.id === id));
  return `equipamento-${id}${primeira && primeira.numero !== secao.numero ? `-visita-${secao.numero}` : ""}`;
}

const PALAVRAS: Record<IdiomaRelatorio, { ver: string; e: string; item: [string, string]; foto: [string, string] }> = {
  pt: { ver: "Ver", e: "e", item: ["item", "itens"], foto: ["foto", "fotos"] },
  en: { ver: "Show", e: "and", item: ["item", "items"], foto: ["photo", "photos"] },
  es: { ver: "Ver", e: "y", item: ["ítem", "ítems"], foto: ["foto", "fotos"] },
};

/** "Ver 14 itens e 16 fotos": o que está guardado no bloco recolhido (null = nada para abrir) */
export function conteudoDoBloco(b: Pick<BlocoEquipamento, "checklistTipo" | "checklist" | "fotos" | "observacoes">, ve: { checklist: boolean; fotos: boolean }, idioma: IdiomaRelatorio = "pt"): string | null {
  const p = PALAVRAS[idioma];
  const itens = ve.checklist ? [...b.checklistTipo, ...b.checklist].reduce((n, g) => n + g.itens.length, 0) + b.observacoes.length : 0;
  const fotos = ve.fotos ? b.fotos.length : 0;
  const partes = [itens && `${itens} ${p.item[itens === 1 ? 0 : 1]}`, fotos && `${fotos} ${p.foto[fotos === 1 ? 0 : 1]}`].filter(Boolean);
  return partes.length ? `${p.ver} ${partes.join(` ${p.e} `)}` : null;
}
