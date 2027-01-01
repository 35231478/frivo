"use client";

import { ShieldCheck, ShieldAlert, ShieldX } from "lucide-react";
import { cn } from "@/lib/utils";
import { seloGarantia } from "@/lib/tecnico/garantia";

const ESTILO = {
  vigente: { classe: "bg-success-100 text-success-700", Icone: ShieldCheck },
  vencendo: { classe: "bg-atencao-claro text-atencao-texto", Icone: ShieldAlert },
  vencida: { classe: "bg-surface-linha text-ink-muted", Icone: ShieldX },
} as const;

/**
 * A garantia em texto, na linha da lista (docs/padrao-visual-app-tecnico.md): sem pílula nem ícone. A18: o verde é do
 * concluído e do "Em andamento" — a garantia em vigor fica em texto escuro; vencendo é prazo (âmbar); vencida, apagada.
 */
const TEXTO = { vigente: "text-ink", vencendo: "text-atencao-texto", vencida: "text-ink-muted" } as const;

/**
 * Selo da garantia do equipamento ("Em garantia até …"); sem garantia cadastrada, nada. `texto`: só o texto colorido.
 * No app do técnico, sempre em texto (A18: sem pílula); a pílula fica para quem ainda a pede fora do app.
 * `avisoDias`: os dias de aviso da empresa (vêm com o equipamento).
 */
export function SeloGarantia({ fim, avisoDias, className, texto }: { fim?: string | null; avisoDias?: number; className?: string; texto?: boolean }) {
  const s = seloGarantia(fim, undefined, avisoDias);
  if (!s) return null;
  if (texto) return <span className={cn(TEXTO[s.situacao], className)} data-garantia={s.situacao}>{s.texto}</span>;
  const { classe, Icone } = ESTILO[s.situacao];
  return (
    <span className={cn("inline-flex items-center gap-1 text-xs font-semibold rounded-full px-2 py-0.5", classe, className)} data-garantia={s.situacao}>
      <Icone className="w-3.5 h-3.5" aria-hidden /> {s.texto}
    </span>
  );
}
