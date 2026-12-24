"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { TEXTO_MAX_COMENTARIO } from "@/lib/os/ficha/comentarios-externos";

/** O texto do comentário no portal; `podeCorrigir` (o próprio, até 15 minutos): o "Corrigir" abre o texto no lugar dele */
export function TextoComentario({ osId, id, texto, podeCorrigir }: { osId: string; id: string; texto: string; podeCorrigir: boolean }) {
  const router = useRouter();
  const [rascunho, setRascunho] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  async function salvar() {
    setSalvando(true);
    setErro(null);
    try {
      const r = await fetch(`/api/portal/chamados/${encodeURIComponent(osId)}/comentarios/${encodeURIComponent(id)}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ texto: rascunho }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setErro(j.erro ?? "Não foi possível salvar. Tente de novo."); return; }
      setRascunho(null);
      router.refresh();
    } catch {
      setErro("Sem conexão: a correção não foi salva. Tente de novo.");
    } finally {
      setSalvando(false);
    }
  }

  if (rascunho !== null) return (
    <div className="mt-2 space-y-2" data-corrigindo-comentario>
      <Textarea value={rascunho} onChange={(e) => setRascunho(e.target.value)} rows={3} maxLength={TEXTO_MAX_COMENTARIO} aria-label="Corrigir o comentário" data-texto-corrigido />
      {erro && <p role="alert" className="text-sm text-atrasado-texto" data-erro-corrigir>{erro}</p>}
      <div className="flex justify-end gap-2">
        <Button type="button" size="sm" variant="secondary" onClick={() => { setRascunho(null); setErro(null); }}>Cancelar</Button>
        <Button type="button" size="sm" onClick={salvar} loading={salvando} data-salvar-correcao>Salvar</Button>
      </div>
    </div>
  );
  return (
    <>
      {texto && <p className="mt-1 text-sm text-ink whitespace-pre-wrap break-words">{texto}</p>}
      {podeCorrigir && <button type="button" onClick={() => setRascunho(texto)} className="mt-1 text-xs font-medium text-acento hover:underline touch-target" data-corrigir-comentario>Corrigir</button>}
    </>
  );
}
