/**
 * OS REGISTROS DE UM NÚMERO: o endereço da lista com as vendas, os itens, as compras ou as contas que formam o valor de
 * um relatório somado (por cliente, por vendedor, por mês…). A lista é a do montador, aberta na mesma fonte, com o mesmo
 * período, a mesma data e os mesmos filtros: o total dela é o número clicado.
 *
 * Regras PURAS. O recorte que a lista não sabe repetir (um campo sem pílula, um valor calculado) não ganha endereço: é
 * melhor não abrir do que abrir uma lista com outro total.
 */
import type { PeriodoTela } from "@/lib/periodo";
import { hrefLancamentosCentros } from "@/lib/financeiro/centros-lancamentos";
import { CAMPOS, type Base, type Fonte } from "@/lib/relatorios/fontes";
import { ehGrupo, ehMedida, filtrosParaUrl, marcadosParaUrl, PREFIXO_FILTRO, SEM, type FiltroMontado } from "@/lib/relatorios/montador";
import { modeloPorId, URL_MONTADO } from "@/lib/relatorios/modelos";

/** O que separa os níveis na chave de uma linha do montador ("cliente", depois "serviço") */
export const SEPARADOR_NIVEL = "\u0001";

export interface RecorteRegistros {
  fonte: Fonte;
  periodo: PeriodoDoRelatorio;
  /** A data que vale (só nas contas a pagar e a receber) */
  base?: Base;
  /** As pílulas marcadas no relatório: continuam valendo na lista */
  filtros?: readonly FiltroMontado[];
  /** Os valores que o relatório fixa (só serviços, só produtos) */
  fixos?: Readonly<Record<string, readonly string[]>>;
  /** O que a linha e a coluna do número recortam: o valor (o id) de cada campo; vazio é "Sem vendedor", "Sem categoria"… */
  campos?: Readonly<Record<string, string | null | undefined>>;
  /** A medida clicada: aparece na lista e a ordena, do maior para o menor */
  medida?: string;
  /** O número clicado: o negativo ordena do mais negativo para o menos */
  valor?: number;
}

type Dias = { de: string; ate: string };
const doMes = (mes: string): Dias => ({ de: `${mes}-01`, ate: new Date(Date.UTC(Number(mes.slice(0, 4)), Number(mes.slice(5, 7)), 0)).toISOString().slice(0, 10) });
/** Os dias que estão nos dois (agrupar por mês e por dia) */
const juntarDias = (a: Dias | null, b: Dias): Dias => (a ? { de: a.de > b.de ? a.de : b.de, ate: a.ate < b.ate ? a.ate : b.ate } : b);
type PeriodoDoRelatorio = Pick<PeriodoTela, "tipo" | "mes" | "de" | "ate" | "ref" | "dias">;

/** O período da lista: o do relatório ou, com um mês (ou um dia), só os dias dele que o relatório somou */
export function periodoDosRegistros(p: PeriodoDoRelatorio, recorte: Dias | null = null): Record<"mes" | "de" | "ate" | "periodo" | "ref", string | null> {
  if (!recorte) return { mes: p.mes, de: p.de, ate: p.ate, periodo: p.tipo === "mes" || p.tipo === "intervalo" ? null : p.tipo, ref: p.ref ?? null };
  const { de, ate } = p.dias ?? { de: null, ate: null };
  return { mes: null, de: de && de > recorte.de ? de : recorte.de, ate: ate && ate < recorte.ate ? ate : recorte.ate, periodo: null, ref: null };
}

/** O endereço da lista; null quando ela não teria o mesmo total */
export function hrefDosRegistros(o: RecorteRegistros): string | null {
  const modelo = modeloPorId(`livre-${o.fonte}`), campos = new Map(CAMPOS[o.fonte].map((c) => [c.id, c]));
  if (!modelo) return null;
  const q = new URLSearchParams({ modelo: modelo.id });
  if (o.fonte === "lancamentos" && o.base && o.base !== "vencimento") q.set("base", o.base);

  let recorte: Dias | null = null;
  const marcar: Record<string, string | null> = { ...filtrosParaUrl(o.filtros ?? []) };
  for (const [id, valores] of Object.entries(o.fixos ?? {})) marcar[PREFIXO_FILTRO + id] = marcadosParaUrl(valores);
  for (const [id, valor] of Object.entries(o.campos ?? {})) {
    const c = campos.get(id);
    if (!ehGrupo(c)) return null;
    if (c.tipo !== "texto") {
      // O dia e o mês viram o período da lista
      if (!valor || (c.de ?? c.id) !== "dia") return null;
      recorte = juntarDias(recorte, c.tipo === "mes" ? doMes(valor.slice(0, 7)) : { de: valor, ate: valor });
    } else if (!c.filtro) return null;
    else marcar[PREFIXO_FILTRO + id] = marcadosParaUrl([valor || SEM]);
  }
  for (const [k, v] of Object.entries(marcar)) if (v) q.set(k, v);

  for (const [k, v] of Object.entries(periodoDosRegistros(o.periodo, recorte))) if (v) q.set(k, v);

  const medida = o.medida ? campos.get(o.medida) : undefined;
  if (ehMedida(medida) && "soma" in medida.conta && medida.conta.soma) {
    if (!modelo.receita.colunas.includes(medida.id)) q.set("colunas", [...modelo.receita.colunas, medida.id].join(","));
    q.set("ordem", `${medida.id}:${(o.valor ?? 0) < 0 ? "asc" : "desc"}`);
  }
  return `${URL_MONTADO}?${q.toString()}`;
}

/**
 * Os lançamentos de um valor das análises por categoria e por centro de custo: a lista da própria análise, com a mesma
 * data e as mesmas pílulas. Categoria ou centro vazio é "Sem categoria" e "Sem centro de custo"; ausente, todos.
 */
export function hrefDaAnalise(o: { periodo: PeriodoDoRelatorio; base: Base; filtros: readonly FiltroMontado[]; tipo?: "receitas" | "despesas" | null; mes?: string | null; categoria?: string | null; centro?: string | null }): string {
  const marcar = { ...filtrosParaUrl(o.filtros) };
  if (o.categoria !== undefined) marcar[`${PREFIXO_FILTRO}categoria`] = marcadosParaUrl([o.categoria || SEM]);
  if (o.centro !== undefined) marcar[`${PREFIXO_FILTRO}centro`] = marcadosParaUrl([o.centro || SEM]);
  return hrefLancamentosCentros({ ...periodoDosRegistros(o.periodo, o.mes ? doMes(o.mes) : null), base: o.base, filtros: marcar, tipo: o.tipo });
}

/** O que cada linha da lista é: contar isso é contar as linhas */
const REGISTRO_DA_FONTE: Partial<Record<Fonte, string>> = { lancamentos: "lancamento", caixa: "lancamento" };
/**
 * Só o que se soma ou conta as linhas da lista: média, percentual e saldo do dia são contas sobre ela, e "12 vendas" numa
 * lista de itens abriria 15 linhas.
 */
export function medidaAbreRegistros(fonte: Fonte, id: string): boolean {
  const c = CAMPOS[fonte].find((x) => x.id === id);
  return ehMedida(c) && ("soma" in c.conta || ("distintos" in c.conta && c.conta.distintos === REGISTRO_DA_FONTE[fonte]));
}
