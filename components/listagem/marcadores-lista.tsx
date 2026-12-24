"use client";

/**
 * Os MARCADORES nas listas (a mesma lista da empresa para OS, orçamento e cliente): a célula da coluna e o filtro da
 * gaveta. Mais de um escolhido no filtro vale "qualquer um deles".
 */
import { cn } from "@/lib/utils";
import { PLANILHA } from "@/lib/planilha";
import { useEscolhasNaHora } from "@/components/listagem/use-endereco-na-hora";
import { nomesDosCadastros } from "@/lib/listagem/etiqueta-filtro";

/** A cor e o nome; mais de dois, os dois primeiros e "+N" (todos no título) */
export function MarcadoresNaLista({ marcadores }: { marcadores: { nome: string; cor: string }[] }) {
  if (!marcadores.length) return <span className={PLANILHA.apagado}>—</span>;
  const [a, b, ...resto] = marcadores;
  return (
    <span className="inline-flex items-center gap-1 min-w-0" title={marcadores.map((m) => m.nome).join(", ")} data-marcadores-lista={marcadores.length}>
      {[a, b].filter(Boolean).map((m) => (
        <span key={m.nome} className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full truncate max-w-[110px]" style={{ backgroundColor: `${m.cor}22`, color: m.cor }}>{m.nome}</span>
      ))}
      {resto.length > 0 && <span className="text-[11px] font-semibold text-ink-muted">+{resto.length}</span>}
    </span>
  );
}

const lista = (valor: string) => valor.split(",").filter(Boolean);

/** Os nomes escolhidos, para a etiqueta do filtro aplicado */
export const nomesEscolhidos = (opcoes: readonly { value: string; label: string }[], valor: string) =>
  nomesDosCadastros(valor, opcoes);

export function FiltroMarcadores({ opcoes, valor, onChange, dado = "marcador" }: {
  opcoes: readonly { value: string; label: string; cor?: string }[]; valor: string; onChange: (v: string | null) => void; dado?: string;
}) {
  const escolhas = useEscolhasNaHora(valor, onChange);
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {opcoes.map((m) => {
        const marcado = escolhas.marcado(m.value);
        return (
          <button key={m.value} type="button" aria-pressed={marcado} {...{ [`data-filtro-${dado}`]: m.label }}
            onClick={() => escolhas.alternar(m.value)}
            className={cn("text-xs px-2.5 py-1 rounded-full border transition-colors inline-flex items-center gap-1.5",
              marcado ? "bg-acento-claro border-acento/40 text-acento font-semibold" : "bg-white border-surface-border text-ink-muted hover:border-acento/40 hover:text-ink")}>
            <span className="w-2 h-2 rounded-full" style={{ backgroundColor: m.cor }} aria-hidden />{m.label}
          </button>
        );
      })}
    </div>
  );
}
