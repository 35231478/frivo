/**
 * Varredura 16/12 (itens 6 a 8): o que cada número do Painel financeiro abre. O painel CONTA pelo mesmo filtro que o
 * link abre (lib/financeiro-server › resumoFinanceiro passa estes parâmetros ao where da lista), então o número do
 * painel e as linhas da lista não se separam. Puro: serve à página e ao servidor.
 */
import { chaveDiaCivil, inicioMesDiaCivil } from "@/lib/fuso";

export const LISTA_RECEBER = "/financeiro/contas-receber";
export const LISTA_PAGAR = "/financeiro/contas-pagar";

export type ParamsLista = Record<string, string>;

/** O primeiro e o último dia do mês corrente de Brasília ("AAAA-MM-DD") */
function diasDoMes(agora: Date) {
  const proximo = inicioMesDiaCivil(agora, 1);
  return { de: chaveDiaCivil(inicioMesDiaCivil(agora)), ate: chaveDiaCivil(new Date(proximo.getTime() - 86_400_000)) };
}

/**
 * Os filtros de cada número. Sem `periodo`, a lista abre no mês corrente pelo vencimento (o padrão dela).
 *  - "A receber/pagar este mês": as contas em aberto do mês (card EM_ABERTO = Vencidos + Vencem hoje + A vencer);
 *  - "Recebido este mês": pelo dia de cada recebimento, não pelo vencimento (todo o período + filtro Recebimento);
 *  - "Vencido a receber/pagar": todo o período, card Vencidos;
 *  - "Vencem hoje": o card Vencem hoje do mês.
 */
export function filtrosPainel(agora: Date = new Date()) {
  const mes = diasDoMes(agora);
  return {
    aReceberMes: { card: "EM_ABERTO" },
    recebidoMes: { periodo: "todos", recDe: mes.de, recAte: mes.ate },
    vencidoReceber: { card: "VENCIDO", periodo: "todos" },
    aPagarMes: { card: "EM_ABERTO" },
    vencidoPagar: { card: "VENCIDO", periodo: "todos" },
    vencemHojeReceber: { card: "VENCE_HOJE" },
    vencemHojePagar: { card: "VENCE_HOJE" },
  } satisfies Record<string, ParamsLista>;
}

/** O endereço da lista com os filtros, na ordem em que foram escritos */
export const hrefLista = (rota: string, params: ParamsLista) => `${rota}?${new URLSearchParams(params).toString()}`;

/** Os links do painel, um por número */
export function linksPainel(agora: Date = new Date()) {
  const f = filtrosPainel(agora);
  return {
    aReceberMes: hrefLista(LISTA_RECEBER, f.aReceberMes),
    recebidoMes: hrefLista(LISTA_RECEBER, f.recebidoMes),
    vencidoReceber: hrefLista(LISTA_RECEBER, f.vencidoReceber),
    aPagarMes: hrefLista(LISTA_PAGAR, f.aPagarMes),
    vencidoPagar: hrefLista(LISTA_PAGAR, f.vencidoPagar),
    vencemHojeReceber: hrefLista(LISTA_RECEBER, f.vencemHojeReceber),
    vencemHojePagar: hrefLista(LISTA_PAGAR, f.vencemHojePagar),
  };
}
