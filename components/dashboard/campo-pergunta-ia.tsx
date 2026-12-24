"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Paperclip, Send } from "lucide-react";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { guardarEntradaIA } from "@/lib/ia/entrada-inicio";

/** O campo do Frivo IA no Início (como no Field): a pergunta ou o documento seguem para a conversa */
export function CampoPerguntaIA({ podeAnexar, perguntas = [] }: { podeAnexar: boolean; perguntas?: readonly string[] }) {
  const router = useRouter();
  const [texto, setTexto] = useState("");
  const arquivo = useRef<HTMLInputElement>(null);
  const { somenteLeitura } = usePermissoes();
  // Somente leitura (o contador): o servidor recusa a pergunta e o documento
  if (somenteLeitura) return null;
  const abrir = (e: Parameters<typeof guardarEntradaIA>[0]) => { guardarEntradaIA(e); router.push("/frivo-ia"); };
  return (
    <div className="space-y-2">
    <form data-campo-ia onSubmit={(e) => { e.preventDefault(); if (texto.trim()) abrir({ pergunta: texto.trim() }); }}
      className="flex items-center gap-1 bg-white rounded-card border border-surface-border pl-4 pr-2 py-1.5 focus-within:border-primary-500">
      <input value={texto} onChange={(e) => setTexto(e.target.value)} maxLength={2000} aria-label="Pergunta para o Frivo IA" placeholder="Pergunte sobre o dia…"
        className="flex-1 min-w-0 h-10 bg-transparent text-base sm:text-sm text-ink placeholder:text-ink-subtle focus:outline-none" />
      {podeAnexar && (
        <>
          <input ref={arquivo} type="file" accept=".xml,text/xml,application/xml,image/*,application/pdf" className="sr-only" tabIndex={-1} aria-label="Arquivo do documento" data-arquivo-inicio
            onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) abrir({ arquivo: f }); }} />
          <button type="button" onClick={() => arquivo.current?.click()} aria-label="Anexar nota, boleto ou recibo" title="Anexar nota, boleto ou recibo" data-anexar-inicio
            className="touch-target inline-flex items-center justify-center p-2 rounded-md text-ink-muted hover:text-ink hover:bg-surface-alt"><Paperclip className="w-4 h-4" aria-hidden /></button>
        </>
      )}
      <button type="submit" disabled={!texto.trim()} aria-label="Perguntar" title="Perguntar"
        className="touch-target inline-flex items-center justify-center p-2 rounded-md text-acento hover:bg-surface-alt disabled:text-ink-subtle disabled:hover:bg-transparent"><Send className="w-4 h-4" aria-hidden /></button>
    </form>
    {perguntas.length > 0 && (
      <div className="flex flex-wrap gap-2" data-perguntas-inicio>
        {perguntas.map((p) => (
          <button key={p} type="button" onClick={() => abrir({ pergunta: p })}
            className="min-h-[44px] sm:min-h-0 rounded-full border border-surface-border bg-white px-3 py-1.5 text-xs font-medium text-ink-muted hover:text-ink hover:border-primary-300">{p}</button>
        ))}
      </div>
    )}
    </div>
  );
}
