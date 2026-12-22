"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";
import { confirmar, toast } from "@/components/ui/avisos";
import { cn } from "@/lib/utils";

/**
 * Excluir cliente (Frente F, item 5): o ícone só aparece no cadastro sem nenhum histórico (a lista calcula, a rota
 * confere de novo). Pergunta antes; recusado (apareceu histórico no meio), o motivo aparece e a lista fica.
 */
export function ExcluirCliente({ id, nome, className }: { id: string; nome: string; className?: string }) {
  const router = useRouter();
  const [ocupado, setOcupado] = useState(false);
  async function excluir() {
    const ok = await confirmar({
      titulo: `Excluir ${nome}?`,
      mensagem: "Sem histórico: sai de vez, com os contatos e os locais. Não dá para desfazer.",
      confirmarTexto: "Excluir", perigo: true,
    });
    if (!ok) return;
    setOcupado(true);
    const r = await fetch(`/api/clientes/${id}/excluir`, { method: "DELETE" }).catch(() => null);
    setOcupado(false);
    const j = await r?.json().catch(() => null);
    if (!r?.ok) { toast(j?.erro ?? "Não foi possível excluir.", "erro"); return; }
    toast(`${nome} excluído.`);
    router.refresh();
  }
  return (
    <button type="button" onClick={excluir} disabled={ocupado} aria-label={`Excluir ${nome}`} title="Excluir (sem histórico)"
      className={cn(className, "hover:!text-atrasado-texto hover:!bg-atrasado-claro")} data-excluir-cliente={id}>
      <Trash2 className="w-4 h-4" aria-hidden />
    </button>
  );
}
