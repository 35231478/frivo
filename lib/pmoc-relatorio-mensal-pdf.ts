/**
 * PMOC C4 — desenha o RELATÓRIO MENSAL do plano em PDF (pdf-lib, no servidor, com a mesma maquinaria do documento do
 * plano: lib/pdf/desenho). Folha de rosto com a empresa, o mês e os números; as manutenções do mês numa folha deitada;
 * depois as ocorrências e o que ficou pendente de meses anteriores.
 */
import { agruparPendencias } from "@/lib/pmoc-documento";
import { PDFDocument, StandardFonts, type PDFImage } from "pdf-lib";
import { C, Desenho, MARGEM } from "@/lib/pdf/desenho";
import { embutirLogo } from "@/lib/pmoc-documento-pdf";
import { nomeComPmoc } from "@/lib/pmoc-cronograma";
import { listaDeMudancas } from "@/lib/pmoc-aprovacao-conteudo";
import type { RelatorioMensal } from "@/lib/pmoc-relatorio-mensal";

export interface RelatorioMensalPdf { bytes: Uint8Array; paginas: number; nomeArquivo: string }

function rosto(d: Desenho, r: RelatorioMensal, logo: PDFImage | null) {
  d.novaPagina();
  d.caixa(0, 0, d.largura, 150, C.acento);
  let x = MARGEM;
  if (logo) {
    const escala = Math.min(110 / logo.width, 44 / logo.height);
    const w = logo.width * escala, h = logo.height * escala;
    d.caixa(MARGEM, 30, w + 14, h + 14, C.branco);
    d.pagina.drawImage(logo, { x: MARGEM + 7, y: d.altura - 37 - h, width: w, height: h });
    x = MARGEM + w + 28;
  }
  d.escrever(d.caber(r.empresa.nome, d.largura - x - MARGEM, 12, d.negrito), x, 38, { tamanho: 12, fonte: d.negrito, cor: C.branco });
  r.empresa.linhas.slice(0, 2).forEach((l, i) => d.escrever(d.caber(l, d.largura - x - MARGEM, 8), x, 55 + i * 11, { tamanho: 8, cor: C.branco }));
  d.escrever("Relatório mensal do PMOC", MARGEM, 96, { tamanho: 22, fonte: d.negrito, cor: C.branco });
  d.escrever(r.mesTitulo, MARGEM, 124, { tamanho: 13, cor: C.branco });

  d.y = 176;
  if (r.vigenciaEncerrada) {
    const linhas = d.linhas(r.vigenciaEncerrada, d.util - 20, 10, d.negrito);
    d.caixa(MARGEM, d.y, d.util, linhas.length * 13 + 12, C.atrasadoClaro);
    linhas.forEach((l, i) => d.escrever(l, MARGEM + 10, d.y + 6 + i * 13, { tamanho: 10, fonte: d.negrito, cor: C.atrasado }));
    d.y += linhas.length * 13 + 24;
  }
  d.campos(r.identificacao.map((c) => ({ rotulo: c.rotulo, valor: c.valor })));

  // Os números do mês, em quatro caixas
  d.y += 6;
  d.garantir(110);
  d.escrever(`O MÊS EM NÚMEROS`, MARGEM, d.y, { tamanho: 7.5, fonte: d.negrito, cor: C.acento });
  d.y += 14;
  const caixas: [string, string, typeof C.ok, typeof C.okClaro][] = [
    ["Previstas", String(r.numeros.previstas), C.texto, C.fundo],
    ["Realizadas", String(r.numeros.realizadas), C.ok, C.okClaro],
    ["Atrasadas", String(r.numeros.atrasadas), C.atrasado, r.numeros.atrasadas ? C.atrasadoClaro : C.fundo],
    ["Cumprido", r.numeros.percentual, C.texto, C.fundo],
  ];
  const w = (d.util - 3 * 10) / 4;
  caixas.forEach(([rotulo, valor, letra, fundo], i) => {
    const cx = MARGEM + i * (w + 10);
    d.caixa(cx, d.y, w, 52, fundo);
    d.escrever(valor, cx + 10, d.y + 9, { tamanho: 20, fonte: d.negrito, cor: letra });
    d.escrever(rotulo.toUpperCase(), cx + 10, d.y + 36, { tamanho: 7, fonte: d.negrito, cor: C.apoio });
  });
  d.y += 66;
  // DOC-84: os números do mês já estão nos cartões; fica só o acumulado do plano
  d.paragrafo(r.resumoAcumulado, { tamanho: 9, cor: C.apoio, depois: 4 });
}

function manutencoes(d: Desenho, r: RelatorioMensal) {
  d.novaPagina(true);
  d.secao(1, `Manutenções de ${r.mesTitulo.charAt(0).toLowerCase()}${r.mesTitulo.slice(1)}`);
  if (!r.manutencoes.length) {
    d.paragrafo("O cronograma não previu manutenção neste mês.", { cor: C.apoio });
    return;
  }
  d.y += 2; // DOC-84: sem a frase que explica a tabela
  d.tabela(
    [{ titulo: "Data", largura: 62 }, { titulo: "Equipamento", largura: 170, negrito: true }, { titulo: "Serviço", largura: 120 }, { titulo: "OS", largura: 60 },
      { titulo: "Situação", largura: 130 }, { titulo: "Técnico e observação", largura: d.util - 542 }],
    r.manutencoes.map((m) => [m.data, m.equipamento, m.servico, m.os, m.situacao, m.atendimento || "—"]),
    { links: r.manutencoes.map((m) => [null, null, null, m.osHref]) },
  );
  if (r.manutencoes.some((m) => m.osHref)) d.paragrafo("O número da OS abre o relatório completo dela: fotos de antes e depois, medições, checklist e assinatura.", { tamanho: 8, cor: C.apoio });
}

function ocorrencias(d: Desenho, r: RelatorioMensal) {
  d.y += 14;
  d.secao(2, "Ocorrências");
  const colunas = [{ titulo: "Data", largura: 62 }, { titulo: "Equipamento", largura: 170, negrito: true }, { titulo: "Descrição", largura: d.util - 464 }, { titulo: "OS", largura: 60 }, { titulo: "Gravidade", largura: 72 }, { titulo: "Situação", largura: 100 }];
  if (!r.ocorrencias.length && !r.ocorrenciasAbertas.length) {
    d.paragrafo("Nenhuma ocorrência registrada no mês, e nenhuma de antes em aberto.", { cor: C.apoio });
    return;
  }
  const linha = (o: RelatorioMensal["ocorrencias"][number]) => [o.data, o.equipamento, o.descricao, o.os, o.gravidade, o.situacao];
  const links = (l: RelatorioMensal["ocorrencias"]) => ({ links: l.map((o) => [null, null, null, o.osHref]) });
  if (r.ocorrencias.length) d.tabela(colunas, r.ocorrencias.map(linha), links(r.ocorrencias));
  else d.paragrafo("Nenhuma ocorrência registrada no mês.", { cor: C.apoio });
  if (r.ocorrenciasAbertas.length) {
    d.y += 8;
    d.garantir(60);
    d.paragrafo("Registradas antes e ainda não resolvidas", { tamanho: 10, fonte: d.negrito, depois: 4 });
    d.tabela(colunas, r.ocorrenciasAbertas.map(linha), links(r.ocorrenciasAbertas));
  }
}

function pendencias(d: Desenho, r: RelatorioMensal) {
  d.y += 14;
  d.secao(3, "Pendências de meses anteriores");
  if (!r.pendenciasAnteriores.length) {
    d.paragrafo("Nenhuma: todas as manutenções dos meses anteriores que já venceram foram realizadas.", { cor: C.apoio });
    return;
  }
  const lista = agruparPendencias(r.pendenciasAnteriores);
  d.tabela(
    [{ titulo: "Data prevista", largura: 76 }, { titulo: "Equipamento", largura: 270, negrito: true }, { titulo: "Serviço", largura: 140 }, { titulo: "OS", largura: 64 }, { titulo: "Situação", largura: d.util - 550 }],
    lista.map((p) => [p.data, p.equipamento, p.servico, p.os, p.situacao]),
    { links: lista.map((p) => [null, null, null, p.osHref]) },
  );
}

/** Fiscalização (22/12): o registro do mês com as linhas de assinatura do RT e do estabelecimento */
function assinaturas(d: Desenho, r: RelatorioMensal) {
  d.y += 14;
  d.secao(4, "Assinaturas");
  d.paragrafo("Registro das manutenções do mês, conforme o PMOC. As assinaturas de quem executou estão no relatório de cada OS.", { tamanho: 8.5, cor: C.apoio, depois: 4 });
  // D-28: a aprovação do RT no sistema, quando há; as linhas de assinatura continuam
  const { aprovacao, alteracao } = r.assinaturas;
  if (alteracao) {
    // D-29: a aprovação não vale para o que mudou depois dela; o RT aprova de novo no plano
    d.paragrafo(alteracao.titulo, { tamanho: 9.5, fonte: d.negrito, cor: C.atrasado, depois: 2 });
    for (const m of listaDeMudancas(alteracao.mudancas, 12)) d.paragrafo(`•  ${m}`, { tamanho: 8.5, entrelinha: 12, depois: 1 });
    d.paragrafo(`Aprovação anterior às alterações: ${aprovacao}`, { tamanho: 8.5, cor: C.apoio, depois: 4 });
  } else if (aprovacao) d.paragrafo(aprovacao, { tamanho: 9.5, fonte: d.negrito, depois: 4 });
  const largura = (d.util - 40) / 2;
  const rt = r.assinaturas.rt.flatMap((l, i) => d.linhas(l, largura, i === 0 ? 9.5 : 8.5, i === 0 ? d.negrito : undefined));
  const est = r.assinaturas.estabelecimento ? d.linhas(r.assinaturas.estabelecimento, largura, 8.5) : [];
  const altura = 20 + Math.max(rt.length, est.length + 1) * 12;
  d.garantir(Math.max(110, 34 + altura));
  d.y += 34;
  const bloco = (x: number, linhas: string[]) => {
    d.reta(x, d.y, x + largura, d.y, C.texto);
    linhas.forEach((l, i) => d.escrever(l, x, d.y + 6 + i * 12, i === 0 ? { tamanho: 9.5, fonte: d.negrito } : { tamanho: 8.5, cor: C.apoio }));
  };
  bloco(MARGEM, rt);
  bloco(MARGEM + largura + 40, ["Responsável pelo estabelecimento", ...est]);
  d.y += Math.max(56, altura);
}

export async function gerarPdfRelatorioMensal(r: RelatorioMensal): Promise<RelatorioMensalPdf> {
  const doc = await PDFDocument.create();
  doc.setTitle(`${nomeComPmoc(r.nome)} — relatório de ${r.mesTitulo}`); doc.setAuthor(r.empresa.nome); doc.setSubject("Relatório mensal do PMOC");
  doc.setCreator("Frivo"); doc.setProducer("Frivo"); doc.setLanguage("pt-BR");
  const d = new Desenho(doc, await doc.embedFont(StandardFonts.Helvetica), await doc.embedFont(StandardFonts.HelveticaBold),
    { empresa: r.empresa.nome, titulo: `${nomeComPmoc(r.nome)} · ${r.mesTitulo}`, geradoEm: r.geradoEm });
  rosto(d, r, await embutirLogo(doc, r.empresa.logo));
  manutencoes(d, r);
  ocorrencias(d, r);
  pendencias(d, r);
  assinaturas(d, r);
  d.rodapes(d.paginas.length);
  return { bytes: await doc.save(), paginas: doc.getPageCount(), nomeArquivo: r.nomeArquivo };
}
