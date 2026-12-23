"use client";

import { useEffect, useState } from "react";

/**
 * D-19, D-22 e D-23 (22/12): a pergunta das OS futuras não iniciadas, com a caixa já marcada e a quantidade. Aparece só
 * quando há alguma (n > 0). A contagem vem do servidor pela `url` (null = nada a perguntar agora).
 */
export function useContagemFuturas(url: string | null, campo = "n"): number | null {
  const [n, setN] = useState<number | null>(null);
  useEffect(() => {
    setN(null);
    if (!url) return;
    let vivo = true;
    void fetch(url, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (vivo) setN(typeof d?.[campo] === "number" ? d[campo] : Array.isArray(d?.[campo]) ? d[campo].length : null); })
      .catch(() => {});
    return () => { vivo = false; };
  }, [url, campo]);
  return n;
}

export function CaixaOsFuturas({ n, marcado, onChange, texto, detalhe, id }: {
  n: number | null; marcado: boolean; onChange: (v: boolean) => void; texto: (n: number) => string; detalhe?: string; id: string;
}) {
  if (!n) return null;
  return (
    <label className="flex items-start gap-2 text-sm text-ink bg-surface-alt rounded-lg px-3 py-2" data-caixa-futuras={id}>
      <input type="checkbox" checked={marcado} onChange={(e) => onChange(e.target.checked)} className="mt-0.5 w-4 h-4 rounded border-surface-border text-primary-600" />
      <span>
        {texto(n)}
        {detalhe && <span className="block text-xs text-ink-muted">{detalhe}</span>}
      </span>
    </label>
  );
}

export const textoLevarExecutor = (n: number) => n === 1 ? "Levar para 1 OS futura não iniciada" : `Levar para as ${n} OS futuras não iniciadas`;
export const textoAplicarExecutor = (n: number) => n === 1 ? "Aplicar a 1 OS futura não iniciada" : `Aplicar às ${n} OS futuras não iniciadas`;
export const textoCancelarFuturas = (n: number) => n === 1 ? "Cancelar 1 OS futura não iniciada" : `Cancelar as ${n} OS futuras não iniciadas`;
