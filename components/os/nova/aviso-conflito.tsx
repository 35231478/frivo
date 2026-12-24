"use client";

import { useEffect, useState } from "react";
import { TriangleAlert } from "lucide-react";

/** NOVA OS: o choque de horário aparece antes de salvar. Só avisa: o encaixe de emergência continua possível */
export function AvisoConflito({ quando, tecnicoIds, duracaoMin }: { quando: string; tecnicoIds: string[]; duracaoMin: string }) {
  const [conflitos, setConflitos] = useState<string[]>([]);
  const tecnicos = tecnicoIds.join(",");
  useEffect(() => {
    setConflitos([]);
    if (!quando || !tecnicos) return;
    const c = new AbortController();
    const t = setTimeout(() => {
      fetch(`/api/calendario/conflitos?${new URLSearchParams({ quando, tecnicos, duracao: duracaoMin })}`, { signal: c.signal })
        .then((r) => (r.ok ? r.json() : null)).then((d) => { if (Array.isArray(d?.conflitos)) setConflitos(d.conflitos); }).catch(() => {});
    }, 300);
    return () => { clearTimeout(t); c.abort(); };
  }, [quando, tecnicos, duracaoMin]);
  if (!conflitos.length) return null;
  return (
    <p className="flex items-start gap-2 rounded-lg bg-atencao-claro px-3 py-2 text-sm text-atencao-texto" role="status" data-aviso-conflito>
      <TriangleAlert className="w-4 h-4 mt-0.5 shrink-0" aria-hidden /> <span>Conflito de horário: {conflitos.join("; ")}.</span>
    </p>
  );
}
