/**
 * Há quanto tempo o aparelho não fala com o servidor (decisão do Edione, 22/12/2026). Sem contato, o aparelho não fica
 * sabendo que o login foi bloqueado: com 7 dias, o app pede nova entrada; do 5º em diante, avisa. Só a TELA fecha: a fila,
 * as fotos e o checklist guardados ficam como estão e sobem sozinhos depois da entrada.
 */
export const CHAVE_CONTATO = "ultimoContato";
export const DIAS_AVISO_CONTATO = 5;
export const DIAS_NOVA_ENTRADA = 7;
const DIA_MS = 86_400_000;

export interface Contato {
  /** A última resposta do servidor a esta sessão (relógio do aparelho) */
  em: number;
  /** O login (`loginEm` da sessão) com que o app falou: só um login mais novo destrava */
  entrada: number | null;
  /** O maior relógio já visto: atrasar a data do aparelho não estica o prazo */
  visto: number;
}
export interface SituacaoContato { fase: "ok" | "aviso" | "entrada"; dias: number; /** Quantos dias até pedir a entrada */ faltam: number; travado: boolean }

export function situacaoContato(c: Contato, agora: number): Omit<SituacaoContato, "travado"> {
  const dias = Math.max(0, Math.floor((Math.max(agora, c.visto) - c.em) / DIA_MS));
  return { fase: dias >= DIAS_NOVA_ENTRADA ? "entrada" : dias >= DIAS_AVISO_CONTATO ? "aviso" : "ok", dias, faltam: Math.max(0, DIAS_NOVA_ENTRADA - dias) };
}

export function textoAvisoContato(s: Pick<SituacaoContato, "dias" | "faltam">): string {
  if (s.faltam === 0) return `Sem contato com o servidor há ${s.dias} dias. Nova entrada necessária.`;
  return `Sem contato com o servidor há ${s.dias} dias. Em ${s.faltam} ${s.faltam === 1 ? "dia" : "dias"}, o app pede nova entrada.`;
}
