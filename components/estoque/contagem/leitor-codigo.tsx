"use client";

import { useEffect, useRef, useState } from "react";
import { AlertCircle, Loader2 } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { abrirCamera, lerQrDoVideo, motivoSemCamera, pararCamera, MSG_SEM_API_CAMERA } from "@/lib/qr/leitor";
import { detectorDeBarras } from "@/lib/estoque/leitor-codigo";

/**
 * Câmera para ler o código de barras (ou o QR) do produto. Lê uma vez e fecha. Sem o detector de barras do navegador
 * (iPhone), lê só QR e avisa — a busca por nome ou código continua na tela.
 */
export function LeitorCodigo({ onLer, onFechar }: { onLer: (codigo: string) => void; onFechar: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const aoLer = useRef(onLer);
  useEffect(() => { aoLer.current = onLer; }, [onLer]);
  const [fase, setFase] = useState<"abrindo" | "lendo" | "erro">("abrindo");
  const [aviso, setAviso] = useState("");
  const [soQr, setSoQr] = useState(false);

  useEffect(() => {
    let cancelado = false, lido = false;
    let stream: MediaStream | null = null;
    let relogio: ReturnType<typeof setTimeout> | null = null;
    const canvas = document.createElement("canvas");
    (async () => {
      const barras = await detectorDeBarras();
      if (cancelado) return;
      setSoQr(!barras);
      try { stream = await abrirCamera(); } catch (e) {
        if (cancelado) return;
        setAviso((e as { name?: string })?.name === "SemApiCamera" ? MSG_SEM_API_CAMERA : motivoSemCamera(e));
        setFase("erro");
        return;
      }
      const v = video.current;
      if (cancelado || !v) { pararCamera(stream); return; }
      v.srcObject = stream; v.setAttribute("playsinline", ""); v.muted = true;
      try { await v.play(); } catch { /* o laço confere */ }
      setFase("lendo");
      const ler = async () => {
        if (cancelado || lido) return;
        let valor: string | null = null;
        if (v.readyState >= 2 && v.videoWidth > 0) {
          try { valor = barras ? await barras(v) : lerQrDoVideo(v, canvas); } catch { valor = null; }
        }
        if (valor && !cancelado) { lido = true; navigator.vibrate?.(40); aoLer.current(valor); return; }
        relogio = setTimeout(ler, 150);
      };
      void ler();
    })();
    return () => { cancelado = true; if (relogio) clearTimeout(relogio); pararCamera(stream); };
  }, []);

  return (
    // Modal da casa em folha (sobe da base no celular): Esc, X, foco preso e voltar do aparelho fecham a câmera
    <Modal aberto onFechar={onFechar} titulo="Ler código" tamanho="sm" folha>
        <div className="space-y-3" data-leitor-codigo data-fase={fase}>
          {fase !== "erro" && (
            <div className="relative rounded-card overflow-hidden bg-black aspect-[4/3]">
              <video ref={video} className="w-full h-full object-cover" muted playsInline autoPlay />
              <div className="absolute inset-x-6 top-1/3 bottom-1/3 border-2 border-white/70 rounded-lg pointer-events-none" />
              {fase === "abrindo" && <div className="absolute inset-0 flex items-center justify-center"><Loader2 className="w-6 h-6 animate-spin text-white/80" /></div>}
            </div>
          )}
          {soQr && fase !== "erro" && <p className="text-xs text-ink-muted" data-so-qr>Este aparelho lê só QR. Para código de barras, pesquise pelo nome ou digite o código.</p>}
          {aviso && <p role="alert" className="text-sm text-atencao-texto bg-atencao-claro rounded-card px-3 py-2 flex items-start gap-2"><AlertCircle className="w-4 h-4 shrink-0 mt-0.5" /> {aviso}</p>}
        </div>
    </Modal>
  );
}
