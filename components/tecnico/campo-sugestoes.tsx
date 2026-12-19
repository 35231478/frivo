"use client";

/**
 * app-07 (teste de campo 19/12): o campo de texto com as sugestões do local na ordem que importa. A datalist alimenta a
 * barra do teclado do iPhone (que só mostra 3); os mesmos nomes aparecem em 2 ou 3 chips logo abaixo do campo.
 */
import { cn } from "@/lib/utils";
import { CHIPS_SUGESTAO } from "@/lib/tecnico/sugestoes-local";
import { chaveComparacao } from "@/lib/texto/comparar";

export function CampoSugestoes({ id, rotulo, valor, onMudar, sugestoes, rotuloChips, placeholder, maxLength = 80, classeCampo, classeRotulo, dados }: {
  id: string; rotulo: string; valor: string; onMudar: (v: string) => void;
  /** Já na ordem (lib/tecnico/sugestoes-local): a primeira vai no primeiro chip e no topo da barra do teclado */
  sugestoes: readonly string[];
  rotuloChips: string; placeholder?: string; maxLength?: number; classeCampo: string; classeRotulo: string;
  /** O data-* do campo (os testes e os prints o acham por ele) */
  dados: string;
}) {
  const chips = sugestoes.filter((s) => chaveComparacao(s) !== chaveComparacao(valor)).slice(0, CHIPS_SUGESTAO);
  const listaId = `${id}-sugestoes`;
  return (
    <div className="space-y-1.5" data-campo-sugestoes={dados}>
      <label className="block space-y-1">
        <span className={classeRotulo}>{rotulo}</span>
        <input value={valor} onChange={(e) => onMudar(e.target.value)} maxLength={maxLength} list={listaId} aria-label={rotulo}
          {...{ [`data-${dados}`]: "" }} placeholder={placeholder} autoComplete="off" className={classeCampo} />
      </label>
      <datalist id={listaId}>{sugestoes.map((s) => <option key={s} value={s} />)}</datalist>
      {chips.length > 0 && (
        <div role="group" aria-label={rotuloChips} className="flex gap-2 overflow-x-auto pb-0.5 -mx-0.5 px-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" data-chips-sugestao={dados}>
          {chips.map((s, i) => (
            <button key={s} type="button" onClick={() => onMudar(s)} data-chip-sugestao={s}
              className={cn("shrink-0 max-w-[16rem] truncate rounded-full border px-3 min-h-[40px] text-sm font-semibold touch-target active:bg-surface-alt",
                i === 0 ? "border-primary-200 bg-primary-50 text-primary-700" : "border-surface-border bg-white text-ink")}>
              {s}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
