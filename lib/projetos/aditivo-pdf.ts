/**
 * PROJETOS / OBRAS (O-6, PR A) — o ADITIVO DO CONTRATO em PDF (pdf-lib, a maquinaria de lib/pdf/desenho), em A4: a
 * empresa, a obra e o cliente no alto, o motivo, os itens novos, as alterações de quantidade, o valor do contrato antes e
 * depois, o prazo e a aprovação (nome, documento, data e a assinatura). Gerado na hora, com o estado guardado. NUNCA
 * custos.
 */
import { PDFDocument, StandardFonts, type PDFImage } from "pdf-lib";
import { C, Desenho, MARGEM } from "@/lib/pdf/desenho";
import { embutirFoto } from "@/lib/pdf/imagem";
import { linhasDaEmpresa } from "@/lib/projetos/cabecalho-documento";
import { embutirLogo } from "@/lib/pmoc-documento-pdf";
import { reais, textoNumero } from "@/lib/projetos/planilha";
import { textoTipos } from "@/lib/projetos/aditivo";
import type { DocumentoAditivo } from "@/lib/projetos/aditivo-server";

export interface AditivoPdf { bytes: Uint8Array; paginas: number; nomeArquivo: string }

const dataBR = (iso: string | null) => (iso ? iso.slice(0, 10).split("-").reverse().join("/") : "—");
const sinal = (v: number) => `${v < 0 ? "−" : v > 0 ? "+" : ""}${reais(Math.abs(v))}`;
const qtd = (v: number) => `${v < 0 ? "−" : v > 0 ? "+" : ""}${textoNumero(Math.abs(v))}`;

function topo(d: Desenho, a: DocumentoAditivo, logo: PDFImage | null) {
  d.novaPagina();
  d.caixa(0, 0, d.largura, 104, C.acento);
  let x = MARGEM;
  if (logo) {
    const escala = Math.min(96 / logo.width, 40 / logo.height);
    const w = logo.width * escala, h = logo.height * escala;
    d.caixa(MARGEM, 22, w + 12, h + 12, C.branco);
    d.pagina.drawImage(logo, { x: MARGEM + 6, y: d.altura - 28 - h, width: w, height: h });
    x = MARGEM + w + 24;
  }
  const larguraEmpresa = d.largura * 0.55 - x;
  d.escrever(d.caber(a.empresa.nome, larguraEmpresa, 11, d.negrito), x, 26, { tamanho: 11, fonte: d.negrito, cor: C.branco });
  linhasDaEmpresa(d, a.empresa, larguraEmpresa, 7.5)
    .forEach((l, i) => d.escrever(l, x, 42 + i * 10, { tamanho: 7.5, cor: C.branco }));
  const titulo = `${a.aditivo.titulo} ao contrato`;
  d.escrever(titulo, d.largura - MARGEM - d.negrito.widthOfTextAtSize(titulo, 16), 26, { tamanho: 16, fonte: d.negrito, cor: C.branco });
  // Quem lê é o cliente: "Enviado ao cliente" é a situação vista do escritório
  const situacao = a.situacao === "ENVIADO" ? "Aguardando aprovação" : a.situacaoRotulo;
  d.escrever(situacao, d.largura - MARGEM - d.normal.widthOfTextAtSize(situacao, 9.5), 50, { tamanho: 9.5, cor: C.branco });
  d.y = 122;
  d.campos([
    { rotulo: "Obra", valor: `${a.obra.numero} — ${a.obra.titulo}` },
    { rotulo: "Cliente", valor: [a.obra.cliente, a.obra.cpfCnpj].filter(Boolean).join(" · ") },
    ...(a.obra.local ? [{ rotulo: "Local", valor: a.obra.local }] : []),
    { rotulo: "Data", valor: dataBR(a.aditivo.data) },
    { rotulo: "Tipo", valor: textoTipos(a.aditivo.tipos) },
  ]);
  d.secao(1, "Motivo");
  d.paragrafo(a.aditivo.motivo, { tamanho: 9.5, depois: 8 });
}

export async function gerarPdfAditivo(a: DocumentoAditivo): Promise<AditivoPdf> {
  const doc = await PDFDocument.create();
  doc.setTitle(`${a.obra.numero} — ${a.aditivo.titulo}`); doc.setAuthor(a.empresa.nome); doc.setSubject("Aditivo ao contrato da obra");
  doc.setCreator("Frivo"); doc.setProducer("Frivo"); doc.setLanguage("pt-BR");
  const d = new Desenho(doc, await doc.embedFont(StandardFonts.Helvetica), await doc.embedFont(StandardFonts.HelveticaBold),
    { empresa: a.empresa.nome, titulo: `${a.obra.numero} · ${a.aditivo.titulo}`, geradoEm: dataBR(a.emitidoEm) });
  topo(d, a, await embutirLogo(doc, a.empresa.logo));
  let n = 2;
  const u = d.util;
  if (a.novos.length) {
    d.secao(n++, "Itens novos");
    d.tabela(
      [{ titulo: "Capítulo", largura: 90 }, { titulo: "Código", largura: 44 }, { titulo: "Descrição", largura: u - 90 - 44 - 30 - 52 - 70 - 74 }, { titulo: "Un.", largura: 30 },
        { titulo: "Qtd.", largura: 52, direita: true }, { titulo: "Preço unit.", largura: 70, direita: true }, { titulo: "Total", largura: 74, direita: true, negrito: true }],
      a.novos.map((l) => [l.capitulo ?? "—", l.codigo ?? "—", l.descricao, l.unidade ?? "—", textoNumero(l.quantidade), reais(l.valorUnitario), reais(l.valor)]),
      { tamanho: 7.5 },
    );
  }
  if (a.alteracoes.length) {
    d.secao(n++, "Acréscimos e supressões");
    d.tabela(
      [{ titulo: "Código", largura: 44 }, { titulo: "Descrição", largura: u - 44 - 30 - 54 - 54 - 54 - 64 - 70 }, { titulo: "Un.", largura: 30 },
        { titulo: "Contratado", largura: 54, direita: true }, { titulo: "Diferença", largura: 54, direita: true }, { titulo: "Nova qtd.", largura: 54, direita: true },
        { titulo: "Preço unit.", largura: 64, direita: true }, { titulo: "Valor", largura: 70, direita: true, negrito: true }],
      a.alteracoes.map((l) => [l.codigo ?? "—", l.descricao, l.unidade ?? "—", textoNumero(l.quantidadeAnterior), qtd(l.quantidade), textoNumero(l.quantidadeNova), reais(l.valorUnitario), sinal(l.valor)]),
      { tamanho: 7.5 },
    );
  }
  d.secao(n++, "Valor e prazo");
  d.campos([
    ...(a.valores.contratoAntes !== null ? [{ rotulo: "Valor do contrato antes deste aditivo", valor: reais(a.valores.contratoAntes) }] : []),
    { rotulo: "Este aditivo", valor: sinal(a.valores.aditivo) },
    ...(a.valores.contratoDepois !== null ? [{ rotulo: "Valor do contrato com este aditivo", valor: reais(a.valores.contratoDepois) }] : []),
    ...(a.prazo ? [{ rotulo: "Prazo final", valor: a.prazo.anterior ? `De ${dataBR(a.prazo.anterior)} para ${dataBR(a.prazo.novo)}` : dataBR(a.prazo.novo) }] : []),
  ]);
  if (a.aditivo.observacao) d.paragrafo(a.aditivo.observacao, { tamanho: 9, depois: 8 });
  d.secao(n++, "Aprovação do cliente");
  d.garantir(120);
  const ap = a.aprovacao;
  if (ap) {
    const quando = new Date(ap.em).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });
    d.paragrafo(`Aprovado por ${ap.nome ?? "—"}${ap.documento ? ` (${ap.documento})` : ""} em ${quando}, ${ap.origem === "LINK" ? "pelo link eletrônico" : "no documento anexado pela empresa"}.`, { tamanho: 9.5, depois: 6 });
    const imagem = await embutirFoto(doc, ap.assinaturaUrl);
    if (imagem) {
      const escala = Math.min(200 / imagem.width, 70 / imagem.height);
      const w = imagem.width * escala, h = imagem.height * escala;
      d.pagina.drawImage(imagem, { x: MARGEM, y: d.altura - d.y - h, width: w, height: h });
      d.y += h + 4;
      d.reta(MARGEM, d.y, MARGEM + 220, d.y, C.borda);
      d.y += 10;
    }
  } else {
    d.y += 40;
    d.reta(MARGEM, d.y, MARGEM + 240, d.y, C.borda);
    d.escrever("Nome, documento e assinatura do cliente", MARGEM, d.y + 4, { tamanho: 8, cor: C.apoio });
    d.reta(MARGEM + 290, d.y, d.largura - MARGEM, d.y, C.borda);
    d.escrever("Data", MARGEM + 290, d.y + 4, { tamanho: 8, cor: C.apoio });
    d.y += 20;
  }
  d.rodapes(d.paginas.length);
  return { bytes: await doc.save(), paginas: doc.getPageCount(), nomeArquivo: a.nomeArquivo };
}
