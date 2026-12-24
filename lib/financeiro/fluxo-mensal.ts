/**
 * Fluxo de caixa mensal (docs/fluxo-extrato/proposta.md, Parte 4.2; PR F6). Regras PURAS: os doze meses do ano, por
 * categoria, com o previsto e o realizado lado a lado, como no Conta Azul. O servidor (fluxo-caixa-server) busca só
 * da empresa e passa por aqui; a tela, a planilha e os testes usam as MESMAS funções.
 *
 *  - REALIZADO: o dinheiro, pela data dele. São as linhas realizadas do extrato (F2) das contas escolhidas: os
 *    recebimentos e pagamentos, as transferências e o saldo inicial de conta cadastrada no ano. O saldo do mês
 *    anterior a janeiro é o do extrato no dia 31/12 do ano anterior; no ano que ainda não começou, o realizado parte do
 *    saldo de hoje e o previsto, do saldo projetado do extrato.
 *  - PREVISTO: as contas a receber e a pagar pela data prevista (o vencimento), pelo valor delas, pagas ou não. A
 *    cancelada, a perda, a renegociada e o lançamento parcelado (as parcelas entram) ficam fora. Transferência e saldo
 *    inicial não têm previsto: entram com o que aconteceu, para o saldo previsto partir do mesmo dinheiro.
 *  - Categoria: a da conta (com rateio, uma parte em cada: rateio-categorias-server); sem categoria, "Sem categoria". Os grupos do plano de categorias entram com o PR 2 do
 *    receber; até lá, as categorias numa lista só.
 */
import { chaveDaCategoria, categoriaDaConta, type CategoriaFinanceiraOpcao } from "@/lib/financeiro/categoria";
import { diasDoMes } from "@/lib/financeiro/relacao-contas";
import { compararCodigo, rotuloGrupo } from "@/lib/financeiro/plano-categorias";

export const SEM_CATEGORIA = "Sem categoria";

/** O filtro das listas abertas pelo Previsto daqui */
export const ROTULO_PREVISTO_DO_FLUXO = "Previsto do Fluxo de caixa";

/** O previsto: a receita e a despesa que valem como conta (a cancelada, a perda, a renegociada e o lançamento parcelado ficam fora) */
export const RECEBER_NO_PREVISTO = ["PREVISTO", "A_RECEBER", "ATRASADO", "RECEBIDO"] as const;
export const PAGAR_NO_PREVISTO = ["PENDENTE", "PAGO_PARCIAL", "PAGO_TOTAL", "VENCIDO"] as const;

/** O que mostrar: os dois lado a lado (o padrão), com a diferença entre eles, só o previsto ou só o realizado */
export const VER_MENSAL = ["ambos", "diferenca", "previsto", "realizado"] as const;
export type VerMensal = (typeof VER_MENSAL)[number];
export const ROTULO_VER: Record<VerMensal, string> = { ambos: "Previsto e Realizado", diferenca: "Previsto, Realizado e Diferença", previsto: "Previsto", realizado: "Realizado" };
export const lerVer = (v: string | undefined): VerMensal => (VER_MENSAL as readonly string[]).includes(v ?? "") ? (v as VerMensal) : "ambos";

/** As colunas de cada mês */
export type LadoMensal = keyof Par | "diferenca";
export const ROTULO_LADO_MENSAL: Record<LadoMensal, string> = { previsto: "Previsto", realizado: "Realizado", diferenca: "Diferença" };
export const ladosDoVer = (ver: VerMensal): LadoMensal[] =>
  ver === "ambos" ? ["previsto", "realizado"] : ver === "diferenca" ? ["previsto", "realizado", "diferenca"] : [ver];
/** O valor da coluna, com o sinal da tela (a saída, negativa). A diferença: o realizado menos o previsto */
export function valorDoLado(p: Par, lado: LadoMensal, saida?: boolean): number {
  const c = lado === "diferenca" ? cent(p.realizado) - cent(p.previsto) : cent(p[lado]);
  return c ? reais(saida ? -c : c) : 0;
}

/** Uma linha que entra no mensal: o mês ("AAAA-MM"), de que lado, quanto e de que categoria */
export interface LancamentoMensal {
  /** "AAAA-MM-DD" */
  dia: string;
  tipo: "ENTRADA" | "SAIDA";
  valor: number;
  categoriaId?: string | null;
  categoria?: string | null;
}
/** As linhas realizadas do extrato que entram: receita, despesa, transferência ou saldo inicial */
export interface RealizadoMensal extends LancamentoMensal {
  origem: string;
}

export interface Par { previsto: number; realizado: number }
const par = (): Par => ({ previsto: 0, realizado: 0 });

export interface MesFluxo {
  /** "AAAA-MM" */
  mes: string;
  saldoAnterior: Par;
  recebimentos: Par;
  pagamentos: Par;
  /** Por nome de categoria */
  recebimentosPorCategoria: Record<string, Par>;
  pagamentosPorCategoria: Record<string, Par>;
  /** Só o que aconteceu (sem previsto): o mesmo valor nas duas colunas */
  saldoInicial: number;
  transferenciasEntrada: number;
  transferenciasSaida: number;
  saldoFinal: Par;
}

export interface FluxoMensal {
  ano: number;
  meses: MesFluxo[];
  /** As categorias que aparecem no ano, em ordem alfabética, com "Sem categoria" no fim */
  categoriasRecebimento: string[];
  categoriasPagamento: string[];
  /** As mesmas categorias nos grupos do plano (3.01…, 4.01…), como o Conta Azul abre os totais */
  gruposRecebimento: GrupoMensal[];
  gruposPagamento: GrupoMensal[];
  /** O ano todo: a soma dos meses; o saldo anterior é o de janeiro e o final, o de dezembro */
  total: Omit<MesFluxo, "mes">;
}

const cent = (n: number) => Math.round(n * 100);
const reais = (c: number) => c / 100;
const somar = (a: number, b: number) => reais(cent(a) + cent(b));

export const mesesDoAno = (ano: number) => Array.from({ length: 12 }, (_, i) => `${ano}-${String(i + 1).padStart(2, "0")}`);

/** "jan/2026" */
const NOMES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
export const rotuloMesCurto = (mes: string) => `${NOMES[Number(mes.slice(5, 7)) - 1]}/${mes.slice(0, 4)}`;

export function nomeDaCategoria(l: { categoriaId?: string | null; categoria?: string | null }, categorias: readonly CategoriaFinanceiraOpcao[]) {
  return categoriaDaConta(l, categorias)?.nome ?? SEM_CATEGORIA;
}

const ordemCategorias = (nomes: Set<string>) =>
  [...nomes].sort((a, b) => (a === SEM_CATEGORIA ? 1 : b === SEM_CATEGORIA ? -1 : a.localeCompare(b, "pt-BR")));

export function montarFluxoMensal(e: {
  ano: number;
  /** O saldo das contas escolhidas no fim do ano anterior */
  saldoAnterior: number;
  /** O mesmo, só com o que já aconteceu: difere no ano que ainda não começou. Sem ele, o de cima */
  saldoAnteriorRealizado?: number;
  realizados: RealizadoMensal[];
  previstos: LancamentoMensal[];
  categorias: readonly CategoriaFinanceiraOpcao[];
}): FluxoMensal {
  const chaves = mesesDoAno(e.ano);
  const meses: MesFluxo[] = chaves.map((mes) => ({
    mes, saldoAnterior: par(), recebimentos: par(), pagamentos: par(), recebimentosPorCategoria: {}, pagamentosPorCategoria: {},
    saldoInicial: 0, transferenciasEntrada: 0, transferenciasSaida: 0, saldoFinal: par(),
  }));
  const doMes = (dia: string) => meses[chaves.indexOf(dia.slice(0, 7))];
  const catsR = new Set<string>(), catsP = new Set<string>();

  const lancar = (m: MesFluxo, l: LancamentoMensal, lado: keyof Par) => {
    const nome = nomeDaCategoria(l, e.categorias);
    const entrada = l.tipo === "ENTRADA";
    (entrada ? catsR : catsP).add(nome);
    const tot = entrada ? m.recebimentos : m.pagamentos;
    tot[lado] = somar(tot[lado], l.valor);
    const porCat = entrada ? m.recebimentosPorCategoria : m.pagamentosPorCategoria;
    const c = (porCat[nome] ??= par());
    c[lado] = somar(c[lado], l.valor);
  };

  for (const l of e.realizados) {
    const m = doMes(l.dia);
    if (!m) continue;
    if (l.origem === "TRANSFERENCIA") {
      if (l.tipo === "ENTRADA") m.transferenciasEntrada = somar(m.transferenciasEntrada, l.valor);
      else m.transferenciasSaida = somar(m.transferenciasSaida, l.valor);
    } else if (l.origem === "SALDO_INICIAL") {
      m.saldoInicial = somar(m.saldoInicial, l.tipo === "ENTRADA" ? l.valor : -l.valor);
    } else {
      lancar(m, l, "realizado");
    }
  }
  for (const l of e.previstos) {
    const m = doMes(l.dia);
    if (m) lancar(m, l, "previsto");
  }

  // O saldo corre mês a mês, cada coluna com o seu; o de janeiro parte do mesmo dinheiro (o saldo real)
  let anterior: Par = { previsto: e.saldoAnterior, realizado: e.saldoAnteriorRealizado ?? e.saldoAnterior };
  for (const m of meses) {
    m.saldoAnterior = { ...anterior };
    const fixo = cent(m.saldoInicial) + cent(m.transferenciasEntrada) - cent(m.transferenciasSaida);
    m.saldoFinal = {
      previsto: reais(cent(anterior.previsto) + cent(m.recebimentos.previsto) - cent(m.pagamentos.previsto) + fixo),
      realizado: reais(cent(anterior.realizado) + cent(m.recebimentos.realizado) - cent(m.pagamentos.realizado) + fixo),
    };
    anterior = m.saldoFinal;
  }

  const total: Omit<MesFluxo, "mes"> = {
    saldoAnterior: { ...meses[0].saldoAnterior }, saldoFinal: { ...meses[11].saldoFinal },
    recebimentos: par(), pagamentos: par(), recebimentosPorCategoria: {}, pagamentosPorCategoria: {},
    saldoInicial: 0, transferenciasEntrada: 0, transferenciasSaida: 0,
  };
  const somaPar = (a: Par, b: Par) => { a.previsto = somar(a.previsto, b.previsto); a.realizado = somar(a.realizado, b.realizado); };
  for (const m of meses) {
    somaPar(total.recebimentos, m.recebimentos);
    somaPar(total.pagamentos, m.pagamentos);
    for (const [k, v] of Object.entries(m.recebimentosPorCategoria)) somaPar((total.recebimentosPorCategoria[k] ??= par()), v);
    for (const [k, v] of Object.entries(m.pagamentosPorCategoria)) somaPar((total.pagamentosPorCategoria[k] ??= par()), v);
    total.saldoInicial = somar(total.saldoInicial, m.saldoInicial);
    total.transferenciasEntrada = somar(total.transferenciasEntrada, m.transferenciasEntrada);
    total.transferenciasSaida = somar(total.transferenciasSaida, m.transferenciasSaida);
  }
  const categoriasRecebimento = ordemCategorias(catsR), categoriasPagamento = ordemCategorias(catsP);
  return {
    ano: e.ano, meses, categoriasRecebimento, categoriasPagamento, total,
    gruposRecebimento: gruposDoMensal(categoriasRecebimento, e.categorias),
    gruposPagamento: gruposDoMensal(categoriasPagamento, e.categorias),
  };
}

/** Um grupo do plano de categorias na tabela ("3.01 Receitas de serviços"), com as categorias do ano dele */
export interface GrupoMensal { rotulo: string; categorias: string[] }
export const SEM_GRUPO = "Sem grupo";

/**
 * As categorias do ano nos grupos do plano, como no Conta Azul (Total de recebimentos › 3.01… › categoria): os grupos
 * em ordem de código, as categorias na ordem que já vieram. A categoria fora de grupo (e "Sem categoria") vai para
 * "Sem grupo", no fim. Sem nenhum grupo no plano, um grupo só, sem rótulo (a tabela mostra as categorias direto).
 */
export function gruposDoMensal(nomes: readonly string[], categorias: readonly CategoriaFinanceiraOpcao[]): GrupoMensal[] {
  const grupos = new Map(categorias.filter((c) => c.grupo).map((g) => [g.id, g]));
  const porNome = new Map(categorias.filter((c) => !c.grupo).map((c) => [c.nome, c]));
  const doGrupo = new Map<string, string[]>();
  const soltas: string[] = [];
  for (const nome of nomes) {
    const g = porNome.get(nome)?.grupoId ? grupos.get(porNome.get(nome)!.grupoId!) : undefined;
    if (!g) { soltas.push(nome); continue; }
    if (!doGrupo.has(g.id)) doGrupo.set(g.id, []);
    doGrupo.get(g.id)!.push(nome);
  }
  if (!doGrupo.size) return nomes.length ? [{ rotulo: "", categorias: [...nomes] }] : [];
  const ordenados = [...doGrupo.keys()].map((id) => grupos.get(id)!)
    .sort((a, b) => compararCodigo(a.codigo, b.codigo) || a.nome.localeCompare(b.nome, "pt-BR"));
  return [
    ...ordenados.map((g) => ({ rotulo: rotuloGrupo(g), categorias: doGrupo.get(g.id)! })),
    ...(soltas.length ? [{ rotulo: SEM_GRUPO, categorias: soltas }] : []),
  ];
}

/** A soma de um grupo num mês (ou no total do ano): as categorias dele */
export function parDoGrupo(porCategoria: Record<string, Par>, g: GrupoMensal): Par {
  let previsto = 0, realizado = 0;
  for (const nome of g.categorias) {
    const v = porCategoria[nome];
    if (v) { previsto += cent(v.previsto); realizado += cent(v.realizado); }
  }
  return { previsto: reais(previsto), realizado: reais(realizado) };
}

/** O ano da URL ("ano=2026"); fora do razoável, o ano de hoje */
export function anoDoFluxo(sp: { ano?: string }, anoAtual: number): number {
  const n = Number(sp.ano);
  return Number.isInteger(n) && n >= 2000 && n <= anoAtual + 5 ? n : anoAtual;
}

/** Os anos do seletor: dois para trás e um para a frente, mais o escolhido se estiver fora */
export function anosDoSeletor(anoAtual: number, escolhido: number): number[] {
  const anos = new Set([anoAtual - 2, anoAtual - 1, anoAtual, anoAtual + 1, escolhido]);
  return [...anos].sort((a, b) => a - b);
}

const parametrosMensal = (ano: number, contas?: string | null, ver?: VerMensal, centros?: string[] | null) => {
  const q = new URLSearchParams({ visao: "mensal", ano: String(ano) });
  if (contas) q.set("contas", contas);
  if (ver && ver !== "ambos") q.set("ver", ver);
  if (centros?.length) q.set("centro", centros.join(","));
  return q;
};
export const hrefFluxoMensal = (ano: number, contas?: string | null, ver?: VerMensal, centros?: string[] | null) =>
  `/financeiro/fluxo-caixa?${parametrosMensal(ano, contas, ver, centros)}`;

/** O que uma célula soma: o total do lado, um grupo do plano ou uma categoria */
export interface CelulaMensal {
  lado: keyof Par;
  tipo: "recebimentos" | "pagamentos";
  /** O rótulo do grupo do plano */
  grupo?: string;
  /** O nome da categoria */
  categoria?: string;
  /** "AAAA-MM", ou "total" (o ano) */
  mes: string;
}
/** Cada nome de categoria da tabela com o valor do filtro das listas (duas categorias com o mesmo nome: os dois ids) */
export function filtrosDasCategorias(lancamentos: readonly { categoriaId?: string | null; categoria?: string | null }[], categorias: readonly CategoriaFinanceiraOpcao[]): Record<string, string> {
  const ids = new Map<string, Set<string>>();
  for (const l of lancamentos) {
    const nome = nomeDaCategoria(l, categorias);
    ids.set(nome, (ids.get(nome) ?? new Set()).add(chaveDaCategoria(l, categorias)));
  }
  return Object.fromEntries([...ids].map(([nome, s]) => [nome, [...s].join(",")]));
}

/**
 * A lista que o valor abre, como no Conta Azul, com o mesmo total: o realizado no Extrato; o previsto em Contas a receber
 * ou a pagar, pela data de previsão (sem ela, a de vencimento). `categorias`: as da linha; sem elas, todas.
 */
export function hrefDoValorMensal(
  p: { ano: number; contas?: string | null; centros?: string[] | null }, c: Pick<CelulaMensal, "lado" | "tipo" | "mes">,
  categorias: readonly string[] | null, filtroDaCategoria: Readonly<Record<string, string>>,
): string {
  const entrada = c.tipo === "recebimentos", q = new URLSearchParams();
  if (c.lado === "realizado") {
    if (c.mes === "total") { q.set("de", `${p.ano}-01-01`); q.set("ate", `${p.ano}-12-31`); } else q.set("mes", c.mes);
    q.set("card", entrada ? "RECEITAS_REALIZADAS" : "DESPESAS_REALIZADAS");
  } else {
    const dias = c.mes === "total" ? { de: `${p.ano}-01-01`, ate: `${p.ano}-12-31` } : diasDoMes(c.mes);
    q.set("periodo", "todos"); q.set("previsto", "1"); q.set("prevDe", dias.de); q.set("prevAte", dias.ate);
  }
  if (categorias) q.set("categoria", categorias.map((n) => filtroDaCategoria[n]).filter(Boolean).join(","));
  if (p.centros?.length) q.set("centro", p.centros.join(","));
  if (p.contas) q.set("contas", p.contas);
  return `/financeiro/${c.lado === "realizado" ? "extrato" : entrada ? "contas-receber" : "contas-pagar"}?${q}`;
}

/** Os lançamentos que formam a célula */
export function hrefCelulaMensal(p: { ano: number; contas?: string | null; centros?: string[] | null }, c: CelulaMensal): string {
  const q = parametrosMensal(p.ano, p.contas, undefined, p.centros);
  for (const [k, v] of Object.entries(c)) if (v) q.set(k, v);
  return `/api/financeiro/fluxo-caixa/lancamentos?${q}`;
}

/**
 * As linhas da tabela, na ordem do Conta Azul (o fim, depois de Total de pagamentos, é rascunho do Frivo: as
 * transferências e o saldo final, para o saldo bater com o diário). Cada linha diz como tirar o par de um mês.
 */
export type ChaveLinhaMensal =
  | "saldoAnterior" | "recebimentos" | "saldoInicial" | "pagamentos" | "transferenciasEntrada" | "transferenciasSaida" | "saldoFinal" | "resultado";
export interface LinhaMensal { chave: ChaveLinhaMensal; rotulo: string; grupo?: "recebimentos" | "pagamentos"; saida?: boolean; destaque?: boolean }
export const LINHAS_MENSAL: LinhaMensal[] = [
  { chave: "saldoAnterior", rotulo: "Saldo do mês anterior", destaque: true },
  { chave: "recebimentos", rotulo: "Total de recebimentos", grupo: "recebimentos" },
  { chave: "saldoInicial", rotulo: "Saldo inicial" },
  { chave: "pagamentos", rotulo: "Total de pagamentos", grupo: "pagamentos", saida: true },
  { chave: "transferenciasEntrada", rotulo: "Transferências de entrada" },
  { chave: "transferenciasSaida", rotulo: "Transferências de saída", saida: true },
  { chave: "saldoFinal", rotulo: "Saldo final do mês", destaque: true },
];

/** Com filtro de centro de custo não há saldo (a conta bancária não tem centro): os totais e o resultado do filtro */
export const linhasDoMensal = (comCentro: boolean): LinhaMensal[] => (comCentro
  ? [...LINHAS_MENSAL.filter((l) => l.grupo), { chave: "resultado", rotulo: "Resultado do mês", destaque: true }]
  : LINHAS_MENSAL);

export function parDaLinha(m: Omit<MesFluxo, "mes">, chave: ChaveLinhaMensal): Par {
  if (chave === "resultado") {
    const de = (l: keyof Par) => reais(cent(m.recebimentos[l]) - cent(m.pagamentos[l]));
    return { previsto: de("previsto"), realizado: de("realizado") };
  }
  const v = m[chave];
  return typeof v === "number" ? { previsto: v, realizado: v } : v;
}
