/**
 * Os filtros da DRE Gerencial e da Visão de caixa (diferenças do Conta Azul, linhas 125 a 135), regras PURAS:
 *  - o período: o ano, a periodicidade (mensal, bimestral, trimestral, semestral ou anual) e a data que vale
 *    (competência, vencimento ou baixa);
 *  - as pílulas: Categoria superior (o grupo), Centro de custo e Nome do cliente ou fornecedor, com vários valores;
 *  - a célula: os lançamentos que formam um valor da tabela (a linha e a coluna). Somados, dão o próprio valor, porque
 *    saem dos mesmos movimentos e da mesma classificação da tabela (lib/financeiro/dre › classificarMovimentoDre).
 */
import {
  ESTRUTURA_DRE, SEM_GRUPO_DRE, classificarMovimentoDre,
  type BaseDre, type CategoriaDre, type MovimentoDre,
} from "@/lib/financeiro/dre";
import type { MovimentoComOrigem } from "@/lib/financeiro/centros-lancamentos";
import { SEM_VALOR, filtroPeriodoDaUrl, listaDaUrl, type FiltroPeriodo, type OpcaoChip } from "@/lib/financeiro/relacao-contas";
import type { FormatoTabela } from "@/lib/relatorios/tabela";

/* ───────── O período ───────── */

export const PERIODICIDADES = ["mensal", "bimestral", "trimestral", "semestral", "anual"] as const;
export type Periodicidade = (typeof PERIODICIDADES)[number];
export const ROTULO_PERIODICIDADE: Record<Periodicidade, string> = {
  mensal: "Mensal", bimestral: "Bimestral", trimestral: "Trimestral", semestral: "Semestral", anual: "Anual",
};
const MESES_POR_COLUNA: Record<Periodicidade, number> = { mensal: 1, bimestral: 2, trimestral: 3, semestral: 6, anual: 12 };
export const periodicidadeDaUrl = (v: string | null | undefined): Periodicidade =>
  (PERIODICIDADES as readonly string[]).includes(v ?? "") ? (v as Periodicidade) : "mensal";

const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

export interface ColunaPeriodo {
  rotulo: string;
  /** O primeiro e o último dia da coluna (AAAA-MM-DD) */
  de: string;
  ate: string;
}

/** As colunas do ano: "jan/2026", "jan a mar/2026", "2026" */
export function colunasDoAno(ano: number, periodicidade: Periodicidade): ColunaPeriodo[] {
  const passo = MESES_POR_COLUNA[periodicidade];
  return Array.from({ length: 12 / passo }, (_, i) => {
    const primeiro = i * passo, ultimo = primeiro + passo - 1;
    const dois = (n: number) => String(n).padStart(2, "0");
    return {
      rotulo: passo === 12 ? String(ano) : passo === 1 ? `${MESES[primeiro]}/${ano}` : `${MESES[primeiro]} ${passo === 2 ? "e" : "a"} ${MESES[ultimo]}/${ano}`,
      de: `${ano}-${dois(primeiro + 1)}-01`,
      ate: `${ano}-${dois(ultimo + 1)}-${dois(new Date(Date.UTC(ano, ultimo + 1, 0)).getUTCDate())}`,
    };
  });
}

/** Em que coluna o dia entra (null = fora do ano) */
export function colunaDoDia(dia: string, ano: number, periodicidade: Periodicidade): number | null {
  if (!dia.startsWith(`${ano}-`)) return null;
  return Math.floor((Number(dia.slice(5, 7)) - 1) / MESES_POR_COLUNA[periodicidade]);
}

/* ───────── A URL ───────── */

export interface FiltrosDre {
  /** Os grupos marcados (id do grupo ou "sem-grupo"); null = todos */
  grupos: string[] | null;
  /** Os centros marcados (id ou "sem"); null = todos */
  centros: string[] | null;
  /** Os clientes e fornecedores marcados (o nome); null = todos */
  pessoas: string[] | null;
}
export interface ParamsDre extends FiltrosDre {
  ano: number;
  periodicidade: Periodicidade;
  /** A data que põe o lançamento no período. A Visão de caixa é sempre a da baixa */
  por: FiltroPeriodo;
}

export const SEM_FILTRO_DRE: FiltrosDre = { grupos: null, centros: null, pessoas: null };
export const temFiltroDre = (f: FiltrosDre) => !!(f.grupos || f.centros || f.pessoas);

type Sp = Record<string, string | string[] | undefined>;
const primeiro = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
/** Os valores de um parâmetro repetido (o nome pode ter vírgula: um `pessoa=` por nome) */
const repetidos = (v: string | string[] | undefined) => {
  const lista = [...new Set((Array.isArray(v) ? v : v ? [v] : []).map((s) => s.trim()).filter(Boolean))];
  return lista.length ? lista : null;
};

export function filtrosDreDaUrl(sp: Sp): FiltrosDre {
  return { grupos: listaDaUrl(primeiro(sp.grupo)), centros: listaDaUrl(primeiro(sp.centro)), pessoas: repetidos(sp.pessoa) };
}

/** A data que vale: na Visão de caixa, a da baixa; na DRE, a escolhida (sem escolha, a competência) */
export const porDaUrl = (base: BaseDre, v: string | null | undefined): FiltroPeriodo =>
  base === "caixa" ? "baixa" : v ? filtroPeriodoDaUrl(v) : "competencia";

/** URLSearchParams → objeto, com o parâmetro repetido como lista (o mesmo que a página recebe) */
export function paramsComListas(q: URLSearchParams): Sp {
  const out: Sp = {};
  for (const k of new Set(q.keys())) { const v = q.getAll(k); out[k] = v.length > 1 ? v : v[0]; }
  return out;
}

const TELA: Record<BaseDre, string> = { competencia: "/financeiro/relatorios/dre", caixa: "/financeiro/relatorios/visao-de-caixa" };
export const API_DRE = "/api/financeiro/relatorios/dre";

function parametros(base: BaseDre, p: ParamsDre): URLSearchParams {
  const q = new URLSearchParams({ ano: String(p.ano) });
  if (base === "competencia" && p.por !== "competencia") q.set("filtro", p.por);
  if (p.periodicidade !== "mensal") q.set("periodicidade", p.periodicidade);
  if (p.grupos?.length) q.set("grupo", p.grupos.join(","));
  if (p.centros?.length) q.set("centro", p.centros.join(","));
  for (const nome of p.pessoas ?? []) q.append("pessoa", nome);
  return q;
}
/** O endereço da tela, com os filtros (os padrões ficam fora) */
export const hrefDreFiltrada = (base: BaseDre, p: ParamsDre) => `${TELA[base]}?${parametros(base, p)}`;
/** O Exportar, com os filtros da tela */
export function hrefExportarDre(base: BaseDre, p: ParamsDre, formato: FormatoTabela): string {
  const q = parametros(base, p);
  q.set("base", base);
  q.set("formato", formato);
  return `${API_DRE}?${q}`;
}
/** Os lançamentos de uma célula: a linha e o período (o primeiro dia da coluna, ou "total") */
export function hrefCelulaDre(base: BaseDre, p: ParamsDre, linha: string, periodo: string): string {
  const q = parametros(base, p);
  q.set("base", base);
  q.set("linha", linha);
  q.set("periodo", periodo);
  return `${API_DRE}/lancamentos?${q}`;
}

/* ───────── As pílulas ───────── */

export const TITULO_PILULA_DRE = { grupos: "Categoria superior", centros: "Centro de custo", pessoas: "Nome do cliente ou fornecedor" } as const;
export type PilulaDre = keyof typeof TITULO_PILULA_DRE;
export const PILULAS_DRE = Object.keys(TITULO_PILULA_DRE) as PilulaDre[];
export const SEM_GRUPO_FILTRO = "sem-grupo";
/** O lançamento sem cliente nem fornecedor na conta */
export const SEM_PESSOA = "(Sem nome)";

// A folha somada (sem a permissão Folha) não tem nome nem conta: vale a descrição dela
const pessoaDo = (m: MovimentoComOrigem) => m.origem?.nome?.trim() || (m.origem && !m.origem.contaId ? m.origem.descricao : SEM_PESSOA);
const mapa = (categorias: readonly CategoriaDre[]) => new Map(categorias.map((c) => [c.id, c]));

/** Só os movimentos dos valores marcados em cada pílula */
export function filtrarMovimentosDre<T extends MovimentoComOrigem>(movimentos: readonly T[], f: FiltrosDre, categorias: readonly CategoriaDre[]): T[] {
  if (!temFiltroDre(f)) return [...movimentos];
  const porId = mapa(categorias);
  const grupos = f.grupos && new Set(f.grupos), centros = f.centros && new Set(f.centros), pessoas = f.pessoas && new Set(f.pessoas);
  return movimentos.filter((m) =>
    (!centros || centros.has(m.centroCustoId || SEM_VALOR))
    && (!pessoas || pessoas.has(pessoaDo(m)))
    && (!grupos || grupos.has(classificarMovimentoDre(m, porId).grupo?.id ?? SEM_GRUPO_FILTRO)));
}

const alfabeto = (a: OpcaoChip, b: OpcaoChip) => a.rotulo.localeCompare(b.rotulo, "pt-BR", { sensitivity: "base" });

/** A lista de cada pílula: os valores que os movimentos do ano têm, com o "sem" no fim */
export function opcoesDaDre(movimentos: readonly MovimentoComOrigem[], categorias: readonly CategoriaDre[], centros: readonly { id: string; nome: string }[]): Record<PilulaDre, OpcaoChip[]> {
  const porId = mapa(categorias);
  const nomeCentro = new Map(centros.map((c) => [c.id, c.nome]));
  const grupos = new Map<string, string>(), usados = new Map<string, string>(), pessoas = new Set<string>();
  for (const m of movimentos) {
    const g = classificarMovimentoDre(m, porId).grupo;
    grupos.set(g?.id ?? SEM_GRUPO_FILTRO, g ? g.rotulo ?? g.nome : `(${SEM_GRUPO_DRE})`);
    const c = m.centroCustoId || SEM_VALOR;
    usados.set(c, c === SEM_VALOR ? "(Sem centro de custo)" : nomeCentro.get(c) ?? "(Centro não encontrado)");
    pessoas.add(pessoaDo(m));
  }
  const ordenar = (lista: OpcaoChip[], sem: string) => lista.sort((a, b) => Number(a.valor === sem) - Number(b.valor === sem) || alfabeto(a, b));
  return {
    grupos: ordenar([...grupos].map(([valor, rotulo]) => ({ valor, rotulo })), SEM_GRUPO_FILTRO),
    centros: ordenar([...usados].map(([valor, rotulo]) => ({ valor, rotulo })), SEM_VALOR),
    pessoas: ordenar([...pessoas].map((valor) => ({ valor, rotulo: valor })), SEM_PESSOA),
  };
}

/* ───────── A célula ───────── */

/** As seções que um resultado soma: as de cima dele, menos a que fica fora do resultado */
function secoesDoResultado(id: string): Set<string> | null {
  const i = ESTRUTURA_DRE.findIndex((x) => "resultado" in x && x.resultado === id);
  return i < 0 ? null : new Set(ESTRUTURA_DRE.slice(0, i).flatMap((x) => ("secao" in x ? [x.secao] : [])));
}

/** Os movimentos que formam a célula: a seção, o grupo, a categoria ou o resultado (`linha`), na coluna do período */
export function movimentosDaCelula<T extends MovimentoDre>(movimentos: readonly T[], categorias: readonly CategoriaDre[], o: {
  linha: string; coluna: number | null; ano: number; periodicidade: Periodicidade;
}): T[] {
  const porId = mapa(categorias);
  const somadas = secoesDoResultado(o.linha);
  return movimentos.filter((m) => {
    const col = colunaDoDia(m.dia, o.ano, o.periodicidade);
    if (col === null || (o.coluna !== null && col !== o.coluna)) return false;
    const c = classificarMovimentoDre(m, porId);
    return somadas ? somadas.has(c.secao) : o.linha === c.secao || o.linha === c.idGrupo || o.linha === c.idCategoria;
  });
}
