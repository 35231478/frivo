/**
 * O mês fechado do financeiro: regras puras, sem Prisma (o servidor é mes-fechado-server.ts).
 *
 *  - Fecha: "Fechar mês" em Fechamento do mês, ou o pacote enviado ao contador depois de o mês terminar.
 *  - Reabre: "Reabrir mês", depois do fechamento ou do envio. Vale o ato mais recente.
 *  - Só fecha mês que já terminou.
 *  - Fechado, o que já conta naquela competência não muda: mudar data de competência, valor, categoria, centro de custo
 *    ou rateio, cancelar e excluir são recusados. Pagar e receber a conta do mês continua, com data de mês aberto: a
 *    baixa, os juros, a multa, o desconto, a tarifa e a perda com data dentro do mês fechado são recusados.
 *  - Lançamento novo pela tela (Nova receita, Nova despesa) e pela planilha entra no mês fechado, como no Conta Azul: em
 *    aberto ou com a baixa em mês aberto. Antes de gravar, a tela avisa que o resultado muda e que o pacote do contador
 *    precisa ser reenviado. As contas que nascem de outros módulos (folha, compra, faturamento) continuam recusadas.
 *  - O que o banco comprova sempre entra: o boleto pago e a baixa pela linha do extrato (o dinheiro já passou pela conta).
 */
import { rotuloMes } from "@/lib/financeiro/relacao-contas";

export type AcaoFechamento = "FECHAR" | "REABRIR";

export interface AtoFechamento {
  acao: AcaoFechamento;
  /** ISO */
  em: string;
  /** Quem fez; no envio ao contador, quem enviou (vazio: o envio automático) */
  quem: string | null;
  motivo?: string | null;
  /** O pacote enviado ao contador */
  envio?: boolean;
}

export interface SituacaoDoMes {
  mes: string;
  fechado: boolean;
  /** Os atos do mês, do mais recente para o mais antigo */
  historico: AtoFechamento[];
}

/** A situação do mês pelos atos dele, em qualquer ordem. No empate de horário, reabrir vale */
export function situacaoDoMes(mes: string, atos: readonly AtoFechamento[]): SituacaoDoMes {
  const historico = [...atos].sort((a, b) => b.em.localeCompare(a.em) || (a.acao === "REABRIR" ? -1 : 1));
  return { mes, fechado: historico[0]?.acao === "FECHAR", historico };
}

export const ROTULO_ATO = (a: AtoFechamento) => (a.envio ? "Fechado pelo envio ao contador" : a.acao === "FECHAR" ? "Fechado" : "Reaberto");

export const MSG_MES_EM_ANDAMENTO = "O mês ainda não terminou. Feche a partir do dia 1º do mês seguinte.";
export const msgJaFechado = (mes: string) => `${rotuloMes(mes)} já está fechado.`;
export const msgNaoFechado = (mes: string) => `${rotuloMes(mes)} não está fechado.`;
export const MSG_MOTIVO_REABRIR = "Informe o motivo para reabrir.";
export const MSG_SEM_FECHAR_MES = "Fechar e reabrir o mês pede a permissão Fechar e reabrir o mês.";

/** A recusa única: o problema e a ação. `meses`: os meses fechados que a gravação mudaria */
export function msgMesFechado(meses: readonly string[]): string {
  const unicos = [...new Set(meses)].sort();
  if (unicos.length === 1) return `${rotuloMes(unicos[0])} está fechado: nada muda nessa competência. Para alterar, reabra em Fechamento do mês.`;
  return `Meses fechados: ${listaDeMeses(unicos)}. Nada muda nessas competências. Para alterar, reabra em Fechamento do mês.`;
}

const listaDeMeses = (meses: readonly string[]) => `${meses.slice(0, 3).map(rotuloMes).join(", ")}${meses.length > 3 ? ` e mais ${meses.length - 3}` : ""}`;

/** O aviso antes de lançar num mês fechado: entra, o resultado muda e o contador precisa do pacote de novo */
export function msgLancarEmMesFechado(meses: readonly string[]): string {
  const unicos = [...new Set(meses)].sort();
  return unicos.length === 1
    ? `${rotuloMes(unicos[0])} está fechado: o resultado do mês muda. Reenvie o pacote do contador.`
    : `Meses fechados: ${listaDeMeses(unicos)}. O resultado deles muda. Reenvie os pacotes do contador.`;
}
/** Na linha da planilha: curto, o aviso inteiro fica no alto da conferência */
export const msgLinhaEmMesFechado = (mes: string) => `${rotuloMes(mes)} está fechado: a linha muda o resultado do mês.`;
/** O mês fechou com a tela aberta: o aviso acabou de aparecer */
export const MSG_CONFIRA_MES_FECHADO = "O mês foi fechado. Confira o aviso e salve de novo.";

/** Os meses fechados das competências de um lançamento ("AAAA-MM-DD"), sem repetir */
export function fechadosDoLancamento(dias: readonly (string | null | undefined)[], fechados: readonly string[]): string[] {
  const meses = new Set(dias.map((d) => (d ?? "").slice(0, 7)));
  return fechados.filter((m) => meses.has(m)).sort();
}

/** O lançamento que entrou no mês depois de ele fechar (Fechamento do mês) */
export interface LancamentoDepois {
  id: string; tipo: "RECEITA" | "DESPESA"; numero: string; descricao: string; pessoa: string; valor: number;
  /** Quando entrou (ISO) e quem lançou */
  em: string; quem: string | null; href: string;
}

/** A recusa da baixa com data dentro do mês fechado */
export const msgBaixaEmMesFechado = (mes: string) => `${rotuloMes(mes)} está fechado: pagamento e recebimento não entram com data desse mês. Para usar a data, reabra em Fechamento do mês.`;

/** Na linha do tempo da conta: o vencimento mudou e a competência ficou */
export const msgCompetenciaMantida = (dia: string) => `Competência mantida em ${dia.split("-").reverse().join("/")}: o mês está fechado.`;

/** O que muda na competência se a conta mudar: cada parte com o dia em que conta e a assinatura do que ela vale */
export type FotoDaCompetencia = ReadonlyMap<string, { mes: string; valor: string }>;

/** Os meses fechados que uma gravação mexeu: o que mudou, nasceu ou sumiu entre a foto de antes e a de depois */
export function mesesMexidos(antes: FotoDaCompetencia, depois: FotoDaCompetencia, fechados: ReadonlySet<string>): string[] {
  const meses = new Set<string>();
  for (const [chave, a] of antes) {
    const d = depois.get(chave);
    if (d && d.mes === a.mes && d.valor === a.valor) continue;
    if (fechados.has(a.mes)) meses.add(a.mes);
    if (d && fechados.has(d.mes)) meses.add(d.mes);
  }
  for (const [chave, d] of depois) if (!antes.has(chave) && fechados.has(d.mes)) meses.add(d.mes);
  return [...meses].sort();
}
