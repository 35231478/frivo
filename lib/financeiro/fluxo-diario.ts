/**
 * Fluxo de caixa diário (docs/fluxo-extrato/proposta.md, Parte 4.1): regras puras. Os números saem do extrato
 * (lib/financeiro/extrato), que sai da lista de movimentos da Parte 1: uma conta só para o saldo, o extrato e o fluxo.
 *
 * Cada dia do mês tem quatro colunas e o saldo final:
 *  - Recebimentos e Pagamentos: as receitas e despesas do dia que mexem no saldo. Até ontem, só o realizado; de hoje
 *    em diante, também o que está em aberto (o previsto). O que está em aberto e já venceu fica fora, como no saldo
 *    do extrato (`entraNoSaldo`);
 *  - Transferências (entrada) e (saída): as transferências entre contas (Parte 3). Com todas as contas, se anulam;
 *  - Saldo final: o saldo das contas escolhidas no fim do dia (o mesmo do extrato). O saldo inicial de uma conta que
 *    começa no mês entra no saldo do dia dele, sem coluna (não é receita, despesa nem transferência).
 *
 * O saldo final de cada dia é o do dia anterior mais as colunas (e o saldo inicial que começa nele): o teste confere.
 */
import { diaMais } from "@/lib/periodo";
import { ehTransferencia } from "@/lib/financeiro/movimentos";
import { CONTA_EM_BRANCO, type Extrato, type LinhaExtrato } from "@/lib/financeiro/extrato";

const cent = (v: unknown) => Math.round(Number(v ?? 0) * 100);
const reais = (c: number) => c / 100;

export interface DiaFluxo {
  /** "AAAA-MM-DD" */
  dia: string;
  recebimentos: number;
  pagamentos: number;
  transferenciasEntrada: number;
  transferenciasSaida: number;
  /** O saldo no fim do dia (das contas escolhidas) */
  saldoFinal: number;
  /** Quantas linhas do extrato entraram no dia (0 = dia sem movimento) */
  movimentos: number;
  ehHoje: boolean;
  /** Depois de hoje: tudo previsto */
  futuro: boolean;
}

export interface TotaisFluxo {
  recebimentos: number;
  pagamentos: number;
  transferenciasEntrada: number;
  transferenciasSaida: number;
}

export interface FluxoDiario {
  /** O saldo no fim do dia anterior ao mês */
  saldoAnterior: number;
  /** O saldo inicial das contas que começam no mês: não é recebimento nem anterior, e sem ele a soma não fecha */
  saldoInicial: number;
  dias: DiaFluxo[];
  totais: TotaisFluxo;
  /** O saldo no fim do último dia (projetado, se o mês ainda não acabou) */
  saldoFinal: number;
  /** Nenhum movimento no mês */
  vazio: boolean;
}

/** A coluna da linha no fluxo (null = não tem coluna: o saldo inicial) */
export function colunaDaLinha(l: Pick<LinhaExtrato, "origem" | "tipo">): keyof TotaisFluxo | null {
  if (l.origem === "SALDO_INICIAL") return null;
  if (ehTransferencia(l)) return l.tipo === "ENTRADA" ? "transferenciasEntrada" : "transferenciasSaida";
  return l.tipo === "ENTRADA" ? "recebimentos" : "pagamentos";
}

/**
 * O fluxo diário do período `dias` (o mês da tela), das linhas do extrato do mesmo período e das mesmas contas. Só
 * entram as linhas que mexeram no saldo (`movimentaSaldo`), para a tabela fechar com o saldo.
 */
export function montarFluxoDiario(e: Pick<Extrato, "saldoAnterior" | "linhas">, dias: { de: string; ate: string }, hoje: string): FluxoDiario {
  const porDia = new Map<string, LinhaExtrato[]>();
  for (const l of e.linhas) {
    if (!l.movimentaSaldo || l.dia < dias.de || l.dia > dias.ate) continue;
    porDia.set(l.dia, [...(porDia.get(l.dia) ?? []), l]);
  }
  const total = { recebimentos: 0, pagamentos: 0, transferenciasEntrada: 0, transferenciasSaida: 0 };
  const lista: DiaFluxo[] = [];
  let saldo = cent(e.saldoAnterior), inicial = 0;
  for (let d = dias.de; d <= dias.ate; d = diaMais(d, 1)) {
    const soma = { recebimentos: 0, pagamentos: 0, transferenciasEntrada: 0, transferenciasSaida: 0 };
    const linhas = porDia.get(d) ?? [];
    for (const l of linhas) {
      const v = cent(l.valor);
      saldo += l.tipo === "ENTRADA" ? v : -v;
      const col = colunaDaLinha(l);
      if (col) soma[col] += v;
      else inicial += l.tipo === "ENTRADA" ? v : -v;
    }
    for (const k of Object.keys(soma) as (keyof TotaisFluxo)[]) total[k] += soma[k];
    lista.push({
      dia: d,
      recebimentos: reais(soma.recebimentos), pagamentos: reais(soma.pagamentos),
      transferenciasEntrada: reais(soma.transferenciasEntrada), transferenciasSaida: reais(soma.transferenciasSaida),
      saldoFinal: reais(saldo), movimentos: linhas.length, ehHoje: d === hoje, futuro: d > hoje,
    });
  }
  return {
    saldoAnterior: e.saldoAnterior, saldoInicial: reais(inicial), dias: lista, saldoFinal: reais(saldo), vazio: lista.every((d) => d.movimentos === 0),
    totais: {
      recebimentos: reais(total.recebimentos), pagamentos: reais(total.pagamentos),
      transferenciasEntrada: reais(total.transferenciasEntrada), transferenciasSaida: reais(total.transferenciasSaida),
    },
  };
}

/**
 * O mês da tela ("AAAA-MM"): `mes=AAAA-MM` (o seletor) ou, nos links antigos, `mes=N&ano=AAAA`. Fora da faixa, o
 * mês corrente (`atual`).
 */
export function mesDoFluxo(sp: { mes?: string; ano?: string }, atual: string): string {
  const novo = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(sp.mes ?? "");
  if (novo) return sp.mes!;
  const mes = Number(sp.mes), ano = Number(sp.ano) || Number(atual.slice(0, 4));
  if (!sp.mes || !Number.isInteger(mes) || mes < 1 || mes > 12 || ano < 2000 || ano > 2100) return atual;
  return `${ano}-${String(mes).padStart(2, "0")}`;
}

/** O endereço do fluxo diário num mês, com as contas escolhidas (sem o parâmetro = todas) */
export const hrefFluxoDiario = (mes: string, contas?: string | null) =>
  `/financeiro/fluxo-caixa?mes=${mes}${contas ? `&contas=${encodeURIComponent(contas)}` : ""}`;

/** Clicar num dia: o extrato daquele dia, com o mesmo filtro de conta */
export const hrefDiaNoExtrato = (dia: string, contas?: string | null) =>
  `/financeiro/extrato?periodo=hoje&ref=${dia}${contas ? `&contas=${encodeURIComponent(contas)}` : ""}`;

/**
 * O eixo do gráfico (um eixo só, com o zero): entradas para cima e saídas para baixo, no mesmo eixo do saldo. As
 * marcas são redondas (1, 2, 2,5 ou 5 × 10ⁿ por passo), em até `divisoes` faixas. Sem dado, de R$ 0 a R$ 1.000.
 */
export function escalaComSinal(minimo: number, maximo: number, divisoes = 4): { piso: number; topo: number; marcas: number[] } {
  const lo = Math.min(0, minimo), hi = Math.max(0, maximo);
  if (lo === 0 && hi === 0) return { piso: 0, topo: 1000, marcas: [0, 250, 500, 750, 1000] };
  const pot = 10 ** Math.floor(Math.log10((hi - lo) / divisoes));
  for (const f of [1, 2, 2.5, 5, 10, 20, 25, 50]) {
    const passo = f * pot;
    const a = Math.floor(lo / passo), b = Math.ceil(hi / passo);
    if (b - a <= divisoes) return { piso: a * passo, topo: b * passo, marcas: Array.from({ length: b - a + 1 }, (_, i) => reais(cent((a + i) * passo))) };
  }
  const passo = 100 * pot;
  const a = Math.floor(lo / passo), b = Math.ceil(hi / passo);
  return { piso: a * passo, topo: b * passo, marcas: Array.from({ length: b - a + 1 }, (_, i) => reais(cent((a + i) * passo))) };
}

/** O eixo do mês: as entradas e saídas de cada dia (empilhadas) e o saldo de cada dia cabem nele */
export const escalaDoFluxo = (dias: DiaFluxo[]) => escalaComSinal(
  Math.min(0, ...dias.flatMap((d) => [-(d.pagamentos + d.transferenciasSaida), d.saldoFinal])),
  Math.max(0, ...dias.flatMap((d) => [d.recebimentos + d.transferenciasEntrada, d.saldoFinal])),
);

/** O nome das contas escolhidas, para o cabeçalho do PDF e da planilha ("Todas" com todas as ativas e o "(Em branco)") */
export function nomesDasContas(contas: { id: string; nome: string; ativo: boolean }[], escolhidas: ReadonlySet<string>): string {
  const todas = contas.filter((c) => c.ativo).every((c) => escolhidas.has(c.id)) && escolhidas.has(CONTA_EM_BRANCO);
  if (todas) return "Todas";
  const nome = new Map(contas.map((c) => [c.id, c.nome]));
  return [...escolhidas].map((id) => (id === CONTA_EM_BRANCO ? "(Em branco)" : nome.get(id) ?? "")).filter(Boolean).join(", ") || "Nenhuma";
}
