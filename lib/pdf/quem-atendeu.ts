/**
 * "Quem atendeu" no PDF do relatório da atividade (anotação 07/12), o mesmo da página (regras em
 * lib/relatorio-os/quem-atendeu): a foto de perfil redonda (sem foto, as iniciais), o nome e a função de cada técnico
 * presente, três por linha. Com a seção "Foto de quem atendeu" desligada, só os nomes e as funções.
 */
import type { PDFImage } from "pdf-lib";
import { C, MARGEM, type Desenho } from "@/lib/pdf/desenho";
import { iniciais } from "@/lib/utils";
import { ROTULO_QUEM_ATENDEU, type PessoaQueAtendeu } from "@/lib/relatorio-os/quem-atendeu";

const POR_LINHA = 3;
/** Diâmetro da foto em pt */
const FOTO = 28;
const ALTURA_ROTULO = 14;
/** A função quebra em até 2 linhas (nada cortado com reticências: "Técnico de refrigeração · responsável") */
const MAX_LINHAS_FUNCAO = 2;
const TAM_NOME = 9, TAM_FUNCAO = 8, ENTRE_LINHAS = 10;

export interface QuemAtendeuPdf {
  pessoas: PessoaQueAtendeu[];
  /** O nome da equipe ("Equipe Norte"), quando a atividade foi de uma equipe */
  equipe: string | null;
  comFoto: boolean;
  /** As fotos já embutidas, por técnico */
  fotos: Map<string, PDFImage>;
  /** 17/12: a foto da equipe já embutida, ao lado do nome da equipe */
  fotoEquipe?: PDFImage | null;
}

/** Diâmetro da foto da equipe em pt (cabe na linha do rótulo) */
const FOTO_EQUIPE = 12;

/** As linhas da função de cada pessoa na largura da coluna */
function linhasFuncao(d: Desenho, q: QuemAtendeuPdf, p: PessoaQueAtendeu): string[] {
  if (!p.funcao) return [];
  const larguraTexto = d.util / POR_LINHA - (q.comFoto ? FOTO + 8 : 0) - 8;
  const linhas = d.linhas(p.funcao, larguraTexto, TAM_FUNCAO);
  return linhas.length > MAX_LINHAS_FUNCAO ? [...linhas.slice(0, MAX_LINHAS_FUNCAO - 1), d.caber(linhas.slice(MAX_LINHAS_FUNCAO - 1).join(" "), larguraTexto, TAM_FUNCAO)] : linhas;
}

/** A altura de uma linha de pessoas: a foto ou o texto mais alto dela */
function alturaDaLinha(d: Desenho, q: QuemAtendeuPdf, linha: PessoaQueAtendeu[]): number {
  const texto = Math.max(...linha.map((p) => 12 + linhasFuncao(d, q, p).length * ENTRE_LINHAS));
  return Math.max(q.comFoto ? FOTO : 0, texto) + 8;
}

const emLinhas = (pessoas: PessoaQueAtendeu[]) =>
  Array.from({ length: Math.ceil(pessoas.length / POR_LINHA) }, (_, i) => pessoas.slice(i * POR_LINHA, (i + 1) * POR_LINHA));

export function alturaQuemAtendeu(d: Desenho, q: QuemAtendeuPdf | null): number {
  if (!q?.pessoas.length) return 0;
  return ALTURA_ROTULO + emLinhas(q.pessoas).reduce((t, l) => t + alturaDaLinha(d, q, l), 0) + 6;
}

/** Desenha o bloco a partir de `d.y`, na largura útil, e desce `d.y` até o fim dele */
export function desenharQuemAtendeu(d: Desenho, q: QuemAtendeuPdf | null): void {
  if (!q?.pessoas.length) return;
  const topo = d.y;
  let xRotulo = MARGEM;
  if (q.comFoto && q.equipe && q.fotoEquipe) {
    // a foto da equipe na linha do rótulo, centrada no texto de 8 pt (pdf-lib conta de baixo para cima)
    d.pagina.drawImage(q.fotoEquipe, { x: MARGEM, y: d.altura - topo - FOTO_EQUIPE + 2, width: FOTO_EQUIPE, height: FOTO_EQUIPE });
    xRotulo += FOTO_EQUIPE + 4;
  }
  d.escrever(q.equipe ?? ROTULO_QUEM_ATENDEU, xRotulo, topo, { tamanho: 8, cor: C.apoio });
  const largura = d.util / POR_LINHA;
  let y = topo + ALTURA_ROTULO;
  for (const linha of emLinhas(q.pessoas)) {
    linha.forEach((p, i) => {
      const x = MARGEM + i * largura;
      let xTexto = x;
      if (q.comFoto) {
        const foto = q.fotos.get(p.tecnicoId);
        const base = d.altura - y - FOTO; // pdf-lib conta de baixo para cima
        if (foto) {
          d.pagina.drawImage(foto, { x, y: base, width: FOTO, height: FOTO });
        } else {
          // Sem foto: as iniciais no círculo da cor da marca, como o avatar da página
          d.pagina.drawCircle({ x: x + FOTO / 2, y: base + FOTO / 2, size: FOTO / 2, color: C.acento });
          const ini = d.limpo(iniciais(p.nome));
          const tam = 10;
          d.escrever(ini, x + (FOTO - d.negrito.widthOfTextAtSize(ini, tam)) / 2, y + (FOTO - tam) / 2 + 1, { tamanho: tam, fonte: d.negrito, cor: C.branco });
        }
        xTexto = x + FOTO + 8;
      }
      const larguraTexto = largura - (xTexto - x) - 8;
      const funcao = linhasFuncao(d, q, p);
      // Com a foto, o texto centrado na altura dela
      const alturaTexto = 12 + funcao.length * ENTRE_LINHAS - 2;
      const yNome = q.comFoto ? y + Math.max(0, (FOTO - alturaTexto) / 2) : y;
      d.escrever(d.caber(p.nome, larguraTexto, TAM_NOME, d.negrito), xTexto, yNome, { tamanho: TAM_NOME, fonte: d.negrito });
      funcao.forEach((l, k) => d.escrever(l, xTexto, yNome + 12 + k * ENTRE_LINHAS, { tamanho: TAM_FUNCAO, cor: C.apoio }));
    });
    y += alturaDaLinha(d, q, linha);
  }
  d.y = topo + alturaQuemAtendeu(d, q);
}
