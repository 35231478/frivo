"use client";

import { Paperclip, X } from "lucide-react";

/** Escolher um arquivo (PDF ou foto) numa gaveta: o botão do sistema no lugar do seletor do navegador, com o nome ao lado */
export function EscolherArquivo({ arquivo, onChange, atual, aceita = "application/pdf,image/jpeg,image/png", id, "data-arquivo": dado }: {
  arquivo: File | null; onChange: (f: File | null) => void; /** O nome do que já está guardado */ atual?: string | null; aceita?: string; /** O FormField dá o id, e o rótulo leva ao campo */ id?: string; "data-arquivo": string;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <label className="btn-secondary cursor-pointer focus-within:ring-2">
        <Paperclip className="h-4 w-4" aria-hidden /> {arquivo || atual ? "Trocar arquivo" : "Escolher arquivo"}
        <input id={id} type="file" accept={aceita} className="sr-only" onChange={(e) => { onChange(e.target.files?.[0] ?? null); e.target.value = ""; }} data-arquivo={dado} />
      </label>
      {(arquivo || atual) && <span className="max-w-[14rem] truncate text-sm text-ink" title={arquivo?.name ?? atual ?? undefined} data-arquivo-nome>{arquivo?.name ?? atual}</span>}
      {arquivo && (
        <button type="button" onClick={() => onChange(null)} className="inline-flex min-h-9 min-w-9 items-center justify-center rounded text-ink-muted hover:text-ink max-md:min-h-11 max-md:min-w-11" aria-label="Tirar o arquivo escolhido">
          <X className="h-4 w-4" aria-hidden />
        </button>
      )}
    </div>
  );
}
