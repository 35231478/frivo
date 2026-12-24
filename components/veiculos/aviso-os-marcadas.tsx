import Link from "next/link";
import { AlertTriangle } from "lucide-react";
import type { OsMarcada } from "@/lib/veiculos/os-marcadas-server";

const NA_TELA = 5;
const dia = (d: string | null) => (d ? d.split("-").reverse().slice(0, 2).join("/") : "sem data");

/** Veículo na oficina com OS marcada: quais são, com o link de cada uma para trocar o veículo */
export function AvisoOsMarcadas({ ordens }: { ordens: readonly OsMarcada[] }) {
  if (!ordens.length) return null;
  const resto = ordens.length - NA_TELA;
  return (
    <div role="status" data-os-marcadas={ordens.length} className="flex items-start gap-2 text-sm text-atencao-texto bg-atencao-claro border border-atencao/20 rounded-lg px-3 py-2">
      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden />
      <div className="min-w-0">
        <p className="font-semibold">{ordens.length === 1 ? "1 OS marcada com este veículo. Troque o veículo na OS." : `${ordens.length} OS marcadas com este veículo. Troque o veículo em cada uma.`}</p>
        <p className="flex flex-wrap gap-x-3 gap-y-1 mt-1">
          {ordens.slice(0, NA_TELA).map((o) => <Link key={o.osId} href={`/ordens/${o.osId}`} className="underline tabular-nums whitespace-nowrap">{o.numero} ({dia(o.dia)})</Link>)}
          {resto > 0 && <span className="whitespace-nowrap">e mais {resto}</span>}
        </p>
      </div>
    </div>
  );
}
