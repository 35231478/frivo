"use client";

/**
 * Item 12 (2ª rodada, A31): os campos da UNIDADE EXTERNA — um bloco só, usado no cadastro em campo (T3, split 1 para 1)
 * e na tela da unidade externa depois do cadastro (components/tecnico/unidade-externa).
 */
import { exemploCapacidade } from "@/lib/equipamento/capacidade";
import { cn } from "@/lib/utils";
import { ESCOLHIDO } from "@/components/tecnico/escolha";
import { FLUIDOS_SUGERIDOS, UNIDADES_CAP_EXTERNA, type FormExterna } from "@/lib/tecnico/unidade-externa";

const campo = "w-full rounded-card border border-surface-border bg-white px-3 py-3 text-base text-ink";
const rotulo = "text-sm font-semibold text-ink";

/**
 * Marca, modelo, série, capacidade, fluido, tensão e o Local (com as opções rápidas da empresa: `locais`; lista vazia =
 * só o campo livre). Os rótulos e as marcas `data-externa-*` são os do cadastro em campo de sempre.
 */
export function CamposDaExterna({ form, onChange, locais }: { form: FormExterna; onChange: (f: FormExterna) => void; locais: readonly string[] }) {
  const mudar = (k: keyof FormExterna) => (ev: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => onChange({ ...form, [k]: ev.target.value });
  return (
    <div className="space-y-3" data-campos-externa>
      <div className="grid grid-cols-2 gap-2">
        <label className="block space-y-1">
          <span className={rotulo}>Marca</span>
          <input value={form.marca} onChange={mudar("marca")} maxLength={80} aria-label="Marca da unidade externa" data-externa-marca className={campo} />
        </label>
        <label className="block space-y-1">
          <span className={rotulo}>Modelo</span>
          <input value={form.modelo} onChange={mudar("modelo")} maxLength={120} aria-label="Modelo da unidade externa" data-externa-modelo className={campo} />
        </label>
      </div>
      <label className="block space-y-1">
        <span className={rotulo}>Nº de série</span>
        <input value={form.numeroSerie} onChange={mudar("numeroSerie")} maxLength={80} autoCapitalize="characters" aria-label="Número de série da unidade externa" data-externa-serie className={campo} />
      </label>
      <div className="space-y-1">
        <span className={rotulo}>Capacidade</span>
        <div className="grid grid-cols-[1fr_7rem] gap-2">
          <input value={form.capacidade} onChange={(ev) => onChange({ ...form, capacidade: ev.target.value.replace(/[^\d.,]/g, "") })} maxLength={12} inputMode="decimal"
            aria-label="Capacidade da unidade externa" data-externa-capacidade placeholder={exemploCapacidade(form.unidadeCap)} className={campo} />
          <select value={form.unidadeCap} onChange={mudar("unidadeCap")} aria-label="Unidade da capacidade da unidade externa" className={campo}>
            {UNIDADES_CAP_EXTERNA.map((u) => <option key={u} value={u}>{u}</option>)}
          </select>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <label className="block space-y-1">
          <span className={rotulo}>Fluido</span>
          <input value={form.fluido} onChange={mudar("fluido")} maxLength={40} list="externa-fluidos" autoCapitalize="characters" aria-label="Fluido da unidade externa" data-externa-fluido placeholder="Ex.: R410A" className={campo} />
          <datalist id="externa-fluidos">{FLUIDOS_SUGERIDOS.map((f) => <option key={f} value={f} />)}</datalist>
        </label>
        <label className="block space-y-1">
          <span className={rotulo}>Tensão</span>
          <input value={form.tensao} onChange={mudar("tensao")} maxLength={40} aria-label="Tensão da unidade externa" data-externa-tensao placeholder="Ex.: 220 V" className={campo} />
        </label>
      </div>
      <CampoLocal valor={form.local} onChange={(local) => onChange({ ...form, local })} locais={locais} />
    </div>
  );
}

/** O Local: as opções rápidas (um toque escolhe; outro toque na escolhida limpa) e o campo livre */
export function CampoLocal({ valor, onChange, locais }: { valor: string; onChange: (v: string) => void; locais: readonly string[] }) {
  return (
    <div className="space-y-2">
      <label className="block space-y-1">
        <span className={rotulo}>Local</span>
        <input value={valor} onChange={(ev) => onChange(ev.target.value)} maxLength={120} aria-label="Local da unidade externa" data-externa-local placeholder="Ex.: Telhado" className={campo} />
      </label>
      {locais.length > 0 && (
        <div className="flex flex-wrap gap-2" role="group" aria-label="Opções rápidas do local" data-locais-externa>
          {locais.map((l) => {
            const marcado = valor.trim().toLowerCase() === l.toLowerCase();
            return (
              <button key={l} type="button" aria-pressed={marcado} onClick={() => onChange(marcado ? "" : l)} data-local-rapido={l}
                className={cn("min-h-[44px] rounded-full border px-4 text-sm font-semibold touch-target", marcado ? ESCOLHIDO.neutro : "bg-white border-surface-border text-ink")}>
                {l}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
