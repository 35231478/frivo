"use client";

/**
 * A21 — de onde vêm as fotos do chat no app: a câmera em sequência (a mesma das fotos gerais da OS, com o contador
 * "n de 10" e "Concluir") e a galeria, que segue a configuração da empresa: "Foto somente pela câmera" ligado, não há
 * galeria, e o arquivo antigo que a câmera do sistema devolver é recusado (como nas outras fotos do app).
 */
import { useEffect, useMemo, useState } from "react";
import type { OrigemFotosChat } from "@/components/chat/botao-fotos";
import { CameraSequencia, cameraAoVivoDisponivel } from "@/components/tecnico/camera-sequencia";
import { useTecnico } from "@/components/tecnico/contexto";
import { MAX_FOTOS_POR_ENVIO, MSG_LIMITE_FOTOS } from "@/lib/chat/lote-fotos";
import { fotoTiradaAgora, MSG_SO_CAMERA } from "@/lib/tecnico/camera";
import { pedirMovimento } from "@/lib/tecnico/orientacao-foto";

export function useOrigemFotosChat(osNumero: string | null): OrigemFotosChat {
  const { config } = useTecnico();
  const [aoVivo, setAoVivo] = useState(false);
  useEffect(() => { setAoVivo(cameraAoVivoDisponivel()); }, []);
  const soCamera = config.fotoSomenteCamera;
  return useMemo<OrigemFotosChat>(() => ({
    galeria: !soCamera,
    // Foto em pé: o sensor é pedido no mesmo toque que abre a câmera (o React desenha a câmera ainda dentro dele)
    camera: aoVivo ? ({ vagas, onFoto, onFechar }) => (void pedirMovimento(),
      <CameraSequencia titulo={osNumero ?? "Chat"} marca={{ osNumero }} onFechar={() => onFechar()}
        limite={{ usadas: MAX_FOTOS_POR_ENVIO - vagas, max: MAX_FOTOS_POR_ENVIO, aviso: MSG_LIMITE_FOTOS }}
        passos={[{ chave: "chat", rotulo: "Fotos do chat", varias: true, onFoto }]} />
    ) : null,
    conferir: (f) => (soCamera && !fotoTiradaAgora(f) ? MSG_SO_CAMERA : null),
  }), [aoVivo, soCamera, osNumero]);
}
