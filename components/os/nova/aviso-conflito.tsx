"use client";

import { useEffect, useState } from "react";
import { TriangleAlert } from "lucide-react";
import { ALVO_TOQUE_LG } from "@/lib/listas/alvo-toque";

/** NOVA OS, ACEITE e EDITAR A OS: o choque de horário aparece antes de salvar. Só avisa: o encaixe de emergência continua possível */
export function AvisoConflito({ quando, tecnicoIds, duracaoMin, exceto = "", horaLivre, onUsarHoraLivre, onVisto }: {
  quando: string; tecnicoIds: string[]; duracaoMin: string;
  /** Editar a OS: a própria visita não conta */
  exceto?: string;
  /** A primeira hora livre do técnico no dia, para usar em um toque */
  horaLivre?: string;
  onUsarHoraLivre?: (hora: string) => void;
  /** O choque apareceu na tela para este horário e estes técnicos ("quando|técnicos"), com as visitas que chocam */
  onVisto?: (chave: string, ids: string[]) => void;
}) {
  const [conflitos, setConflitos] = useState<string[]>([]);
  const tecnicos = tecnicoIds.join(",");
  useEffect(() => {
    setConflitos([]);
    if (!quando || !tecnicos) return;
    const c = new AbortController();
    const t = setTimeout(() => {
      fetch(`/api/calendario/conflitos?${new URLSearchParams({ quando, tecnicos, duracao: duracaoMin, ...(exceto && { exceto }) })}`, { signal: c.signal })
        .then((r) => (r.ok ? r.json() : null)).then((d) => { if (!Array.isArray(d?.conflitos)) return; setConflitos(d.conflitos); if (d.conflitos.length) onVisto?.(`${quando}|${tecnicos}`, Array.isArray(d.ids) ? d.ids : []); }).catch(() => {});
    }, 300);
    return () => { clearTimeout(t); c.abort(); };
  }, [quando, tecnicos, duracaoMin, exceto, onVisto]);
  if (!conflitos.length) return null;
  return (
    <div className="flex items-start gap-2 rounded-lg bg-atencao-claro px-3 py-2 text-sm text-atencao-texto" role="status" data-aviso-conflito>
      <TriangleAlert className="w-4 h-4 mt-0.5 shrink-0" aria-hidden />
      <div className="min-w-0">
        <p>Conflito de horário: {conflitos.join("; ")}.</p>
        {horaLivre && onUsarHoraLivre && (
          <button type="button" onClick={() => onUsarHoraLivre(horaLivre)} className={`mt-1 text-left font-medium text-acento hover:text-acento-hover ${ALVO_TOQUE_LG}`} data-usar-hora-livre>
            Usar {horaLivre}, a primeira hora livre
          </button>
        )}
      </div>
    </div>
  );
}
