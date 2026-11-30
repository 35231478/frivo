/**
 * PROJETOS / OBRAS (O-4, PR B) — o BOLETIM DE MEDIÇÃO em PDF (pdf-lib, a maquinaria de lib/pdf/desenho), numa folha
 * deitada: a empresa e a obra no alto, a tabela por capítulo (contratado, anterior, período, acumulado e saldo), o
 * total, os valores (bruto, entrada, retenção, líquido) e a aprovação; em anexo, as OS do período (o número abre o
 * relatório de cada uma) e o avanço de cada etapa. Nunca custos. Com o diário escolhido no envio, a seção "Diário de
 * obra" do período da medição (lib/projetos/diario-pdf).
 */
import { PDFDocument, StandardFonts, type PDFImage } from "pdf-lib";
import { C, Desenho, MARGEM } from "@/lib/pdf/desenho";
import { embutirFoto } from "@/lib/pdf/imagem";
import { embutirLogo } from "@/lib/pmoc-documento-pdf";
import { reais, textoNumero } from "@/lib/projetos/planilha";
import type { Boletim, LinhaBoletim, TotaisBoletim } from "@/lib/projetos/medicao-aprovacao-server";
import { secaoDiarioPdf, type LerFotoDiario } from "@/lib/projetos/diario-pdf";
import { imagemFotoDiario } from "@/lib/projetos/diario-server";

export interface BoletimPdf { bytes: Uint8Array; paginas: number; nomeArquivo: string }

const dataBR = (iso: string) => iso.slice(0, 10).split("-").reverse().join("/");
const pct = (n: number) => `${n.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%`;

function topo(d: Desenho, b: Boletim, logo: PDFImage | null) {
  d.novaPagina(true);
  d.caixa(0, 0, d.largura, 118, C.acento);
  let x = MARGEM;
  if (logo) {
    const escala = Math.min(110 / logo.width, 44 / logo.height);
    const w = logo.width * escala, h = logo.height * escala;
    d.caixa(MARGEM, 24, w + 14, h + 14, C.branco);
    d.pagina.drawImage(logo, { x: MARGEM + 7, y: d.altura - 31 - h, width: w, height: h });
    x = MARGEM + w + 28;
  }
  const larguraEmpresa = d.largura / 2 - x;
  d.escrever(d.caber(b.empresa.nome, larguraEmpresa, 12, d.negrito), x, 30, { tamanho: 12, fonte: d.negrito, cor: C.branco });
  [b.empresa.cnpj ? `CNPJ ${b.empresa.cnpj}` : null, [b.empresa.telefone, b.empresa.email].filter(Boolean).join(" · ") || null, b.empresa.endereco || null]
    .filter((l): l is string => !!l).slice(0, 3)
    .forEach((l, i) => d.escrever(d.caber(l, larguraEmpresa, 8), x, 47 + i * 11, { tamanho: 8, cor: C.branco }));
  const titulo = `Boletim de medição · ${b.medicao.titulo}`;
  const tw = d.negrito.widthOfTextAtSize(titulo, 18);
  d.escrever(titulo, d.largura - MARGEM - tw, 30, { tamanho: 18, fonte: d.negrito, cor: C.branco });
  const periodo = `Período ${b.medicao.periodo}`;
  d.escrever(periodo, d.largura - MARGEM - d.normal.widthOfTextAtSize(periodo, 11), 56, { tamanho: 11, cor: C.branco });
  const situacao = b.situacaoRotulo;
  d.escrever(situacao, d.largura - MARGEM - d.negrito.widthOfTextAtSize(situacao, 9), 76, { tamanho: 9, fonte: d.negrito, cor: C.branco });
  d.y = 136;
  d.campos([
    { rotulo: "Obra", valor: `${b.obra.numero} — ${b.obra.titulo}` },
    { rotulo: "Cliente", valor: [b.obra.cliente, b.obra.cpfCnpj].filter(Boolean).join(" · ") },
    ...(b.obra.local ? [{ rotulo: "Local", valor: b.obra.local }] : []),
  ], { colunas: 3 });
}

function colunas(d: Desenho) {
  const fixas = [{ titulo: "Código", largura: 52 }, { titulo: "Un.", largura: 34 }, { titulo: "Qtd. período", largura: 62, direita: true },
    { titulo: "Contratado", largura: 78, direita: true }, { titulo: "Anterior", largura: 78, direita: true }, { titulo: "Período", largura: 78, direita: true, negrito: true },
    { titulo: "Acumulado", largura: 78, direita: true }, { titulo: "Acum. %", largura: 50, direita: true }, { titulo: "Saldo", largura: 74, direita: true }];
  const usado = fixas.reduce((s, c) => s + c.largura, 0);
  return [fixas[0], { titulo: "Descrição", largura: d.util - usado }, ...fixas.slice(1)];
}
const valoresLinha = (t: TotaisBoletim) => [reais(t.contratado), reais(t.anterior), reais(t.periodo), reais(t.acumulado)];

function tabela(d: Desenho, b: Boletim) {
  const cols = colunas(d);
  const varios = b.capitulos.length > 1;
  for (const c of b.capitulos) {
    if (varios) {
      d.garantir(60);
      d.paragrafo(c.nome, { tamanho: 10, fonte: d.negrito, depois: 2 });
    }
    const linhas = c.linhas.map((l: LinhaBoletim) => [
      l.codigo ?? "", l.descricao, l.unidade ?? "", l.quantidadePeriodo ? textoNumero(l.quantidadePeriodo) : "—",
      ...valoresLinha(l), pct(l.percentualAcumulado), reais(l.saldo),
    ]);
    if (varios) linhas.push(["", `Total de ${c.nome}`, "", "", ...valoresLinha(c.total), pct(c.total.contratado ? Math.round((c.total.acumulado / c.total.contratado) * 10000) / 100 : 0), reais(c.total.saldo)]);
    d.tabela(cols, linhas, { tamanho: 8 });
  }
  d.garantir(40);
  d.tabela(cols.map((c, i) => ({ ...c, titulo: i === 1 ? "Total da obra" : "", negrito: i >= 4 })), [[
    "", "", "", "", ...valoresLinha(b.total), pct(b.total.contratado ? Math.round((b.total.acumulado / b.total.contratado) * 10000) / 100 : 0), reais(b.total.saldo),
  ]], { tamanho: 8.5 });
}

async function valores(d: Desenho, b: Boletim, assinatura: PDFImage | null) {
  const v = b.valores;
  const linhas: [string, string, boolean][] = [["Valor medido no período", reais(v.valorBruto), false]];
  if (v.descontoEntrada) linhas.push(["Desconto da entrada", `- ${reais(v.descontoEntrada)}`, false]);
  if (v.retencaoValor || v.retencaoPercentual) linhas.push([`Retenção contratual (${pct(v.retencaoPercentual ?? 0)})`, `- ${reais(v.retencaoValor)}`, false]);
  linhas.push(["Valor a faturar", reais(v.valorLiquido), true]);
  const largura = 300, x = d.largura - MARGEM - largura;
  d.garantir(linhas.length * 18 + 20);
  const topoBloco = d.y;
  linhas.forEach(([rotulo, valor, forte], i) => {
    const y = topoBloco + i * 18;
    if (forte) d.caixa(x, y - 3, largura, 18, C.acentoClaro);
    d.escrever(rotulo, x + 8, y + 2, { tamanho: forte ? 10 : 9, fonte: forte ? d.negrito : d.normal });
    const f = forte ? d.negrito : d.normal, t = forte ? 10 : 9;
    d.escrever(valor, x + largura - 8 - f.widthOfTextAtSize(valor, t), y + 2, { tamanho: t, fonte: f });
  });
  // À esquerda dos valores: a observação e a aprovação
  let y = topoBloco;
  const larguraEsq = x - MARGEM - 24;
  if (b.medicao.observacao) {
    d.escrever("OBSERVAÇÃO", MARGEM, y, { tamanho: 7, fonte: d.negrito, cor: C.apoio });
    y += 11;
    for (const l of d.linhas(b.medicao.observacao, larguraEsq, 9).slice(0, 6)) { d.escrever(l, MARGEM, y, { tamanho: 9 }); y += 12; }
    y += 6;
  }
  if (b.aprovacao) {
    d.escrever("APROVAÇÃO", MARGEM, y, { tamanho: 7, fonte: d.negrito, cor: C.apoio });
    y += 11;
    const quando = new Date(b.aprovacao.em).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });
    const texto = `Aprovada por ${b.aprovacao.nome ?? "—"}${b.aprovacao.documento ? ` (${b.aprovacao.documento})` : ""} em ${quando}, ${b.aprovacao.origem === "LINK" ? "pelo link" : "com documento do cliente"}.`;
    for (const l of d.linhas(texto, larguraEsq, 9)) { d.escrever(l, MARGEM, y, { tamanho: 9 }); y += 12; }
    if (assinatura) {
      const escala = Math.min(180 / assinatura.width, 60 / assinatura.height);
      const w = assinatura.width * escala, h = assinatura.height * escala;
      d.pagina.drawImage(assinatura, { x: MARGEM, y: d.altura - y - h - 4, width: w, height: h });
      y += h + 8;
      d.reta(MARGEM, y, MARGEM + 200, y, C.borda);
      y += 4;
    }
  }
  d.y = Math.max(topoBloco + linhas.length * 18 + 10, y + 6);
}

function anexo(d: Desenho, b: Boletim) {
  d.y += 10;
  d.secao(1, "Relatório do período");
  if (b.os.length) {
    d.tabela(
      [{ titulo: "Concluída em", largura: 80 }, { titulo: "OS", largura: 80 }, { titulo: "Etapa", largura: d.util - 260 }, { titulo: "Quantidade executada", largura: 100, direita: true }],
      b.os.map((o) => [dataBR(o.data), o.numero, o.etapa ?? "—", o.quantidade === null ? "—" : textoNumero(o.quantidade)]),
      { links: b.os.map((o) => [null, o.href]) },
    );
  } else d.paragrafo("Nenhuma OS concluída no período.", { cor: C.apoio, depois: 8 });
  if (b.etapas.length) {
    d.garantir(60);
    d.paragrafo(`Avanço por etapa em ${dataBR(b.medicao.fim)}`, { tamanho: 10, fonte: d.negrito, depois: 4 });
    d.tabela([{ titulo: "Etapa", largura: d.util - 100 }, { titulo: "Avanço", largura: 100, direita: true }], b.etapas.map((e) => [e.nome, pct(e.avanco)]));
  }
}

export async function gerarPdfBoletim(b: Boletim, op: { lerFoto?: LerFotoDiario } = {}): Promise<BoletimPdf> {
  const doc = await PDFDocument.create();
  doc.setTitle(`${b.obra.numero} — ${b.medicao.titulo}`); doc.setAuthor(b.empresa.nome); doc.setSubject("Boletim de medição");
  doc.setCreator("Frivo"); doc.setProducer("Frivo"); doc.setLanguage("pt-BR");
  const d = new Desenho(doc, await doc.embedFont(StandardFonts.Helvetica), await doc.embedFont(StandardFonts.HelveticaBold),
    { empresa: b.empresa.nome, titulo: `${b.obra.numero} · ${b.medicao.titulo} · ${b.medicao.periodo}`, geradoEm: dataBR(b.emitidoEm) });
  topo(d, b, await embutirLogo(doc, b.empresa.logo));
  tabela(d, b);
  await valores(d, b, await embutirFoto(doc, b.aprovacao?.assinaturaUrl));
  anexo(d, b);
  if (b.diario) { d.y += 10; await secaoDiarioPdf(d, 2, b.diario, op.lerFoto ?? ((id) => imagemFotoDiario(b.empresaId, id))); }
  d.rodapes(d.paginas.length);
  return { bytes: await doc.save(), paginas: doc.getPageCount(), nomeArquivo: b.nomeArquivo };
}
