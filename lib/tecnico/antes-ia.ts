/**
 * Frivo IA no app, PR2 do "Antes de começar": o texto curto do modelo, no aparelho. O bloco abre SEMPRE com o texto
 * das regras (vem no retrato, sem sinal também). Com sinal, ao abrir o bloco pela primeira vez, se alguma linha tem
 * texto livre cortado, o app pede a versão curta UMA vez. Ela entra no lugar só se a marca das linhas do servidor for
 * a do retrato do aparelho. Sem resposta no prazo, erro, limite ou sem a IA: fica o texto da regra, sem aviso.
 *
 * A resposta fica guardada no aparelho (localStorage) com a marca das linhas: reabrir a OS, ou o app sem sinal, mostra
 * o texto curto sem pedir de novo; com outra marca (algo mudou no local), não vale mais.
 */
import { buscarComPrazo } from "@/lib/tecnico/buscar-com-prazo";
import type { LinhaAntes } from "@/lib/tecnico/antes-de-comecar";

/** O prazo do pedido: passou, fica o texto da regra */
export const PRAZO_ANTES_IA_MS = 20_000;
const CHAVE = "frivo:antes-ia:";
/** Quantas OS o aparelho guarda (as mais velhas saem) */
export const MAX_ANTES_GUARDADOS = 30;

const linhasValidas = (v: unknown): v is LinhaAntes[] =>
  Array.isArray(v) && v.length > 0 && v.length <= 3 && v.every((l) => l && typeof l.texto === "string" && typeof l.assunto === "string");

/** As linhas do servidor (null = sem resposta útil) e a marca das linhas de regra de onde vieram */
export async function pedirAntesIA(atividadeId: string, fazer: typeof fetch = fetch): Promise<{ base: string; linhas: LinhaAntes[] } | null> {
  try {
    const res = await buscarComPrazo(`/api/tecnico/atividades/${encodeURIComponent(atividadeId)}/antes-de-comecar`, { method: "POST" }, PRAZO_ANTES_IA_MS, fazer);
    if (!res.ok) return null;
    const corpo = await res.json().catch(() => null);
    return typeof corpo?.base === "string" && linhasValidas(corpo.linhas) ? { base: corpo.base, linhas: corpo.linhas } : null;
  } catch {
    return null;
  }
}

/** As linhas curtas guardadas para esta atividade, se vieram das MESMAS linhas de regra */
export function antesIaGuardado(atividadeId: string, marca: string): LinhaAntes[] | null {
  try {
    const v = JSON.parse(globalThis.localStorage?.getItem(`${CHAVE}${atividadeId}`) ?? "null");
    return v && v.marca === marca && linhasValidas(v.linhas) ? v.linhas : null;
  } catch { return null; }
}

export function guardarAntesIa(atividadeId: string, marca: string, linhas: LinhaAntes[]): void {
  try {
    const ls = globalThis.localStorage;
    if (!ls) return;
    ls.setItem(`${CHAVE}${atividadeId}`, JSON.stringify({ marca, linhas, em: Date.now() }));
    // Só as mais recentes ficam
    const chaves = Array.from({ length: ls.length }, (_, i) => ls.key(i)).filter((k): k is string => !!k?.startsWith(CHAVE));
    if (chaves.length <= MAX_ANTES_GUARDADOS) return;
    const em = (k: string) => { try { return Number(JSON.parse(ls.getItem(k) ?? "{}").em) || 0; } catch { return 0; } };
    chaves.sort((a, b) => em(a) - em(b)).slice(0, chaves.length - MAX_ANTES_GUARDADOS).forEach((k) => ls.removeItem(k));
  } catch { /* sem armazenamento */ }
}
