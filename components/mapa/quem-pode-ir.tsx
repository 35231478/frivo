import { cn } from "@/lib/utils";
import type { Candidato } from "@/lib/operacao/candidatos";

/** A habilidade e o horário de quem pode ir à OS, na lista do Mapa. Texto, não só cor. */
export function QuemPodeIr({ candidato: c, tipo }: { candidato: Candidato | undefined; tipo?: string }) {
  if (!c) return null;
  const horario = c.fora ? `Fora: ${c.fora}` : c.horario;
  return (
    <span className="block text-xs" data-quem-pode-ir>
      <span className={cn("block font-medium", c.fora ? "text-atrasado-texto" : c.livre ? "text-ok-texto" : "text-ink")} data-horario-candidato>{horario}</span>
      <span className={cn("block", c.competente === false ? "text-atrasado-texto" : "text-ink-muted")} data-habilidade={c.competente === null ? "" : c.competente ? "sim" : "nao"}>
        {[c.competente === null ? null : `${c.competente ? "Faz" : "Não faz"} ${tipo}`, c.especialidades.join(", ") || null].filter(Boolean).join(" · ")}
      </span>
    </span>
  );
}
