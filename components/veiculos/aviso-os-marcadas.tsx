import Link from "next/link";
import { AlertTriangle } from "lucide-react";
import type { OsMarcada } from "@/lib/veiculos/os-marcadas-server";
import { chaveDiaBR } from "@/lib/fuso";

const NA_TELA = 5;
const dia = (d: string | null) => (d ? d.split("-").reverse().slice(0, 2).join("/") : "sem data");

/**
 * Veículo na oficina com OS marcada: quais são, com o link de cada uma para trocar o veículo. Quem tem o botão "Passar para
 * outro veículo" (components/veiculos/visitas-do-veiculo) troca as de hoje em diante de uma vez: só as de antes pedem a OS.
 */
export function AvisoOsMarcadas({ ordens, passaJunto = false }: { ordens: readonly OsMarcada[]; passaJunto?: boolean }) {
  if (!ordens.length) return null;
  const n = ordens.length, resto = n - NA_TELA, uma = n === 1;
  const hoje = chaveDiaBR(new Date()), antes = ordens.filter((o) => !o.dia || o.dia < hoje).length;
  const frase = `${n} OS ${uma ? "marcada" : "marcadas"} com este veículo`;
  const texto = !passaJunto || antes === n ? `${frase}. Troque o veículo ${uma ? "na OS" : "em cada uma"}.`
    : antes ? `${frase}. Em ${antes} ${antes === 1 ? "atrasada" : "atrasadas"} ou sem data, troque o veículo na OS.` : `${frase}.`;
  return (
    <div role="status" data-os-marcadas={ordens.length} className="flex items-start gap-2 text-sm text-atencao-texto bg-atencao-claro border border-atencao/20 rounded-lg px-3 py-2">
      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden />
      <div className="min-w-0">
        <p className="font-semibold">{texto}</p>
        <p className="flex flex-wrap gap-x-3 gap-y-1 mt-1">
          {ordens.slice(0, NA_TELA).map((o) => <Link key={o.osId} href={`/ordens/${o.osId}`} className="underline tabular-nums whitespace-nowrap">{o.numero} ({dia(o.dia)})</Link>)}
          {resto > 0 && <span className="whitespace-nowrap">e mais {resto}</span>}
        </p>
      </div>
    </div>
  );
}
