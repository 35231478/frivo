"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { formatarData } from "@/lib/utils";
import { rotuloDaOs } from "@/lib/os/rotulo";
import type { LinhaAtividade } from "@/lib/atividades/lista";
import type { QuemPode } from "@/lib/despacho/quem-pode";

/** A visita e quem vai: "" = fica como está */
export type Destinos = Record<string, string>;

/**
 * TÉCNICO FALTOU: cada visita com quem está livre e mais perto já escolhido (app/api/despacho/quem-pode). A pessoa confere e
 * confirma; pode trocar uma a uma ou deixar a visita como está.
 */
export function DistribuirVisitas({ linhas, de, destinos, onChange }: { linhas: LinhaAtividade[]; de: string; destinos: Destinos; onChange: (d: Destinos) => void }) {
  const [itens, setItens] = useState<{ id: string; sugerido: string | null; opcoes: QuemPode[] }[] | null>(null);
  const [falhou, setFalhou] = useState(false);
  const mudar = useRef(onChange);
  mudar.current = onChange;
  const ids = useMemo(() => linhas.map((l) => l.id).join(","), [linhas]);
  useEffect(() => {
    if (!de) { setItens([]); mudar.current({}); return; }
    let vivo = true;
    setItens(null); setFalhou(false); mudar.current({});
    fetch("/api/despacho/quem-pode", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids: ids.split(","), exceto: de }) })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d) => {
        if (!vivo) return;
        const lidos = (d.itens ?? []) as { id: string; sugerido: string | null; opcoes: QuemPode[] }[];
        setItens(lidos);
        mudar.current(Object.fromEntries(lidos.map((i) => [i.id, i.sugerido ?? ""])));
      })
      .catch(() => { if (vivo) setFalhou(true); });
    return () => { vivo = false; };
  }, [ids, de]);

  if (!de) return null;
  if (falhou) return <p className="rounded-lg bg-atrasado-claro text-atrasado-texto px-3 py-2" role="alert">Não foi possível ver quem está livre. Escolha um técnico só ou tente de novo.</p>;
  if (!itens) return <p className="py-6 text-center text-ink-muted" aria-busy="true">Carregando…</p>;
  const daLinha = new Map(linhas.map((l) => [l.id, l]));
  if (!itens.length) return <p className="py-4 text-center text-ink-muted" data-sem-visitas-do-tecnico>Nenhuma visita marcada deste técnico entre as escolhidas.</p>;
  return (
    <ul className="divide-y divide-surface-border rounded-lg border border-surface-border max-h-[45vh] overflow-y-auto" data-distribuir>
      {itens.map((i) => {
        const l = daLinha.get(i.id);
        const nome = l ? `${rotuloDaOs(l.identificador)} · ${l.agendada ? formatarData(l.agendada, l.semHorario ? "dd/MM" : "dd/MM HH:mm") : ""}` : "";
        const ninguem = !i.opcoes.some((o) => o.livre);
        return (
          <li key={i.id} className="px-3 py-2 grid gap-1 sm:grid-cols-2 sm:items-center sm:gap-3" data-distribuir-visita={i.id}>
            <span className="min-w-0 text-xs">
              <span className="block font-medium text-ink tabular-nums">{nome}</span>
              <span className="block truncate text-ink-muted" title={l?.cliente}>{l?.cliente}</span>
            </span>
            <span className="min-w-0">
              <select aria-label={`Quem entra na ${nome}`} value={destinos[i.id] ?? ""} onChange={(e) => onChange({ ...destinos, [i.id]: e.target.value })}
                className="h-9 max-lg:h-11 w-full rounded-lg border border-surface-border bg-white px-2 text-sm text-ink">
                <option value="">Não trocar</option>
                {i.opcoes.map((o) => <option key={o.id} value={o.id}>{`${o.nome} (${o.texto})`}</option>)}
              </select>
              {ninguem && <span className="block text-xs text-atencao-texto">Ninguém livre neste horário.</span>}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
