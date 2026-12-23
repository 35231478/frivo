/**
 * O Exportar dos relatórios em tabela (lib/relatorios/tabela.ts): o PDF do Imprimir, a planilha .xlsx e o CSV, do
 * mesmo modelo. O PDF segue o da Relação de contas (o cabeçalho com a logo, a razão social, o título, os filtros e o
 * rodapé com a data e a página), em folha deitada: quando as colunas não cabem na largura (a DRE com muitos centros de
 * custo), a tabela continua em blocos de colunas, cada bloco repetindo a 1ª coluna.
 */
import { PDFDocument, StandardFonts, type PDFFont, type RGB } from "pdf-lib";
import { C, Desenho, MARGEM, TOPO_CONTEUDO } from "@/lib/pdf/desenho";
import { respostaArquivo } from "@/lib/pdf/resposta";
import { cortarTexto, paraWinAnsi } from "@/lib/financeiro/relacao-receber";
import { embutirLogo } from "@/lib/pmoc-documento-pdf";
import { gerarCsv, gerarXlsx } from "@/lib/folha/planilha";
import { formatarData } from "@/lib/utils";
import {
  linhasDaPlanilha, linhasDoCsv, linhasDosFiltros, nomeDaAba, textoDaCelula,
  type ColunaTabela, type FormatoTabela, type RelatorioTabela, type SecaoTabela,
} from "@/lib/relatorios/tabela";
import { registrarExportacao } from "@/lib/auditoria/trilha-server";

/** "21/12/2026 às 14:30", no relógio de Brasília */
export const geradoEmTabela = (agora: Date) => formatarData(agora, "dd/MM/yyyy 'às' HH:mm");

const TAM = 7.5;
const ALT_LINHA = 13;
/** Da segunda linha de uma célula em diante */
const ENTRELINHA = 9;
const ALT_CAB = 16;
const RECUO = 5;
const RECUO_NIVEL = 10;
const LARG_NUM = 74;
const LARG_TEXTO_MIN = 170;

/** Os blocos de colunas que cabem na largura (a 1ª coluna vai em todos): índices das colunas depois da 1ª */
export function blocosDeColunas(total: number, util: number, larguraTexto = LARG_TEXTO_MIN, larguraNum = LARG_NUM): number[][] {
  const cabem = Math.max(1, Math.floor((util - larguraTexto) / larguraNum));
  const resto = Array.from({ length: Math.max(0, total - 1) }, (_, i) => i + 1);
  const blocos: number[][] = [];
  for (let i = 0; i < resto.length; i += cabem) blocos.push(resto.slice(i, i + cabem));
  return blocos.length ? blocos : [[]];
}

/** A largura no PDF de cada coluna depois da 1ª: o número na largura fixa; o texto pela `largura` da coluna (em caracteres) */
export function largurasPdf(colunas: readonly ColunaTabela[]): number[] {
  return colunas.slice(1).map((c) => (!c.tipo || c.tipo === "texto" ? Math.min(150, Math.max(60, (c.largura ?? 16) * 4.4)) : LARG_NUM));
}

/** Os blocos pela largura de cada coluna (a 1ª vai em todos, com ao menos LARG_TEXTO_MIN): índices das colunas depois da 1ª */
export function blocosPorLargura(larguras: readonly number[], util: number, larguraTexto = LARG_TEXTO_MIN): number[][] {
  const blocos: number[][] = [];
  let atual: number[] = [];
  let usado = 0;
  larguras.forEach((l, i) => {
    if (atual.length && usado + l > util - larguraTexto) { blocos.push(atual); atual = []; usado = 0; }
    atual.push(i + 1);
    usado += l;
  });
  if (atual.length) blocos.push(atual);
  return blocos.length ? blocos : [[]];
}

export interface ModeloTabelaPdf { relatorio: RelatorioTabela; empresa: string; logo?: string | null; geradoEm: string }

export async function desenharTabela(m: ModeloTabelaPdf): Promise<{ pdf: Uint8Array; folhas: number }> {
  const r = m.relatorio;
  const doc = await PDFDocument.create();
  doc.setTitle(paraWinAnsi(r.titulo));
  doc.setCreator("Frivo");
  const normal = await doc.embedFont(StandardFonts.Helvetica);
  const negrito = await doc.embedFont(StandardFonts.HelveticaBold);
  const empresa = paraWinAnsi(m.empresa) || "Empresa";
  const d = new Desenho(doc, normal, negrito, { empresa, titulo: paraWinAnsi(r.titulo), geradoEm: paraWinAnsi(m.geradoEm) });

  const texto = (t: string, x: number, y: number, op: { fonte?: PDFFont; tamanho?: number; cor?: RGB; largura: number; direita?: boolean }) => {
    const fonte = op.fonte ?? normal, tamanho = op.tamanho ?? TAM;
    const t2 = cortarTexto(paraWinAnsi(t), op.largura, (s) => fonte.widthOfTextAtSize(s, tamanho));
    if (!t2) return;
    const dx = op.direita ? op.largura - fonte.widthOfTextAtSize(t2, tamanho) : 0;
    d.escrever(t2, x + dx, y, { fonte, tamanho, cor: op.cor });
  };

  // O cabeçalho na 1ª folha: a logo à esquerda do título, a razão social e os filtros
  d.novaPagina(true);
  const logo = await embutirLogo(doc, m.logo ?? null);
  const LOGO_ALT = 30;
  const logoLarg = logo ? Math.min(110, (logo.width / logo.height) * LOGO_ALT) : 0;
  const xTitulo = MARGEM + (logo ? logoLarg + 10 : 0);
  if (logo) {
    const alt = (logoLarg / logo.width) * logo.height;
    d.pagina.drawImage(logo, { x: MARGEM, y: d.altura - d.y - alt, width: logoLarg, height: alt });
  }
  d.escrever(paraWinAnsi(r.titulo), xTitulo, d.y, { tamanho: 15, fonte: negrito });
  d.y += 22;
  texto(`${empresa} · Gerado em ${m.geradoEm}`, xTitulo, d.y, { tamanho: 8.5, cor: C.apoio, largura: d.util - (xTitulo - MARGEM) });
  d.y += 14;
  if (r.filtros.length) {
    for (const linha of d.linhas(paraWinAnsi(`Filtro: ${r.filtros.join(" · ")}`), d.util, 8.5)) { d.escrever(linha, MARGEM, d.y, { tamanho: 8.5 }); d.y += 12; }
  }
  d.y += 8;
  if (d.y < TOPO_CONTEUDO) d.y = TOPO_CONTEUDO;

  const secao = (s: SecaoTabela) => {
    const larguras = largurasPdf(s.colunas);
    const ehTexto = (c: number) => !s.colunas[c].tipo || s.colunas[c].tipo === "texto";
    // Sem linha, um aviso só: a mesma frase não se repete em cada bloco de colunas
    const blocos = s.linhas.length ? blocosPorLargura(larguras, d.util, s.larguraPrimeiraPdf ?? LARG_TEXTO_MIN) : [[]];
    blocos.forEach((bloco, b) => {
      const largTexto = d.util - bloco.reduce((t, c) => t + larguras[c - 1], 0);
      // O x de cada coluna do bloco, depois da 1ª
      const xs = bloco.map((_, i) => MARGEM + largTexto + bloco.slice(0, i).reduce((t, c) => t + larguras[c - 1], 0));
      const titulo = blocos.length > 1 ? `${s.titulo} (colunas ${b + 1} de ${blocos.length})` : s.titulo;
      if (d.y + 20 + ALT_CAB + 8 + ALT_LINHA > d.fim) d.novaPagina(true);
      texto(titulo, MARGEM, d.y, { fonte: negrito, tamanho: 10, largura: d.util });
      d.y += 16;
      // O título da coluna em até duas linhas ("Contratos de / manutenção"): o nome do centro inteiro
      const titulos = bloco.map((c) => d.linhas(paraWinAnsi(s.colunas[c].titulo), larguras[c - 1] - 2 * RECUO, 6.8, negrito).slice(0, 2));
      const altCab = titulos.some((t) => t.length > 1) ? ALT_CAB + 8 : ALT_CAB;
      const cabecalho = () => {
        d.caixa(MARGEM, d.y, d.util, altCab, C.fundo, C.borda);
        texto(s.colunas[0]?.titulo ?? "", MARGEM + RECUO, d.y + altCab - 11, { fonte: negrito, tamanho: 6.8, cor: C.apoio, largura: largTexto - 2 * RECUO });
        titulos.forEach((linhas, i) => linhas.forEach((t, k) => texto(t, xs[i] + RECUO, d.y + altCab - 11 - (linhas.length - 1 - k) * 8,
          { fonte: negrito, tamanho: 6.8, cor: C.apoio, largura: larguras[bloco[i] - 1] - 2 * RECUO, direita: !ehTexto(bloco[i]) })));
        d.y += altCab;
      };
      if (!s.linhas.length) {
        texto(s.vazio ?? "Nada neste período.", MARGEM, d.y + 4, { tamanho: 9, cor: C.apoio, largura: d.util });
        d.y += 24;
        return;
      }
      cabecalho();
      for (const l of s.linhas) {
        const forte = l.estilo === "secao" || l.estilo === "total";
        const fonte = forte ? negrito : normal;
        const x = MARGEM + RECUO + (l.nivel ?? 0) * RECUO_NIVEL;
        // O texto quebra em até 3 linhas (antes, "Contrato de manutenção - Cl..."): a linha cresce com ele
        const quebrar = (t: string, largura: number) => {
          const todas = d.linhas(paraWinAnsi(t), largura, TAM, fonte);
          return todas.length > 3 ? [...todas.slice(0, 2), todas.slice(2).join(" ")] : todas;
        };
        const primeira = quebrar(textoDaCelula(l.celulas[0]), largTexto - (x - MARGEM) - RECUO);
        const demais = bloco.map((c) => {
          const t = textoDaCelula(l.celulas[c], s.colunas[c].tipo);
          return ehTexto(c) ? quebrar(t, larguras[c - 1] - 2 * RECUO) : [t];
        });
        const alt = ALT_LINHA + (Math.max(primeira.length, ...demais.map((t) => t.length)) - 1) * ENTRELINHA;
        if (d.y + alt > d.fim) { d.novaPagina(true); cabecalho(); }
        if (l.estilo === "total") d.caixa(MARGEM, d.y, d.util, alt, C.fundo);
        else if (l.estilo === "secao") d.caixa(MARGEM, d.y, d.util, alt, C.acentoClaro);
        primeira.forEach((t, k) => texto(t, x, d.y + 3.5 + k * ENTRELINHA, { fonte, largura: largTexto - (x - MARGEM) - RECUO }));
        bloco.forEach((c, i) => {
          const v = l.celulas[c];
          const tipo = s.colunas[c].tipo;
          demais[i].forEach((t, k) => texto(t, xs[i] + RECUO, d.y + 3.5 + k * ENTRELINHA, {
            fonte, largura: larguras[c - 1] - 2 * RECUO, direita: !ehTexto(c),
            cor: typeof v === "number" && v < 0 && (tipo === "valor" || tipo === "percentual") ? C.atrasado : undefined,
          }));
        });
        d.reta(MARGEM, d.y + alt, MARGEM + d.util, d.y + alt, C.linha);
        d.y += alt;
      }
      d.y += 14;
    });
  };
  for (const s of r.secoes) secao(s);

  d.rodapes(d.paginas.length);
  return { pdf: await doc.save(), folhas: d.paginas.length };
}

/** A planilha: uma aba por seção e a aba Filtros no fim */
export function planilhaDaTabela(r: RelatorioTabela, geradoEm: string): Buffer {
  return gerarXlsx([
    ...r.secoes.map((s) => ({
      nome: nomeDaAba(s.titulo),
      linhas: linhasDaPlanilha(s),
      larguras: s.colunas.map((c, i) => c.largura ?? (i === 0 ? 44 : 16)),
      // R$ como 1.234,56 e percentual como 12,5, como na tela e no PDF
      formatos: s.colunas.map((c) => (c.tipo === "valor" || c.tipo === "percentual" ? c.tipo : undefined)),
    })),
    { nome: "Filtros", linhas: linhasDosFiltros(r, geradoEm), larguras: [80] },
  ]);
}

const TIPOS: Record<FormatoTabela, string> = {
  pdf: "application/pdf",
  csv: "text/csv; charset=utf-8",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
};

/** A resposta do Exportar, já com quem exportou na trilha da empresa: o PDF abre no navegador (o Imprimir); as planilhas baixam */
export async function respostaTabela(formato: FormatoTabela, r: RelatorioTabela, o: { empresa: string; logo?: string | null; agora: Date; quem: { id?: string | null; empresaId: string } }): Promise<Response> {
  const geradoEm = geradoEmTabela(o.agora);
  let bytes: Uint8Array;
  if (formato === "pdf") bytes = (await desenharTabela({ relatorio: r, empresa: o.empresa, logo: o.logo, geradoEm })).pdf;
  else if (formato === "xlsx") bytes = new Uint8Array(planilhaDaTabela(r, geradoEm));
  else bytes = new Uint8Array(Buffer.from(gerarCsv(linhasDoCsv(r, geradoEm)), "utf8"));
  await registrarExportacao(o.quem, r.titulo, { formato, filtro: r.filtros.join("; ") });
  return respostaArquivo({ bytes, nomeArquivo: `${r.arquivo}.${formato}` }, TIPOS[formato], formato === "pdf");
}
