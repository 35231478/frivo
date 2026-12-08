"use client";

/**
 * A guarda da câmera rápida de uma atividade, separada da câmera (components/tecnico/camera-rapida): a tela da OS lê as
 * fotos a identificar sempre, e a câmera em si (com o leitor de QR) só carrega quando abre (velocidade, g2-71).
 */
import { useEffect, useMemo, useState } from "react";
import { useTecnico } from "@/components/tecnico/contexto";
import { EVENTO_RAPIDA, guardaDo } from "@/lib/tecnico/offline/rapida";
import { SESSAO_VAZIA, type SessaoRapida } from "@/lib/tecnico/camera-rapida";

/** A guarda da câmera rápida desta atividade (fotos ainda sem equipamento), relida a cada mudança. */
export function useRapida(atividadeId: string) {
  const { motor } = useTecnico();
  const guarda = useMemo(() => (motor ? guardaDo(motor.banco) : null), [motor]);
  const [sessao, setSessao] = useState<SessaoRapida>(SESSAO_VAZIA);
  const [carregada, setCarregada] = useState(false);
  useEffect(() => {
    if (!guarda) return;
    let vivo = true;
    const ler = () => { void guarda.sessao(atividadeId).then((s) => { if (vivo) { setSessao(s); setCarregada(true); } }); };
    ler();
    window.addEventListener(EVENTO_RAPIDA, ler);
    return () => { vivo = false; window.removeEventListener(EVENTO_RAPIDA, ler); };
  }, [guarda, atividadeId]);
  return { guarda, sessao, carregada };
}
