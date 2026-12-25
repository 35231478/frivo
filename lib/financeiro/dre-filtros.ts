/**
 * Os filtros da DRE Gerencial e da Visão de caixa (diferenças do Conta Azul, linhas 125 a 135), regras PURAS:
 *  - o período: o mês (como a DRE do Conta Azul abre) ou o ano; no ano, a periodicidade (mensal, bimestral, trimestral, semestral ou anual); e a data que vale
 *    (competência, vencimento ou baixa);
 *  - as pílulas: Categoria superior (o grupo), Centro de custo e Nome do cliente ou fornecedor, com vários valores;
 *  - as engrenagens dos títulos (linha 137): a lista de linhas, de períodos e de categorias, com a ordem dos períodos e das
 *    categorias. As linhas da DRE ficam sempre na ordem da estrutura: cada total soma as de cima dele;
 *  - a célula: os lançamentos que formam um valor da tabela (a linha e a coluna). Somados, dão o próprio valor, porque
 *    saem dos mesmos movimentos e da mesma classificação da tabela (lib/financeiro/dre › classificarMovimentoDre).
 */
import { compararSemAcento } from "@/lib/ordem-texto";
import {
  ESTRUTURA_PADRAO, SEM_CATEGORIA_DRE, SEM_GRUPO_DRE, classificarMovimentoDre, estruturaCompleta, linhasDoTotal,
  type BaseDre, type CategoriaDre, type ItemEstruturaDre, type MovimentoDre,
} from "@/lib/financeiro/dre";
import type { MovimentoComOrigem } from "@/lib/financeiro/centros-lancamentos";
import { RE_MES, SEM_VALOR, filtroPeriodoDaUrl, listaDaUrl, type FiltroPeriodo, type OpcaoChip } from "@/lib/financeiro/relacao-contas";
import type { FormatoTabela } from "@/lib/relatorios/tabela";
import { comparadorDeCentros, type CentroComCodigo } from "@/lib/financeiro/centros-custo";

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

/** O mês pedido na URL. Só a DRE tem: a Visão de caixa é sempre do ano */
export const mesDreDaUrl = (base: BaseDre, v: string | null | undefined): string | null => (base === "competencia" && RE_MES.test(v ?? "") ? v! : null);
/** As colunas da tela: a do mês pedido ou as do ano */
export const colunasDaDre = (p: Pick<ParamsDre, "ano" | "mes" | "periodicidade">): ColunaPeriodo[] =>
  colunasDoAno(p.ano, p.periodicidade).filter((c) => !p.mes || c.de.startsWith(p.mes));
/** O título da última coluna: no mês, "Valor", como no Conta Azul */
export const tituloTotalDre = (p: Pick<ParamsDre, "ano" | "mes">) => (p.mes ? "Valor" : `Total ${p.ano}`);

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
  /** As linhas marcadas (o id da linha); null = todas */
  linhas: string[] | null;
  /** Os períodos marcados, pelo primeiro mês da coluna ("04"); null = todos */
  meses: string[] | null;
  /** As categorias marcadas (id ou "sem-categoria"); null = todas */
  categorias: string[] | null;
}
export const ORDENS_MES = ["az", "za"] as const;
export const ORDENS_CATEGORIA = ["az", "valor"] as const;
export interface ParamsDre extends FiltrosDre {
  ano: number;
  /** A DRE de um mês só ("AAAA-MM", do mesmo ano); sem ele, o ano inteiro */
  mes?: string | null;
  periodicidade: Periodicidade;
  /** A data que põe o lançamento no período. A Visão de caixa é sempre a da baixa */
  por: FiltroPeriodo;
  /** "za" = do período mais novo ao mais antigo (padrão: do mais antigo ao mais novo) */
  ordemMes?: (typeof ORDENS_MES)[number];
  /** "za" = da última linha à primeira (padrão: na ordem da DRE) */
  ordemLinha?: (typeof ORDENS_MES)[number];
  /** "valor" = do maior ao menor valor do ano dentro de cada grupo (padrão: de A a Z) */
  ordemCategoria?: (typeof ORDENS_CATEGORIA)[number];
}

export const SEM_FILTRO_DRE: FiltrosDre = { grupos: null, centros: null, pessoas: null, linhas: null, meses: null, categorias: null };
export const temFiltroDre = (f: FiltrosDre) => Object.keys(SEM_FILTRO_DRE).some((k) => f[k as keyof FiltrosDre]);

type Sp = Record<string, string | string[] | undefined>;
const primeiro = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
/** Os valores de um parâmetro repetido (o nome pode ter vírgula: um `pessoa=` por nome) */
const repetidos = (v: string | string[] | undefined) => {
  const lista = [...new Set((Array.isArray(v) ? v : v ? [v] : []).map((s) => s.trim()).filter(Boolean))];
  return lista.length ? lista : null;
};

export function filtrosDreDaUrl(sp: Sp): FiltrosDre {
  return {
    grupos: listaDaUrl(primeiro(sp.grupo)), centros: listaDaUrl(primeiro(sp.centro)), pessoas: repetidos(sp.pessoa),
    linhas: listaDaUrl(primeiro(sp.linhas)), meses: listaDaUrl(primeiro(sp.meses)), categorias: listaDaUrl(primeiro(sp.categorias)),
  };
}
export const ordensDreDaUrl = (sp: Sp): Pick<ParamsDre, "ordemMes" | "ordemLinha" | "ordemCategoria"> =>
  ({ ordemMes: primeiro(sp.ordemMes) === "za" ? "za" : "az", ordemLinha: primeiro(sp.ordemLinha) === "za" ? "za" : "az", ordemCategoria: primeiro(sp.ordemCategoria) === "valor" ? "valor" : "az" });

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
  const q = new URLSearchParams(p.mes ? { mes: p.mes } : { ano: String(p.ano) });
  if (base === "competencia" && p.por !== "competencia") q.set("filtro", p.por);
  if (!p.mes && p.periodicidade !== "mensal") q.set("periodicidade", p.periodicidade);
  if (p.grupos?.length) q.set("grupo", p.grupos.join(","));
  if (p.centros?.length) q.set("centro", p.centros.join(","));
  for (const nome of p.pessoas ?? []) q.append("pessoa", nome);
  for (const k of ["linhas", "meses", "categorias"] as const) if (p[k]?.length && !(p.mes && k === "meses")) q.set(k, p[k].join(","));
  if (p.ordemMes === "za") q.set("ordemMes", "za");
  if (p.ordemLinha === "za") q.set("ordemLinha", "za");
  if (p.ordemCategoria === "valor") q.set("ordemCategoria", "valor");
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
/** Os filtros das engrenagens dos títulos da tabela */
export const TITULO_COLUNA_DRE = { linhas: "Linha", meses: "Período", categorias: "Categoria" } as const;
export type ColunaDre = keyof typeof TITULO_COLUNA_DRE;
const MES_DE: Record<FiltroPeriodo, string> = { competencia: "Mês de competência", vencimento: "Mês de vencimento", baixa: "Mês da baixa" };
/** O título na tabela, como no Conta Azul: "DRE", "Categoria" e, mês a mês, "Mês de competência" (ou a data escolhida) */
export const tituloColunaDre = (k: ColunaDre, base: BaseDre, p: Pick<ParamsDre, "por" | "periodicidade">) =>
  k === "linhas" && base === "competencia" ? "DRE" : k === "meses" && p.periodicidade === "mensal" ? MES_DE[p.por] : TITULO_COLUNA_DRE[k];
export type OpcoesFiltroDre = Record<PilulaDre | ColunaDre, OpcaoChip[]>;
export const PILULAS_DRE = Object.keys(TITULO_PILULA_DRE) as PilulaDre[];
export const SEM_GRUPO_FILTRO = "sem-grupo";
export const SEM_CATEGORIA_FILTRO = "sem-categoria";
/** O lançamento sem cliente nem fornecedor na conta */
export const SEM_PESSOA = "(Sem nome)";

// A folha somada (sem a permissão Folha) não tem nome nem conta: vale a descrição dela
const pessoaDo = (m: MovimentoComOrigem) => m.origem?.nome?.trim() || (m.origem && !m.origem.contaId ? m.origem.descricao : SEM_PESSOA);
/** O primeiro mês da coluna em que o dia cai: "04" para maio na DRE trimestral */
const mesDaColuna = (dia: string, periodicidade: Periodicidade) => {
  const passo = MESES_POR_COLUNA[periodicidade];
  return String(Math.floor((Number(dia.slice(5, 7)) - 1) / passo) * passo + 1).padStart(2, "0");
};
const mapa = (categorias: readonly CategoriaDre[]) => new Map(categorias.map((c) => [c.id, c]));

/** Só os movimentos dos valores marcados em cada pílula e em cada engrenagem */
export function filtrarMovimentosDre<T extends MovimentoComOrigem>(movimentos: readonly T[], f: FiltrosDre & { periodicidade?: Periodicidade }, categorias: readonly CategoriaDre[], itens?: readonly ItemEstruturaDre[]): T[] {
  if (!temFiltroDre(f)) return [...movimentos];
  const porId = mapa(categorias);
  const conjunto = (v: string[] | null) => (v ? new Set(v) : null);
  const [grupos, centros, pessoas, linhas, meses, cats] = [f.grupos, f.centros, f.pessoas, f.linhas, f.meses, f.categorias].map(conjunto);
  return movimentos.filter((m) => {
    if (centros && !centros.has(m.centroCustoId || SEM_VALOR)) return false;
    if (pessoas && !pessoas.has(pessoaDo(m))) return false;
    if (meses && !meses.has(mesDaColuna(m.dia, f.periodicidade ?? "mensal"))) return false;
    if (!grupos && !linhas && !cats) return true;
    const c = classificarMovimentoDre(m, porId, itens);
    return (!grupos || grupos.has(c.grupo?.id ?? SEM_GRUPO_FILTRO)) && (!linhas || linhas.has(c.secao)) && (!cats || cats.has(c.cat?.id ?? SEM_CATEGORIA_FILTRO));
  });
}

const alfabeto = (a: OpcaoChip, b: OpcaoChip) => compararSemAcento(a.rotulo, b.rotulo);

/** A lista de cada pílula e de cada engrenagem: os valores que os movimentos do ano têm, com o "sem" no fim */
export function opcoesDaDre(movimentos: readonly MovimentoComOrigem[], categorias: readonly CategoriaDre[], centros: readonly CentroComCodigo[],
  itens: readonly ItemEstruturaDre[] = ESTRUTURA_PADRAO, p?: Pick<ParamsDre, "ano" | "periodicidade">): OpcoesFiltroDre {
  const porId = mapa(categorias);
  const nomeCentro = new Map(centros.map((c) => [c.id, c.nome]));
  const grupos = new Map<string, string>(), usados = new Map<string, string>(), pessoas = new Set<string>(), linhas = new Set<string>(), meses = new Set<string>(), cats = new Map<string, string>();
  const periodicidade = p?.periodicidade ?? "mensal";
  for (const m of movimentos) {
    const { grupo: g, secao, cat } = classificarMovimentoDre(m, porId, itens);
    linhas.add(secao);
    meses.add(mesDaColuna(m.dia, periodicidade));
    cats.set(cat?.id ?? SEM_CATEGORIA_FILTRO, cat?.nome ?? `(${SEM_CATEGORIA_DRE})`);
    grupos.set(g?.id ?? SEM_GRUPO_FILTRO, g ? g.rotulo ?? g.nome : `(${SEM_GRUPO_DRE})`);
    const c = m.centroCustoId || SEM_VALOR;
    usados.set(c, c === SEM_VALOR ? "(Sem centro de custo)" : nomeCentro.get(c) ?? "(Centro não encontrado)");
    pessoas.add(pessoaDo(m));
  }
  const ordenar = (lista: OpcaoChip[], sem: string, antes?: (a: string, b: string) => number) =>
    lista.sort((a, b) => Number(a.valor === sem) - Number(b.valor === sem) || antes?.(a.valor, b.valor) || alfabeto(a, b));
  return {
    grupos: ordenar([...grupos].map(([valor, rotulo]) => ({ valor, rotulo })), SEM_GRUPO_FILTRO),
    centros: ordenar([...usados].map(([valor, rotulo]) => ({ valor, rotulo })), SEM_VALOR, comparadorDeCentros(centros)),
    pessoas: ordenar([...pessoas].map((valor) => ({ valor, rotulo: valor })), SEM_PESSOA),
    linhas: estruturaCompleta(itens).filter((i) => i.tipo === "linha" && linhas.has(i.id)).map((i) => ({ valor: i.id, rotulo: i.numero ? `${i.numero} ${i.nome}` : i.nome })),
    meses: p ? colunasDoAno(p.ano, periodicidade).filter((c) => meses.has(c.de.slice(5, 7))).map((c) => ({ valor: c.de.slice(5, 7), rotulo: c.rotulo })) : [],
    categorias: ordenar([...cats].map(([valor, rotulo]) => ({ valor, rotulo })), SEM_CATEGORIA_FILTRO),
  };
}

/* ───────── A célula ───────── */

/** Os movimentos que formam uma linha da DRE: a seção, o grupo, a categoria ou o resultado (`linha`) */
export function movimentosDaLinhaDre<T extends MovimentoDre>(movimentos: readonly T[], categorias: readonly CategoriaDre[], linha: string, itens?: readonly ItemEstruturaDre[]): T[] {
  const porId = mapa(categorias), somadas = linhasDoTotal(linha, itens);
  return movimentos.filter((m) => {
    const c = classificarMovimentoDre(m, porId, itens);
    return somadas ? somadas.has(c.secao) : linha === c.secao || linha === c.idGrupo || linha === c.idCategoria;
  });
}

/** Os movimentos que formam a célula: a linha (acima), na coluna do período */
export function movimentosDaCelula<T extends MovimentoDre>(movimentos: readonly T[], categorias: readonly CategoriaDre[], o: {
  linha: string; coluna: number | null; ano: number; periodicidade: Periodicidade; itens?: readonly ItemEstruturaDre[];
}): T[] {
  return movimentosDaLinhaDre(movimentos.filter((m) => {
    const col = colunaDoDia(m.dia, o.ano, o.periodicidade);
    return col !== null && (o.coluna === null || col === o.coluna);
  }), categorias, o.linha, o.itens);
}
