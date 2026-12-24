/**
 * O Exportar dos relatórios em tabela (lib/relatorios/tabela.ts): o PDF do Imprimir, a planilha .xlsx e o CSV, do
 * mesmo modelo. O PDF segue o padrão dos documentos (lib/pdf/timbre: o timbre, o título, os filtros e o pé com a página),
 * em folha deitada: quando as colunas não cabem na largura (a DRE com muitos centros de
 * custo), a tabela continua em blocos de colunas, cada bloco repetindo a 1ª coluna.
 */
import { PDFDocument } from "pdf-lib";
import { C, type Desenho } from "@/lib/pdf/desenho";
import { comUltimaFolhaCheia, type AjustesFolhas } from "@/lib/pdf/folhas";
import { documentoPadrao, timbre, type EmpresaDoTimbre } from "@/lib/pdf/timbre";
import { empresaDoTimbre } from "@/lib/pdf/timbre-server";
import { respostaArquivo } from "@/lib/pdf/resposta";
import { gerarCsv, gerarXlsx } from "@/lib/folha/planilha";
import { formatarData } from "@/lib/utils";
import {
  linhasDaPlanilha, linhasDoCsv, linhasDosFiltros, nomeDaAba, textoDaCelula,
  type ColunaTabela, type FormatoTabela, type RelatorioTabela, type SecaoTabela,
} from "@/lib/relatorios/tabela";
import { codigoDaPlanilha, corDoDestaque } from "@/lib/relatorios/formato";
import { registrarExportacao } from "@/lib/auditoria/trilha-server";

/** "21/12/2026 às 14:30", no relógio de Brasília */
export const geradoEmTabela = (agora: Date) => formatarData(agora, "dd/MM/yyyy 'às' HH:mm");

const COR_DESTAQUE = { vermelho: C.atrasado, verde: C.ok, amarelo: C.atencao } as const;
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

export interface ModeloTabelaPdf { relatorio: RelatorioTabela; empresa: EmpresaDoTimbre; geradoEm: string }

async function folhasDaTabela(m: ModeloTabelaPdf, ajustes: AjustesFolhas) {
  const r = m.relatorio;
  const pdf = await PDFDocument.create();
  pdf.setTitle(r.titulo);
  pdf.setCreator("Frivo");
  const doc = await documentoPadrao(pdf, m.empresa, r.titulo, m.geradoEm, ajustes), { d } = doc;
  d.novaPagina(true);
  timbre(doc, r.titulo);
  filtrosDoRelatorio(d, r.filtros);

  const semLinhas = (s: SecaoTabela) => {
    if (s.titulo !== r.titulo) d.titulo(s.titulo, 14);
    d.paragrafo(s.vazio ?? "Nada neste período.", { tamanho: 9, cor: C.apoio, depois: 12 });
  };
  r.secoes.forEach((s, n) => {
    // A seção sem linha saiu junto da tabela de antes: não abre uma folha só para o aviso
    if (!s.linhas.length) { if (!r.secoes[n - 1]?.linhas.length) semLinhas(s); return; }
    const seguinte = r.secoes[n + 1]?.linhas.length === 0 ? r.secoes[n + 1] : null;
    const larguras = largurasPdf(s.colunas);
    const ehTexto = (c: number) => !s.colunas[c].tipo || s.colunas[c].tipo === "texto";
    const blocos = blocosPorLargura(larguras, d.util, s.larguraPrimeiraPdf ?? LARG_TEXTO_MIN);
    blocos.forEach((bloco, b) => {
      // A seção com o nome do relatório já tem o título do documento
      const titulo = blocos.length > 1 ? `${s.titulo} (colunas ${b + 1} de ${blocos.length})` : s.titulo;
      if (titulo !== r.titulo) d.titulo(titulo);
      const largTexto = d.util - bloco.reduce((t, c) => t + larguras[c - 1], 0), indices = [0, ...bloco];
      d.tabela(
        indices.map((c) => ({ titulo: s.colunas[c]?.titulo ?? "", largura: c ? larguras[c - 1] : largTexto, direita: c > 0 && !ehTexto(c) })),
        s.linhas.map((l) => indices.map((c) => (c ? textoDaCelula(l.celulas[c], s.colunas[c].tipo, s.colunas[c].formato) : textoDaCelula(l.celulas[0])))),
        {
          folga: 5,
          ...(seguinte && b === blocos.length - 1 ? { fecho: { altura: 60, desenhar: () => { d.espaco(10); semLinhas(seguinte); } } } : {}),
          estilo: (i) => {
            const l = s.linhas[i];
            return {
              recuo: (l.nivel ?? 0) * RECUO_NIVEL, negrito: l.estilo === "secao" || l.estilo === "total",
              fundo: l.estilo === "secao" ? C.acentoClaro : l.estilo === "total" ? C.fundo : undefined,
              tinta: (i2) => {
                const c = indices[i2], v = l.celulas[c], tipo = s.colunas[c]?.tipo;
                const cor = l.estilo === "total" ? null : corDoDestaque(v, s.colunas[c]?.formato);
                if (cor) return COR_DESTAQUE[cor];
                return c && typeof v === "number" && v < 0 && (tipo === "valor" || tipo === "percentual") ? C.atrasado : undefined;
              },
            };
          },
          // O título do grupo com a primeira linha dele, e o total com a última
          junto: (i) => s.linhas[i].estilo === "secao" || s.linhas[i + 1]?.estilo === "total",
        },
      );
      d.espaco(6);
    });
  });

  d.rodapes(d.paginas.length);
  return { d, salvar: async () => ({ pdf: await pdf.save(), folhas: d.paginas.length }) };
}

export async function desenharTabela(m: ModeloTabelaPdf): Promise<{ pdf: Uint8Array; folhas: number }> {
  return comUltimaFolhaCheia((ajustes) => folhasDaTabela(m, ajustes));
}

/** Os filtros do relatório, embaixo do título: o que está na tabela e o que ficou de fora */
export function filtrosDoRelatorio(d: Desenho, filtros: readonly string[]) {
  if (!filtros.length) return;
  // Cada filtro inteiro na linha; o comprido demais quebra como texto
  d.linhasDePartes(filtros.join(" · "), d.util, 8.25).forEach((l) => d.paragrafo(l, { tamanho: 8.25, cor: C.apoio }));
  d.espaco(8);
}

/** A planilha: uma aba por seção e a aba Filtros no fim */
export function planilhaDaTabela(r: RelatorioTabela, geradoEm: string): Buffer {
  return gerarXlsx([
    ...r.secoes.map((s) => ({
      nome: nomeDaAba(s.titulo),
      linhas: linhasDaPlanilha(s),
      larguras: s.colunas.map((c, i) => c.largura ?? (i === 0 ? 44 : 16)),
      // R$ como 1.234,56 e percentual como 12,5, como na tela e no PDF; o dia na coluna de texto vai como data
      formatos: s.colunas.map((c) => {
        if (!c.tipo || c.tipo === "texto") return "data";
        const codigo = c.tipo && c.tipo !== "texto" ? codigoDaPlanilha(c.tipo, c.formato) : null;
        return codigo ? { codigo } : c.tipo === "valor" || c.tipo === "percentual" ? c.tipo : undefined;
      }),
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
  if (formato === "pdf") bytes = (await desenharTabela({ relatorio: r, empresa: (await empresaDoTimbre(o.quem.empresaId)) ?? { nome: o.empresa, cnpj: "", logo: o.logo }, geradoEm })).pdf;
  else if (formato === "xlsx") bytes = new Uint8Array(planilhaDaTabela(r, geradoEm));
  else bytes = new Uint8Array(Buffer.from(gerarCsv(linhasDoCsv(r, geradoEm)), "utf8"));
  await registrarExportacao(o.quem, r.titulo, { formato, filtro: r.filtros.join("; ") });
  return respostaArquivo({ bytes, nomeArquivo: `${r.arquivo}.${formato}` }, TIPOS[formato], formato === "pdf");
}
