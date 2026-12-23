/**
 * Frivo IA, Fase 9: a PERGUNTA POR VOZ no celular do gestor, a parte pura. O ditado é o do aparelho (pt-BR, o mesmo
 * do app do técnico: components/voz/use-ditado); a resposta da pergunta feita por voz é lida em voz alta pelo próprio
 * navegador (speechSynthesis). Nada de áudio vai para o servidor: só o texto que a pessoa viu no campo.
 */

/** O máximo lido em voz alta: o começo da resposta (a lista e os detalhes ficam na tela) */
export const MAX_FALA = 400;

/** A resposta pronta para falar: sem marcação, sem link, sem a lista; corta na última frase inteira até o limite */
export function textoParaFalar(resposta: string, max = MAX_FALA): string {
  const limpo = resposta
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/https?:\/\/\S+/g, "")
    .replace(/[*_`#>|]+/g, "")
    .replace(/^\s*[-•]\s+/gm, "")
    .replace(/\s+/g, " ")
    .trim();
  if (limpo.length <= max) return limpo;
  const corte = limpo.slice(0, max);
  const fim = Math.max(corte.lastIndexOf(". "), corte.lastIndexOf("; "));
  return (fim > max / 3 ? corte.slice(0, fim + 1) : `${corte.replace(/\s+\S*$/, "")}…`).trim();
}

/** O navegador fala? (sem speechSynthesis, a resposta só aparece) */
export const podeFalar = () => typeof window !== "undefined" && "speechSynthesis" in window && typeof (window as unknown as { SpeechSynthesisUtterance?: unknown }).SpeechSynthesisUtterance === "function";

/** Lê em voz alta, em pt-BR; para o que estava falando antes. Devolve false se o aparelho não fala */
export function falar(texto: string, aoFim?: () => void): boolean {
  if (!podeFalar() || !texto) return false;
  const s = window.speechSynthesis;
  s.cancel();
  const u = new SpeechSynthesisUtterance(texto);
  u.lang = "pt-BR";
  u.onend = () => aoFim?.();
  u.onerror = () => aoFim?.();
  s.speak(u);
  return true;
}

export function pararDeFalar() {
  if (podeFalar()) window.speechSynthesis.cancel();
}
