/**
 * G1 (teste de campo de 19/12): o resumo da conclusão pela IA, no aparelho. O Concluir abre SEMPRE com o texto de base
 * (lib/relatorio-os/resumo-cliente, montado no aparelho, sem sinal também). Com sinal e com tudo o que o aparelho
 * gravou já no servidor (a IA lê o que está gravado lá), o app pede o texto da IA uma vez; ele entra no lugar do de
 * base só se o técnico ainda não mexeu no resumo (nem marcou "Revisei o resumo"). Sem resposta no prazo, erro ou sem
 * a IA: fica o de base, sem aviso de erro (o técnico conclui do mesmo jeito).
 *
 * O texto da IA fica guardado na sessão do aparelho com o texto de base de quando foi pedido: reabrir o Concluir com os
 * mesmos dados não pede de novo; com outro texto de base (algo mudou na OS), não vale mais.
 */
import { buscarComPrazo } from "@/lib/tecnico/buscar-com-prazo";

/** O prazo do pedido: passou, fica o texto de base */
export const PRAZO_RESUMO_IA_MS = 25_000;

/** O texto da IA (null = sem resposta útil: sem sinal, erro, sem a IA, nada a resumir) */
export async function pedirResumoConclusaoIA(atividadeId: string, fazer: typeof fetch = fetch): Promise<string | null> {
  try {
    const res = await buscarComPrazo(`/api/tecnico/atividades/${encodeURIComponent(atividadeId)}/resumo-conclusao`, { method: "POST" }, PRAZO_RESUMO_IA_MS, fazer);
    if (!res.ok) return null;
    const corpo = await res.json().catch(() => null);
    const texto = typeof corpo?.texto === "string" ? corpo.texto.trim() : "";
    return texto || null;
  } catch {
    return null;
  }
}

const CHAVE = "frivo:resumo-ia:";

/** O texto da IA guardado para esta atividade, se foi pedido com o MESMO texto de base */
export function resumoIaGuardado(atividadeId: string, base: string): string | null {
  try {
    const v = JSON.parse(globalThis.sessionStorage?.getItem(`${CHAVE}${atividadeId}`) ?? "null");
    return v && v.base === base && typeof v.texto === "string" && v.texto ? v.texto : null;
  } catch { return null; }
}

export function guardarResumoIa(atividadeId: string, base: string, texto: string | null): void {
  try {
    if (texto === null) globalThis.sessionStorage?.removeItem(`${CHAVE}${atividadeId}`);
    else globalThis.sessionStorage?.setItem(`${CHAVE}${atividadeId}`, JSON.stringify({ base, texto }));
  } catch { /* sem armazenamento */ }
}
