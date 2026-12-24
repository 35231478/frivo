"use client";

import { useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import { espalharSobra, type ColunaEspalha } from "@/lib/listagem/espalhar";

const LINHAS_MEDIDAS = 100;

/** Quanto a coluna pede para mostrar tudo numa linha: uma cópia das células, fora da vista e sem largura fixa */
function pedidoDaColuna(tabela: HTMLTableElement, id: string): number {
  const alvo = `[data-coluna="${CSS.escape(id)}"], [data-celula="${CSS.escape(id)}"]`;
  const celulas = [...tabela.querySelectorAll<HTMLElement>(alvo)].slice(0, LINHAS_MEDIDAS);
  if (!celulas.length || !tabela.parentElement) return 0;
  const caixa = document.createElement("div");
  caixa.setAttribute("data-medindo-sobra", ""); caixa.setAttribute("aria-hidden", "true"); caixa.inert = true;
  // A letra da tabela, sem quebrar linha; a posição absoluta não mexe no desenho
  caixa.className = "pointer-events-none invisible absolute w-max text-[13px] leading-tight";
  for (const c of celulas) {
    const copia = document.createElement("div");
    copia.className = c.className;
    copia.append(...[...c.childNodes].map((n) => n.cloneNode(true)));
    copia.querySelectorAll("[id], [name]").forEach((e) => { e.removeAttribute("id"); e.removeAttribute("name"); });
    for (const e of [copia, ...copia.querySelectorAll<HTMLElement>("*")]) e.style?.setProperty("white-space", "nowrap", "important");
    caixa.append(copia);
  }
  tabela.parentElement.append(caixa);
  const largura = Math.ceil(caixa.getBoundingClientRect().width);
  caixa.remove();
  return largura;
}

/**
 * A sobra da tabela dividida entre as colunas (lib/listagem/espalhar). `colunas` chega com a largura de agora; `cresce` é a que
 * ficava com a sobra, e `reserva` o menor tamanho dela. Mede só quando as linhas, as colunas ou a letra mudam.
 */
export function useSobraEspalhada(rolagem: RefObject<HTMLElement | null>, disponivel: number, linhas: unknown, colunas: (ColunaEspalha & { cresce?: boolean; reserva?: number })[]): Map<string, number> {
  const [pedidos, setPedidos] = useState<Map<string, number>>(new Map());
  const [letra, setLetra] = useState(0);
  useLayoutEffect(() => { let vivo = true; void document.fonts?.ready.then(() => { if (vivo) setLetra(1); }); return () => { vivo = false; }; }, []);
  const crescem = colunas.filter((c) => c.cresce && !c.parada).map((c) => c.id).join("|");
  const medido = useRef("");
  useLayoutEffect(() => {
    const tabela = rolagem.current?.querySelector<HTMLTableElement>(":scope > table");
    if (!tabela || !(disponivel > 0) || !crescem) return;
    const chave = `${letra}|${crescem}|${tabela.tBodies[0]?.textContent ?? ""}`;
    if (chave === medido.current) return;
    medido.current = chave;
    const novos = new Map(crescem.split("|").map((id) => [id, pedidoDaColuna(tabela, id)]));
    setPedidos((antes) => ([...novos].every(([id, n]) => antes.get(id) === n) && antes.size === novos.size ? antes : novos));
  }, [rolagem, disponivel, linhas, crescem, letra]);
  const chave = JSON.stringify(colunas);
  return useMemo(() => {
    const prontas = colunas.map(({ cresce, reserva = 0, ...c }) => (cresce && !c.parada && pedidos.get(c.id) ? { ...c, pede: Math.max(reserva, pedidos.get(c.id) as number) } : c));
    return espalharSobra(prontas, disponivel);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chave, pedidos, disponivel]);
}
