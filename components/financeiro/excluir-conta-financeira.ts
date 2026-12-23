"use client";

import { confirmar, toast } from "@/components/ui/avisos";
import { msgInativarSemSaldo, msgSaldoAoInativar, pedirTransferenciaDoSaldo, temSaldo } from "@/lib/financeiro/inativar-conta";

/** A conta como a lista e a página a têm: o saldo de hoje e o tipo pedem a confirmação do D-15 */
type ContaFinanceiraAcao = { id: string; nome: string; saldo?: number; tipo?: string | null };

/**
 * Excluir a conta financeira, da lista ou da página da conta: pergunta, apaga e, quando a conta tem movimento (409),
 * oferece Inativar, que é a saída de hoje. Devolve o que aconteceu, para a tela atualizar ou voltar à lista.
 */
export async function excluirContaFinanceira(c: ContaFinanceiraAcao): Promise<"excluida" | "inativada" | null> {
  const mensagem = `A conta “${c.nome}” sai da lista. Esta ação não pode ser desfeita.`;
  if (!(await confirmar({ titulo: "Excluir conta financeira?", mensagem, perigo: true, confirmarTexto: "Excluir", cancelarTexto: "Voltar" }))) return null;
  const res = await fetch(`/api/contas-bancarias/${encodeURIComponent(c.id)}`, { method: "DELETE" }).catch(() => null);
  if (res?.ok) { toast("Conta excluída."); return "excluida"; }
  const erro = (await res?.json().catch(() => null))?.erro ?? "Não foi possível excluir a conta. Tente de novo.";
  if (res?.status === 409 && /Inative/.test(erro)) {
    if (!(await confirmar({ titulo: "Exclusão não permitida", mensagem: erro, confirmarTexto: "Inativar", cancelarTexto: "Voltar" }))) return null;
    return (await mudarAtivoConta(c, false, { confirmado: true })) ? "inativada" : null;
  }
  toast(erro, "erro");
  return null;
}

/**
 * Inativar ou reativar (o cadastro padronizado, PATCH parcial). D-15: inativar mostra o saldo na confirmação; com
 * saldo, não inativa e oferece a transferência (no cartão, a fatura). O servidor confere igual.
 */
export async function mudarAtivoConta(c: { id: string; nome?: string; saldo?: number; tipo?: string | null }, ativo: boolean, opcoes: { confirmado?: boolean } = {}): Promise<boolean> {
  if (!ativo && typeof c.saldo === "number") {
    const nome = c.nome ?? "A conta";
    if (temSaldo(c.saldo)) {
      const cartao = c.tipo === "CARTAO_CREDITO";
      const ir = await confirmar({ titulo: "Transfira o saldo antes", mensagem: msgSaldoAoInativar(c.saldo, c.tipo), confirmarTexto: cartao ? "Ver faturas" : "Transferir saldo", cancelarTexto: "Voltar" });
      if (ir && cartao) window.location.assign(`/financeiro/contas-financeiras/${encodeURIComponent(c.id)}?aba=faturas`);
      else if (ir) pedirTransferenciaDoSaldo({ contaId: c.id, nome, saldo: c.saldo });
      return false;
    }
    if (!opcoes.confirmado && !(await confirmar({ titulo: "Inativar conta financeira?", mensagem: msgInativarSemSaldo(nome), confirmarTexto: "Inativar", cancelarTexto: "Voltar" }))) return false;
  }
  const res = await fetch(`/api/cadastros/contas-bancarias/${encodeURIComponent(c.id)}`, {
    method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ativo }),
  }).catch(() => null);
  if (!res?.ok) { toast((await res?.json().catch(() => null))?.erro ?? "Não foi possível mudar a conta. Tente de novo.", "erro"); return false; }
  toast(ativo ? "Conta reativada." : "Conta inativada.");
  return true;
}
