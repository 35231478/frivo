"use client";

import { useState } from "react";
import { Brain, Loader2 } from "lucide-react";
import type { PerguntaMemoria } from "@/lib/ia/memoria";

/** Memória da empresa no cartão da Frivo IA: o que ele usou do que já foi aprendido, e a pergunta da terceira correção igual */
export function AprendidosDoCartao({ textos }: { textos: string[] }) {
  return (
    <p className="mt-1.5 flex items-start gap-1.5 text-ink-muted" data-aprendidos>
      <Brain className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /><span className="min-w-0 break-words">Memória da empresa: {textos.join("; ")}</span>
    </p>
  );
}

const SEM_RESPOSTA = "Sem resposta. Tente de novo.";

export function PerguntaDaMemoria({ pergunta, aoResponder }: { pergunta: PerguntaMemoria; aoResponder: (resposta: string) => void }) {
  const [gravando, setGravando] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  async function responder(valor: string | null, rotulo: string) {
    if (gravando) return;
    setGravando(rotulo); setErro(null);
    try {
      const res = await fetch("/api/ia/memoria", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ tipo: pergunta.tipo, gatilho: pergunta.gatilho, valor }) });
      const j = await res.json().catch(() => ({}));
      if (res.ok) aoResponder(valor ? "Regra gravada na Memória da empresa." : "Regra recusada. A pergunta não se repete.");
      else if (res.status === 403 || res.status === 409) aoResponder(typeof j?.erro === "string" ? j.erro : SEM_RESPOSTA);
      else setErro(typeof j?.erro === "string" ? j.erro : SEM_RESPOSTA);
    } catch { setErro(SEM_RESPOSTA); }
    setGravando(null);
  }

  if (pergunta.resposta) return <p className="mt-3 flex items-start gap-1.5 border-t border-surface-border pt-3 text-ink-muted" data-memoria-respondida><Brain className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />{pergunta.resposta}</p>;
  const botao = "inline-flex min-h-10 items-center gap-1.5 rounded-card border border-surface-border bg-white px-3 py-2 text-ink hover:bg-surface-alt disabled:opacity-50";
  return (
    <div className="mt-3 border-t border-surface-border pt-3" data-pergunta-memoria={pergunta.tipo}>
      <p className="flex items-start gap-1.5 text-ink"><Brain className="mt-0.5 h-4 w-4 shrink-0 text-acento" aria-hidden /><span className="min-w-0 break-words">{pergunta.texto}</span></p>
      {erro && <p className="mt-2 text-atrasado-texto" role="alert" data-erro-memoria>{erro}</p>}
      <div className="mt-2 flex flex-wrap gap-2">
        {[...pergunta.opcoes, { valor: null, rotulo: "Não" }].map((o) => (
          <button key={o.rotulo} type="button" disabled={!!gravando} onClick={() => void responder(o.valor, o.rotulo)} data-resposta-memoria={o.valor ?? "nao"} className={botao}>
            {gravando === o.rotulo && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}{o.rotulo}
          </button>
        ))}
      </div>
    </div>
  );
}
