/**
 * PROJETOS / OBRAS (D-66) — preencher o cadastro em lote sem digitar linha por linha. Regras PURAS (sem banco, sem React):
 * colar uma coluna (ou várias) da planilha e seguir a numeração da TAG nas linhas de baixo.
 */
import { linhaVazia, MAX_LINHAS_LOTE, type LinhaEquipamento } from "@/lib/projetos/entrega";

export type CampoColavel = Exclude<keyof LinhaEquipamento, "itemId" | "descricaoItem" | "tipoEquipamentoId">;

/**
 * O texto copiado de uma planilha (colunas por TAB, linhas por quebra), a partir do campo e da linha onde foi colado. A
 * célula vazia não apaga o que já está na grade. Sobrando valor, a grade ganha linhas até o limite do lote.
 * null = um valor só: a colagem comum do campo serve.
 */
export function colarNaGrade(linhas: readonly LinhaEquipamento[], i: number, campo: CampoColavel, texto: string, campos: readonly { chave: CampoColavel; max: number }[]):
  { linhas: LinhaEquipamento[]; preenchidas: number; novas: number; fora: number } | null {
  const celulas = texto.replace(/\r\n?/g, "\n").replace(/\n+$/, "").split("\n").map((l) => l.split("\t").map((c) => c.trim()));
  if (celulas.length < 2 && celulas[0].length < 2) return null;
  const c0 = campos.findIndex((c) => c.chave === campo);
  const cabem = celulas.slice(0, Math.max(0, MAX_LINHAS_LOTE - i));
  const r = [...linhas];
  while (r.length < i + cabem.length) r.push(linhaVazia());
  cabem.forEach((valores, k) => {
    const novo = { ...r[i + k] };
    valores.forEach((v, j) => { const alvo = campos[c0 + j]; if (alvo && v) novo[alvo.chave] = v.slice(0, alvo.max); });
    r[i + k] = novo;
  });
  return { linhas: r, preenchidas: cabem.length, novas: r.length - linhas.length, fora: celulas.length - cabem.length };
}

/** A TAG `n` posições depois, pelo último número dela: "EV-3-09" → "EV-3-10"; sem número, null */
export function tagSeguinte(tag: string, n: number): string | null {
  const m = /^(.*?)(\d+)(\D*)$/.exec(tag.trim());
  if (!m || m[2].length > 15) return null;
  return m[1] + String(Number(m[2]) + n).padStart(m[2].length, "0") + m[3];
}

/** As linhas que seguem a TAG da linha `i`: as de baixo do mesmo item do contrato, até a primeira que já tem TAG */
function linhasSemTag(linhas: readonly LinhaEquipamento[], i: number): number[] {
  const o = linhas[i], r: number[] = [];
  for (let j = i + 1; o && j < linhas.length && linhas[j].descricaoItem === o.descricaoItem && !linhas[j].patrimonio.trim(); j++) r.push(j);
  return r;
}
/** Há sequência a fazer a partir da linha: a TAG termina em número e a linha de baixo está sem TAG */
export const podeSeguirTag = (linhas: readonly LinhaEquipamento[], i: number) => !!tagSeguinte(linhas[i]?.patrimonio ?? "", 1) && linhasSemTag(linhas, i).length > 0;
/** A TAG em sequência nas linhas de baixo. A TAG já preenchida não muda: cada andar pode começar a sua */
export function seguirTag(linhas: readonly LinhaEquipamento[], i: number): LinhaEquipamento[] {
  const alvo = new Map(linhasSemTag(linhas, i).map((j, k) => [j, tagSeguinte(linhas[i].patrimonio, k + 1)]));
  return linhas.map((l, j) => (alvo.get(j) ? { ...l, patrimonio: alvo.get(j)!.slice(0, 80) } : l));
}
