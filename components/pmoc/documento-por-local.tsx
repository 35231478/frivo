"use client";

import { useState } from "react";
import { ExternalLink } from "lucide-react";
import { FormField } from "@/components/ui/form-field";
import { Modal } from "@/components/ui/modal";
import { Select } from "@/components/ui/select";
import { tituloCompetencia } from "@/lib/pmoc-relatorio-mensal";

/** O plano que cobre vários locais: o PDF de cada um, com o endereço, os equipamentos e os registros só dele (lib/pmoc-local) */
export function DocumentoPorLocal({ pmocId, locais, meses, onFechar }: { pmocId: string; locais: { id: string; nome: string }[]; meses: string[]; onFechar: () => void }) {
  const [mes, setMes] = useState("");
  const url = (local: string) => `/api/pmocs/${pmocId}/${mes ? `relatorio-mensal?mes=${mes}&` : "documento?"}local=${encodeURIComponent(local)}&inline=1`;
  return (
    <Modal aberto onFechar={onFechar} titulo="Documento por local">
      <div className="space-y-4" data-documento-por-local>
        {meses.length > 0 && (
          <FormField label="Documento" name="documento">
            <Select aria-label="Documento" value={mes} onChange={(e) => setMes(e.target.value)} data-documento-do-local>
              <option value="">Documento do plano</option>
              {meses.map((m) => <option key={m} value={m}>Relatório de {tituloCompetencia(m)}</option>)}
            </Select>
          </FormField>
        )}
        <ul className="divide-y divide-surface-linha rounded-lg border border-surface-border">
          {locais.map((l) => (
            <li key={l.id}>
              <a href={url(l.id)} target="_blank" rel="noopener noreferrer" data-local={l.id}
                className="flex items-center justify-between gap-3 min-h-11 px-3 py-2 text-sm font-medium text-ink hover:bg-surface-alt">
                <span className="min-w-0 break-words">{l.nome}</span>
                <span className="inline-flex items-center gap-1 text-acento shrink-0">Abrir <ExternalLink className="w-3.5 h-3.5" aria-hidden /></span>
              </a>
            </li>
          ))}
        </ul>
      </div>
    </Modal>
  );
}
