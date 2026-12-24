/** A escala do mapa de calor, de poucas a muitas atividades: azul, verde, amarelo e vermelho (lib/ui/tokens › escalaCalor) */
import { escalaCalor } from "@/lib/ui/tokens";

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

/** A cor na posição 0 a 1 da escala */
export function corDoCalor(t: number): [number, number, number] {
  const x = Math.min(1, Math.max(0, t)) * (escalaCalor.length - 1), i = Math.min(escalaCalor.length - 2, Math.floor(x));
  const a = rgb(escalaCalor[i]), b = rgb(escalaCalor[i + 1]);
  return [0, 1, 2].map((k) => Math.round(a[k] + (b[k] - a[k]) * (x - i))) as [number, number, number];
}

const TABELA = Array.from({ length: 256 }, (_, i) => corDoCalor(i / 255));

/** Troca a intensidade acumulada (o alfa de cada ponto) pela cor da escala */
export function pintarCalor(pontos: Uint8ClampedArray): void {
  for (let i = 0; i < pontos.length; i += 4) {
    const forca = pontos[i + 3];
    if (!forca) continue;
    [pontos[i], pontos[i + 1], pontos[i + 2]] = TABELA[forca];
    // As ruas continuam visíveis por baixo, mesmo no vermelho
    pontos[i + 3] = Math.min(190, 40 + forca);
  }
}
