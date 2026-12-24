/**
 * PMOC C4 — desenha o RELATÓRIO MENSAL do plano em PDF (pdf-lib, no servidor, com a mesma maquinaria do documento do
 * plano: lib/pdf/desenho), em folha deitada: a empresa, o mês e os números; as manutenções do mês; as ocorrências; o que
 * ficou pendente de meses anteriores e as assinaturas.
 */
import { agruparPendencias } from "@/lib/pmoc-documento";
import { PDFDocument } from "pdf-lib";
import { C, MARGEM, type Desenho, type FechoTabela } from "@/lib/pdf/desenho";
import { comUltimaFolhaCheia, type AjustesFolhas } from "@/lib/pdf/folhas";
import { documentoPadrao, timbre, type DocumentoPadrao } from "@/lib/pdf/timbre";
import { nomeComPmoc } from "@/lib/pmoc-cronograma";
import { listaDeMudancas } from "@/lib/pmoc-aprovacao-conteudo";
import type { RelatorioMensal } from "@/lib/pmoc-relatorio-mensal";

export interface RelatorioMensalPdf { bytes: Uint8Array; paginas: number; nomeArquivo: string }

function rosto(padrao: DocumentoPadrao, r: RelatorioMensal) {
  const { d } = padrao;
  d.novaPagina(true);
  timbre(padrao, "Relatório mensal do PMOC", { rotulo: "Documento", numero: "PMOC", linhas: [["Período", r.mesTitulo]] });
  if (r.vigenciaEncerrada) {
    const linhas = d.linhas(r.vigenciaEncerrada, d.util - 20, 9, d.negrito);
    d.caixa(MARGEM, d.y, d.util, linhas.length * 13 + 10, C.atrasadoClaro);
    linhas.forEach((l, i) => d.escrever(l, MARGEM + 10, d.y + 6 + i * 13, { tamanho: 9, fonte: d.negrito, cor: C.atrasado }));
    d.y += linhas.length * 13 + 20;
  }
  d.campos(r.identificacao, { colunas: 3 });
  d.titulo("O mês em números");
  d.resumo([["Previstas", String(r.numeros.previstas)], ["Realizadas", String(r.numeros.realizadas)], ["Atrasadas", String(r.numeros.atrasadas)], ["Cumprido", r.numeros.percentual]]);
  // DOC-84: os números do mês já estão no quadro; fica só o acumulado do plano
  d.paragrafo(r.resumoAcumulado, { tamanho: 9, cor: C.apoio, depois: 4 });
}

function manutencoes(d: Desenho, r: RelatorioMensal) {
  const secao = `1. Manutenções de ${r.mesTitulo.charAt(0).toLowerCase()}${r.mesTitulo.slice(1)}`;
  if (!r.manutencoes.length) {
    d.titulo(secao);
    d.paragrafo("O cronograma não previu manutenção neste mês.", { tamanho: 9, cor: C.apoio });
    return;
  }
  // O plano de vários locais diz o local de cada equipamento
  const comLocal = r.manutencoes.some((m) => m.local), fixas = comLocal ? 602 : 554;
  d.tabela(
    [{ titulo: "Data", largura: 62 }, { titulo: "Equipamento", largura: comLocal ? 160 : 170, negrito: true }, ...(comLocal ? [{ titulo: "Local", largura: 94 }] : []), { titulo: "Serviço", largura: comLocal ? 110 : 120 },
      { titulo: "Ordem de serviço", largura: 92 }, { titulo: "Situação", largura: comLocal ? 84 : 110 }, { titulo: "Técnico e observação", largura: d.util - fixas }],
    r.manutencoes.map((m) => [m.data, m.equipamento, ...(comLocal ? [m.local ?? "—"] : []), m.servico, m.os, m.situacao, m.atendimento || "—"]),
    { secao, links: r.manutencoes.map((m) => [null, null, ...(comLocal ? [null] : []), null, m.osHref]) },
  );
  if (r.manutencoes.some((m) => m.osHref)) d.paragrafo("O número da OS abre o relatório completo dela: fotos de antes e depois, medições, checklist e assinatura.", { tamanho: 8.25, cor: C.apoio, depois: 4 });
}

function ocorrencias(d: Desenho, r: RelatorioMensal) {
  d.titulo("2. Ocorrências");
  const colunas = [{ titulo: "Data", largura: 62 }, { titulo: "Equipamento", largura: 170, negrito: true }, { titulo: "Descrição", largura: d.util - 496 }, { titulo: "Ordem de serviço", largura: 92 }, { titulo: "Gravidade", largura: 72 }, { titulo: "Situação", largura: 100 }];
  if (!r.ocorrencias.length && !r.ocorrenciasAbertas.length) {
    d.paragrafo("Nenhuma ocorrência registrada no mês, e nenhuma de antes em aberto.", { tamanho: 9, cor: C.apoio });
    return;
  }
  const linha = (o: RelatorioMensal["ocorrencias"][number]) => [o.data, o.equipamento, o.descricao, o.os, o.gravidade, o.situacao];
  const links = (l: RelatorioMensal["ocorrencias"]) => ({ links: l.map((o) => [null, null, null, o.osHref]) });
  if (r.ocorrencias.length) d.tabela(colunas, r.ocorrencias.map(linha), links(r.ocorrencias));
  else d.paragrafo("Nenhuma ocorrência registrada no mês.", { tamanho: 9, cor: C.apoio });
  if (r.ocorrenciasAbertas.length) {
    d.tabela(colunas, r.ocorrenciasAbertas.map(linha), { secao: "Registradas antes e ainda não resolvidas", ...links(r.ocorrenciasAbertas) });
  }
}

/** As pendências e, na folha da última delas, as assinaturas: a folha final nunca tem só as assinaturas */
function pendencias(d: Desenho, r: RelatorioMensal) {
  const fim = assinaturas(d, r);
  if (!r.pendenciasAnteriores.length) d.manterJunto(23 + 24 + fim.altura);
  const secao = "3. Pendências de meses anteriores";
  if (!r.pendenciasAnteriores.length) {
    d.titulo(secao);
    d.paragrafo("Nenhuma: todas as manutenções dos meses anteriores que já venceram foram realizadas.", { tamanho: 9, cor: C.apoio });
    fim.desenhar();
    return;
  }
  const lista = agruparPendencias(r.pendenciasAnteriores);
  d.tabela(
    [{ titulo: "Data prevista", largura: 76 }, { titulo: "Equipamento", largura: 260, negrito: true }, { titulo: "Serviço", largura: 140 }, { titulo: "Ordem de serviço", largura: 92 }, { titulo: "Situação", largura: d.util - 568 }],
    lista.map((p) => [p.data, p.equipamento, p.servico, p.os, p.situacao]),
    { secao, links: lista.map((p) => [null, null, null, p.osHref]), fecho: fim },
  );
}

/** Fiscalização (22/12): o registro do mês com as linhas de assinatura do RT e do estabelecimento */
function assinaturas(d: Desenho, r: RelatorioMensal): FechoTabela {
  const quem = [{ nome: r.assinaturas.rt[0], apoio: r.assinaturas.rt.slice(1).join("\n") }, { nome: "Responsável pelo estabelecimento", apoio: r.assinaturas.estabelecimento }];
  const { aprovacao, alteracao } = r.assinaturas;
  // D-28: a aprovação do RT no sistema, quando há; as linhas de assinatura continuam
  // D-29: a aprovação não vale para o que mudou depois dela; o RT aprova de novo no plano
  const avisos = alteracao
    ? [
        { texto: alteracao.titulo, op: { tamanho: 9.5, fonte: d.negrito, cor: C.atrasado, entrelinha: 13.8, depois: 2 } },
        ...listaDeMudancas(alteracao.mudancas, 12).map((m) => ({ texto: `•  ${m}`, op: { tamanho: 9, fonte: d.normal, cor: C.texto, entrelinha: 13, depois: 1 } })),
        { texto: `Aprovação anterior às alterações: ${aprovacao}`, op: { tamanho: 9, fonte: d.normal, cor: C.apoio, entrelinha: 13, depois: 4 } },
      ]
    : aprovacao ? [{ texto: aprovacao, op: { tamanho: 9.5, fonte: d.negrito, cor: C.texto, entrelinha: 13.8, depois: 4 } }] : [];
  const altura = 10 + 23 + 18 + avisos.reduce((t, { texto, op }) => t + d.linhas(texto, d.util, op.tamanho, op.fonte).length * op.entrelinha + op.depois, 0)
    + 46 + Math.max(...quem.map((q) => d.linhas(q.nome, 240, 9, d.negrito).length + d.linhas(q.apoio, 240, 9).length)) * 12;
  return { altura, desenhar: () => {
    d.y += 10;
    d.titulo("4. Assinaturas");
    d.paragrafo("Registro das manutenções do mês, conforme o PMOC. As assinaturas de quem executou estão no relatório de cada OS.", { tamanho: 9, cor: C.apoio, depois: 4 });
    for (const { texto, op } of avisos) d.paragrafo(texto, op);
    d.assinaturas(quem);
  } };
}

async function folhasDoRelatorio(r: RelatorioMensal, ajustes: AjustesFolhas) {
  const doc = await PDFDocument.create();
  doc.setTitle(`${nomeComPmoc(r.nome)}: relatório de ${r.mesTitulo}`); doc.setAuthor(r.empresa.nome); doc.setSubject("Relatório mensal do PMOC");
  doc.setCreator("Frivo"); doc.setProducer("Frivo"); doc.setLanguage("pt-BR");
  const padrao = await documentoPadrao(doc, { ...r.empresa.timbre, logo: r.empresa.logo }, `${nomeComPmoc(r.nome)} · ${r.mesTitulo}`, r.geradoEm, ajustes), { d } = padrao;
  rosto(padrao, r);
  manutencoes(d, r);
  ocorrencias(d, r);
  pendencias(d, r);
  d.rodapes(d.paginas.length);
  return { d, salvar: async () => ({ bytes: await doc.save(), paginas: doc.getPageCount(), nomeArquivo: r.nomeArquivo }) };
}

export async function gerarPdfRelatorioMensal(r: RelatorioMensal): Promise<RelatorioMensalPdf> {
  return comUltimaFolhaCheia((ajustes) => folhasDoRelatorio(r, ajustes));
}
