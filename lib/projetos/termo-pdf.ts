/**
 * PROJETOS / OBRAS (O-5, PR C) — o TERMO DE ENTREGA da obra em PDF (pdf-lib, a maquinaria de lib/pdf/desenho), em A4:
 * a empresa, a obra e o cliente no alto, a data da entrega, os equipamentos entregues (com a garantia e o start-up), as
 * pendências justificadas, a garantia da obra e o bloco de assinatura (assinado: o nome, o documento, a data e a imagem
 * da assinatura). Gerado na hora, sempre com o estado guardado do termo. NUNCA custos nem valores.
 */
import { PDFDocument, StandardFonts, type PDFImage } from "pdf-lib";
import { C, Desenho, MARGEM } from "@/lib/pdf/desenho";
import { embutirFoto } from "@/lib/pdf/imagem";
import { embutirLogo } from "@/lib/pmoc-documento-pdf";
import type { TermoEntrega } from "@/lib/projetos/entrega-server";

export interface TermoPdf { bytes: Uint8Array; paginas: number; nomeArquivo: string }

const dataBR = (iso: string | null) => (iso ? iso.slice(0, 10).split("-").reverse().join("/") : "—");

function topo(d: Desenho, t: TermoEntrega, logo: PDFImage | null) {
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
  d.escrever(d.caber(t.empresa.nome, larguraEmpresa, 11, d.negrito), x, 26, { tamanho: 11, fonte: d.negrito, cor: C.branco });
  [t.empresa.cnpj ? `CNPJ ${t.empresa.cnpj}` : null, [t.empresa.telefone, t.empresa.email].filter(Boolean).join(" · ") || null, t.empresa.endereco || null]
    .filter((l): l is string => !!l).slice(0, 3)
    .forEach((l, i) => d.escrever(d.caber(l, larguraEmpresa, 7.5), x, 42 + i * 10, { tamanho: 7.5, cor: C.branco }));
  const titulo = "Termo de entrega";
  d.escrever(titulo, d.largura - MARGEM - d.negrito.widthOfTextAtSize(titulo, 16), 26, { tamanho: 16, fonte: d.negrito, cor: C.branco });
  const sub = t.situacao === "ASSINADO" ? "Assinado" : "Para assinatura";
  d.escrever(sub, d.largura - MARGEM - d.normal.widthOfTextAtSize(sub, 9.5), 50, { tamanho: 9.5, cor: C.branco });
  d.y = 122;
  d.campos([
    { rotulo: "Obra", valor: `${t.obra.numero} — ${t.obra.titulo}` },
    { rotulo: "Cliente", valor: [t.obra.cliente, t.obra.cpfCnpj].filter(Boolean).join(" · ") },
    ...(t.obra.local ? [{ rotulo: "Local", valor: t.obra.local }] : []),
    { rotulo: "Data da entrega", valor: t.obra.dataEntrega ? dataBR(t.obra.dataEntrega) : "Na assinatura deste termo" },
  ]);
  d.paragrafo(`Declaramos entregues a obra e os equipamentos relacionados abaixo, instalados e em funcionamento, nas condições descritas neste termo.`, { tamanho: 9.5, depois: 8 });
}

function equipamentos(d: Desenho, t: TermoEntrega) {
  d.secao(1, "Equipamentos entregues");
  if (!t.equipamentos.length) { d.paragrafo("Nenhum equipamento cadastrado na obra.", { cor: C.apoio, depois: 8 }); return; }
  const u = d.util;
  d.tabela(
    [
      { titulo: "Tipo", largura: 64 }, { titulo: "Marca e modelo", largura: u - 64 - 52 - 62 - 50 - 72 - 58 - 68 }, { titulo: "Capacidade", largura: 52 },
      { titulo: "Nº de série", largura: 62 }, { titulo: "TAG", largura: 50 }, { titulo: "Ambiente", largura: 72 }, { titulo: "Garantia até", largura: 58 },
      { titulo: "Start-up", largura: 68 },
    ],
    t.equipamentos.map((e) => [e.tipo ?? "—", `${e.marca} ${e.modelo}`, e.capacidade ?? "—", e.numeroSerie ?? "—", e.tag ?? "—", e.ambiente ?? "—", dataBR(e.garantiaAte), e.startup]),
    { tamanho: 7.5 },
  );
}

function pendencias(d: Desenho, t: TermoEntrega, n: number) {
  d.secao(n, "Pendências justificadas");
  d.tabela([{ titulo: "Pendência", largura: d.util / 2 }, { titulo: "Justificativa", largura: d.util / 2 }], t.pendenciasJustificadas.map((p) => [p.descricao, p.justificativa]));
}

function garantia(d: Desenho, t: TermoEntrega, n: number) {
  d.secao(n, "Garantia da obra");
  if (!t.garantia) { d.paragrafo("Sem garantia da obra. Valem as garantias dos fabricantes informadas na tabela dos equipamentos.", { tamanho: 9.5, depois: 8 }); return; }
  const m = t.garantia.meses;
  d.paragrafo(`${m} ${m === 1 ? "mês" : "meses"} contados da entrega, até ${dataBR(t.garantia.ate)}${t.garantia.prevista ? " (se assinado hoje)" : ""}. Os equipamentos com garantia do fabricante seguem a data informada na tabela.`, { tamanho: 9.5, depois: 8 });
}

function assinatura(d: Desenho, t: TermoEntrega, n: number, imagem: PDFImage | null) {
  d.secao(n, "Assinatura do cliente");
  d.garantir(120);
  const a = t.assinatura;
  if (a) {
    const quando = a.assinadoEm ? new Date(a.assinadoEm).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" }) : "—";
    d.paragrafo(`Assinado por ${a.nome ?? "—"}${a.documento ? ` (${a.documento})` : ""} em ${quando}, ${a.origem === "LINK" ? "pelo link eletrônico" : "no documento anexado pela empresa"}.`, { tamanho: 9.5, depois: 6 });
    if (imagem) {
      const escala = Math.min(200 / imagem.width, 70 / imagem.height);
      const w = imagem.width * escala, h = imagem.height * escala;
      d.pagina.drawImage(imagem, { x: MARGEM, y: d.altura - d.y - h, width: w, height: h });
      d.y += h + 4;
      d.reta(MARGEM, d.y, MARGEM + 220, d.y, C.borda);
      d.y += 10;
    }
    return;
  }
  d.y += 40;
  d.reta(MARGEM, d.y, MARGEM + 240, d.y, C.borda);
  d.escrever("Nome, documento e assinatura do cliente", MARGEM, d.y + 4, { tamanho: 8, cor: C.apoio });
  d.reta(MARGEM + 290, d.y, d.largura - MARGEM, d.y, C.borda);
  d.escrever("Data", MARGEM + 290, d.y + 4, { tamanho: 8, cor: C.apoio });
  d.y += 20;
}

export async function gerarPdfTermo(t: TermoEntrega): Promise<TermoPdf> {
  const doc = await PDFDocument.create();
  doc.setTitle(`${t.obra.numero} — Termo de entrega`); doc.setAuthor(t.empresa.nome); doc.setSubject("Termo de entrega da obra");
  doc.setCreator("Frivo"); doc.setProducer("Frivo"); doc.setLanguage("pt-BR");
  const d = new Desenho(doc, await doc.embedFont(StandardFonts.Helvetica), await doc.embedFont(StandardFonts.HelveticaBold),
    { empresa: t.empresa.nome, titulo: `${t.obra.numero} · Termo de entrega`, geradoEm: dataBR(t.emitidoEm) });
  topo(d, t, await embutirLogo(doc, t.empresa.logo));
  equipamentos(d, t);
  let n = 2;
  if (t.pendenciasJustificadas.length) pendencias(d, t, n++);
  garantia(d, t, n++);
  assinatura(d, t, n++, await embutirFoto(doc, t.assinatura?.assinaturaUrl));
  d.rodapes(d.paginas.length);
  return { bytes: await doc.save(), paginas: doc.getPageCount(), nomeArquivo: t.nomeArquivo };
}
