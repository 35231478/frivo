"use client";

import { useEffect, useRef } from "react";

/** De quanto em quanto tempo a tela pergunta se algo mudou (a pergunta devolve só a versão: lib/calendario/versao-server) */
export const INTERVALO_AGENDA_MS = 20_000;

/** Enquanto um cartão está sendo arrastado ou espera confirmação, a tela não troca embaixo da mão */
export const EVENTO_AGENDA_OCUPADA = "frivo:agenda-ocupada";
export function avisarAgendaOcupada(ocupada: boolean) {
  window.dispatchEvent(new CustomEvent(EVENTO_AGENDA_OCUPADA, { detail: ocupada }));
}

/**
 * DOIS DESPACHANTES: a mudança de um aparece na tela do outro sem ninguém clicar em Atualizar. Só pergunta com a tela à vista
 * e só chama `atualizar` quando a versão do período mudou. Sem rede, tenta de novo na próxima volta.
 */
export function useAgendaViva({ de, ate, versao, atualizar, ligada = true }: { de: string; ate: string; versao: string; atualizar: () => void; /** A pessoa pode desligar (Linha do tempo) */ ligada?: boolean }) {
  const atual = useRef(versao);
  const ocupada = useRef(false);
  const chamar = useRef(atualizar);
  chamar.current = atualizar;
  useEffect(() => { atual.current = versao; }, [versao]);
  useEffect(() => {
    if (!ligada) return;
    let vivo = true, perguntando = false;
    const conferir = async () => {
      if (perguntando || ocupada.current || document.visibilityState !== "visible") return;
      perguntando = true;
      try {
        const r = await fetch(`/api/calendario/versao?${new URLSearchParams({ de, ate })}`, { cache: "no-store" });
        const d = r.ok ? await r.json() : null;
        if (vivo && !ocupada.current && typeof d?.versao === "string" && d.versao !== atual.current) { atual.current = d.versao; chamar.current(); }
      } catch { /* sem rede: a próxima volta tenta de novo */ } finally { perguntando = false; }
    };
    const aoOcupar = (e: Event) => { ocupada.current = !!(e as CustomEvent<boolean>).detail; };
    const id = setInterval(conferir, INTERVALO_AGENDA_MS);
    document.addEventListener("visibilitychange", conferir);
    window.addEventListener(EVENTO_AGENDA_OCUPADA, aoOcupar);
    return () => { vivo = false; clearInterval(id); document.removeEventListener("visibilitychange", conferir); window.removeEventListener(EVENTO_AGENDA_OCUPADA, aoOcupar); };
  }, [de, ate, ligada]);
}
