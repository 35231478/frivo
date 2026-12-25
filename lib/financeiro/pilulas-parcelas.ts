/**
 * AS PÍLULAS dos relatórios de contas (Conta Azul, linha 161): origem do lançamento, categoria, centro de custo, conta e
 * cliente ou fornecedor. Valem para qualquer registro que venha de uma conta a receber ou a pagar: a parcela da Posição
 * de contas e a baixa da Análise de recebimentos e pagamentos. A conta com rateio entra com a parte marcada, a mesma
 * regra das listas e da Relação de contas (lib/financeiro/rateio-parte). Regras puras.
 */
import { compararSemAcento } from "@/lib/ordem-texto";
import { ORIGENS_EXTRATO, ROTULO_ORIGEM_EXTRATO, type OrigemLancamento } from "@/lib/financeiro/extrato";
import { temRateio, type LinhaRateio } from "@/lib/financeiro/rateio";
import { parteFiltrada, temFiltroDeClassificacao } from "@/lib/financeiro/rateio-parte";
import { marcarOpcoes, SEM, type FiltroMontado, type OpcaoFiltro } from "@/lib/relatorios/montador";

/** De onde o registro veio: o que as pílulas olham */
export interface Classificado {
  origem?: string | null;
  categorias?: string[];
  centros?: string[];
  rateio?: LinhaRateio[];
  conta?: string | null;
  pessoa?: string | null;
  nomePessoa?: string | null;
}
export type NomesDasPilulas = Record<"categorias" | "centros" | "contas", ReadonlyMap<string, string>> & {
  /** Os centros pelo código (centros-custo.ts); zero, vale o nome */
  compararCentros?: (a: string, b: string) => number;
};

export const PILULAS_PARCELAS = ["origem", "categoria", "centro", "conta", "pessoa"] as const;
export type PilulaParcela = (typeof PILULAS_PARCELAS)[number];
const TITULO: Record<PilulaParcela, string> = {
  origem: "Origem do lançamento", categoria: "Categoria", centro: "Centro de custo", conta: "Conta", pessoa: "Cliente ou fornecedor",
};
const ROTULO_SEM: Record<PilulaParcela, string> = {
  origem: ROTULO_ORIGEM_EXTRATO.MANUAL, categoria: "Sem categoria", centro: "Sem centro de custo", conta: "Sem conta informada", pessoa: "Sem nome",
};

const valores = (r: Classificado, p: PilulaParcela): string[] => {
  const lista = p === "origem" ? [r.origem || "MANUAL"] : p === "categoria" ? r.categorias : p === "centro" ? r.centros : [p === "conta" ? r.conta : r.pessoa];
  const cheios = (lista ?? []).filter((v): v is string => !!v);
  return cheios.length ? cheios : [SEM];
};

/**
 * Os registros que passam pelas pílulas e a lista de cada uma, com os valores que existem antes dos filtros. `parte`
 * recebe o registro com rateio e a conta que devolve a parte marcada de um valor em reais (`antes`: onde ele começa na conta); quando ela é zero, o
 * registro sai.
 */
export function filtrarPelasPilulas<T extends Classificado>(
  registros: readonly T[], marcados: Readonly<Record<string, string[] | null>>, nomes: NomesDasPilulas,
  parte: (r: T, doValor: (reais: number, antes?: number) => number) => T | null,
  o: { quais?: readonly PilulaParcela[]; titulos?: Partial<Record<PilulaParcela, string>> } = {},
): { registros: T[]; filtros: FiltroMontado[] } {
  const filtros: FiltroMontado[] = [], ativos: [PilulaParcela, Set<string>][] = [];
  for (const p of o.quais ?? PILULAS_PARCELAS) {
    const opcoes = new Map<string, OpcaoFiltro>();
    const nome = (v: string) => (v === SEM ? ROTULO_SEM[p] : p === "origem" ? ROTULO_ORIGEM_EXTRATO[v as OrigemLancamento]
      : p === "pessoa" ? undefined : (p === "categoria" ? nomes.categorias : p === "centro" ? nomes.centros : nomes.contas).get(v));
    for (const r of registros) for (const v of valores(r, p)) {
      if (!opcoes.has(v)) opcoes.set(v, { valor: v, rotulo: nome(v) ?? (p === "pessoa" && r.nomePessoa ? r.nomePessoa : "Registro não encontrado. Atualize a página.") });
    }
    const lista = p === "origem" ? ORIGENS_EXTRATO.flatMap((x) => opcoes.get(x) ?? [])
      : [...opcoes.values()].sort((a, b) => Number(a.valor === SEM) - Number(b.valor === SEM) || (p === "centro" && nomes.compararCentros?.(a.valor, b.valor)) || compararSemAcento(a.rotulo, b.rotulo));
    const { opcoes: todas, marcados: ativo } = marcarOpcoes(lista, marcados[p], nome);
    if (ativo) ativos.push([p, new Set(ativo)]);
    if (todas.length > 1 || ativo) filtros.push({ id: p, titulo: o.titulos?.[p] ?? TITULO[p], opcoes: todas, marcados: ativo });
  }
  if (!ativos.length) return { registros: [...registros], filtros };
  const marcadosDe = (p: PilulaParcela) => { const a = ativos.find(([x]) => x === p); return a ? [...a[1]] : null; };
  const classificacao = { categoria: marcadosDe("categoria"), centro: marcadosDe("centro") };
  return {
    filtros,
    registros: registros.filter((r) => ativos.every(([p, set]) => valores(r, p).some((v) => set.has(v)))).flatMap((r) => {
      if (!r.rateio || !temRateio(r.rateio) || !temFiltroDeClassificacao(classificacao)) return [r];
      const nova = parte(r, (v, antes) => parteFiltrada(v, r.rateio, classificacao, false, antes));
      return nova ? [nova] : [];
    }),
  };
}

/**
 * As pílulas com o cadastro inteiro da empresa, para a tela que ainda não leu a classificação das contas (a Posição de
 * contas em todo o período): marcar um valor já traz a lista certa.
 */
export function pilulasDoCadastro(nomes: NomesDasPilulas, quais: readonly ("origem" | "categoria" | "centro" | "conta")[]): FiltroMontado[] {
  const doMapa = (m: ReadonlyMap<string, string>, sem: string, antes?: NomesDasPilulas["compararCentros"]): OpcaoFiltro[] =>
    [...[...m].map(([valor, rotulo]) => ({ valor, rotulo })).sort((a, b) => antes?.(a.valor, b.valor) || compararSemAcento(a.rotulo, b.rotulo)), { valor: SEM, rotulo: sem }];
  const opcoes = {
    origem: () => ORIGENS_EXTRATO.map((x) => ({ valor: x, rotulo: ROTULO_ORIGEM_EXTRATO[x] })),
    categoria: () => doMapa(nomes.categorias, ROTULO_SEM.categoria), centro: () => doMapa(nomes.centros, ROTULO_SEM.centro, nomes.compararCentros), conta: () => doMapa(nomes.contas, ROTULO_SEM.conta),
  };
  return quais.map((id) => ({ id, titulo: TITULO[id], opcoes: opcoes[id](), marcados: null })).filter((f) => f.opcoes.length > 1);
}
