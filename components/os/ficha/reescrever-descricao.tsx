"use client";

/**
 * "REESCREVER TEXTO" da Descrição (OS igual ao Field, parte 7), embaixo da Descrição em Dados da OS. A IA devolve a
 * descrição reescrita (os mesmos fatos, sem acrescentar nada); a pessoa lê e decide: "Usar este texto" grava (fica no
 * Histórico, com o antes e o depois) e "Descartar" deixa como estava.
 * Só o texto, sem o brilho da IA (decisão do Edione, 18/12, a mesma do Resumo da OS).
 */
import { useState } from "react";
import { Button } from "@/components/ui/button";

export function ReescreverDescricao({ osId, descricao, onAtualizado }: { osId: string; descricao: string; onAtualizado?: (parcial: { descricao: string }) => void }) {
  const [sugestao, setSugestao] = useState<string | null>(null);
  const [pedindo, setPedindo] = useState(false);
  const [gravando, setGravando] = useState(false);
  const [erro, setErro] = useState("");

  async function pedir() {
    setPedindo(true); setErro("");
    try {
      const r = await fetch(`/api/ordens/${osId}/descricao-ia`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ texto: descricao }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d.texto) { setErro(d.erro ?? "Não foi possível reescrever o texto. Tente de novo."); return; }
      setSugestao(d.texto);
    } catch { setErro("Sem conexão. Tente de novo."); } finally { setPedindo(false); }
  }

  async function usar() {
    if (!sugestao) return;
    setGravando(true); setErro("");
    try {
      const r = await fetch(`/api/ordens/${osId}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ descricao: sugestao }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setErro(d.erro ?? "Não foi possível salvar a descrição. Tente de novo."); return; }
      onAtualizado?.({ descricao: sugestao });
      setSugestao(null);
    } catch { setErro("Sem conexão. Tente de novo."); } finally { setGravando(false); }
  }

  return (
    <div data-reescrever-descricao>
      {!sugestao && (
        <button type="button" onClick={() => void pedir()} disabled={pedindo || !descricao.trim()} data-reescrever-texto aria-busy={pedindo}
          className="text-xs font-semibold text-acento hover:underline disabled:opacity-50 disabled:no-underline">
          {pedindo ? "Reescrevendo…" : "Reescrever texto"}
        </button>
      )}
      {sugestao && (
        <div className="mt-2 rounded-lg border border-acento/30 bg-acento-claro p-3" data-sugestao-descricao>
          <p className="text-xs font-semibold text-acento mb-1">Sugestão da IA</p>
          <p className="text-sm text-ink whitespace-pre-wrap break-words">{sugestao}</p>
          <div className="mt-2 flex justify-end gap-2">
            <Button type="button" variant="secondary" size="sm" onClick={() => setSugestao(null)} data-descartar-sugestao>Descartar</Button>
            <Button type="button" size="sm" loading={gravando} onClick={() => void usar()} data-usar-sugestao>Usar este texto</Button>
          </div>
        </div>
      )}
      {erro && <p className="mt-1 text-xs text-atrasado-texto" role="alert" data-erro-reescrever>{erro}</p>}
    </div>
  );
}
