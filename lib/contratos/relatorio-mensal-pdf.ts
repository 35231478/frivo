/**
 * PORTAL, RODADA 3 (PR 3): o relatório mensal do contrato em PDF, para o fiscal. O desenho (folha, seção, tabela,
 * campos, rodapé) vem de lib/pdf/desenho, a mesma maquinaria do documento do PMOC, do relatório mensal do PMOC e do
 * cumprimento de prazos. As contas vêm todas de ./relatorio-mensal: nada é recalculado aqui.
 *
 * Os números ficam em caixas neutras: a cor do papel não diz "atrasado". O atraso aparece escrito, linha a linha.
 */
import { PDFDocument } from "pdf-lib";
import { C, type Desenho } from "@/lib/pdf/desenho";
import { comUltimaFolhaCheia, type AjustesFolhas } from "@/lib/pdf/folhas";
import { documentoPadrao, timbre, type DocumentoPadrao, type EmpresaDoTimbre } from "@/lib/pdf/timbre";
import type { ArquivoGerado } from "@/lib/pdf/resposta";
import { dataBR } from "@/lib/pmoc";
import type { LinhaPreventiva, RelatorioMensal } from "./relatorio-mensal";

function capa(doc: DocumentoPadrao, r: RelatorioMensal) {
  doc.d.novaPagina();
  timbre(doc, r.titulo, { linhas: [["Mês", r.mesTitulo]] });
  doc.d.campos(r.identificacao);
}

/** Os quatro números do mês, em caixas neutras */
function numeros(d: Desenho, r: RelatorioMensal) {
  d.espaco(4);
  d.resumo([
    ["PMOC em dia", r.numeros.pmocEmDia],
    ["Preventivas do mês feitas", r.numeros.preventivasFeitas],
    ["Chamados no prazo", r.numeros.chamadosNoPrazo],
    ["Próxima preventiva", r.numeros.proximaPreventiva],
  ]);
}

function tabelaPreventivas(d: Desenho, linhas: LinhaPreventiva[]) {
  d.tabela(
    [
      { titulo: "Equipamento", largura: 115 },
      { titulo: "Local", largura: 100 },
      { titulo: "Serviço", largura: d.util - 377 },
      { titulo: "Ordem de serviço", largura: 62 },
      { titulo: "Situação", largura: 100 },
    ],
    linhas.map((l) => [l.equipamento, l.local, l.servico, l.os, l.situacao]),
  );
}

/** A rede de lojas: uma linha por local, logo na abertura (o que a matriz lê) */
function resumoPorLocal(d: Desenho, r: RelatorioMensal, numero: number) {
  d.secao(numero, "Resumo por local");
  const largura = (d.util - 150) / 4;
  d.tabela(
    [{ titulo: "Local", largura: 150 }, ...["PMOC em dia", "Preventivas do mês feitas", "Chamados do mês", "Próxima preventiva"].map((titulo) => ({ titulo, largura }))],
    r.resumoPorLocal.map((l) => [l.local, l.pmocEmDia, l.preventivasFeitas, l.chamados, l.proximaPreventiva]),
  );
}

function preventivas(d: Desenho, r: RelatorioMensal, numero: number) {
  d.secao(numero, `Preventivas de ${r.mesTitulo.charAt(0).toLowerCase()}${r.mesTitulo.slice(1)}`);
  if (r.semPmoc) {
    d.paragrafo("Nenhum plano de manutenção (PMOC) ligado a este contrato.", { tamanho: 9, cor: C.apoio, depois: 12 });
    return;
  }
  if (!r.preventivasDoMes.length) d.paragrafo("Nenhuma preventiva no cronograma deste mês.", { tamanho: 9, cor: C.apoio, depois: 12 });
  else tabelaPreventivas(d, r.preventivasDoMes);

  if (r.pendentesAnteriores.length) {
    d.secao(numero + 1, "Preventivas de meses anteriores fora do prazo");
    tabelaPreventivas(d, r.pendentesAnteriores);
  }
}

function chamados(d: Desenho, r: RelatorioMensal, numero: number) {
  d.secao(numero, "Chamados do mês");
  if (r.prazosMedidos) d.paragrafo(`Prazos: ${r.prazosMedidos}`, { tamanho: 9, cor: C.apoio, depois: 6 });
  if (!r.chamados.length) {
    d.paragrafo("Nenhum chamado aberto ou concluído no mês.", { tamanho: 9, cor: C.apoio, depois: 12 });
    return;
  }
  d.tabela(
    [
      { titulo: "Número", largura: 80 },
      { titulo: "Abertura", largura: 66 },
      { titulo: "Serviço", largura: d.util - 80 - 66 - 100 - 66 },
      { titulo: "Situação", largura: 100 },
      { titulo: "Conclusão", largura: 66 },
    ],
    r.chamados.map((c) => [c.numero, dataBR(c.abertura), c.servico, c.situacao, c.conclusao ? dataBR(c.conclusao) : ""]),
  );
}

function legenda(d: Desenho, r: RelatorioMensal, numero: number) {
  // a legenda inteira na mesma página (título e as três linhas de campos), sem quebrar no meio
  d.manterJunto(d.alturaCampos(r.legenda) + 24);
  d.secao(numero, "Como ler este relatório");
  d.campos(r.legenda);
}

async function folhasDoRelatorio(r: RelatorioMensal, empresa: EmpresaDoTimbre, ajustes: AjustesFolhas) {
  const pdf = await PDFDocument.create();
  pdf.setTitle(`${r.titulo}, ${r.mesTitulo}`);
  pdf.setProducer("Frivo");
  const doc = await documentoPadrao(pdf, empresa, `${r.titulo}, ${r.mesTitulo}`, r.geradoEm, ajustes), { d } = doc;

  capa(doc, r);
  numeros(d, r);
  const primeira = r.resumoPorLocal.length ? 2 : 1;
  if (r.resumoPorLocal.length) resumoPorLocal(d, r, 1);
  preventivas(d, r, primeira);
  const seguinte = primeira + (!r.semPmoc && r.pendentesAnteriores.length ? 2 : 1);
  chamados(d, r, seguinte);
  legenda(d, r, seguinte + 1);
  d.rodapes(d.paginas.length);
  return { d, salvar: async () => ({ bytes: await pdf.save(), nomeArquivo: r.nomeArquivo }) };
}

export async function gerarPdfRelatorioMensalContrato(r: RelatorioMensal, empresa: EmpresaDoTimbre): Promise<ArquivoGerado> {
  return comUltimaFolhaCheia((ajustes) => folhasDoRelatorio(r, empresa, ajustes));
}
