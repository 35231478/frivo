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
/** `rotulo`: com o texto "Excluir" ao lado (o cartão do celular); sem ele, só o ícone (a linha da tabela) */
export function ExcluirCliente({ id, nome, className, rotulo = false }: { id: string; nome: string; className?: string; rotulo?: boolean }) {
  const { excluir, ocupado } = useExcluirCliente(id, nome);
  return (
    <button type="button" onClick={excluir} disabled={ocupado} aria-label={`Excluir ${nome}`} title="Excluir (sem histórico)"
      className={cn(className, "hover:!text-atrasado-texto hover:!bg-atrasado-claro")} data-excluir-cliente={id}>
      <Trash2 className={rotulo ? "w-3.5 h-3.5" : "w-4 h-4"} aria-hidden />{rotulo && <span>Excluir</span>}
    </button>
  );
}

/**
 * Pergunta e exclui (o item "Excluir" do Mais ações da ficha e da linha da lista). `aoExcluir`: para onde ir depois.
 * `linha`: a lista não calcula o histórico; o servidor confere ao apagar e, com histórico, a janela diz qual é e oferece
 * Inativar (`aoInativar`, para quem pode). `conferirAntes`: a ficha não conseguiu saber se há histórico; o clique confere
 * antes de perguntar.
 */
export function useExcluirCliente(id: string, nome: string, aoExcluir?: () => void,
  { linha, conferirAntes = false }: { linha?: { url: string; aoInativar?: () => void }; conferirAntes?: boolean } = {}) {
  const router = useRouter();
  const [ocupado, setOcupado] = useState(false);
  /** Lê o histórico agora; com histórico ou sem resposta, avisa e não segue */
  async function semHistorico(): Promise<boolean> {
    setOcupado(true);
    const r = await fetch(`/api/clientes/${id}/excluir`, { cache: "no-store" }).catch(() => null);
    const j = await r?.json().catch(() => null);
    setOcupado(false);
    if (r?.ok && j?.excluivel === true) return true;
    toast(j?.historico?.length ? `Este cliente tem histórico (${j.historico.join(", ")}): use Inativar.` : j?.erro ?? "Não foi possível conferir o histórico. Tente de novo.", "erro");
    return false;
  }
  async function excluir() {
    if (conferirAntes && !(await semHistorico())) return;
    const ok = await confirmar({
      titulo: `Excluir ${nome}?`,
      mensagem: linha
        ? "Só o cadastro sem histórico sai de vez, com os contatos e os locais. Esta ação não pode ser desfeita."
        : "Sem histórico: sai de vez, com os contatos e os locais. Esta ação não pode ser desfeita.",
      confirmarTexto: "Excluir", perigo: true,
    });
    if (!ok) return;
    setOcupado(true);
    const r = await fetch(linha?.url ?? `/api/clientes/${id}/excluir`, { method: "DELETE" }).catch(() => null);
    setOcupado(false);
    const j = await r?.json().catch(() => null);
    if (r?.status === 409 && linha?.aoInativar && j?.historico?.length) {
      const inativar = await confirmar({ titulo: `${nome} tem histórico`, mensagem: `Não pode ser excluído: há ${j.historico.join(", ")}. O caminho é inativar.`, confirmarTexto: "Inativar" });
      if (inativar) linha.aoInativar();
      return;
    }
    if (!r?.ok) { toast(j?.erro ?? "Não foi possível excluir. Tente de novo.", "erro"); return; }
    toast(`${nome} excluído.`);
    if (aoExcluir) aoExcluir(); else router.refresh();
  }
  return { excluir, ocupado };
}
