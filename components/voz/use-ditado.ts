"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";

/* O DITADO (voz → texto), saído de components/tecnico/captura para o painel usar também (a pergunta por voz da
 * Frivo IA, Fase 9) sem carregar a câmera e o GPS do app do técnico. O comportamento é o mesmo. */

export type Reconhecedor = { lang: string; interimResults: boolean; continuous: boolean; start(): void; stop(): void; onresult: ((e: any) => void) | null; onend: (() => void) | null; onerror: ((e: any) => void) | null };
export const ctorReconhecedor = (): (new () => Reconhecedor) | null =>
  typeof window === "undefined" ? null : ((window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition ?? null);

/** O reconhecimento de voz não aparece nem some com a página aberta: nada a acompanhar */
const semMudanca = () => () => {};

/**
 * O DITADO (voz → texto), um jeito só para todo campo de texto do app: o reconhecimento do aparelho em pt-BR,
 * somando o que foi falado ao que já estava escrito. Sem sinal (o reconhecimento do navegador precisa de internet)
 * ou sem suporte, `pode` é falso e o botão não aparece: o campo segue no teclado.
 */
export function useDitado({ texto, aoMudar, aoFim, desabilitado, semSinal = "Sem sinal para ditar: digite.", continuo }: {
  texto: string; aoMudar: (t: string) => void; /** `falhou` = o ditado parou por erro (sinal, microfone): o texto pode estar pela metade */ aoFim?: (t: string, falhou: boolean) => void; desabilitado?: boolean;
  /** O aviso quando o sinal cai no meio do ditado (o campo com gravação oferece o áudio) */ semSinal?: string;
  /** Ouve até tocar de novo (o relato longo do "Contar o que foi feito"); ausente = para na primeira pausa */ continuo?: boolean;
}) {
  const [ouvindo, setOuvindo] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const [online, setOnline] = useState(true);
  const rec = useRef<Reconhecedor | null>(null);
  useEffect(() => {
    const atualizar = () => setOnline(navigator.onLine !== false);
    atualizar();
    window.addEventListener("online", atualizar); window.addEventListener("offline", atualizar);
    return () => { window.removeEventListener("online", atualizar); window.removeEventListener("offline", atualizar); rec.current?.stop(); };
  }, []);
  // A página pronta do servidor sai sem o microfone, e a primeira pintura no navegador é igual a ela: o botão entra logo depois
  const temVoz = useSyncExternalStore(semMudanca, () => !!ctorReconhecedor(), () => false);
  const Ctor = temVoz ? ctorReconhecedor() : null;
  const pode = !!Ctor && online && !desabilitado;

  function iniciar() {
    if (!Ctor) return;
    setAviso(null);
    const r = new Ctor();
    r.lang = "pt-BR"; r.interimResults = true; r.continuous = !!continuo;
    const antes = texto.trim();
    let ultimo = texto, falhou = false;
    r.onresult = (e: any) => {
      let falado = "";
      for (let i = 0; i < e.results.length; i++) falado += e.results[i][0].transcript;
      ultimo = [antes, falado.trim()].filter(Boolean).join(" ");
      aoMudar(ultimo);
    };
    r.onerror = (e: any) => {
      falhou = true;
      setAviso(e?.error === "network" ? semSinal : e?.error === "not-allowed" ? "Libere o microfone para ditar." : "Não entendi. Tente de novo ou digite.");
    };
    r.onend = () => { setOuvindo(false); rec.current = null; aoFim?.(ultimo, falhou); };
    rec.current = r;
    setOuvindo(true);
    r.start();
  }
  const alternar = () => (ouvindo ? rec.current?.stop() : iniciar());
  return { pode, ouvindo, alternar, aviso, setAviso, online, suportado: !!Ctor };
}
