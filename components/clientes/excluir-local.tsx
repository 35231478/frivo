"use client";

import { Trash2 } from "lucide-react";
import { confirmar, toast } from "@/components/ui/avisos";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { cn } from "@/lib/utils";
import type { PreviaExcluirLocal } from "@/lib/clientes/excluir-local";

interface PedidoExcluirLocal { local: { id: string; nome: string }; aoExcluir: () => void; aoInativar?: () => void }

/**
 * Excluir o local: sem uso, confirma e apaga de vez; em uso, diz onde e oferece Inativar (o mesmo caminho dos cadastros).
 * Sem a permissão, null. O botão é o de baixo; na ficha do local, é um item do menu de opções.
 */
export function useExcluirLocal({ local, aoExcluir, aoInativar }: PedidoExcluirLocal): (() => Promise<void>) | null {
  const { pode } = usePermissoes();
  if (!pode("clientes", "excluir")) return null;
  const base = `/api/unidades/${encodeURIComponent(local.id)}`;

  async function excluir() {
    const p = await fetch(`${base}/excluir`, { cache: "no-store" }).then((r) => (r.ok ? (r.json() as Promise<PreviaExcluirLocal>) : null)).catch(() => null);
    if (!p) { toast("Não foi possível conferir o uso do local. Tente de novo.", "erro"); return; }
    if (p.podeExcluir) {
      if (!(await confirmar({ titulo: "Excluir o local?", mensagem: `“${local.nome}” não está em uso e sai de vez da lista. Não é possível desfazer.`, confirmarTexto: "Excluir", cancelarTexto: "Voltar", perigo: true }))) return;
      const r = await fetch(`${base}/excluir`, { method: "POST" }).catch(() => null);
      if (!r?.ok) { toast(((await r?.json().catch(() => null)) as { erro?: string } | null)?.erro ?? "Não foi possível excluir o local. Tente de novo.", "erro"); return; }
      toast("Local excluído.");
      aoExcluir();
      return;
    }
    // O equipamento ativo no local também impede inativar: o motivo já diz, sem oferecer o que seria recusado
    const imp = p.podeInativar && aoInativar ? await fetch(`${base}/impacto`, { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null) as { bloqueio?: string | null } | null : null;
    if (!p.podeInativar || !aoInativar || imp?.bloqueio) { toast(`Não é possível excluir. ${p.motivo ?? ""} ${imp?.bloqueio ?? ""}`.trim(), "erro"); return; }
    if (!(await confirmar({ titulo: "Não é possível excluir", mensagem: `${p.motivo ?? "O local está em uso."} Para tirar o local das novas escolhas, inative.`, confirmarTexto: "Inativar", cancelarTexto: "Voltar" }))) return;
    const r = await fetch(base, { method: "DELETE" }).catch(() => null);
    if (!r?.ok) { toast(((await r?.json().catch(() => null)) as { erro?: string } | null)?.erro ?? "Não foi possível inativar o local. Tente de novo.", "erro"); return; }
    toast("Local inativado.");
    aoInativar();
  }

  return excluir;
}

export function ExcluirLocal({ className, ...pedido }: PedidoExcluirLocal & { className?: string }) {
  const { local } = pedido;
  const excluir = useExcluirLocal(pedido);
  if (!excluir) return null;
  return (
    <button type="button" onClick={() => void excluir()} data-excluir-local={local.id} aria-label={`Excluir ${local.nome}`}
      className={cn("inline-flex items-center gap-1.5 px-3 min-h-[44px] rounded-lg text-sm font-medium text-ink-muted hover:text-atrasado hover:bg-atrasado-claro", className)}>
      <Trash2 className="w-4 h-4" aria-hidden /> Excluir
    </button>
  );
}
