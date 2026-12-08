"use client";

import { Camera, Loader2 } from "lucide-react";

/**
 * Varredura g3-47: o disparo das câmeras ao vivo do app (a do equipamento e a rápida), um só desenho: o da câmera do
 * equipamento, redondo de 80 px, aro branco, fundo translúcido e o ícone da câmera (girando enquanto guarda). Cada
 * câmera continua dona do que o toque faz; os `data-*` dizem qual é.
 */
export function Obturador({ onClick, desabilitado, rotulo, salvando, ...dados }: {
  onClick: () => void;
  desabilitado?: boolean;
  /** O nome lido pelo leitor de tela ("Fotografar: Antes") */
  rotulo: string;
  /** A foto anterior ainda está sendo guardada */
  salvando?: boolean;
} & Record<`data-${string}`, string | boolean | undefined>) {
  return (
    <button type="button" onClick={onClick} disabled={desabilitado} aria-label={rotulo} data-obturador {...dados}
      className="w-20 h-20 rounded-full border-4 border-white bg-white/20 active:bg-white/40 disabled:opacity-40 inline-flex items-center justify-center">
      {salvando ? <Loader2 className="w-7 h-7 animate-spin" aria-hidden /> : <Camera className="w-7 h-7" aria-hidden />}
    </button>
  );
}
