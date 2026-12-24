/**
 * FRIVO IA › MANUAIS: o envio no NAVEGADOR, com andamento. Até 3 MB, um pedido só; acima, em partes direto para o
 * armazenamento, com novas tentativas quando a internet cai. O `EnvioDeManual` guarda até onde foi: "Tentar de novo"
 * continua da parte que faltou, com o mesmo id (não duplica).
 */
import { identificarTipo } from "@/lib/anexos";
import { BYTES_PARTE, MAX_BYTES_PDF, MAX_BYTES_TABELA, MSG } from "@/lib/manuais/regras";
import type { ManualEnviado } from "@/lib/manuais/servidor";

export interface EnvioDeManual { arquivo: File; marca: string; modelo: string; envio: string; proxima: number }
export const novoEnvio = (arquivo: File, marca: string, modelo: string): EnvioDeManual => ({ arquivo, marca, modelo, envio: crypto.randomUUID(), proxima: 0 });

/** 0 a 100 enquanto o arquivo sobe; "lendo" quando ele já chegou e o servidor lê as páginas */
export type Andamento = number | "lendo";
export type ResultadoManual = { ok: true; dados: ManualEnviado } | { ok: false; erro: string; tentar: boolean };

/** O que impede o arquivo, antes de gastar a internet. null = pode enviar */
export async function problemaDoArquivo(f: File): Promise<string | null> {
  if (!f.size) return "Arquivo vazio. Envie outro.";
  const pdf = identificarTipo(new Uint8Array(await f.slice(0, 32).arrayBuffer())) === "application/pdf";
  if (pdf) return f.size > MAX_BYTES_PDF ? MSG.pdfGrande : null;
  if (/\.(xlsx?|ods)$/i.test(f.name)) return MSG.planilha;
  if (!/\.(csv|txt)$/i.test(f.name)) return MSG.tipo;
  return f.size > MAX_BYTES_TABELA ? MSG.tabelaGrande : null;
}

type Resposta = { status: number; corpo: any };

/** Um pedido com o andamento do que já subiu (o fetch não informa). null: sem conexão */
function pedir(url: string, corpo: XMLHttpRequestBodyInit, tipo: string | null, subiu: (bytes: number) => void): Promise<Resposta | null> {
  return new Promise((ok) => {
    const x = new XMLHttpRequest();
    x.open("POST", url);
    if (tipo) x.setRequestHeader("Content-Type", tipo);
    x.upload.onprogress = (e) => subiu(e.loaded);
    x.onload = () => { let j: any = null; try { j = JSON.parse(x.responseText); } catch { /* a hospedagem respondeu com uma página */ } ok({ status: x.status, corpo: j }); };
    x.onerror = () => ok(null); x.onabort = () => ok(null); x.ontimeout = () => ok(null);
    x.send(corpo);
  });
}

const TENTATIVAS = 3;
const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));
const erroDe = (r: Resposta): ResultadoManual => ({
  ok: false, erro: typeof r.corpo?.erro === "string" ? r.corpo.erro : MSG.naoGravado, tentar: r.status >= 500 || r.status === 429,
});
const pronto = (r: Resposta) => r.status >= 200 && r.status < 300 && Array.isArray(r.corpo?.manuais);

/** Envia (ou continua) */
export async function enviarManualDaTela(e: EnvioDeManual, andamento: (a: Andamento) => void, pausaMs = 1500): Promise<ResultadoManual> {
  const total = e.arquivo.size;
  const mostrar = (bytes: number) => { const p = Math.min(100, Math.floor((bytes / total) * 100)); andamento(p >= 100 ? "lendo" : p); };

  if (total <= BYTES_PARTE) {
    const form = new FormData();
    form.set("marca", e.marca); form.set("modelo", e.modelo); form.set("arquivo", e.arquivo);
    mostrar(0);
    const r = await pedir("/api/manuais", form, null, mostrar);
    if (!r) return { ok: false, erro: MSG.parou, tentar: true };
    return pronto(r) ? { ok: true, dados: r.corpo } : erroDe(r);
  }

  const partes = Math.ceil(total / BYTES_PARTE);
  for (let recomecou = false; ;) {
    while (e.proxima < partes) {
      const n = e.proxima, antes = n * BYTES_PARTE;
      // a última parte só conta como "lendo" quando o servidor confirma todas
      const subiu = (b: number) => andamento(Math.min(99, Math.floor(((antes + b) / total) * 100)));
      subiu(0);
      const q = new URLSearchParams({ envio: e.envio, parte: String(n), partes: String(partes) });
      let r: Resposta | null = null;
      for (let t = 1; t <= TENTATIVAS && !r; t++) {
        r = await pedir(`/api/manuais/partes?${q}`, e.arquivo.slice(antes, antes + BYTES_PARTE), "application/octet-stream", subiu);
        if (!r && t < TENTATIVAS) await esperar(pausaMs * t);
      }
      if (!r) return { ok: false, erro: MSG.parou, tentar: true };
      if (r.status !== 200) return erroDe(r);
      e.proxima = n + 1;
    }
    andamento("lendo");
    const r = await pedir("/api/manuais/concluir", JSON.stringify({
      envio: e.envio, partes, nomeArquivo: e.arquivo.name, marca: e.marca, modelo: e.modelo,
    }), "application/json", () => {});
    if (!r) return { ok: false, erro: MSG.parou, tentar: true };
    if (r.corpo?.recomecar && !recomecou) { recomecou = true; e.proxima = 0; continue; }
    return pronto(r) ? { ok: true, dados: r.corpo } : erroDe(r);
  }
}
