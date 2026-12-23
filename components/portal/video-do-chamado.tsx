"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { RefreshCw, Video } from "lucide-react";
import { Button } from "@/components/ui/button";
import { enviarVideo, novoEnvio, problemaDoVideo, type EnvioDeVideo } from "@/lib/portal/enviar-video";

/** O envio do vídeo na página do chamado: escolher (ou gravar), ver o andamento e continuar de onde parou. */
export function VideoDoChamado({ osId, faltou = false }: { osId: string; /** O chamado abriu, mas o vídeo dele não foi */ faltou?: boolean }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const envio = useRef<EnvioDeVideo | null>(null);
  const [porcento, setPorcento] = useState<number | null>(null);
  const [erro, setErro] = useState<string | null>(faltou ? "O chamado foi aberto, mas o vídeo não foi enviado. Envie o vídeo de novo." : null);
  const [enviado, setEnviado] = useState(false);
  const enviando = porcento !== null;

  async function mandar() {
    if (!envio.current || enviando) return;
    setErro(null); setEnviado(false); setPorcento(0);
    const problema = await enviarVideo(osId, envio.current, setPorcento);
    setPorcento(null);
    if (problema) { setErro(problema); return; }
    envio.current = null;
    setEnviado(true);
    router.refresh();
  }
  async function escolher(f: File | undefined) {
    if (!f) return;
    envio.current = null;
    const problema = await problemaDoVideo(f);
    if (problema) { setErro(problema); return; }
    envio.current = novoEnvio(f);
    await mandar();
  }

  return (
    <div className="space-y-2" data-video-do-chamado>
      {erro && <p className="text-sm text-atrasado-texto" role="alert" data-video-erro>{erro}</p>}
      {enviado && <p className="text-sm text-ok-texto" role="status" data-video-enviado>Vídeo enviado. A equipe foi avisada.</p>}
      {enviando && (
        <div role="status" data-video-andamento>
          <p className="text-sm text-ink">Enviando o vídeo: {porcento}%</p>
          <div className="mt-1 h-2 rounded-full bg-surface-page overflow-hidden"><div className="h-full bg-acento transition-all" style={{ width: `${porcento}%` }} /></div>
        </div>
      )}
      <input ref={input} type="file" accept="video/*" className="sr-only" aria-label="Escolher vídeo" tabIndex={-1}
        onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; void escolher(f); }} data-video-arquivo />
      <div className="flex flex-wrap items-center gap-2">
        {erro && envio.current && !enviando && (
          <Button type="button" className="min-h-[44px]" onClick={() => void mandar()} data-video-tentar><RefreshCw className="w-4 h-4" /> Tentar de novo</Button>
        )}
        <Button type="button" variant="outline" className="min-h-[44px]" disabled={enviando} onClick={() => input.current?.click()} data-video-escolher>
          <Video className="w-4 h-4" /> Enviar vídeo
        </Button>
        <span className="text-xs text-ink-muted">Até 40 MB.</span>
      </div>
    </div>
  );
}
