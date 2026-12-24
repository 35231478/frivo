import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import type { RotaColaborador } from "@/lib/atividades/otimizador";

const km = (n: number) => `${n.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} km`;

/** Acima do mapa (sem cobrir os pinos), com a rota de uma pessoa aberta: de quem é, as duas ordens com os km e o fechar. Só mostra: nada muda na agenda. */
export function BarraDaRota({ nome, rota, ordem, onOrdem, onFechar }: {
  nome: string; rota: RotaColaborador; ordem: "sugerida" | "atual"; onOrdem: (o: "sugerida" | "atual") => void; onFechar: () => void;
}) {
  const opcao = (o: "sugerida" | "atual", rotulo: string, valor: number) => (
    <button type="button" onClick={() => onOrdem(o)} aria-pressed={ordem === o} data-ordem-da-rota={o}
      className={cn("whitespace-nowrap rounded-md px-2 py-1 text-xs font-semibold", ordem === o ? "bg-acento text-white" : "text-ink hover:bg-surface-alt")}>
      {rotulo} · {km(valor)}
    </button>
  );
  return (
    <div className="relative shrink-0 flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-surface-border pl-3 pr-11 py-1.5" data-barra-da-rota={rota.colaboradorId ?? ""}>
      <p className="max-sm:basis-full min-w-0 truncate text-sm font-semibold text-ink">Rota de {nome}</p>
      <div className="flex gap-1" role="group" aria-label="Ordem das visitas">
        {opcao("sugerida", "Sugerida", rota.kmSugerida)}{opcao("atual", "Horário", rota.kmAtual)}
      </div>
      <p className="text-xs text-ink-muted" data-resumo-da-rota>
        {rota.feitas.length} {rota.feitas.length === 1 ? "feita" : "feitas"} · {rota.atual.length} por fazer · em linha reta
        {rota.semPosicao.length > 0 && <span className="block text-atencao-texto">Sem endereço no mapa: {rota.semPosicao.map((p) => p.identificador).join(", ")}</span>}
      </p>
      <span className="absolute right-2 top-1.5"><button type="button" onClick={onFechar} aria-label="Fechar a rota" title="Fechar a rota" className="alvo-44 p-1 rounded hover:bg-surface-alt" data-fechar-rota><X className="w-4 h-4" aria-hidden /></button></span>
    </div>
  );
}
