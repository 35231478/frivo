/**
 * O envio do vídeo no NAVEGADOR: em partes, com novas tentativas quando a internet cai. O `EnvioDeVideo` guarda até onde
 * foi: tocar em "Tentar de novo" continua da parte que faltou, com o mesmo id (não duplica).
 */
import { MSG_VIDEO_GRANDE, MSG_VIDEO_TIPO, VIDEO_MAX_BYTES, VIDEO_PARTE_BYTES, tipoDeVideo } from "@/lib/portal/video";

export interface EnvioDeVideo { arquivo: File; envio: string; proxima: number }
export const novoEnvio = (arquivo: File): EnvioDeVideo => ({ arquivo, envio: crypto.randomUUID(), proxima: 0 });

/** O que impede o vídeo, antes de gastar a internet do cliente. null = pode enviar */
export async function problemaDoVideo(f: File): Promise<string | null> {
  if (f.size > VIDEO_MAX_BYTES) return MSG_VIDEO_GRANDE;
  return tipoDeVideo(new Uint8Array(await f.slice(0, 16).arrayBuffer())) ? null : MSG_VIDEO_TIPO;
}

const TENTATIVAS = 3;
const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));
export const MSG_VIDEO_PAROU = "O envio do vídeo parou. Confira a internet e toque em Tentar de novo.";

/** Envia (ou continua). Devolve null quando terminou, ou a mensagem do que deu errado */
export async function enviarVideo(osId: string, e: EnvioDeVideo, andamento: (porcento: number) => void, pausaMs = 1500, naAbertura = false): Promise<string | null> {
  const partes = Math.max(1, Math.ceil(e.arquivo.size / VIDEO_PARTE_BYTES));
  let recomecou = false;
  while (e.proxima < partes) {
    const n = e.proxima;
    andamento(Math.round((n / partes) * 100));
    const q = new URLSearchParams({ envio: e.envio, parte: String(n), partes: String(partes), nome: e.arquivo.name, ...(naAbertura && { abertura: "1" }) });
    let r: Response | null = null;
    for (let t = 1; t <= TENTATIVAS && !r; t++) {
      r = await fetch(`/api/portal/chamados/${encodeURIComponent(osId)}/video?${q}`, {
        method: "POST", headers: { "Content-Type": "application/octet-stream" }, body: e.arquivo.slice(n * VIDEO_PARTE_BYTES, (n + 1) * VIDEO_PARTE_BYTES),
      }).catch(() => null);
      if (!r && t < TENTATIVAS) await esperar(pausaMs * t);
    }
    if (!r) return MSG_VIDEO_PAROU;
    const j = await r.json().catch(() => ({})) as { erro?: string; id?: string; recomecar?: boolean };
    if (!r.ok) {
      if (j.recomecar && !recomecou) { recomecou = true; e.proxima = 0; continue; }
      return j.erro ?? "O vídeo não foi enviado. Tente de novo.";
    }
    e.proxima = j.id ? partes : n + 1;
  }
  andamento(100);
  return null;
}
