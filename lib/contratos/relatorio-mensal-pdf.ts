/**
 * PORTAL, RODADA 3 (PR 3): o relatório mensal do contrato em PDF, para o fiscal. O desenho (folha, seção, tabela,
 * campos, rodapé) vem de lib/pdf/desenho, a mesma maquinaria do documento do PMOC, do relatório mensal do PMOC e do
 * cumprimento de prazos. As contas vêm todas de ./relatorio-mensal: nada é recalculado aqui.
 *
 * Os números ficam em caixas neutras: a cor do papel não diz "atrasado". O atraso aparece escrito, linha a linha.
 */
import { PDFDocument, StandardFonts } from "pdf-lib";
import { C, Desenho, MARGEM } from "@/lib/pdf/desenho";
import type { ArquivoGerado } from "@/lib/pdf/resposta";
import { dataBR } from "@/lib/pmoc";
import type { LinhaPreventiva, RelatorioMensal } from "./relatorio-mensal";

function capa(d: Desenho, r: RelatorioMensal) {
  d.novaPagina();
  d.caixa(0, 0, d.largura, 92, C.acentoClaro);
  d.escrever(d.caber(r.empresa, d.util, 9, d.negrito), MARGEM, 22, { tamanho: 9, fonte: d.negrito, cor: C.acento });
  d.escrever(r.titulo, MARGEM, 40, { tamanho: 20, fonte: d.negrito });
  d.escrever(r.mesTitulo, MARGEM, 66, { tamanho: 10, cor: C.apoio });
  d.y = 112;
  d.campos(r.identificacao);
}

/** Os quatro números do mês, em caixas neutras */
function numeros(d: Desenho, r: RelatorioMensal) {
  d.y += 6;
  d.garantir(80);
  const caixas: [string, string][] = [
    ["PMOC em dia", r.numeros.pmocEmDia],
    ["Preventivas do mês feitas", r.numeros.preventivasFeitas],
    ["Chamados no prazo", r.numeros.chamadosNoPrazo],
    ["Próxima preventiva", r.numeros.proximaPreventiva],
  ];
  const w = (d.util - 3 * 10) / 4;
  caixas.forEach(([rotulo, valor], i) => {
    const x = MARGEM + i * (w + 10);
    d.caixa(x, d.y, w, 56, C.fundo, C.borda);
    // o rótulo no lugar do número ("Sem prazo definido") diminui até caber, em vez de cortar
    let tam = 18;
    while (tam > 11 && d.negrito.widthOfTextAtSize(valor, tam) > w - 20) tam -= 1;
    d.escrever(d.caber(valor, w - 20, tam, d.negrito), x + 10, d.y + 10 + (18 - tam) / 2, { tamanho: tam, fonte: d.negrito });
    d.escrever(d.caber(rotulo.toUpperCase(), w - 20, 6.5, d.negrito), x + 10, d.y + 38, { tamanho: 6.5, fonte: d.negrito, cor: C.apoio });
  });
  d.y += 72;
}

function tabelaPreventivas(d: Desenho, linhas: LinhaPreventiva[]) {
  d.tabela(
    [
      { titulo: "Equipamento", largura: 150, negrito: true },
      { titulo: "Local", largura: 100 },
      { titulo: "Serviço", largura: 100 },
      { titulo: "OS", largura: 58 },
      { titulo: "Situação", largura: d.util - 408 },
    ],
    linhas.map((l) => [l.equipamento, l.local, l.servico, l.os, l.situacao]),
  );
}

function preventivas(d: Desenho, r: RelatorioMensal) {
  d.secao(1, `Preventivas de ${r.mesTitulo.charAt(0).toLowerCase()}${r.mesTitulo.slice(1)}`);
  if (r.semPmoc) {
    d.paragrafo("Nenhum plano de manutenção (PMOC) ligado a este contrato.", { tamanho: 10, cor: C.apoio, depois: 12 });
    return;
  }
  if (!r.preventivasDoMes.length) d.paragrafo("Nenhuma preventiva no cronograma deste mês.", { tamanho: 10, cor: C.apoio, depois: 12 });
  else tabelaPreventivas(d, r.preventivasDoMes);

  if (r.pendentesAnteriores.length) {
    d.secao(2, "Preventivas de meses anteriores fora do prazo");
    tabelaPreventivas(d, r.pendentesAnteriores);
  }
}

function chamados(d: Desenho, r: RelatorioMensal, numero: number) {
  d.secao(numero, "Chamados do mês");
  if (r.prazosMedidos) d.paragrafo(`Prazos: ${r.prazosMedidos}`, { tamanho: 9, cor: C.apoio, depois: 6 });
  if (!r.chamados.length) {
    d.paragrafo("Nenhum chamado aberto ou concluído no mês.", { tamanho: 10, cor: C.apoio, depois: 12 });
    return;
  }
  d.tabela(
    [
      { titulo: "Nº", largura: 80, negrito: true },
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
  d.garantir(190);
  d.secao(numero, "Como ler este relatório");
  d.campos(r.legenda);
}

export async function gerarPdfRelatorioMensalContrato(r: RelatorioMensal): Promise<ArquivoGerado> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(`${r.titulo}, ${r.mesTitulo}`);
  pdf.setProducer("Frivo");
  const normal = await pdf.embedFont(StandardFonts.Helvetica);
  const negrito = await pdf.embedFont(StandardFonts.HelveticaBold);
  const d = new Desenho(pdf, normal, negrito, { empresa: r.empresa, titulo: r.titulo, geradoEm: r.geradoEm });

  capa(d, r);
  numeros(d, r);
  preventivas(d, r);
  const seguinte = r.semPmoc ? 2 : r.pendentesAnteriores.length ? 3 : 2;
  chamados(d, r, seguinte);
  legenda(d, r, seguinte + 1);
  d.rodapes(d.paginas.length);
  return { bytes: await pdf.save(), nomeArquivo: r.nomeArquivo };
}
