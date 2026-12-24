"use client";

import { confirmar, toast } from "@/components/ui/avisos";
import { msgInativarSemSaldo, msgSaldoAoInativar, pedirTransferenciaDoSaldo, temSaldo } from "@/lib/financeiro/inativar-conta";
import { formatarMoeda } from "@/lib/utils";
import { nomeSemMarca, type SituacaoExclusao } from "@/lib/financeiro/encerrar-conta";
import { EVENTO_ENCERRAR_CONTA, type PedidoEncerrar } from "@/components/financeiro/encerrar-conta";

/** A conta como a lista e a página a têm: o saldo de hoje e o tipo pedem a confirmação do D-15 */
type ContaFinanceiraAcao = { id: string; nome: string; saldo?: number; tipo?: string | null };

/**
 * Excluir a conta financeira, da lista ou da página da conta. A que nunca foi usada sai de vez; a que já tem
 * lançamentos abre a janela que pede a conta para onde vão o saldo e os em aberto (encerrar-conta.tsx). Devolve o que
 * aconteceu, para a tela atualizar ou voltar à lista.
 */
export async function excluirContaFinanceira(c: ContaFinanceiraAcao): Promise<"excluida" | "encerrada" | null> {
  const base = `/api/contas-bancarias/${encodeURIComponent(c.id)}`;
  const r = await fetch(`${base}/encerrar`, { cache: "no-store" }).catch(() => null);
  const situacao = (await r?.json().catch(() => null)) as (SituacaoExclusao & { erro?: string }) | null;
  if (!r?.ok || !situacao) { toast(situacao?.erro ?? "Não foi possível conferir a conta agora. Tente de novo.", "erro"); return null; }
  if (situacao.bloqueio) {
    const cartao = situacao.tipo === "CARTAO_CREDITO";
    const ir = await confirmar({ titulo: "Exclusão não permitida", mensagem: situacao.bloqueio, confirmarTexto: cartao ? "Ver faturas" : "Entendi", cancelarTexto: "Voltar" });
    if (ir && cartao) window.location.assign(`/financeiro/contas-financeiras/${encodeURIComponent(c.id)}?aba=faturas`);
    return null;
  }
  if (!situacao.semUso) {
    const ok = await new Promise<boolean>((resolver) => {
      window.dispatchEvent(new CustomEvent<PedidoEncerrar>(EVENTO_ENCERRAR_CONTA, { detail: { conta: { id: c.id, nome: c.nome }, situacao, resolver } }));
    });
    return ok ? "encerrada" : null;
  }
  // Só com o saldo inicial, sem lançamento: ele some dos totais junto com a conta
  const comSaldo = temSaldo(situacao.saldo) ? ` O saldo de ${formatarMoeda(situacao.saldo)} deixa de contar nos totais.` : "";
  const mensagem = `A conta “${c.nome}” sai da lista.${comSaldo} Esta ação não pode ser desfeita.`;
  if (!(await confirmar({ titulo: "Excluir conta financeira?", mensagem, perigo: true, confirmarTexto: "Excluir", cancelarTexto: "Voltar" }))) return null;
  const res = await fetch(base, { method: "DELETE" }).catch(() => null);
  if (res?.ok) { toast("Conta excluída."); return "excluida"; }
  toast((await res?.json().catch(() => null))?.erro ?? "Não foi possível excluir a conta. Tente de novo.", "erro");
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
    method: "PATCH", headers: { "Content-Type": "application/json" },
    // Reativar a encerrada tira o "(Encerrada)" do nome
    body: JSON.stringify({ ativo, ...(ativo && c.nome && nomeSemMarca(c.nome) !== c.nome && { nome: nomeSemMarca(c.nome) }) }),
  }).catch(() => null);
  if (!res?.ok) { toast((await res?.json().catch(() => null))?.erro ?? "Não foi possível mudar a conta. Tente de novo.", "erro"); return false; }
  toast(ativo ? "Conta reativada." : "Conta inativada.");
  return true;
}
