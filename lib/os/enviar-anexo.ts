/**
 * O envio do anexo da OS no NAVEGADOR (documento ou vídeo). Pequeno: um pedido só. Grande: em partes, com novas tentativas
 * quando a internet cai; o `EnvioDeAnexo` guarda até onde foi, e "Tentar de novo" continua da parte que faltou, com o
 * mesmo id (não duplica).
 */
import { enviarArquivo, MSG_SEM_CONEXAO_ENVIO, type ResultadoEnvio } from "@/lib/anexos-enviar";
import { ENVIO_DIRETO_MAX, PARTE_BYTES } from "@/lib/os/anexo-tamanho";
import type { DocumentoGaleria } from "@/lib/os/galeria";
import { pareceVideo } from "@/lib/portal/video";

export interface EnvioDeAnexo { arquivo: File; envio: string; proxima: number }
export const novoEnvioDeAnexo = (arquivo: File): EnvioDeAnexo => ({ arquivo, envio: crypto.randomUUID(), proxima: 0 });

/** O que a rota devolve, no formato do envio de anexos (components/anexos/envio) */
export type AnexoDaOsEnviado = { tipo: string; documento: DocumentoGaleria };

const TENTATIVAS = 3;
const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));
const MSG_NAO_ENVIADO = "Não foi possível enviar o arquivo. Tente de novo.";

type Resposta = Partial<AnexoDaOsEnviado> & { erro?: string; recomecar?: boolean };

export async function enviarAnexoDaOs(osId: string, e: EnvioDeAnexo, andamento: (porcento: number) => void, pausaMs = 1500): Promise<ResultadoEnvio<AnexoDaOsEnviado>> {
  const base = `/api/ordens/${encodeURIComponent(osId)}/anexos`;
  andamento(0);
  // O vídeo vai sempre em partes: a rota de um pedido só recusa vídeo
  if (e.arquivo.size <= ENVIO_DIRETO_MAX && !pareceVideo(e.arquivo)) {
    const r = await enviarArquivo<AnexoDaOsEnviado>(base, e.arquivo);
    if (r.ok) andamento(100);
    return r;
  }
  const partes = Math.max(1, Math.ceil(e.arquivo.size / PARTE_BYTES));
  let recomecou = false;
  while (e.proxima < partes) {
    const n = e.proxima;
    andamento(Math.round((n / partes) * 100));
    const q = new URLSearchParams({ envio: e.envio, parte: String(n), partes: String(partes), nome: e.arquivo.name });
    let r: Response | null = null;
    for (let t = 1; t <= TENTATIVAS && !r; t++) {
      r = await fetch(`${base}/partes?${q}`, {
        method: "POST", headers: { "Content-Type": "application/octet-stream" }, body: e.arquivo.slice(n * PARTE_BYTES, (n + 1) * PARTE_BYTES),
      }).catch(() => null);
      if (!r && t < TENTATIVAS) await esperar(pausaMs * t);
    }
    if (!r) return { ok: false, erro: MSG_SEM_CONEXAO_ENVIO, tentarDeNovo: true };
    const j = await r.json().catch(() => ({})) as Resposta;
    if (!r.ok) {
      if (j.recomecar && !recomecou) { recomecou = true; e.proxima = 0; continue; }
      return { ok: false, erro: j.erro ?? MSG_NAO_ENVIADO, tentarDeNovo: r.status >= 500 || !!j.recomecar };
    }
    if (j.documento) { andamento(100); return { ok: true, dados: { tipo: "documento", documento: j.documento } }; }
    e.proxima = n + 1;
  }
  return { ok: false, erro: MSG_NAO_ENVIADO, tentarDeNovo: true };
}
