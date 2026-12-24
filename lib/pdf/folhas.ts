import type { Desenho } from "@/lib/pdf/desenho";

/**
 * A ÚLTIMA FOLHA (docs/varredura/pdfs.md): quando ela fica com menos de um terço de conteúdo, o documento aperta os
 * espaços entre os blocos, nunca a letra, até caber numa folha a menos. Se nem assim couber, volta aos espaços normais e
 * o bloco que desce leva outro junto. A impressão do navegador segue a mesma regra (lib/documentos/folhas-impressao.ts).
 */
export const MINIMO_ULTIMA = 1 / 3;
/** Quanto fica de cada espaço, do mais folgado ao mais apertado */
export const APERTOS = [0.8, 0.7, 0.6, 0.5, 0.45, 0.4] as const;
/** A folha que cede um bloco não pode ficar vazia no lugar da última */
export const MINIMO_QUE_CEDE = 0.45;

/**
 * Até quantas folhas uma parte passa pelo ajuste. Cada tentativa desenha o arquivo inteiro de novo: o relatório do ano,
 * com 900 folhas, era desenhado até 8 vezes (46 s), e a última folha quase vazia não pesa num arquivo desse tamanho.
 */
export const MAX_FOLHAS_AJUSTE = 20;

/** O ajuste de uma parte do arquivo: a escala dos espaços, ou o ponto (de `Desenho.pontos`) que passa para a folha seguinte */
export interface AjusteFolha { aperto?: number; quebraEm?: number }
/** Por parte (as cartas de um lote têm uma numeração cada); o documento comum é a parte 0 */
export type AjustesFolhas = ReadonlyMap<number, AjusteFolha>;

/** Como ficou uma parte: as folhas, o quanto a última e a penúltima têm (0 a 1) e onde a penúltima poderia parar antes */
export interface MedidaDaParte { folhas: number; ultima: number; penultima: number; pontos: readonly { n: number; ate: number }[] }

/**
 * O ponto em que a penúltima folha para, para a última passar do terço: o que leva menos conteúdo. Se nenhum chega ao
 * terço (o que vem antes é uma linha de folha inteira), o que mais aproxima.
 */
export function pontoQueCede(m: MedidaDaParte): number | undefined {
  const cabem = m.pontos.filter((p) => p.ate >= MINIMO_QUE_CEDE);
  return ([...cabem].reverse().find((p) => m.ultima + m.penultima - p.ate >= MINIMO_ULTIMA) ?? cabem[0])?.n;
}

/**
 * Gera o documento e, com a última folha quase vazia, gera de novo com o ajuste. `gerar` desenha tudo com os ajustes
 * recebidos (vão para `documentoPadrao`) e só monta o arquivo em `salvar`, chamado uma vez.
 */
export async function comUltimaFolhaCheia<T>(gerar: (ajustes: AjustesFolhas) => Promise<{ d: Desenho; salvar: () => Promise<T> }>): Promise<T> {
  const normal = await gerar(new Map());
  const medidas = normal.d.medidas(), curtas = medidas.flatMap((m, i) => (m.folhas > 1 && m.folhas <= MAX_FOLHAS_AJUSTE && m.ultima < MINIMO_ULTIMA ? [i] : []));
  if (!curtas.length) return normal.salvar();

  const ajustes = new Map<number, AjusteFolha>();
  // Primeiro o mais apertado: a parte que nem assim cabe não precisa das outras tentativas
  const tentar = async (partes: readonly number[], aperto: number) => {
    const novas = (await gerar(new Map(partes.map((p) => [p, { aperto }] as const)))).d.medidas();
    const couberam = partes.filter((p) => novas[p].folhas < medidas[p].folhas);
    for (const p of couberam) ajustes.set(p, { aperto });
    return couberam;
  };
  let faltam = await tentar(curtas, APERTOS[APERTOS.length - 1]);
  const naoCabem = curtas.filter((p) => !faltam.includes(p));
  for (const aperto of APERTOS.slice(0, -1)) {
    if (!faltam.length) break;
    const couberam = await tentar(faltam, aperto);
    faltam = faltam.filter((p) => !couberam.includes(p));
  }
  for (const p of naoCabem) {
    const n = pontoQueCede(medidas[p]);
    if (n !== undefined) ajustes.set(p, { quebraEm: n });
  }
  if (!ajustes.size) return normal.salvar();
  // O bloco que passou de folha só vale se a última ficou mesmo mais cheia, sem abrir outra folha
  let final = await gerar(ajustes);
  const ficaram = final.d.medidas(), semEfeito = naoCabem.filter((p) => ajustes.has(p) && (ficaram[p].folhas > medidas[p].folhas || ficaram[p].ultima <= medidas[p].ultima));
  if (semEfeito.length) {
    for (const p of semEfeito) ajustes.delete(p);
    final = ajustes.size ? await gerar(ajustes) : normal;
  }
  return final.salvar();
}
