"use client";

import { useCallback, useEffect, useState } from "react";
import { abrirCamada, fecharCamada, noTopo, prenderFoco } from "@/components/ui/camadas";

/**
 * A tela cheia do relatório: uma camada da página, e não a do navegador (no iPhone ela só existe para vídeo, e no
 * computador a gaveta e os menus ficariam atrás dela). O Esc e o voltar do aparelho saem. `quadro` diz o elemento que
 * enche a tela: o foco fica dentro dele.
 */
export function useTelaCheia(quadro: () => HTMLElement | null) {
  const [cheia, setCheia] = useState(false);
  const alternar = useCallback(() => setCheia((v) => !v), []);
  useEffect(() => {
    if (!cheia) return;
    const sair = () => setCheia(false);
    const id = abrirCamada({ fechar: sair });
    const tecla = (e: KeyboardEvent) => {
      if (!noTopo(id)) return;
      if (e.key === "Escape" && !e.defaultPrevented) sair();
      else prenderFoco(e, quadro());
    };
    window.addEventListener("keydown", tecla);
    return () => { window.removeEventListener("keydown", tecla); fecharCamada(id); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `quadro` só lê a referência
  }, [cheia]);
  return { cheia, alternar };
}
