import { compararCodigo, rotuloGrupo } from "@/lib/financeiro/plano-categorias";

/**
 * DRE e Visão de caixa (docs/financeiro/relatorios.md; decisão 2 da passagem): o resultado do ano mês a mês, na
 * estrutura da DRE do Conta Azul, montado pelos grupos do plano de categorias (o plano padrão do CA, com códigos).
 *
 * - DRE: pela competência (as linhas da Visão de competência: a data do lançamento).
 * - Visão de caixa: pelo realizado (o que entrou e saiu das contas, as linhas do extrato).
 *
 * A seção de cada valor sai do código do grupo da categoria:
 *   3.01 Receita bruta · 4.01 Deduções · 4.02 Custos · 4.03 a 4.09 Despesas operacionais · 3.02 Receitas financeiras ·
 *   4.10 Despesas financeiras · outros 3.x Outras receitas · 4.11 e outros 4.x Outras despesas ·
 *   5.x Investimentos e financiamentos (fora do resultado, como no CA).
 * Categoria sem grupo (ou sem categoria) vai para Outras receitas / Outras despesas, pelo lado do lançamento.
 *
 * DRE configurável (Relatórios, item 3): a empresa pode escolher a linha de uma categoria ou de um grupo inteiro
 * (DRE › Linhas da DRE). Vale a da categoria; sem ela, a do grupo; sem as duas, o código do grupo, como acima.
 */

export type SecaoDre =
  | "RECEITA_BRUTA" | "DEDUCOES" | "CUSTOS" | "DESPESAS_OPERACIONAIS"
  | "RECEITAS_FINANCEIRAS" | "DESPESAS_FINANCEIRAS" | "OUTRAS_RECEITAS" | "OUTRAS_DESPESAS" | "FORA";

/**
 * A numeração da DRE gerencial do Conta Azul: cada seção tem um número ("02 Deduções da receita bruta"), os grupos
 * dentro dela seguem o número da seção ("02.1 Impostos sobre vendas", "02.2 Retenções na fonte…") e cada total leva
 * o número da última seção que ele soma com um "T" (de "01T Receita bruta" a "08T Resultado líquido"), sem sinal no nome. Investimentos e financiamentos ficam
 * fora do resultado e sem número, como lá.
 */
export const NUMERO_SECAO_DRE: Record<SecaoDre, string | null> = {
  RECEITA_BRUTA: "01", DEDUCOES: "02", CUSTOS: "03", DESPESAS_OPERACIONAIS: "04",
  RECEITAS_FINANCEIRAS: "05", DESPESAS_FINANCEIRAS: "06", OUTRAS_RECEITAS: "07", OUTRAS_DESPESAS: "08", FORA: null,
};

export const ROTULO_SECAO_DRE: Record<SecaoDre, string> = {
  RECEITA_BRUTA: "01 Receitas operacionais",
  DEDUCOES: "02 Deduções da receita bruta",
  CUSTOS: "03 Custos dos serviços e das vendas",
  DESPESAS_OPERACIONAIS: "04 Despesas operacionais",
  RECEITAS_FINANCEIRAS: "05 Receitas financeiras",
  DESPESAS_FINANCEIRAS: "06 Despesas financeiras",
  OUTRAS_RECEITAS: "07 Outras receitas não operacionais",
  OUTRAS_DESPESAS: "08 Outras despesas não operacionais",
  FORA: "Investimentos e financiamentos (fora do resultado)",
};

export type ResultadoDre = "RECEITA_BRUTA_TOTAL" | "RECEITA_LIQUIDA" | "LUCRO_BRUTO" | "RESULTADO_OPERACIONAL" | "RESULTADO_FINANCEIRO" | "RESULTADO_LIQUIDO";
export const ROTULO_RESULTADO_DRE: Record<ResultadoDre, string> = {
  RECEITA_BRUTA_TOTAL: "01T Receita bruta",
  RECEITA_LIQUIDA: "02T Receita líquida",
  LUCRO_BRUTO: "03T Lucro bruto",
  RESULTADO_OPERACIONAL: "04T Resultado operacional",
  RESULTADO_FINANCEIRO: "06T Resultado antes das não operacionais",
  RESULTADO_LIQUIDO: "08T Resultado líquido",
};

/** A ordem da DRE: seções e, entre elas, os resultados (cada resultado soma as seções de cima, com o sinal) */
export const ESTRUTURA_DRE: readonly ({ secao: SecaoDre } | { resultado: ResultadoDre })[] = [
  { secao: "RECEITA_BRUTA" }, { resultado: "RECEITA_BRUTA_TOTAL" }, { secao: "DEDUCOES" }, { resultado: "RECEITA_LIQUIDA" },
  { secao: "CUSTOS" }, { resultado: "LUCRO_BRUTO" },
  { secao: "DESPESAS_OPERACIONAIS" }, { resultado: "RESULTADO_OPERACIONAL" },
  { secao: "RECEITAS_FINANCEIRAS" }, { secao: "DESPESAS_FINANCEIRAS" }, { resultado: "RESULTADO_FINANCEIRO" },
  { secao: "OUTRAS_RECEITAS" }, { secao: "OUTRAS_DESPESAS" }, { resultado: "RESULTADO_LIQUIDO" },
  { secao: "FORA" },
];

export function secaoDoGrupo(codigo: string | null | undefined, lado: "ENTRADA" | "SAIDA"): SecaoDre {
  const c = (codigo ?? "").trim();
  const [raiz, sub] = c.split(".");
  if (raiz === "3") return sub === "01" ? "RECEITA_BRUTA" : sub === "02" ? "RECEITAS_FINANCEIRAS" : "OUTRAS_RECEITAS";
  if (raiz === "4") {
    const n = Number(sub);
    if (n === 1) return "DEDUCOES";
    if (n === 2) return "CUSTOS";
    if (n >= 3 && n <= 9) return "DESPESAS_OPERACIONAIS";
    if (n === 10) return "DESPESAS_FINANCEIRAS";
    return "OUTRAS_DESPESAS";
  }
  if (raiz === "5") return "FORA";
  return lado === "ENTRADA" ? "OUTRAS_RECEITAS" : "OUTRAS_DESPESAS";
}

/** As linhas que a empresa pode escolher para uma categoria ou um grupo, na ordem da DRE */
export const SECOES_DRE: readonly SecaoDre[] = [
  "RECEITA_BRUTA", "DEDUCOES", "CUSTOS", "DESPESAS_OPERACIONAIS", "RECEITAS_FINANCEIRAS", "DESPESAS_FINANCEIRAS",
  "OUTRAS_RECEITAS", "OUTRAS_DESPESAS", "FORA",
];
export const ehSecaoDre = (v: unknown): v is SecaoDre => typeof v === "string" && (SECOES_DRE as readonly string[]).includes(v);

/**
 * A seção de um valor (DRE configurável): a linha escolhida na categoria; sem ela, a do grupo; sem as duas, o código
 * do grupo (secaoDoGrupo). Uma linha gravada que não existe mais vale como vazia.
 */
export function secaoDaCategoria(
  cat: Pick<CategoriaDre, "linhaDre"> | null | undefined,
  grupo: Pick<CategoriaDre, "linhaDre" | "codigo"> | null | undefined,
  lado: "ENTRADA" | "SAIDA",
): SecaoDre {
  if (ehSecaoDre(cat?.linhaDre)) return cat.linhaDre;
  if (ehSecaoDre(grupo?.linhaDre)) return grupo.linhaDre;
  return secaoDoGrupo(grupo?.codigo, lado);
}

/** Um valor do ano: receita positiva, despesa negativa ("AAAA-MM-DD") */
export interface MovimentoDre {
  tipo: "ENTRADA" | "SAIDA";
  dia: string;
  valor: number;
  categoriaId: string | null;
  centroCustoId?: string | null;
}

export interface CategoriaDre {
  id: string;
  nome: string;
  grupo?: boolean | null;
  grupoId?: string | null;
  codigo?: string | null;
  /** A linha da DRE escolhida pela empresa (vazio = automático) */
  linhaDre?: string | null;
  /** O rótulo do grupo na DRE, no lugar de "código nome" (o grupo das retenções, que não é do plano da empresa) */
  rotulo?: string;
  /** DRE gerencial: o grupo próprio da DRE em que a categoria aparece (vazio = o grupo do plano) */
  dreGrupoId?: string | null;
  /** Só nos grupos próprios da DRE (lib/financeiro/grupos-dre › categoriasDosGruposDre): a posição na linha */
  ordemDre?: number;
}

/** Os valores de cada coluna e o total no fim (12 meses e o ano, na DRE do ano), em reais (com o sinal: despesa negativa) */
export type ValoresDre = number[];

export interface NoDre { id: string; rotulo: string; valores: ValoresDre }
export interface GrupoDre extends NoDre { categorias: NoDre[] }
export interface SecaoDreMontada extends NoDre { secao: SecaoDre; grupos: GrupoDre[] }
export type LinhaEstruturaDre =
  | { tipo: "secao"; secao: SecaoDreMontada }
  | { tipo: "resultado"; resultado: ResultadoDre; id: string; rotulo: string; valores: ValoresDre };

export interface Dre {
  ano: number;
  linhas: LinhaEstruturaDre[];
  /** A base da análise vertical: a receita bruta de cada coluna */
  receitaBruta: ValoresDre;
  /** Quantos valores entraram (para a tela dizer "nenhum lançamento") */
  quantidade: number;
}

/** O id do grupo próprio da DRE entre as categorias (não colide com o id de uma categoria) */
export const idGrupoDre = (id: string) => `dre-grupo:${id}`;

/** Na linha: os grupos próprios da DRE primeiro, na ordem da empresa; depois os do plano, pelo código */
function compararGruposDre(a: CategoriaDre, b: CategoriaDre): number {
  const da = a.ordemDre !== undefined, db = b.ordemDre !== undefined;
  if (da && db) return a.ordemDre! - b.ordemDre! || a.nome.localeCompare(b.nome, "pt-BR");
  if (da !== db) return da ? -1 : 1;
  return compararCodigo(a.codigo, b.codigo) || a.nome.localeCompare(b.nome, "pt-BR");
}

const reais = (centavos: number[]) => centavos.map((c) => Math.round(c) / 100);
export const SEM_GRUPO_DRE = "Sem grupo";
export const SEM_CATEGORIA_DRE = "Sem categoria";

/**
 * O rótulo do grupo na DRE: "02.1 Impostos sobre vendas" (o número da seção e a posição do grupo nela, no lugar do
 * código do plano). Fora do resultado, ou sem grupo, fica sem número; o grupo das retenções usa o rótulo próprio.
 */
export function rotuloGrupoDre(secao: SecaoDre, posicao: number, grupo: CategoriaDre | null): string {
  if (!grupo) return SEM_GRUPO_DRE;
  const nome = grupo.rotulo ?? grupo.nome;
  const numero = NUMERO_SECAO_DRE[secao];
  return numero ? `${numero}.${posicao + 1} ${nome}` : rotuloGrupo({ codigo: grupo.codigo ?? null, nome: grupo.nome });
}

/** O id de cada linha da tabela: a seção, o grupo dentro dela e a categoria dentro do grupo */
const idLinhaGrupo = (secao: SecaoDre, grupo: CategoriaDre | null) => `${secao}:${grupo?.id ?? "sem-grupo"}`;
const idLinhaCategoria = (secao: SecaoDre, grupo: CategoriaDre | null, cat: CategoriaDre | null) => `${idLinhaGrupo(secao, grupo)}:${cat?.id ?? "sem-categoria"}`;

/**
 * Onde um valor entra: a seção, o grupo e a categoria, com o id de cada linha. Uma regra só para a tabela, as pílulas e
 * os lançamentos que formam o valor (lib/financeiro/dre-filtros). `porId`: as categorias e os grupos por id.
 */
export function classificarMovimentoDre(m: Pick<MovimentoDre, "tipo" | "categoriaId">, porId: ReadonlyMap<string, CategoriaDre>) {
  const cat = m.categoriaId ? porId.get(m.categoriaId) ?? null : null;
  // DRE gerencial: a categoria num grupo próprio da DRE aparece nele, na linha dele
  const grupoDre = cat?.dreGrupoId ? porId.get(idGrupoDre(cat.dreGrupoId)) ?? null : null;
  const proprio = !!grupoDre && ehSecaoDre(grupoDre.linhaDre);
  const grupo = proprio ? grupoDre : cat?.grupoId ? porId.get(cat.grupoId) ?? null : null;
  const secao = proprio ? (grupoDre!.linhaDre as SecaoDre) : secaoDaCategoria(cat, grupo, m.tipo);
  return { cat, grupo, secao, idGrupo: idLinhaGrupo(secao, grupo), idCategoria: idLinhaCategoria(secao, grupo, cat) };
}

/**
 * A DRE em colunas quaisquer (os meses do ano, os centros de custo…): `coluna` diz em que coluna cada valor entra (null
 * = fora), e a última coluna é o total das outras. A estrutura (seções, grupos, categorias e resultados) é a mesma.
 */
export function montarDreColunas(p: {
  colunas: number;
  movimentos: readonly MovimentoDre[];
  categorias: readonly CategoriaDre[];
  coluna: (m: MovimentoDre) => number | null;
}): Omit<Dre, "ano"> {
  const n = p.colunas + 1;
  const zeros = (): number[] => Array.from({ length: n }, () => 0);
  const porId = new Map(p.categorias.map((c) => [c.id, c]));
  // secao → grupo → categoria → centavos[n]
  const arvore = new Map<SecaoDre, Map<string, { grupo: CategoriaDre | null; cats: Map<string, { cat: CategoriaDre | null; v: number[] }> }>>();
  let quantidade = 0;
  for (const m of p.movimentos) {
    const col = p.coluna(m);
    if (col === null || !(col >= 0 && col < p.colunas)) continue;
    const { cat, grupo, secao } = classificarMovimentoDre(m, porId);
    const centavos = Math.round(Number(m.valor) * 100) * (m.tipo === "ENTRADA" ? 1 : -1);
    if (!arvore.has(secao)) arvore.set(secao, new Map());
    const grupos = arvore.get(secao)!;
    const chaveGrupo = grupo?.id ?? "";
    if (!grupos.has(chaveGrupo)) grupos.set(chaveGrupo, { grupo, cats: new Map() });
    const cats = grupos.get(chaveGrupo)!.cats;
    const chaveCat = cat?.id ?? "";
    if (!cats.has(chaveCat)) cats.set(chaveCat, { cat, v: zeros() });
    const v = cats.get(chaveCat)!.v;
    v[col] += centavos;
    v[p.colunas] += centavos;
    quantidade += 1;
  }

  const somaCentavos = (listas: number[][]) => listas.reduce((t, l) => t.map((x, i) => x + l[i]), zeros());
  const secaoMontada = (secao: SecaoDre): { montada: SecaoDreMontada; centavos: number[] } => {
    const grupos = [...(arvore.get(secao)?.values() ?? [])]
      .sort((a, b) => (!a.grupo ? 1 : !b.grupo ? -1 : compararGruposDre(a.grupo, b.grupo)))
      .map((g, k) => {
        const cats = [...g.cats.values()]
          .sort((a, b) => (!a.cat ? 1 : !b.cat ? -1 : a.cat.nome.localeCompare(b.cat.nome, "pt-BR")));
        const centavos = somaCentavos(cats.map((c) => c.v));
        return {
          centavos,
          grupo: {
            id: idLinhaGrupo(secao, g.grupo),
            rotulo: rotuloGrupoDre(secao, k, g.grupo),
            valores: reais(centavos),
            categorias: cats.map((c) => ({ id: idLinhaCategoria(secao, g.grupo, c.cat), rotulo: c.cat?.nome ?? SEM_CATEGORIA_DRE, valores: reais(c.v) })),
          } satisfies GrupoDre,
        };
      });
    const centavos = somaCentavos(grupos.map((g) => g.centavos));
    return { centavos, montada: { id: secao, secao, rotulo: ROTULO_SECAO_DRE[secao], valores: reais(centavos), grupos: grupos.map((g) => g.grupo) } };
  };

  const linhas: LinhaEstruturaDre[] = [];
  let acumulado = zeros();
  let receitaBruta = zeros();
  for (const item of ESTRUTURA_DRE) {
    if ("secao" in item) {
      const { montada, centavos } = secaoMontada(item.secao);
      if (item.secao === "RECEITA_BRUTA") receitaBruta = centavos;
      // Investimentos e financiamentos: só aparecem quando há valor, e não entram no resultado
      if (item.secao === "FORA") { if (montada.grupos.length) linhas.push({ tipo: "secao", secao: montada }); continue; }
      acumulado = acumulado.map((x, i) => x + centavos[i]);
      linhas.push({ tipo: "secao", secao: montada });
    } else {
      linhas.push({ tipo: "resultado", resultado: item.resultado, id: item.resultado, rotulo: ROTULO_RESULTADO_DRE[item.resultado], valores: reais(acumulado) });
    }
  }
  return { linhas, receitaBruta: reais(receitaBruta), quantidade };
}

/** A DRE do ano: os 12 meses e o total (só o centro de custo pedido, quando há) */
export function montarDre(p: { ano: number; movimentos: readonly MovimentoDre[]; categorias: readonly CategoriaDre[]; centro?: string | null }): Dre {
  const prefixo = `${p.ano}-`;
  const dre = montarDreColunas({
    colunas: 12, movimentos: p.movimentos, categorias: p.categorias,
    coluna: (m) => {
      if (!m.dia.startsWith(prefixo)) return null;
      if (p.centro && (m.centroCustoId ?? "") !== p.centro) return null;
      return Number(m.dia.slice(5, 7)) - 1;
    },
  });
  return { ano: p.ano, ...dre };
}

/** Análise vertical: o valor sobre a receita bruta da coluna (em %); sem receita bruta, não há */
export function analiseVertical(valor: number, receitaBruta: number): number | null {
  if (!receitaBruta) return null;
  return Math.round((valor / receitaBruta) * 1000) / 10;
}

/** Análise horizontal: a variação sobre o mês anterior (em %); sem valor antes, não há */
export function analiseHorizontal(valor: number, anterior: number): number | null {
  if (!anterior) return null;
  return Math.round(((valor - anterior) / Math.abs(anterior)) * 1000) / 10;
}

export const MESES_DRE = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"] as const;

/** A base: DRE pela competência, Visão de caixa pelo realizado */
export type BaseDre = "competencia" | "caixa";

export function hrefDre(base: BaseDre, ano: number, centro?: string | null): string {
  const q = new URLSearchParams({ ano: String(ano) });
  if (centro) q.set("centro", centro);
  return `${base === "competencia" ? "/financeiro/relatorios/dre" : "/financeiro/relatorios/visao-de-caixa"}?${q.toString()}`;
}
