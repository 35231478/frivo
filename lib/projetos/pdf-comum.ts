/**
 * O que os PDFs da obra têm em comum (aditivo, termo de entrega, boletim de medição e relatório): o documento no padrão
 * (lib/pdf/timbre), o quadro da obra e do cliente e a assinatura do cliente.
 */
import { PDFDocument, type PDFImage } from "pdf-lib";
import { C, MARGEM, type Desenho } from "@/lib/pdf/desenho";
import type { AjustesFolhas } from "@/lib/pdf/folhas";
import { documentoPadrao, timbre, type DocumentoPadrao } from "@/lib/pdf/timbre";
import { empresaDoPdf, type empresaDaObra } from "@/lib/projetos/cabecalho-documento";

export const dataBR = (iso: string | null) => (iso ? iso.slice(0, 10).split("-").reverse().join("/") : "—");
export const dataHoraBR = (iso: string) => new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });

export interface ObraDoPdf { numero: string; titulo: string; cliente: string; cpfCnpj: string; local: string | null }

/** Abre o documento da obra: o timbre (com o número da obra e a situação) e o quadro com a obra e o cliente */
export async function abrirPdfDaObra(o: {
  empresa: ReturnType<typeof empresaDaObra>; obra: ObraDoPdf; nome: string; titulo?: string; emitidoEm: string; paisagem?: boolean;
  direita: readonly (readonly [string, string])[]; campos?: { rotulo: string; valor: string }[]; ajustes: AjustesFolhas;
}): Promise<{ doc: PDFDocument; padrao: DocumentoPadrao; d: Desenho }> {
  const doc = await PDFDocument.create();
  doc.setTitle(`${o.obra.numero} — ${o.nome}`); doc.setAuthor(o.empresa.nome); doc.setSubject(o.nome);
  doc.setCreator("Frivo"); doc.setProducer("Frivo"); doc.setLanguage("pt-BR");
  const padrao = await documentoPadrao(doc, empresaDoPdf(o.empresa), `${o.nome} da obra ${o.obra.numero}`, dataBR(o.emitidoEm), o.ajustes), { d } = padrao;
  d.novaPagina(!!o.paisagem);
  timbre(padrao, o.titulo ?? o.nome, { rotulo: "Obra Nº", numero: o.obra.numero, linhas: o.direita });
  d.campos([
    { rotulo: "Obra", valor: o.obra.titulo },
    { rotulo: "Cliente", valor: [o.obra.cliente, o.obra.cpfCnpj].filter(Boolean).join(" · ") },
    ...(o.obra.local ? [{ rotulo: "Local", valor: o.obra.local }] : []),
    ...(o.campos ?? []),
  ], { colunas: o.paisagem ? 3 : 2 });
  return { doc, padrao, d };
}

/** A altura do bloco da assinatura, para manter junto o que vem antes dele */
export const alturaAssinatura = (assinado: boolean, comImagem: boolean) => 30 + (assinado ? 2 * 14 + 6 + (comImagem ? 112 : 0) : 70);

/** A assinatura do cliente, inteira na mesma folha: quem assinou, com a imagem; sem ela, as linhas para assinar */
export function assinaturaDoCliente(d: Desenho, titulo: string, texto: string | null, imagem: PDFImage | null, assinante: { nome: string | null; documento: string | null } | null) {
  d.manterJunto(alturaAssinatura(!!texto, !!imagem));
  d.titulo(titulo);
  if (!texto) {
    d.y += 36;
    d.reta(MARGEM, d.y, MARGEM + 300, d.y, C.texto, 0.75);
    d.escrever("Nome, documento e assinatura do cliente", MARGEM, d.y + 5, { tamanho: 8.25, cor: C.apoio });
    d.reta(MARGEM + 340, d.y, d.largura - MARGEM, d.y, C.texto, 0.75);
    d.escrever("Data", MARGEM + 340, d.y + 5, { tamanho: 8.25, cor: C.apoio });
    d.y += 22;
    return;
  }
  d.paragrafo(texto, { tamanho: 9.5, depois: 6 });
  if (!imagem) return;
  const escala = Math.min(200 / imagem.width, 62 / imagem.height), w = imagem.width * escala, h = imagem.height * escala;
  d.pagina.drawImage(imagem, { x: MARGEM, y: d.altura - d.y - h, width: w, height: h });
  d.y += h + 2;
  d.reta(MARGEM, d.y, MARGEM + 240, d.y, C.texto, 0.75);
  d.y += 5;
  for (const l of d.linhasDePartes([assinante?.nome, assinante?.documento].filter(Boolean).join(" · "), 240, 8.25)) { d.escrever(l, MARGEM, d.y, { tamanho: 8.25, cor: C.apoio }); d.y += 11; }
  d.espaco(6);
}
