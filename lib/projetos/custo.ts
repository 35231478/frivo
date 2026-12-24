/**
 * PROJETOS / OBRAS (O-2, PR B) — as regras puras da planilha de custo: os capítulos padrão, a mão de obra prevista
 * (pessoas × dias × custo por dia, com o custo por dia sugerido pela média do custo real da função), os modelos de
 * composição (aplicados com multiplicador) e o RESULTADO PREVISTO (custo por grupo, lucro e margem). O banco e as
 * permissões ficam em lib/projetos/custo-server.ts.
 */
import { round2 as r2 } from "@/lib/arredondar";
import { z } from "zod";
import { diaPermitido, type DiasDaObra } from "@/lib/projetos/geracao";
import { somarDias } from "@/lib/projetos/regras";
import { GRUPOS_CUSTO, LABEL_GRUPO, lerNumero, totalItem, type GrupoCusto, type ItemGrade } from "@/lib/projetos/planilha";

const r4 = (n: number) => Math.round(n * 10000) / 10000;

/* ───────── capítulos padrão ───────── */

/** Os capítulos com que a planilha de custo começa quando a empresa não gravou os seus */
export const CAPITULOS_PADRAO_SISTEMA: readonly { nome: string; grupo: GrupoCusto }[] = [
  { nome: "Dutos", grupo: "MATERIAL" },
  { nome: "Rede frigorígena", grupo: "MATERIAL" },
  { nome: "Elétrica e dreno", grupo: "MATERIAL" },
  { nome: "Equipamentos", grupo: "MATERIAL" },
  { nome: "Mão de obra", grupo: "MAO_DE_OBRA" },
  { nome: "Terceiros", grupo: "TERCEIROS" },
  { nome: "Despesas indiretas", grupo: "INDIRETOS" },
  { nome: "Impostos estimados", grupo: "IMPOSTOS" },
];
export const ehGrupo = (g: unknown): g is GrupoCusto => typeof g === "string" && (GRUPOS_CUSTO as readonly string[]).includes(g);
/** O capítulo de custo sem grupo conta como material */
export const grupoDe = (g: string | null | undefined): GrupoCusto => (ehGrupo(g) ? g : "MATERIAL");

export const capitulosPadraoSchema = z.object({
  capitulos: z.array(z.object({
    nome: z.string().trim().min(1, "Informe o nome do capítulo.").max(160, "Até 160 caracteres."),
    grupo: z.enum(GRUPOS_CUSTO, { errorMap: () => ({ message: "Escolha o grupo." }) }),
  })).min(1, "Informe ao menos um capítulo.").max(40, "Até 40 capítulos."),
});

/* ───────── mão de obra ───────── */

/** Dias de trabalho num mês para o custo por dia (o mês de 22 dias úteis); o diarista usa os dias dele */
export const DIAS_TRABALHO_MES = 22;
/** Abaixo disto, quem não vê o Custo de pessoal não recebe a média (a média de uma pessoa seria o custo dela) */
export const MIN_COLABORADORES_MEDIA = 2;

/** O custo de um dia do colaborador: o custo total do mês (salário, encargos e benefícios) ÷ os dias de trabalho */
export function custoDiaDoColaborador(totalMes: number, regime: string, diasMes: number | null | undefined): number {
  const dias = regime === "DIARISTA" && diasMes && diasMes > 0 ? diasMes : DIAS_TRABALHO_MES;
  return totalMes > 0 ? r2(totalMes / dias) : 0;
}

export interface MediaFuncao { cargoId: string; nome: string; colaboradores: number; custoDia: number | null }

/**
 * A média do custo por dia da função entre os colaboradores ativos com custo (quem está sem salário e sem dados de folha
 * não entra). `podeVerOrigem` (Financeiro › Custo de pessoal): recebe a média com 1 colaborador e o número de pessoas;
 * os demais só recebem a média de 2 ou mais pessoas, sem o número.
 */
export function mediaDaFuncao(cargo: { id: string; nome: string }, custosDia: readonly number[], podeVerOrigem: boolean): MediaFuncao {
  const validos = custosDia.filter((c) => c > 0);
  const minimo = podeVerOrigem ? 1 : MIN_COLABORADORES_MEDIA;
  const custoDia = validos.length >= minimo ? r2(validos.reduce((s, c) => s + c, 0) / validos.length) : null;
  return { cargoId: cargo.id, nome: cargo.nome, colaboradores: podeVerOrigem ? validos.length : 0, custoDia };
}

/** Os dias de trabalho entre o início e o fim previstos da obra (segunda a sexta, mais sábado e domingo se a obra usa) */
export function diasDeTrabalho(inicio: string | null, fim: string | null, obra: DiasDaObra): number | null {
  if (!inicio || !fim || fim < inicio) return null;
  let n = 0;
  for (let d = inicio, guarda = 0; d <= fim && guarda < 3700; d = somarDias(d, 1), guarda++) if (diaPermitido(d, obra)) n++;
  return n;
}

/**
 * A linha de mão de obra: a quantidade é pessoas × dias. Sem dias, vale o prazo da obra em dias de trabalho (a linha
 * acompanha o prazo: mudar o início ou o fim da obra recalcula). O custo unitário é o custo por dia, congelado na linha.
 */
export function quantidadeMaoDeObra(i: { pessoas: number | null; dias: number | null }, diasPrazo: number | null): number | null {
  if (i.pessoas === null) return null;
  const dias = i.dias ?? diasPrazo;
  return dias === null ? null : r4(i.pessoas * dias);
}

/* ───────── resultado previsto ───────── */

export type OrigemReceita = "VALOR_FECHADO" | "PLANILHA_CONTRATO" | "ETAPAS";
export const LABEL_RECEITA: Record<OrigemReceita, string> = {
  VALOR_FECHADO: "Valor fechado", PLANILHA_CONTRATO: "Total da planilha do contrato", ETAPAS: "Total das etapas com valor",
};

export interface ResultadoPrevisto {
  receita: number | null;
  origemReceita: OrigemReceita | null;
  grupos: { grupo: GrupoCusto; rotulo: string; valor: number }[];
  custo: number;
  lucro: number | null;
  /** Em %, com 1 casa; null sem receita */
  margem: number | null;
  /** Há planilha de custo (sem ela, o resultado é só a receita) */
  temCusto: boolean;
}

/** A receita da obra: o valor fechado; sem ele, o total da planilha do contrato; sem ela, as etapas com valor */
export function receitaDaObra(valorFechado: number | null, totalContrato: number | null, totalEtapas: number | null): { receita: number | null; origem: OrigemReceita | null } {
  if (valorFechado !== null) return { receita: valorFechado, origem: "VALOR_FECHADO" };
  if (totalContrato !== null && totalContrato > 0) return { receita: totalContrato, origem: "PLANILHA_CONTRATO" };
  if (totalEtapas !== null && totalEtapas > 0) return { receita: totalEtapas, origem: "ETAPAS" };
  return { receita: null, origem: null };
}

export function resultadoPrevisto(
  receita: { receita: number | null; origem: OrigemReceita | null },
  capitulos: readonly { grupo: string | null; itens: readonly { quantidade: number; valorUnitario: number }[] }[],
): ResultadoPrevisto {
  const por = new Map<GrupoCusto, number>(GRUPOS_CUSTO.map((g) => [g, 0]));
  for (const c of capitulos) {
    const g = grupoDe(c.grupo);
    por.set(g, r2(por.get(g)! + c.itens.reduce((s, i) => s + totalItem(i), 0)));
  }
  const custo = r2([...por.values()].reduce((s, v) => s + v, 0));
  const lucro = receita.receita === null ? null : r2(receita.receita - custo);
  const margem = receita.receita === null || receita.receita === 0 || lucro === null ? null : Math.round((lucro / receita.receita) * 1000) / 10;
  return {
    receita: receita.receita, origemReceita: receita.origem,
    grupos: GRUPOS_CUSTO.map((g) => ({ grupo: g, rotulo: LABEL_GRUPO[g], valor: por.get(g)! })),
    custo, lucro, margem, temCusto: capitulos.some((c) => c.itens.length > 0),
  };
}

/* ───────── modelos de composição ───────── */

export const MSG_NOME_MODELO = "Informe o nome do modelo.";
export const MSG_MULTIPLICADOR = "Informe quantas unidades (maior que zero).";
const textoOpc = (max: number) => z.union([z.string(), z.null(), z.undefined()]).transform((v) => (v ?? "").trim().slice(0, max) || null);
const numPos = (msg: string, max = 1e9) => z.union([z.number(), z.string(), z.null(), z.undefined()]).transform((v, ctx) => {
  if (v === null || v === undefined || v === "") return 0;
  const n = lerNumero(v);
  if (n === null || n < 0 || n > max) { ctx.addIssue({ code: "custom", message: msg }); return z.NEVER; }
  return r4(n);
});

export const itemComposicaoSchema = z.object({
  descricao: z.string({ required_error: "Informe a descrição." }).trim().min(1, "Informe a descrição.").max(500, "Até 500 caracteres."),
  unidade: textoOpc(20),
  quantidade: numPos("Quantidade inválida. Confira o campo."),
  custoUnitario: numPos("Custo inválido. Confira o campo."),
  produtoId: textoOpc(40),
});
export const composicaoSchema = z.object({
  nome: z.string({ required_error: MSG_NOME_MODELO }).trim().min(1, MSG_NOME_MODELO).max(120, "Até 120 caracteres."),
  unidade: textoOpc(20),
  grupo: z.union([z.enum(GRUPOS_CUSTO), z.null(), z.undefined()]).transform((v) => v ?? null),
  itens: z.array(itemComposicaoSchema).min(1, "Inclua ao menos um item.").max(200, "Até 200 itens por modelo."),
});
export type ComposicaoEntrada = z.infer<typeof composicaoSchema>;

export const aplicarComposicaoSchema = z.object({
  composicaoId: z.string().trim().min(1, "Escolha o modelo."),
  multiplicador: z.union([z.number(), z.string()]).transform((v, ctx) => {
    const n = lerNumero(v);
    if (n === null || n <= 0 || n > 1e6) { ctx.addIssue({ code: "custom", message: MSG_MULTIPLICADOR }); return z.NEVER; }
    return r4(n);
  }),
});

/**
 * O modelo aplicado com o multiplicador: cada item vira um item da planilha de custo com a quantidade × multiplicador.
 * O produto do catálogo entra com o custo atual (sem custo de compra, o custo guardado no modelo).
 */
export function aplicarComposicao(
  itens: readonly { descricao: string; unidade: string | null; quantidade: number; custoUnitario: number; produtoId: string | null }[],
  multiplicador: number, custosAtuais: ReadonlyMap<string, number>,
): ItemGrade[] {
  return itens.map((i) => ({
    id: null, codigo: null, descricao: i.descricao, unidade: i.unidade, quantidade: r4(i.quantidade * multiplicador),
    valorUnitario: i.produtoId && custosAtuais.has(i.produtoId) ? r4(custosAtuais.get(i.produtoId)!) : i.custoUnitario,
    etapaId: null, produtoId: i.produtoId, cargoId: null, pessoas: null, dias: null, custoDiaOrigem: null,
  }));
}

/** O capítulo da planilha virando modelo: a quantidade por 1 unidade (a do capítulo ÷ as unidades que ele representa) */
export function capituloComoModelo(itens: readonly { descricao: string; unidade: string | null; quantidade: number; valorUnitario: number; produtoId: string | null }[], unidades: number) {
  const u = unidades > 0 ? unidades : 1;
  return itens.slice(0, 200).map((i) => ({ descricao: i.descricao, unidade: i.unidade, quantidade: r4(i.quantidade / u), custoUnitario: i.valorUnitario, produtoId: i.produtoId }));
}
export const salvarComoModeloSchema = z.object({
  nome: z.string({ required_error: MSG_NOME_MODELO }).trim().min(1, MSG_NOME_MODELO).max(120, "Até 120 caracteres."),
  unidade: textoOpc(20),
  unidades: z.union([z.number(), z.string()]).transform((v, ctx) => {
    const n = lerNumero(v);
    if (n === null || n <= 0 || n > 1e6) { ctx.addIssue({ code: "custom", message: MSG_MULTIPLICADOR }); return z.NEVER; }
    return r4(n);
  }),
  capituloId: z.string().trim().min(1, "Salve a planilha antes de transformar o capítulo em modelo."),
});

