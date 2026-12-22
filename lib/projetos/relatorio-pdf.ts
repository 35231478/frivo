/**
 * PROJETOS / OBRAS (O-5, PR A) — o RELATÓRIO GERAL DA OBRA em PDF (pdf-lib, a maquinaria de lib/pdf/desenho), em A4:
 * a empresa e a obra no alto, o resumo (avanço e prazo), as etapas com a situação, as medições e o recebido (quando a
 * obra liga a opção) e todas as OS (o número abre a versão do cliente do relatório da OS). Nunca custos nem margem.
 * Com o diário escolhido no envio, a seção "Diário de obra" no fim (lib/projetos/diario-pdf).
 */
import { PDFDocument, StandardFonts, type PDFImage } from "pdf-lib";
import { C, Desenho, MARGEM } from "@/lib/pdf/desenho";
import { linhasDaEmpresa } from "@/lib/projetos/cabecalho-documento";
import { embutirLogo } from "@/lib/pmoc-documento-pdf";
import { reais, textoNumero } from "@/lib/projetos/planilha";
import type { RelatorioObra } from "@/lib/projetos/relatorio-server";
import { secaoDiarioPdf, type LerFotoDiario } from "@/lib/projetos/diario-pdf";
import { imagemFotoDiario } from "@/lib/projetos/diario-server";

export interface RelatorioPdf { bytes: Uint8Array; paginas: number; nomeArquivo: string }

const dataBR = (iso: string | null) => (iso ? iso.slice(0, 10).split("-").reverse().join("/") : "—");
const pct = (n: number) => `${n.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;

function topo(d: Desenho, r: RelatorioObra, logo: PDFImage | null) {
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
  d.escrever(d.caber(r.empresa.nome, larguraEmpresa, 11, d.negrito), x, 26, { tamanho: 11, fonte: d.negrito, cor: C.branco });
  linhasDaEmpresa(d, r.empresa, larguraEmpresa, 7.5)
    .forEach((l, i) => d.escrever(l, x, 42 + i * 10, { tamanho: 7.5, cor: C.branco }));
  const titulo = "Relatório da obra";
  d.escrever(titulo, d.largura - MARGEM - d.negrito.widthOfTextAtSize(titulo, 16), 26, { tamanho: 16, fonte: d.negrito, cor: C.branco });
  const periodo = r.periodoTexto;
  d.escrever(periodo, d.largura - MARGEM - d.normal.widthOfTextAtSize(periodo, 9.5), 50, { tamanho: 9.5, cor: C.branco });
  d.y = 122;
  d.campos([
    { rotulo: "Obra", valor: `${r.obra.numero} — ${r.obra.titulo}` },
    { rotulo: "Cliente", valor: [r.obra.cliente, r.obra.cpfCnpj].filter(Boolean).join(" · ") },
    ...(r.obra.local ? [{ rotulo: "Local", valor: r.obra.local }] : []),
    ...(r.obra.responsavel ? [{ rotulo: "Responsável", valor: r.obra.responsavel }] : []),
    ...(r.obra.dataInicio && r.obra.dataFim ? [{ rotulo: "Período previsto", valor: `${dataBR(r.obra.dataInicio)} a ${dataBR(r.obra.dataFim)}` }]
      : r.obra.dataInicio ? [{ rotulo: "Início previsto", valor: dataBR(r.obra.dataInicio) }] : r.obra.dataFim ? [{ rotulo: "Fim previsto", valor: dataBR(r.obra.dataFim) }] : []),
    { rotulo: "Situação", valor: r.obra.situacao + (r.obra.dataEntrega ? ` em ${dataBR(r.obra.dataEntrega)}` : "") },
  ]);
}

function resumo(d: Desenho, r: RelatorioObra) {
  d.secao(1, "Resumo");
  d.campos([
    { rotulo: "Avanço", valor: pct(r.resumo.avanco) + (r.resumo.avancoEsperado !== null && r.resumo.estadoPrazo !== "ENTREGUE_NO_PRAZO" && r.resumo.estadoPrazo !== "ENTREGUE_COM_ATRASO" ? ` (esperado pelo prazo: ${pct(r.resumo.avancoEsperado)})` : "") },
    { rotulo: "Prazo", valor: r.resumo.prazo },
    { rotulo: "Ordens de serviço", valor: r.resumo.os.total ? `${r.resumo.os.concluidas} de ${r.resumo.os.total} concluídas` : "Nenhuma" },
    { rotulo: "Emitido em", valor: dataBR(r.emitidoEm) },
  ]);
}

function etapas(d: Desenho, r: RelatorioObra) {
  d.secao(2, "Etapas");
  if (!r.etapas.length) { d.paragrafo("A obra não tem etapas.", { cor: C.apoio, depois: 8 }); return; }
  d.tabela(
    [{ titulo: "Etapa", largura: d.util - 290 }, { titulo: "Início", largura: 66 }, { titulo: "Fim", largura: 66 }, { titulo: "Avanço", largura: 58, direita: true }, { titulo: "Situação", largura: 100 }],
    r.etapas.map((e) => [e.nome, dataBR(e.dataInicio), dataBR(e.dataFim), pct(e.avanco), e.situacaoRotulo]),
  );
}

function financeiro(d: Desenho, r: RelatorioObra, n: number) {
  const f = r.financeiro!;
  d.secao(n, "Medições e recebimentos");
  if (f.medicoes.length) {
    d.tabela(
      [{ titulo: "Medição", largura: 90 }, { titulo: "Período", largura: d.util - 290 }, { titulo: "Valor", largura: 90, direita: true }, { titulo: "Situação", largura: 110 }],
      f.medicoes.map((m) => [m.titulo, m.periodo, reais(m.valor), m.situacao]),
      { links: f.medicoes.map((m) => [m.href]) },
    );
  } else d.paragrafo("Nenhuma medição no período.", { cor: C.apoio, depois: 8 });
  d.campos([{ rotulo: f.medicoes.length && Math.abs(f.medicoes.reduce((s, m) => s + m.valor, 0) - f.medido) >= 0.01 ? "Total medido, antes da entrada e da retenção" : "Total medido", valor: reais(f.medido) }, { rotulo: "Total recebido", valor: reais(f.recebido) }]);
}

function ordens(d: Desenho, r: RelatorioObra, n: number) {
  d.secao(n, "Ordens de serviço");
  if (!r.os.length) { d.paragrafo("Nenhuma ordem de serviço no período.", { cor: C.apoio, depois: 8 }); return; }
  d.tabela(
    [{ titulo: "OS", largura: 74 }, { titulo: "Data", largura: 66 }, { titulo: "Etapa", largura: d.util - 330 }, { titulo: "Quantidade executada", largura: 100, direita: true }, { titulo: "Situação", largura: 90 }],
    r.os.map((o) => [o.numero, dataBR(o.data), o.etapa ?? "—", o.quantidade === null ? "—" : `${textoNumero(o.quantidade)}${o.unidade ? ` ${o.unidade}` : ""}`, o.situacao]),
    { links: r.os.map((o) => [o.href]) },
  );
}

export async function gerarPdfRelatorio(r: RelatorioObra, op: { lerFoto?: LerFotoDiario } = {}): Promise<RelatorioPdf> {
  const doc = await PDFDocument.create();
  doc.setTitle(`${r.obra.numero} — Relatório da obra`); doc.setAuthor(r.empresa.nome); doc.setSubject("Relatório da obra");
  doc.setCreator("Frivo"); doc.setProducer("Frivo"); doc.setLanguage("pt-BR");
  const d = new Desenho(doc, await doc.embedFont(StandardFonts.Helvetica), await doc.embedFont(StandardFonts.HelveticaBold),
    { empresa: r.empresa.nome, titulo: `${r.obra.numero} · Relatório da obra`, geradoEm: dataBR(r.emitidoEm) });
  topo(d, r, await embutirLogo(doc, r.empresa.logo));
  resumo(d, r);
  etapas(d, r);
  let n = 3;
  if (r.financeiro) financeiro(d, r, n++);
  ordens(d, r, n++);
  if (r.diario) await secaoDiarioPdf(d, n, r.diario, op.lerFoto ?? ((id) => imagemFotoDiario(r.empresaId, id)));
  d.rodapes(d.paginas.length);
  return { bytes: await doc.save(), paginas: doc.getPageCount(), nomeArquivo: r.nomeArquivo };
}
