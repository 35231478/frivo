/**
 * O Exportar da Relação de contas a receber/pagar (Imprimir, CSV e XLS, como o do CA; print r03 de 13/12).
 *  - CSV e XLS: uma linha por Data › Descrição › Nome (o último nível, como a planilha precisa para somar e filtrar) e o
 *    Total geral no fim. No XLS os valores são números; no CSV, "-1500,00" (o Excel brasileiro lê como número).
 *  - Imprimir: o PDF do relatório com os três níveis abertos (a data, a descrição e o nome, recuados), o Total geral e
 *    o cabeçalho do CA (a logo, a razão social, o título, o período e os filtros; data, hora e página no rodapé).
 */
import { PDFDocument, StandardFonts, type PDFFont, type RGB } from "pdf-lib";
import { A4, C, Desenho, MARGEM, RODAPE, TOPO_CONTEUDO } from "@/lib/pdf/desenho";
import { cortarTexto, paraWinAnsi } from "@/lib/financeiro/relacao-receber";
import { embutirLogo } from "@/lib/pmoc-documento-pdf";
import { formatarData } from "@/lib/utils";
import {
  CHIPS, COLUNAS_VALOR, dataBr, LADOS, NIVEIS, ROTULO_FILTRO_PERIODO, ROTULO_LADO, rotuloMes, TITULO_CHIP, TITULO_NIVEL_DATA, TITULO_RELACAO_CONTAS, valorBr,
  type FormatoExportar, type NoRelacao, type OpcoesChips, type ParamsRelacao, type Relacao,
} from "@/lib/financeiro/relacao-contas";

export { FORMATOS_EXPORTAR, type FormatoExportar } from "@/lib/financeiro/relacao-contas";

/** "relacao-contas-2026-12-vencimento.csv" */
export const nomeDoArquivo = (formato: FormatoExportar, p: ParamsRelacao) => 
  `relacao-contas-${p.dias ? `${p.dias.de}-a-${p.dias.ate}` : p.mes}-${p.filtro}.${formato}`;

/** O filtro em texto, como o cabeçalho do CA: o período e cada chip (os chips em Todos não aparecem, menos o dos lados) */
export function textoDoFiltro(p: ParamsRelacao, opcoes?: OpcoesChips): string[] {
  const todos = LADOS.every((l) => p.lados.includes(l));
  return [
    `Filtrar período por: ${ROTULO_FILTRO_PERIODO[p.filtro]}`,
    `Período: ${p.dias ? `${dataBr(p.dias.de)} a ${dataBr(p.dias.ate)}` : rotuloMes(p.mes)}`,
    `A pagar ou a receber: ${todos ? "Todos" : p.lados.map((l) => ROTULO_LADO[l]).join(", ")}`,
    ...CHIPS.filter((c) => p[c]?.length).map((c) => {
      const nomes = (opcoes?.[c] ?? []).filter((o) => p[c]!.includes(o.valor)).map((o) => o.rotulo);
      return `${TITULO_CHIP[c]}: ${nomes.length ? nomes.join(", ") : "Nenhum"}`;
    }),
    // A engrenagem de cada nível: a ordem invertida e os valores tirados (até três pelo nome)
    ...NIVEIS.flatMap((i) => {
      const fora = (p.ocultos?.[i] ?? []).map((v) => (i === 0 ? dataBr(v) : v));
      const partes = [
        ...(p.ordem?.[i] === "za" ? ["de Z a A"] : []),
        ...(fora.length ? [`sem ${fora.slice(0, 3).join(", ")}${fora.length > 3 ? ` e mais ${fora.length - 3}` : ""}`] : []),
      ];
      return partes.length ? [`${titulosNiveis(p)[i]}: ${partes.join("; ")}`] : [];
    }),
  ];
}

/** Os títulos dos três níveis (o primeiro muda com o "Filtrar período por") */
const titulosNiveis = (p: ParamsRelacao) => [TITULO_NIVEL_DATA[p.filtro], "Descrição da parcela", "Nome do cliente ou fornecedor"];

/* ───────── CSV e XLS ───────── */

export const titulosPlanilha = (p: ParamsRelacao) =>
  [TITULO_NIVEL_DATA[p.filtro], "Descrição da parcela", "Nome do cliente ou fornecedor", ...COLUNAS_VALOR.map((c) => c.titulo)];

/** As linhas da planilha: o último nível de cada ramo e o Total geral; os valores em reais (número) */
export function linhasPlanilha(r: Relacao): (string | number)[][] {
  const reais = (c: number) => c / 100;
  const out: (string | number)[][] = [];
  for (const d of r.linhas) for (const g of d.filhos) for (const n of g.filhos) {
    out.push([d.rotulo, g.rotulo, n.rotulo, ...COLUNAS_VALOR.map((c) => reais(n.valores[c.chave]))]);
  }
  out.push(["Total geral", "", "", ...COLUNAS_VALOR.map((c) => reais(r.total[c.chave]))]);
  return out;
}

/** O formato de cada coluna da planilha: as três de texto e os valores em reais (1.234,56) */
export const FORMATOS_PLANILHA = [undefined, undefined, undefined, ...COLUNAS_VALOR.map(() => "valor" as const)];

/** O número como o CSV brasileiro escreve: "-1500,00" (sem milhar; o Excel lê como número) */
export const numeroCsv = (v: number) => v.toFixed(2).replace(".", ",");

/* ───────── Imprimir (PDF) ───────── */

const UTIL = A4[1] - 2 * MARGEM;
const FIM = A4[0] - MARGEM - RODAPE;
const LARG_VALOR = 84;
const LARG_TEXTO = UTIL - LARG_VALOR * COLUNAS_VALOR.length;
const RECUO = 5;
const RECUO_NIVEL = 12;
const TAM = 7.5;
const ALT_LINHA = 13;
const ALT_CAB = 16;

/** "10/12/2026 às 14:30", no relógio de Brasília (o "Gerado em" do cabeçalho do PDF) */
export const geradoEmBR = (agora: Date) => formatarData(agora, "dd/MM/yyyy 'às' HH:mm");

export interface ModeloImpressao { relacao: Relacao; params: ParamsRelacao; empresa: string; logo?: string | null; geradoEm: string }

/** As linhas do PDF: cada nível com a soma dele, recuado (0 a data, 1 a descrição, 2 o nome) */
export function linhasImpressao(r: Relacao): { nivel: number; rotulo: string; no: NoRelacao }[] {
  const out: { nivel: number; rotulo: string; no: NoRelacao }[] = [];
  const andar = (nos: NoRelacao[], nivel: number) => { for (const n of nos) { out.push({ nivel, rotulo: n.rotulo, no: n }); andar(n.filhos, nivel + 1); } };
  andar(r.linhas, 0);
  return out;
}

export async function desenharRelacaoContas(m: ModeloImpressao): Promise<{ pdf: Uint8Array; folhas: number }> {
  const doc = await PDFDocument.create();
  doc.setTitle(paraWinAnsi(TITULO_RELACAO_CONTAS));
  doc.setCreator("Frivo");
  const normal = await doc.embedFont(StandardFonts.Helvetica);
  const negrito = await doc.embedFont(StandardFonts.HelveticaBold);
  const empresa = paraWinAnsi(m.empresa) || "Empresa";
  const d = new Desenho(doc, normal, negrito, { empresa, titulo: paraWinAnsi(TITULO_RELACAO_CONTAS), geradoEm: paraWinAnsi(m.geradoEm) });

  const texto = (t: string, x: number, y: number, op: { fonte?: PDFFont; tamanho?: number; cor?: RGB; largura: number; direita?: boolean }) => {
    const fonte = op.fonte ?? normal, tamanho = op.tamanho ?? TAM;
    const t2 = cortarTexto(paraWinAnsi(t), op.largura, (s) => fonte.widthOfTextAtSize(s, tamanho));
    if (!t2) return;
    const dx = op.direita ? op.largura - fonte.widthOfTextAtSize(t2, tamanho) : 0;
    d.escrever(t2, x + dx, y, { fonte, tamanho, cor: op.cor });
  };
  const valores = (v: NoRelacao["valores"], y: number, fonte: PDFFont) => {
    COLUNAS_VALOR.forEach((c, i) => {
      const n = v[c.chave];
      texto(valorBr(n), MARGEM + LARG_TEXTO + i * LARG_VALOR + RECUO, y, {
        fonte, largura: LARG_VALOR - 2 * RECUO, direita: true, cor: c.chave === "vencido" && n !== 0 ? C.atrasado : undefined,
      });
    });
  };
  const cabecalhoTabela = () => {
    d.caixa(MARGEM, d.y, UTIL, ALT_CAB, C.fundo, C.borda);
    const nivel = `${TITULO_NIVEL_DATA[m.params.filtro]} › Descrição › Cliente ou fornecedor`;
    texto(nivel, MARGEM + RECUO, d.y + 5, { fonte: negrito, tamanho: 6.8, cor: C.apoio, largura: LARG_TEXTO - 2 * RECUO });
    COLUNAS_VALOR.forEach((c, i) => texto(c.titulo, MARGEM + LARG_TEXTO + i * LARG_VALOR + RECUO, d.y + 5,
      { fonte: negrito, tamanho: 6.8, cor: C.apoio, largura: LARG_VALOR - 2 * RECUO, direita: true }));
    d.y += ALT_CAB;
  };
  const pagina = () => { d.novaPagina(true); cabecalhoTabela(); };

  // O cabeçalho do CA na 1ª folha: a logo à esquerda do título, a razão social, o período e os filtros
  d.novaPagina(true);
  const logo = await embutirLogo(doc, m.logo ?? null);
  const LOGO_ALT = 30;
  const logoLarg = logo ? Math.min(110, (logo.width / logo.height) * LOGO_ALT) : 0;
  const xTitulo = MARGEM + (logo ? logoLarg + 10 : 0);
  if (logo) {
    const alt = (logoLarg / logo.width) * logo.height;
    d.pagina.drawImage(logo, { x: MARGEM, y: d.altura - d.y - alt, width: logoLarg, height: alt });
  }
  d.escrever(paraWinAnsi(TITULO_RELACAO_CONTAS), xTitulo, d.y, { tamanho: 15, fonte: negrito });
  d.y += 22;
  texto(`${empresa} · Gerado em ${m.geradoEm}`, xTitulo, d.y, { tamanho: 8.5, cor: C.apoio, largura: UTIL - (xTitulo - MARGEM) });
  d.y += 14;
  for (const linha of d.linhas(paraWinAnsi(`Filtro: ${textoDoFiltro(m.params, m.relacao.opcoes).join(" · ")}`), UTIL, 8.5)) { d.escrever(linha, MARGEM, d.y, { tamanho: 8.5 }); d.y += 12; }
  d.y += 8;
  if (d.y < TOPO_CONTEUDO) d.y = TOPO_CONTEUDO;

  const linhas = linhasImpressao(m.relacao);
  if (!linhas.length) {
    texto("Nenhuma conta neste período.", MARGEM, d.y + 14, { tamanho: 10, cor: C.apoio, largura: UTIL });
  } else {
    cabecalhoTabela();
    for (const l of linhas) {
      if (d.y + ALT_LINHA > FIM) pagina();
      if (l.nivel === 0) d.caixa(MARGEM, d.y, UTIL, ALT_LINHA, C.acentoClaro);
      const fonte = l.nivel === 0 ? negrito : normal;
      const x = MARGEM + RECUO + l.nivel * RECUO_NIVEL;
      texto(l.rotulo, x, d.y + 3.5, { fonte, largura: LARG_TEXTO - (x - MARGEM) - RECUO });
      valores(l.no.valores, d.y + 3.5, fonte);
      d.reta(MARGEM, d.y + ALT_LINHA, MARGEM + UTIL, d.y + ALT_LINHA, C.linha);
      d.y += ALT_LINHA;
    }
    if (d.y + ALT_LINHA + 4 > FIM) pagina();
    d.caixa(MARGEM, d.y + 3, UTIL, ALT_LINHA + 2, C.fundo, C.borda);
    texto("Total geral", MARGEM + RECUO, d.y + 7, { fonte: negrito, tamanho: 8.5, largura: LARG_TEXTO - 2 * RECUO });
    valores(m.relacao.total, d.y + 7, negrito);
    d.y += ALT_LINHA + 5;
  }
  d.rodapes(d.paginas.length);
  return { pdf: await doc.save(), folhas: d.paginas.length };
}
