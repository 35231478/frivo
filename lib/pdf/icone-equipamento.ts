/**
 * O ícone do tipo de equipamento no PDF (pdf-lib): os MESMOS desenhos da tela (lib/equipamento/icones.ts), só traço,
 * na cor pedida (normalmente `C.acento`, a cor da marca), com pontas e cantos arredondados como no navegador.
 */
import { LineCapStyle, LineJoinStyle, popGraphicsState, pushGraphicsState, setLineJoin, type PDFPage, type RGB } from "pdf-lib";
import { ICONES_EQUIPAMENTO, TRACO_ICONE, iconeValido, type IconeEquipamento } from "@/lib/equipamento/icones";
import type { Desenho } from "@/lib/pdf/desenho";

/**
 * Desenha o ícone num quadrado de `tamanho` pontos com o canto de cima à esquerda em (`x`, `yTopo`), y contado do
 * topo da folha (como a classe `Desenho`). `alturaPagina` é a altura da folha (para virar o y do pdf-lib).
 * Valor fora do conjunto: o genérico.
 */
export function desenharIconeEquipamento(
  pagina: PDFPage, icone: IconeEquipamento | string | null | undefined, x: number, yTopo: number, tamanho: number, cor: RGB, alturaPagina: number,
) {
  const chave = iconeValido(icone) ?? "generico";
  const escala = tamanho / 24;
  // A junção arredondada não é opção do drawSvgPath: vale para os traços deste ícone e volta ao que era depois
  pagina.pushOperators(pushGraphicsState(), setLineJoin(LineJoinStyle.Round));
  for (const d of ICONES_EQUIPAMENTO[chave].caminhos) {
    // borderWidth no quadro 24 x 24: o drawSvgPath aplica a escala também ao traço (fica proporcional ao tamanho)
    pagina.drawSvgPath(d, { x, y: alturaPagina - yTopo, scale: escala, borderColor: cor, borderWidth: TRACO_ICONE, borderLineCap: LineCapStyle.Round });
  }
  pagina.pushOperators(popGraphicsState());
}

/** O mesmo, na folha atual de um `Desenho` (coordenadas dele: y do topo da folha) */
export function iconeNoDesenho(d: Desenho, icone: IconeEquipamento | string | null | undefined, x: number, yTopo: number, tamanho: number, cor: RGB) {
  desenharIconeEquipamento(d.pagina, icone, x, yTopo, tamanho, cor, d.altura);
}
