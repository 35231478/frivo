/**
 * Visão geral (o Painel, 18/12): o que cada número abre e a preferência "Ocultar valores". Puro: serve à página, aos
 * componentes e ao servidor. Cada número CONTA pelo mesmo filtro que o link abre (lib/dashboard/dados), para o número
 * do painel e as linhas da lista não se separarem.
 */
import { LISTA_PAGAR, LISTA_RECEBER, hrefLista, type ParamsLista } from "@/lib/financeiro/painel-links";
import { URL_SOLICITACOES } from "@/lib/solicitacoes";

/** As três partes de A receber e de A pagar, como no Conta Azul */
export type ParteFinanceira = "vencidos" | "hoje" | "restante";

/**
 * O filtro de cada parte, o mesmo dos cards da lista:
 *  - Vencidos: o card Vencidos em todo o período;
 *  - Vencem hoje: o card Vencem hoje no mês (o padrão da lista);
 *  - Restante do mês: o card A vencer no mês (de amanhã ao fim do mês).
 */
export const FILTRO_PARTE: Record<ParteFinanceira, ParamsLista> = {
  vencidos: { card: "VENCIDO", periodo: "todos" },
  hoje: { card: "VENCE_HOJE" },
  restante: { card: "A_VENCER" },
};

export const hrefReceber = (parte: ParteFinanceira) => hrefLista(LISTA_RECEBER, FILTRO_PARTE[parte]);
export const hrefPagar = (parte: ParteFinanceira) => hrefLista(LISTA_PAGAR, FILTRO_PARTE[parte]);

/** O faturado de um mês ("AAAA-MM"): o card Total do período da lista de contas a receber naquele mês */
export const hrefFaturamentoMes = (mes: string) => hrefLista(LISTA_RECEBER, { mes, card: "TOTAL" });

/** A faixa operacional de hoje: o filtro da lista de OS que cada número conta */
export type NumeroHoje = "osHoje" | "emExecucao" | "atrasadas" | "solicitacoes";
export const FILTRO_HOJE: Record<Exclude<NumeroHoje, "solicitacoes">, ParamsLista> = {
  // A OS com atividade (agendada, iniciada ou concluída) ou previsão hoje: o período "Hoje" da lista
  osHoje: { periodo: "hoje" },
  emExecucao: { status: "EM_ANDAMENTO", periodo: "todos" },
  atrasadas: { prazo: "atrasadas", periodo: "todos" },
};
export const HREF_HOJE: Record<NumeroHoje, string> = {
  osHoje: hrefLista("/ordens", FILTRO_HOJE.osHoje),
  emExecucao: hrefLista("/ordens", FILTRO_HOJE.emExecucao),
  atrasadas: hrefLista("/ordens", FILTRO_HOJE.atrasadas),
  solicitacoes: URL_SOLICITACOES,
};

/** O que o "Novo" do Painel cria (o perfil vê só o que pode criar) e as telas de cadastro */
export type ItemNovo = "os" | "orcamento" | "receber" | "pagar";
export const HREF_NOVO: Record<ItemNovo, string> = {
  os: "/ordens/nova",
  orcamento: "/orcamentos/novo",
  receber: "/financeiro/contas-receber/nova",
  pagar: "/financeiro/contas-pagar/nova",
};

/**
 * O extrato só dos lançamentos sem conta financeira (o "(Em branco)" do extrato, `contas=branco`, CONTA_EM_BRANCO de
 * lib/financeiro/extrato), de sempre até hoje: a mesma soma do "Sem conta definida" do Saldo em contas, para a pessoa
 * abrir e definir a conta de cada um
 */
export const hrefLancamentosSemConta = (hoje: string) => `/financeiro/extrato?contas=branco&ate=${hoje}`;

/* ───────── Vence nos próximos dias ───────── */

/** "Ver todos" de Vence nos próximos dias: as Pendências juntam os mesmos avisos (PMOC, documentos, frota, contratos) */
export const HREF_VER_VENCIMENTOS = "/pendencias";

/**
 * A data de um vencimento ("AAAA-MM-DD", sem passar por fuso): "dd/mm" no mês corrente e "dd/mm/aa" quando cai em
 * outro mês, para 14/02 de outro ano não parecer o mês que vem.
 */
export function dataVencimento(data: string, hoje: string): string {
  const dm = `${data.slice(8, 10)}/${data.slice(5, 7)}`;
  return data.slice(0, 7) === hoje.slice(0, 7) ? dm : `${dm}/${data.slice(2, 4)}`;
}

/* ───────── Ocultar valores ───────── */

/**
 * "Ocultar valores" (o olho do Conta Azul): esconde todo R$ da página. Guardado por usuário NESTE navegador, num cookie
 * (o servidor já desenha a página escondida, sem piscar o número): o valor é a lista dos usuários que esconderam.
 */
export const COOKIE_OCULTAR_VALORES = "frivo_ocultar_valores";
export const VALOR_OCULTO = "R$ •••••";

const idsDoCookie = (valor: string | undefined | null) => (valor ? decodeURIComponent(valor).split(".").filter(Boolean) : []);

export const valoresOcultos = (valor: string | undefined | null, usuarioId: string) => idsDoCookie(valor).includes(usuarioId);

/** O novo valor do cookie depois de o usuário ligar ou desligar (os outros usuários do navegador ficam como estão) */
export function alternarOcultos(valor: string | undefined | null, usuarioId: string, ocultar: boolean): string {
  const ids = idsDoCookie(valor).filter((id) => id !== usuarioId && /^[\w-]+$/.test(id));
  return encodeURIComponent((ocultar ? [...ids, usuarioId] : ids).slice(-20).join("."));
}
