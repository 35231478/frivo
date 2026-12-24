"use client";

import { useEffect, useState } from "react";
import { Ban, Loader2, Trash2 } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/avisos";

/**
 * Excluir atividade: a janela confere antes o que ela já tem (GET …/impacto). Sem registro, confirma e exclui. Com
 * foto, resposta, material ou outro registro, diz o que é e oferece Cancelar a atividade, que não apaga nada.
 */
export function ExcluirAtividade({ osId, atividade, podeCancelar, onFechar, onExcluida, onCancelada }: {
  osId: string; atividade: { id: string; titulo: string }; podeCancelar: boolean; onFechar: () => void;
  onExcluida: () => void; onCancelada: (atualizada: Record<string, unknown>) => void;
}) {
  const url = `/api/ordens/${osId}/atividades/${atividade.id}`;
  /** null = conferindo */
  const [registro, setRegistro] = useState<string[] | null>(null);
  const [status, setStatus] = useState("");
  const [erro, setErro] = useState("");
  const [processando, setProcessando] = useState(false);

  useEffect(() => {
    let vivo = true;
    fetch(`${url}/impacto`, { cache: "no-store" })
      .then(async (r) => ({ ok: r.ok, d: await r.json().catch(() => ({})) }))
      .then(({ ok, d }) => {
        if (!vivo) return;
        // Sem a conferência, o Excluir continua: o servidor confere de novo e recusa com o motivo
        setRegistro(ok && Array.isArray(d.registro) ? d.registro : []);
        setStatus(d.status ?? "");
      })
      .catch(() => { if (vivo) setRegistro([]); });
    return () => { vivo = false; };
  }, [url]);

  async function gravar(metodo: "DELETE" | "PUT") {
    setProcessando(true); setErro("");
    try {
      const r = await fetch(url, metodo === "DELETE" ? { method: "DELETE" }
        : { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status: "CANCELADA" }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setErro(d.erro ?? "Não foi possível concluir a ação. Tente de novo."); return; }
      toast(metodo === "DELETE" ? "Atividade excluída." : "Atividade cancelada.");
      if (metodo === "DELETE") onExcluida(); else onCancelada(d);
    } catch { setErro("Sem conexão. Tente de novo."); } finally { setProcessando(false); }
  }

  const travada = !!registro?.length;
  const cancelavel = podeCancelar && !["CONCLUIDA", "CANCELADA"].includes(status);
  return (
    <Modal aberto onFechar={onFechar} titulo={travada ? "Esta atividade não pode ser excluída" : "Excluir atividade?"} tamanho="sm">
      <div className="space-y-4" data-excluir-atividade={registro === null ? "conferindo" : travada ? "travada" : "livre"}>
        {registro === null ? (
          <p className="flex items-center gap-2 text-sm text-ink-muted"><Loader2 className="w-4 h-4 animate-spin" aria-hidden /> Conferindo o que a atividade tem…</p>
        ) : travada ? (
          <div className="space-y-3 text-sm text-ink">
            <p><strong className="break-words">{atividade.titulo}</strong> já tem registro:</p>
            <ul className="list-disc pl-5 space-y-1" data-registro-atividade>{registro.map((t) => <li key={t}>{t}</li>)}</ul>
            <p className="text-ink-muted">
              {cancelavel ? "Cancelar tira a atividade do atendimento e não apaga nada."
                : status === "CONCLUIDA" ? "Para tirar da lista, use Arquivar atividades em Mais opções." : "A atividade já está cancelada."}
            </p>
          </div>
        ) : (
          <p className="text-sm text-ink">A atividade <strong className="break-words">{atividade.titulo}</strong> sai da OS. A exclusão fica no histórico.</p>
        )}
        {erro && <p role="alert" className="text-sm text-atrasado-texto bg-atrasado-claro rounded-lg px-3 py-2">{erro}</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onFechar}>Voltar</Button>
          {registro !== null && !travada && (
            <button type="button" onClick={() => void gravar("DELETE")} disabled={processando} data-confirmar-excluir-atividade
              className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-semibold rounded-lg bg-atrasado hover:brightness-95 text-white disabled:opacity-60">
              {processando ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />} Excluir
            </button>
          )}
          {travada && cancelavel && (
            <button type="button" onClick={() => void gravar("PUT")} disabled={processando} data-cancelar-em-vez
              className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-semibold rounded-lg bg-atrasado hover:brightness-95 text-white disabled:opacity-60">
              {processando ? <Loader2 className="w-4 h-4 animate-spin" /> : <Ban className="w-4 h-4" />} Cancelar atividade
            </button>
          )}
        </div>
      </div>
    </Modal>
  );
}
