"use client";

import { useEffect } from "react";
import { useMap } from "react-leaflet";

/**
 * No primeiro toque, o Leaflet põe o foco no mapa (para as setas do teclado) e o navegador rola a página até ele caber na
 * tela. O Leaflet só desfaz a rolagem da janela, e no escritório quem rola é o miolo: o pino saía de baixo do dedo e o toque
 * se perdia. O foco continua, sem rolar.
 */
export function FocoSemRolar() {
  const mapa = useMap();
  useEffect(() => {
    const area = mapa.getContainer();
    area.focus = (o) => HTMLElement.prototype.focus.call(area, { ...o, preventScroll: true });
    return () => { delete (area as { focus?: unknown }).focus; };
  }, [mapa]);
  return null;
}
