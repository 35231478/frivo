/**
 * Excluir a conta financeira que já tem lançamentos, como no Conta Azul (auditoria de 23/12, linha 204): o que ainda
 * está em aberto e o saldo passam para outra conta; o que já foi baixado fica no histórico, na conta marcada
 * "(Encerrada)". Regra pura: a janela e o servidor usam os mesmos textos.
 */
import { formatarMoeda } from "@/lib/utils";

const MARCA = / \(Encerrada(?: \d+)?\)$/;
export const MAX_NOME_CONTA = 120;
export const contaEncerrada = (c: { nome: string; ativo: boolean }) => !c.ativo && MARCA.test(c.nome);
export const nomeSemMarca = (nome: string) => nome.replace(MARCA, "");

/** "Banco Modelo (Encerrada)"; se já houver uma com esse nome, "(Encerrada 2)" */
export function nomeDaEncerrada(nome: string, usados: readonly string[]): string {
  const base = nomeSemMarca(nome), tem = new Set(usados.map((n) => n.trim().toLowerCase()));
  for (let i = 1; ; i++) {
    const marca = i === 1 ? " (Encerrada)" : ` (Encerrada ${i})`;
    const novo = base.slice(0, MAX_NOME_CONTA - marca.length).trimEnd() + marca;
    if (!tem.has(novo.toLowerCase())) return novo;
  }
}

/** O que passa para a outra conta */
export interface EmAbertoNaConta {
  receitas: number; despesas: number; receitasRepetem: number; despesasRepetem: number; contratos: number; cartoes: number;
}
export interface SituacaoExclusao {
  /** Nada usa a conta: sai de vez, sem perguntar mais nada */
  semUso: boolean;
  saldo: number;
  tipo: string | null;
  emAberto: EmAbertoNaConta;
  /** O que impede (boleto ligado, fatura do cartão a pagar) */
  bloqueio: string | null;
}

const pl = (n: number, um: string, varios: string) => (n ? `${n} ${n === 1 ? um : varios}` : null);
export const partesEmAberto = (e: EmAbertoNaConta): string[] => [
  pl(e.receitas, "receita em aberto", "receitas em aberto"), pl(e.despesas, "despesa em aberto", "despesas em aberto"),
  pl(e.receitasRepetem, "receita que se repete", "receitas que se repetem"), pl(e.despesasRepetem, "despesa que se repete", "despesas que se repetem"),
  pl(e.contratos, "contrato", "contratos"), pl(e.cartoes, "cartão com a fatura paga por ela", "cartões com a fatura paga por ela"),
].filter((x): x is string => !!x);

export const temSaldoParaMover = (saldo: number) => Math.round(saldo * 100) !== 0;
/** Só pergunta a outra conta quando há o que levar para ela */
export const precisaDeDestino = (s: Pick<SituacaoExclusao, "saldo" | "emAberto">) => temSaldoParaMover(s.saldo) || partesEmAberto(s.emAberto).length > 0;

export const MSG_ENCERRAR = {
  destino: "Escolha a conta que recebe os lançamentos.",
  destinoInativa: "A conta escolhida está inativa.",
  destinoCartao: "Os cartões pagos por esta conta precisam de uma conta que não seja cartão.",
  jaEncerrada: "A conta já está encerrada.",
  fatura: (saldo: number) => `O cartão tem saldo de ${formatarMoeda(saldo)}. Pague a fatura antes de excluir.`,
  semTransferir: "Mover o saldo pede a permissão Fluxo de caixa.",
} as const;
