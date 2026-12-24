"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";

/** Copiar um código (Pix, linha digitável) com um toque; mostra "Copiado" no próprio botão (página pública, sem toast) */
export function BotaoCopiar({ texto, rotulo, aviso }: { texto: string; rotulo: string; aviso: string }) {
  const [estado, setEstado] = useState<"" | "ok" | "erro">("");
  async function copiar() {
    try { await navigator.clipboard.writeText(texto); setEstado("ok"); } catch { setEstado("erro"); }
    setTimeout(() => setEstado(""), 2500);
  }
  return (
    <button type="button" onClick={copiar} aria-live="polite"
      className="flex items-center justify-center gap-2 w-full rounded-lg bg-primary-500 hover:bg-primary-600 px-4 py-3 text-sm font-semibold text-white" data-copiar>
      {estado === "ok" ? <Check className="w-4 h-4" aria-hidden /> : <Copy className="w-4 h-4" aria-hidden />}
      {estado === "ok" ? aviso : estado === "erro" ? "Código não copiado: toque nele e segure para copiar" : rotulo}
    </button>
  );
}
