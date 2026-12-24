"use client";

import { useEffect, useRef, type ReactNode } from "react";

/** Depois de alguém rolar a lista, ela só volta para a hora de agora quando ficar parada este tempo */
const PARADA_MS = 5 * 60_000;

/**
 * A lista do dia abre na hora de agora e acompanha o relógio: num dia com 60 atividades, quem olha à tarde não vê as 8 h.
 * Só a lista rola, nunca a página. Quem rolou para ver outra hora não é puxado de volta enquanto está lendo.
 */
export function ListaDoDia({ faixa, children }: { faixa: string | null; children: ReactNode }) {
  const caixa = useRef<HTMLDivElement>(null);
  const mexeu = useRef(0);
  useEffect(() => {
    const el = caixa.current;
    const alvo = faixa ? el?.querySelector<HTMLElement>(`[data-faixa="${faixa}"]`) : null;
    if (!el || !alvo || Date.now() - mexeu.current < PARADA_MS) return;
    el.scrollTop += alvo.getBoundingClientRect().top - el.getBoundingClientRect().top;
  }, [faixa]);
  const marcar = () => { mexeu.current = Date.now(); };
  return (
    <div ref={caixa} onWheel={marcar} onTouchMove={marcar} onKeyDown={marcar} onMouseDown={marcar} data-rolagem-dia
      className="lg:max-h-[26rem] 2xl:max-h-[34rem] lg:overflow-y-auto lg:-mr-2 lg:pr-2 space-y-4">
      {children}
    </div>
  );
}
