"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Paperclip, Send, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { ANEXOS_MAX_COMENTARIO, TEXTO_MAX_COMENTARIO, erroDoComentario, textoTamanho } from "@/lib/os/ficha/comentarios-externos";

/**
 * OS igual ao Field, parte 16: o cliente RESPONDE PELO PORTAL, embaixo dos comentários da equipe. Texto e até 10
 * anexos de até 2 MB (as regras do comentário da equipe). Responder grava na comunicação externa da OS e a página
 * recarrega a lista. O botão diz o que falta enquanto não dá para enviar.
 */
export function ResponderChamado({ osId }: { osId: string }) {
  const router = useRouter();
  const [texto, setTexto] = useState("");
  const [arquivos, setArquivos] = useState<File[]>([]);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [enviado, setEnviado] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const problema = erroDoComentario(texto, arquivos.map((f) => ({ tamanho: f.size })));

  async function enviar() {
    if (problema) { setErro(problema); return; }
    setEnviando(true);
    setErro(null);
    const fd = new FormData();
    fd.set("texto", texto.trim());
    for (const f of arquivos) fd.append("anexos", f);
    try {
      const r = await fetch(`/api/portal/chamados/${encodeURIComponent(osId)}/comentarios`, { method: "POST", body: fd });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setErro(j.erro ?? "Não foi possível enviar a resposta. Tente de novo."); return; }
      setTexto("");
      setArquivos([]);
      setEnviado(true);
      router.refresh();
    } catch {
      setErro("Sem conexão. A resposta não foi enviada; tente de novo.");
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="mt-4 border-t border-surface-border pt-4 space-y-2" data-responder-chamado>
      <label htmlFor="resposta-chamado" className="text-sm font-semibold text-ink">Responder</label>
      <Textarea
        id="resposta-chamado"
        value={texto}
        onChange={(e) => { setTexto(e.target.value); setEnviado(false); setErro(null); }}
        rows={3}
        maxLength={TEXTO_MAX_COMENTARIO}
        placeholder="Escreva a sua resposta para a equipe"
        data-resposta-texto
      />
      {arquivos.length > 0 && (
        <ul className="flex flex-wrap gap-2" data-resposta-anexos>
          {arquivos.map((f, i) => (
            <li key={`${f.name}-${i}`} className="inline-flex items-center gap-1 rounded-md border border-surface-border bg-surface-page px-2 py-1 text-xs">
              {f.name} <span className="text-ink-muted">({textoTamanho(f.size)})</span>
              <button type="button" onClick={() => setArquivos((a) => a.filter((_, j) => j !== i))} aria-label={`Tirar ${f.name}`} className="text-ink-muted hover:text-ink">
                <X className="w-3.5 h-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {erro && <p className="text-sm text-atrasado" role="alert" data-resposta-erro>{erro}</p>}
      {enviado && <p className="text-sm text-ok-texto" role="status" data-resposta-enviada>Resposta enviada. A equipe foi avisada.</p>}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <input
          ref={input}
          type="file"
          multiple
          className="sr-only"
          onChange={(e) => { const novos = Array.from(e.target.files ?? []); setArquivos((a) => [...a, ...novos].slice(0, ANEXOS_MAX_COMENTARIO)); e.target.value = ""; }}
          data-resposta-arquivo
        />
        <Button type="button" variant="outline" size="sm" onClick={() => input.current?.click()} disabled={arquivos.length >= ANEXOS_MAX_COMENTARIO} title={arquivos.length >= ANEXOS_MAX_COMENTARIO ? `Até ${ANEXOS_MAX_COMENTARIO} anexos por resposta` : undefined}>
          <Paperclip className="w-4 h-4" /> Adicionar anexo
        </Button>
        <Button type="button" size="sm" onClick={enviar} loading={enviando} disabled={!!problema} title={problema ?? undefined} data-resposta-enviar>
          <Send className="w-4 h-4" /> Enviar resposta
        </Button>
      </div>
      <p className="text-xs text-ink-muted">Até {ANEXOS_MAX_COMENTARIO} anexos de até 2 MB cada.</p>
    </div>
  );
}
