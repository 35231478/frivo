"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { MSG_SEM_CONEXAO } from "@/lib/publico/ja-respondido";

/** Um e-mail por linha: a situação de hoje e o botão que muda */
export function AvisosPublico({ token, inicial }: { token: string; inicial: { email: string; receber: boolean }[] }) {
  const [linhas, setLinhas] = useState(inicial);
  const [salvando, setSalvando] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  async function mudar(email: string, receber: boolean) {
    setSalvando(email); setErro(null);
    try {
      const r = await fetch(`/api/publico/avisos/${token}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, receber }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setErro(d.erro ?? "Não foi possível salvar. Tente de novo."); return; }
      setLinhas((ls) => ls.map((l) => (l.email === email ? { ...l, receber } : l)));
    } catch { setErro(MSG_SEM_CONEXAO); } finally { setSalvando(null); }
  }

  return (
    <div className="space-y-3">
      <ul className="divide-y divide-surface-linha border-t border-surface-linha">
        {linhas.map((l) => (
          <li key={l.email} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3" data-aviso-email={l.email} data-recebe={l.receber ? "sim" : "nao"}>
            <div className="min-w-0">
              <p className="text-base font-medium text-ink break-all">{l.email}</p>
              <p className={l.receber ? "text-sm text-ink-muted" : "text-sm text-ok-texto"} role="status">{l.receber ? "Recebe estes avisos" : "Não recebe mais estes avisos"}</p>
            </div>
            <button type="button" disabled={salvando !== null} onClick={() => mudar(l.email, !l.receber)}
              className={`${l.receber ? "btn-primary" : "btn-secondary"} min-h-[44px] w-full sm:w-auto shrink-0`} data-mudar-aviso>
              {salvando === l.email && <Loader2 className="w-4 h-4 animate-spin" aria-hidden />} {l.receber ? "Parar de receber" : "Voltar a receber"}
            </button>
          </li>
        ))}
      </ul>
      {erro && <p role="alert" className="text-sm text-atrasado-texto" data-erro-avisos>{erro}</p>}
    </div>
  );
}
