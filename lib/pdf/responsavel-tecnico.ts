/**
 * R18 (REL-4453) no PDF: o bloco "Responsável técnico" no fim do relatório da atividade, o mesmo da página
 * (regras em lib/relatorio-os/responsavel-tecnico). Na metade esquerda: a assinatura desenhada SÓ quando foi
 * capturada (sem rubrica no lugar), o nome, o registro/ART ou a função, e quando concluiu. O código de verificação
 * vem logo depois, no bloco com o QR (lib/relatorio-atividade-pdf › verificacaoPdf).
 */
import type { PDFImage } from "pdf-lib";
import { C, MARGEM, type Desenho } from "@/lib/pdf/desenho";
import type { ResponsavelTecnico } from "@/lib/relatorio-os/responsavel-tecnico";

/** Altura da assinatura (quando há) acima do nome */
const AREA_ASSINATURA = 42;

/** A altura do bloco: título, assinatura (só a capturada), nome, detalhe e conclusão */
export function alturaResponsavelTecnico(r: ResponsavelTecnico | null, assinatura: PDFImage | null): number {
  if (!r) return 0;
  return 16 + (assinatura ? AREA_ASSINATURA + 4 : 0) + 13 + (r.detalhe ? 11 : 0) + (r.conclusao ? 11 : 0) + 8;
}

/** Desenha o bloco a partir de `d.y`, na largura `largura` (a metade da folha quando o cliente assina ao lado) */
export function desenharResponsavelTecnico(d: Desenho, r: ResponsavelTecnico | null, assinatura: PDFImage | null, largura: number): void {
  if (!r) return;
  const topo = d.y;
  d.escrever("RESPONSÁVEL TÉCNICO", MARGEM, topo, { tamanho: 7.5, fonte: d.negrito, cor: C.apoio });
  let y = topo + 16;
  if (assinatura) {
    const esc = Math.min(largura / assinatura.width, AREA_ASSINATURA / assinatura.height);
    d.pagina.drawImage(assinatura, { x: MARGEM, y: d.altura - y - AREA_ASSINATURA, width: assinatura.width * esc, height: assinatura.height * esc });
    y += AREA_ASSINATURA + 4;
  }
  d.escrever(d.caber(r.nome, largura, 10, d.negrito), MARGEM, y, { tamanho: 10, fonte: d.negrito });
  y += 13;
  if (r.detalhe) { d.escrever(d.caber(r.detalhe, largura, 8), MARGEM, y, { tamanho: 8, cor: C.apoio }); y += 11; }
  if (r.conclusao) { d.escrever(d.caber(r.conclusao, largura, 8), MARGEM, y, { tamanho: 8, cor: C.apoio }); y += 11; }
  d.y = topo + alturaResponsavelTecnico(r, assinatura);
}
