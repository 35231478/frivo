/**
 * Desfazer a conciliação com as 3 opções do Conta Azul (regras puras e textos; o servidor é
 * lib/financeiro/conciliacao-desfazer-server, a tela é components/financeiro/conciliacao/desfazer-conciliacao).
 *
 *  - MANTER: só desfaz. A linha do banco volta para as pendentes; o lançamento continua pago ou recebido.
 *  - ESTORNAR: desfaz e volta o lançamento para em aberto (estorna a baixa ligada; o valor volta a faltar).
 *  - EXCLUIR: desfaz, estorna a baixa e exclui o lançamento (a receita e a despesa, como o
 *    Excluir lançamento de sempre: saem das listas e dos totais; o registro e o histórico ficam).
 *
 * Lançamento que veio de outro lugar (fatura, orçamento ou OS, contrato, NF de compra, despesa de campo) não se exclui
 * pela conciliação: ele se cancela onde nasceu. A transferência não tem baixa: só desfazer ou excluir a transferência.
 * Nada aqui cancela NFS-e nem boleto: a conta com nota ou boleto emitido não se exclui (as regras de sempre), e a baixa
 * que veio do boleto pago no banco não se estorna no Frivo.
 */
import { pode } from "@/lib/permissoes";
import type { RepeticaoExcluir } from "@/lib/financeiro/excluir-lancamento";

export const MODOS_DESFAZER = ["MANTER", "ESTORNAR", "EXCLUIR"] as const;
export type ModoDesfazer = (typeof MODOS_DESFAZER)[number];

export type TipoLancamentoDesfazer = "RECEITA" | "DESPESA" | "TRANSFERENCIA";

/** Um lançamento do Frivo ligado à linha do banco, com o que impede cada opção (null = pode) */
export interface LancamentoDesfazer {
  tipo: TipoLancamentoDesfazer;
  /** A conta a receber, a conta a pagar ou a transferência */
  id: string;
  /** O recebimento ou o pagamento ligado (a transferência não tem) */
  baixaId: string | null;
  numero: string;
  descricao: string;
  valor: number;
  estornar: string | null;
  excluir: string | null;
  /** O lançamento que se repete e pode ser excluído: as ocorrências, para a pergunta do alcance */
  repeticao?: RepeticaoExcluir | null;
}

export interface LinhaBancoDesfazer { itemId: string; dia: string; valor: number; descricao: string; conta: string }

export interface PreviaDesfazer {
  linha: LinhaBancoDesfazer;
  lancamentos: LancamentoDesfazer[];
  /** O que impede cada opção (MANTER sempre pode) */
  bloqueio: Record<Exclude<ModoDesfazer, "MANTER">, string | null>;
  /** Transferência: as linhas do banco da OUTRA conta ligadas a ela (voltam para as pendentes ao excluir) */
  outrasLinhas: number;
  /** A tarifa que esta conciliação lançou nos recebimentos (reais): sai em qualquer opção */
  tarifa: number;
}

export const MSG_DESFAZER = {
  transferenciaSemBaixa: "Transferência não tem baixa: desfaça só a conciliação ou exclua a transferência.",
  semAcessoReceber: "Voltar para em aberto ou excluir uma receita pede acesso a Contas a receber.",
  outroPagamento: "A despesa tem outro pagamento: estorne-o antes de excluir.",
  outroRecebimento: "A receita tem outro recebimento: estorne-o antes de excluir.",
  /** O que fica no estorno e na exclusão quando a pessoa não escreve o motivo (como no Conta Azul, um clique conclui) */
  motivoPadrao: "Conciliação desfeita",
  modoInvalido: "Escolha como desfazer a conciliação.",
  tarifaSai: (valor: string) => `A tarifa de ${valor} lançada nesta conciliação também sai.`,
  semLancamento: "O lançamento ligado a esta linha já não vale: a linha só volta para as pendentes.",
} as const;

/** "Lançamento de fatura não se exclui pela conciliação: escolha voltar para em aberto." */
export const msgOrigemProtegida = (origem: string) => `Lançamento de ${origem} não se exclui pela conciliação: escolha voltar para em aberto.`;

/** A origem que protege a receita da exclusão pela conciliação (null = lançamento manual) */
export function origemProtegidaReceita(c: { medicaoId?: string | null; orcamentoId?: string | null; contratoId?: string | null }): string | null {
  if (c.medicaoId) return "fatura";
  if (c.orcamentoId) return "orçamento ou OS";
  if (c.contratoId) return "contrato";
  return null;
}

/** A origem que protege a despesa da exclusão pela conciliação (null = lançamento manual) */
export function origemProtegidaDespesa(c: { notaCompraId?: string | null; despesaCampo?: boolean; reembolsoDeCampo?: boolean }): string | null {
  if (c.notaCompraId) return "NF de compra";
  if (c.despesaCampo || c.reembolsoDeCampo) return "despesa de campo";
  return null;
}

/** O primeiro impedimento entre os lançamentos (com o número, quando são vários) */
function primeiro(lancs: LancamentoDesfazer[], campo: "estornar" | "excluir"): string | null {
  const l = lancs.find((x) => x[campo]);
  if (!l) return null;
  return lancs.length > 1 && l.numero ? `${l.numero}: ${l[campo]}` : l[campo];
}

/** O que impede ESTORNAR e EXCLUIR, olhando todos os lançamentos ligados (um que não pode trava a opção inteira) */
export function bloqueiosDoDesfazer(lancs: LancamentoDesfazer[]): PreviaDesfazer["bloqueio"] {
  if (!lancs.length) return { ESTORNAR: MSG_DESFAZER.semLancamento, EXCLUIR: MSG_DESFAZER.semLancamento };
  return { ESTORNAR: primeiro(lancs, "estornar"), EXCLUIR: primeiro(lancs, "excluir") };
}

export const lerModoDesfazer = (v: unknown): ModoDesfazer | null =>
  typeof v === "string" && (MODOS_DESFAZER as readonly string[]).includes(v) ? (v as ModoDesfazer) : null;

/** Os textos das 3 opções, no sentido do lançamento (recebido/pago) e para a transferência */
export function opcoesDoDesfazer(lancs: Pick<LancamentoDesfazer, "tipo">[]): Record<ModoDesfazer, { titulo: string; texto: string; botao: string }> {
  const transf = lancs.length > 0 && lancs.every((l) => l.tipo === "TRANSFERENCIA");
  const entrada = lancs.some((l) => l.tipo === "RECEITA");
  const baixa = entrada ? "recebido" : "pago";
  return {
    MANTER: {
      titulo: "Apenas desfazer a conciliação",
      texto: transf ? "A transferência continua como está." : `O lançamento continua ${baixa} no Frivo.`,
      botao: "Desfazer conciliação",
    },
    ESTORNAR: {
      titulo: "Desfazer e voltar o lançamento para em aberto",
      texto: "A baixa é estornada: o valor volta a faltar.",
      botao: "Desfazer e voltar para em aberto",
    },
    EXCLUIR: {
      titulo: transf ? "Desfazer e excluir a transferência" : "Desfazer e excluir o lançamento",
      texto: transf ? "Ela sai do saldo das duas contas." : "A baixa é estornada e o lançamento é excluído.",
      botao: transf ? "Desfazer e excluir a transferência" : "Desfazer e excluir",
    },
  };
}

/** Voltar a receita para em aberto ou excluí-la é de Contas a receber (a despesa fica no Fluxo de caixa, como o estorno dela) */
export const podeReceberDe = (u: { permissoes?: Parameters<typeof pode>[0]; role?: string }) => pode(u.permissoes, "financeiro", "contasReceber", u.role);
