"use client";

import { useEffect, useState } from "react";
import { areaVisivelDe, ehCampoDeTexto, paginaDeslocada, type AreaVisivel } from "@/lib/tecnico/area-visivel";
import { areaDeRolagem } from "@/components/tecnico/rolagem";

const ler = (): AreaVisivel => (typeof window === "undefined"
  ? { altura: 0, deslocamento: 0, teclado: false }
  : areaVisivelDe(window, ehCampoDeTexto(document.activeElement)));

/**
 * A área visível de agora (altura, deslocamento e teclado), atualizada quando o teclado abre/fecha, a tela gira ou o
 * foco muda. Ver lib/tecnico/area-visivel.
 */
export function useAreaVisivel(): AreaVisivel {
  const [area, setArea] = useState<AreaVisivel>(ler);
  useEffect(() => {
    const atualizar = (corrigir = true) => {
      const b = ler();
      // G9 (teste de campo 19/12): no app só a área do app rola, nunca a página. Teclado fechado e a página ainda
      // deslocada (o iPhone rola a página para mostrar o campo e, quando o campo sai da tela com o teclado aberto, não
      // volta): a página volta ao alto. Sem isso a área do app ficava subida, com a lista cortada no meio da tela.
      // (na troca de um campo para outro o foco passa um instante pelo corpo: ali não corrige, só na conferência de depois)
      if (corrigir && !b.teclado && areaDeRolagem() && paginaDeslocada(window)) window.scrollTo(0, 0);
      setArea((a) => (a.altura === b.altura && a.deslocamento === b.deslocamento && a.teclado === b.teclado ? a : b));
    };
    // O foco muda antes de o teclado terminar de abrir: confere de novo logo depois
    const esperas = new Set<ReturnType<typeof setTimeout>>();
    const comFoco = () => {
      atualizar(false);
      const t = setTimeout(() => { esperas.delete(t); atualizar(); }, 350);
      esperas.add(t);
    };
    const aoMudar = () => atualizar();
    const vv = window.visualViewport;
    vv?.addEventListener("resize", aoMudar);
    vv?.addEventListener("scroll", aoMudar);
    window.addEventListener("resize", aoMudar);
    document.addEventListener("focusin", comFoco);
    document.addEventListener("focusout", comFoco);
    atualizar();
    return () => {
      vv?.removeEventListener("resize", aoMudar);
      vv?.removeEventListener("scroll", aoMudar);
      window.removeEventListener("resize", aoMudar);
      document.removeEventListener("focusin", comFoco);
      document.removeEventListener("focusout", comFoco);
      esperas.forEach(clearTimeout); // a tela fechou antes da conferência
    };
  }, []);
  return area;
}
