/**
 * O RELATÓRIO EM TABELA, comum aos relatórios do catálogo (lib/financeiro/relatorios.ts): o que cada relatório monta
 * para o Exportar (o PDF do Imprimir, a planilha .xlsx e o CSV). Regras puras: cada relatório diz as seções, as
 * colunas e as linhas; lib/relatorios/tabela-exportar.ts desenha o PDF e gera as planilhas do mesmo modelo.
 *
 * Os valores em dinheiro vão em reais, com o sinal (despesa negativa); o percentual vai como número (12,3 = 12,3 %).
 */

import { numeroFormatado, type FormatoColuna } from "@/lib/relatorios/formato";

export const FORMATOS_TABELA = ["pdf", "xlsx", "csv"] as const;
export type FormatoTabela = (typeof FORMATOS_TABELA)[number];

export const ROTULO_FORMATO_TABELA: Record<FormatoTabela, string> = { pdf: "Imprimir (PDF)", xlsx: "Planilha (Excel)", csv: "CSV" };

export const formatoTabelaDaUrl = (v: string | null | undefined): FormatoTabela =>
  (FORMATOS_TABELA as readonly string[]).includes(v ?? "") ? (v as FormatoTabela) : "pdf";

export type TipoColunaTabela = "texto" | "valor" | "percentual" | "numero";

export interface ColunaTabela {
  titulo: string;
  tipo?: TipoColunaTabela;
  /** Largura na planilha (em caracteres) */
  largura?: number;
  /** O "Formatar" do relatório personalizado: no PDF e na planilha; o CSV leva o valor inteiro */
  formato?: FormatoColuna;
}

export type EstiloLinhaTabela = "normal" | "secao" | "total";

export interface LinhaTabela {
  celulas: (string | number | null)[];
  /** O recuo da 1ª coluna (0, 1, 2…): os níveis da DRE */
  nivel?: number;
  estilo?: EstiloLinhaTabela;
}

export interface SecaoTabela {
  /** O título no PDF e o nome da aba na planilha (até 31 caracteres) */
  titulo: string;
  colunas: ColunaTabela[];
  linhas: LinhaTabela[];
  /** O texto quando não há linha */
  vazio?: string;
  /** A largura mínima da 1ª coluna no PDF, em pontos (padrão 170): uma data cabe em menos */
  larguraPrimeiraPdf?: number;
}

export interface RelatorioTabela {
  titulo: string;
  /** "Período: dezembro de 2026", "Centro de custo: Todos"… (o cabeçalho do PDF e a aba Filtros da planilha) */
  filtros: string[];
  secoes: SecaoTabela[];
  /** O nome do arquivo, sem a extensão ("dre-centro-de-custo-2026-12") */
  arquivo: string;
}

// Um formatador só: criar um por célula pesava no relatório de milhares de linhas
const DUAS_CASAS = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const UMA_CASA = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
/** "12.345,67" (sem o R$: a coluna já diz que é dinheiro) */
export const valorTabela = (v: number) => DUAS_CASAS.format(v);
/** "12,3%" */
export const percentualTabela = (v: number) => `${UMA_CASA.format(v)}%`;

/** A célula como texto (o PDF): dinheiro com duas casas, percentual com uma; vazio "–". O dinheiro zerado sai "0,00", como na tela */
export function textoDaCelula(v: string | number | null | undefined, tipo: TipoColunaTabela = "texto", formato?: FormatoColuna): string {
  if (v === null || v === undefined || v === "") return "–";
  if (typeof v === "string") return v;
  if (formato && tipo !== "texto") return numeroFormatado(v, tipo, formato);
  if (tipo === "valor") return valorTabela(v);
  if (tipo === "percentual") return percentualTabela(v);
  return v.toLocaleString("pt-BR");
}

/** O nome da aba: o Excel aceita até 31 caracteres e não aceita : \ / ? * [ ] */
export const nomeDaAba = (t: string) => t.replace(/[:\\/?*[\]]/g, " ").replace(/\s+/g, " ").trim().slice(0, 31) || "Relatório";

/** As linhas da planilha de uma seção: os títulos e cada linha (o recuo do nível em espaços na 1ª coluna) */
export function linhasDaPlanilha(s: SecaoTabela): (string | number)[][] {
  return [
    s.colunas.map((c) => c.titulo),
    ...s.linhas.map((l) => l.celulas.map((v, i) => {
      if (v === null || v === undefined) return "";
      if (i === 0 && typeof v === "string") return `${"  ".repeat(l.nivel ?? 0)}${v}`;
      return v;
    })),
  ];
}

const CSV_VALOR = new Intl.NumberFormat("pt-BR", { useGrouping: false, minimumFractionDigits: 2, maximumFractionDigits: 2, signDisplay: "negative" });
const CSV_PERCENTUAL = new Intl.NumberFormat("pt-BR", { useGrouping: false, minimumFractionDigits: 1, maximumFractionDigits: 1, signDisplay: "negative" });

/**
 * O número no CSV, com o MESMO arredondamento da tela, da planilha e do PDF: o meio centavo sobe (43,595 = "43,60"; o
 * `toFixed` daria "43,59", porque o binário guarda um pouco menos). O zero sai sem sinal.
 */
const numeroDoCsv = (v: number, tipo?: TipoColunaTabela) =>
  (tipo === "valor" ? CSV_VALOR.format(v) : tipo === "percentual" ? CSV_PERCENTUAL.format(v) : String(v).replace(".", ","));

/**
 * O CSV brasileiro: "-1500,00" (o Excel lê como número); cada seção com o título e uma linha em branco entre elas.
 * Com `geradoEm`, o período e os filtros vão no fim: a 1ª linha continua sendo a dos títulos das colunas.
 */
export function linhasDoCsv(r: RelatorioTabela, geradoEm?: string): string[][] {
  const out: string[][] = [];
  r.secoes.forEach((s, k) => {
    if (k > 0) out.push([]);
    if (r.secoes.length > 1) out.push([s.titulo]);
    for (const [j, l] of linhasDaPlanilha(s).entries()) {
      out.push(l.map((v, i) => (typeof v === "number" ? numeroDoCsv(v, j === 0 ? undefined : s.colunas[i]?.tipo) : v)));
    }
  });
  if (geradoEm) out.push([], ...linhasDosFiltros(r, geradoEm));
  return out;
}

/** A aba Filtros da planilha: o título, cada filtro e quando foi gerado */
export const linhasDosFiltros = (r: RelatorioTabela, geradoEm: string): string[][] =>
  [[r.titulo], ...r.filtros.map((f) => [f]), [`Gerado em ${geradoEm}`]];
