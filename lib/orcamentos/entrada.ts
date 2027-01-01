/**
 * ENTRADA no orçamento (decisão de 01/01): um valor ou uma porcentagem, com a data dela, e as parcelas dividem só o
 * saldo. A marca fica na primeira linha do plano que já existia (Orcamento.parcelasPlano): sem marca, o plano é o de
 * sempre e nada muda. A tela, o documento do cliente e a cobrança usam estas mesmas regras.
 */
import { dividirEmParcelas, reajustarValores, somaParcelas, somarDias, DIAS_PRIMEIRO_VENCIMENTO, type EntradaDoPlano, type ParcelaPlano } from "@/lib/financeiro/parcelas";

export type { EntradaDoPlano };

const cent = (v: number) => Math.round(Number(v) * 100);
const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/** A entrada do plano, ou null (o plano comum e o orçamento antigo) */
export const entradaDoPlano = (plano: ParcelaPlano[] | null | undefined): EntradaDoPlano | null =>
  (plano && plano.length > 1 ? plano[0].entrada ?? null : null);

/** A entrada em reais, nos centavos */
export const valorDaEntrada = (e: EntradaDoPlano, total: number): number =>
  (e.tipo === "PERCENTUAL" ? Math.round((cent(total) * e.valor) / 100) : cent(e.valor)) / 100;

export const SEM_DATA_DA_ENTRADA = "Informe a data da entrada.";
/** Por que a entrada não vale. Sem valor no orçamento ainda, só a data e o número digitado contam */
export function motivoDaEntrada(total: number, e: EntradaDoPlano, vencimento: string): string | null {
  if (!(e.valor > 0)) return e.tipo === "PERCENTUAL" ? "Informe o percentual da entrada." : "Informe o valor da entrada.";
  if (e.tipo === "PERCENTUAL" && e.valor >= 100) return "A entrada precisa ser menor que 100%.";
  if (total > 0 && cent(valorDaEntrada(e, total)) >= cent(total)) return "A entrada precisa ser menor que o total.";
  if (total > 0 && !cent(valorDaEntrada(e, total))) return "Entrada sem valor. Aumente o percentual.";
  if (!vencimento) return SEM_DATA_DA_ENTRADA;
  return null;
}

/** O primeiro vencimento do saldo que a tela sugere: 30 dias depois da entrada */
export const vencimentoDoSaldo = (vencimentoDaEntrada: string) => (vencimentoDaEntrada ? somarDias(vencimentoDaEntrada, DIAS_PRIMEIRO_VENCIMENTO) : "");

/** A entrada e o saldo em `parcelas` mensais iguais (os centavos que sobram vão na primeira do saldo) */
export function planoComEntrada(p: { total: number; entrada: EntradaDoPlano; vencimento: string; parcelas: number; primeiroDoSaldo: string }): ParcelaPlano[] {
  if (!p.vencimento || !p.primeiroDoSaldo) return [];
  const total = Math.max(0, p.total);
  const valor = Math.min(valorDaEntrada(p.entrada, total), total);
  return [{ vencimento: p.vencimento, valor, entrada: p.entrada }, ...dividirEmParcelas((cent(total) - cent(valor)) / 100, p.parcelas, p.primeiroDoSaldo)];
}

/** A entrada passa a valer `valor` e o saldo se ajusta */
function comValorDeEntrada(plano: ParcelaPlano[], valor: number, total: number): ParcelaPlano[] {
  const [entrada, ...saldo] = plano;
  const resto = (cent(total) - cent(valor)) / 100;
  const centavos = saldo.map((p) => cent(p.valor));
  // Parcelas iguais (fora os centavos da divisão) continuam iguais; as ajustadas à mão seguem a proporção delas
  const iguais = Math.max(...centavos) - Math.min(...centavos) < saldo.length;
  const valores = iguais ? dividirEmParcelas(resto, saldo.length, "2000-01-01").map((p) => p.valor) : reajustarValores(saldo.map((p) => p.valor), resto);
  return [{ ...entrada, valor }, ...saldo.map((p, i) => ({ ...p, valor: valores[i] }))];
}

/** Trocou o valor, o tipo ou a data da entrada: as parcelas do saldo ficam com as datas e formas delas */
export function planoComOutraEntrada(plano: ParcelaPlano[], entrada: EntradaDoPlano, vencimento: string, total: number): ParcelaPlano[] {
  const novo = [{ ...plano[0], entrada, vencimento }, ...plano.slice(1)];
  return comValorDeEntrada(novo, Math.min(valorDaEntrada(entrada, total), Math.max(0, total)), total);
}

/**
 * O plano com entrada para outro total (itens ou desconto mudaram): a porcentagem é refeita, o valor fixo continua, e o
 * saldo absorve a diferença. Se a entrada não cabe mais no total, tudo segue na proporção e a marca acompanha.
 */
export function entradaNoTotal(plano: ParcelaPlano[], total: number): ParcelaPlano[] {
  const e = entradaDoPlano(plano)!;
  const valor = valorDaEntrada(e, total);
  if (cent(valor) > 0 && cent(valor) < cent(total)) return comValorDeEntrada(plano, valor, total);
  const valores = reajustarValores(plano.map((p) => p.valor), total);
  return plano.map((p, i) => ({ ...p, valor: valores[i], ...(i === 0 && e.tipo === "VALOR" && { entrada: { tipo: "VALOR" as const, valor: valores[0] } }) }));
}

/**
 * O plano no valor final da conta a receber. A entrada é cobrada como o cliente leu; as retenções de imposto, que baixam
 * o valor da conta, saem do saldo.
 */
export function entradaNaCobranca(plano: ParcelaPlano[], valorDaConta: number): ParcelaPlano[] {
  if (cent(somaParcelas(plano)) === cent(valorDaConta)) return plano;
  return cent(plano[0].valor) < cent(valorDaConta) ? comValorDeEntrada(plano, plano[0].valor, valorDaConta) : entradaNoTotal(plano, valorDaConta);
}

/** Os vencimentos que já passaram no dia da aprovação vencem nesse dia; os outros ficam como o cliente leu */
export const planoNoDia = (plano: ParcelaPlano[], dia: string): ParcelaPlano[] =>
  plano.map((p) => (p.vencimento < dia ? { ...p, vencimento: dia } : p));

/** A cópia de um orçamento com entrada: o mesmo plano, com as datas contadas do dia da cópia */
export function planoDaCopia(plano: ParcelaPlano[] | null, dataDoOriginal: string | null | undefined, hoje: string | undefined): ParcelaPlano[] | null {
  if (!plano || !entradaDoPlano(plano) || !hoje) return null;
  const dias = dataDoOriginal ? Math.round((Date.parse(hoje) - Date.parse(dataDoOriginal)) / 86_400_000) : 0;
  return planoNoDia(plano.map((p) => ({ ...p, vencimento: somarDias(p.vencimento, dias) })), hoje);
}

/** "Entrada de R$ 300,00 + 3 parcelas": a condição de pagamento da ficha, do histórico e do documento */
export function textoDaEntrada(plano: ParcelaPlano[]): string {
  const n = plano.length - 1, e = entradaDoPlano(plano);
  return `Entrada de ${brl(plano[0].valor)}${e?.tipo === "PERCENTUAL" ? ` (${e.valor.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%)` : ""} + ${n} ${n > 1 ? "parcelas" : "parcela"}`;
}
