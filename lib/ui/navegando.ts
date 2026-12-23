import { useSyncExternalStore } from "react";

/** Para onde o menu está indo agora (o item clicado, até a tela nova chegar). Um valor só: vale o último toque. */
let destino: string | null = null;
const ouvintes = new Set<() => void>();

export function navegarPara(href: string | null) {
  if (destino === href) return;
  destino = href;
  ouvintes.forEach((f) => f());
}
/** O item que terminou só apaga o próprio aviso: quem tocou em outro no meio do caminho continua esperando o outro */
export function chegou(href: string) { if (destino === href) navegarPara(null); }

const ouvir = (f: () => void) => { ouvintes.add(f); return () => { ouvintes.delete(f); }; };
export const useNavegandoPara = () => useSyncExternalStore(ouvir, () => destino, () => null);
