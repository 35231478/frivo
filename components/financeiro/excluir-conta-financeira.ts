"use client";

import { confirmar, toast } from "@/components/ui/avisos";

/**
 * Excluir a conta financeira, da lista ou da página da conta: pergunta, apaga e, quando a conta tem movimento (409),
 * oferece Inativar, que é a saída de hoje. Devolve o que aconteceu, para a tela atualizar ou voltar à lista.
 */
export async function excluirContaFinanceira(c: { id: string; nome: string }): Promise<"excluida" | "inativada" | null> {
  const mensagem = `A conta “${c.nome}” sai de vez da lista. Não dá para desfazer.`;
  if (!(await confirmar({ titulo: "Excluir conta financeira?", mensagem, perigo: true, confirmarTexto: "Excluir", cancelarTexto: "Voltar" }))) return null;
  const res = await fetch(`/api/contas-bancarias/${encodeURIComponent(c.id)}`, { method: "DELETE" }).catch(() => null);
  if (res?.ok) { toast("Conta excluída."); return "excluida"; }
  const erro = (await res?.json().catch(() => null))?.erro ?? "Não foi possível excluir a conta.";
  if (res?.status === 409 && /Inative/.test(erro)) {
    if (!(await confirmar({ titulo: "Não dá para excluir", mensagem: erro, confirmarTexto: "Inativar", cancelarTexto: "Voltar" }))) return null;
    return (await mudarAtivoConta(c, false)) ? "inativada" : null;
  }
  toast(erro, "erro");
  return null;
}

/** Inativar ou reativar (o cadastro padronizado, PATCH parcial) */
export async function mudarAtivoConta(c: { id: string }, ativo: boolean): Promise<boolean> {
  const res = await fetch(`/api/cadastros/contas-bancarias/${encodeURIComponent(c.id)}`, {
    method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ativo }),
  }).catch(() => null);
  if (!res?.ok) { toast((await res?.json().catch(() => null))?.erro ?? "Não foi possível mudar a conta.", "erro"); return false; }
  toast(ativo ? "Conta reativada." : "Conta inativada.");
  return true;
}
