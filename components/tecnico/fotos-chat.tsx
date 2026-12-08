"use client";

/**
 * A21 — de onde vêm as fotos do chat no app: a câmera em sequência (a mesma das fotos gerais da OS, com o contador
 * "n de 10" e "Concluir") e a galeria. P-06: o anexo do chat é documento, então a galeria vale mesmo com "Foto somente
 * pela câmera" ligado (`podeGaleria`, lib/tecnico/camera); a conferência do arquivo antigo fica para onde a regra
 * mandar só a câmera. P-20 (g2-21): o botão de fotos abre a câmera direto e a galeria fica dentro dela (o atalho ao
 * lado do disparo); o que vem de lá segue o caminho da galeria do chat (a fila, com a leitura do QR).
 */
import { useEffect, useMemo, useState } from "react";
import type { OrigemFotosChat } from "@/components/chat/botao-fotos";
import { CameraSequencia, cameraAoVivoDisponivel } from "@/components/tecnico/camera-sequencia";
import { useTecnico } from "@/components/tecnico/contexto";
import { MAX_FOTOS_POR_ENVIO, MSG_LIMITE_FOTOS } from "@/lib/chat/lote-fotos";
import { fotoTiradaAgora, MSG_SO_CAMERA, podeGaleria } from "@/lib/tecnico/camera";
import { pedirMovimento } from "@/lib/tecnico/orientacao-foto";

export function useOrigemFotosChat(osNumero: string | null): OrigemFotosChat {
  const { config } = useTecnico();
  const [aoVivo, setAoVivo] = useState(false);
  useEffect(() => { setAoVivo(cameraAoVivoDisponivel()); }, []);
  // P-06: o anexo do chat é documento: a galeria vale sempre (`podeGaleria`)
  const soCamera = !podeGaleria(config, "chat");
  return useMemo<OrigemFotosChat>(() => ({
    galeria: !soCamera,
    galeriaNaCamera: !soCamera,
    // Foto em pé: o sensor é pedido no mesmo toque que abre a câmera (o React desenha a câmera ainda dentro dele)
    camera: aoVivo ? ({ vagas, onFoto, onFechar, onGaleria }) => (void pedirMovimento(),
      <CameraSequencia onde="chat" titulo={osNumero ?? "Chat"} marca={{ osNumero }} onFechar={() => onFechar()} aoEscolherGaleria={onGaleria}
        limite={{ usadas: MAX_FOTOS_POR_ENVIO - vagas, max: MAX_FOTOS_POR_ENVIO, aviso: MSG_LIMITE_FOTOS }}
        passos={[{ chave: "chat", rotulo: "Fotos do chat", varias: true, onFoto }]} />
    ) : null,
    conferir: (f) => (soCamera && !fotoTiradaAgora(f) ? MSG_SO_CAMERA : null),
  }), [aoVivo, soCamera, osNumero]);
}
