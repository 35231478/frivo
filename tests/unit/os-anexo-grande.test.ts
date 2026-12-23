/** Linha 53 (lista de diferenças com o Field): imagem e vídeo até 50 MB, documento até 10 MB, em partes, com andamento. */
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ENVIO_DIRETO_MAX, MAX_DOCUMENTO, MAX_IMAGEM_VIDEO, MSG_DOCUMENTO_GRANDE, MSG_VIDEO_OS_GRANDE, MSG_VIDEO_OS_TIPO, PARTE_BYTES, PARTES_MAX,
  passouDoLimite, problemaDoAnexo, tipoDoAnexoGrande,
} from "@/lib/os/anexo-tamanho";
import { MSG_SEM_CONEXAO_ENVIO } from "@/lib/anexos-enviar";
import { enviarAnexoDaOs, type EnvioDeAnexo } from "@/lib/os/enviar-anexo";
import { MSG_TIPO_NAO_PERMITIDO } from "@/lib/anexos";
import { PDF, PNG } from "./arquivos-exemplo";

const mp4 = (n: number) => { const b = new Uint8Array(n); b.set([0, 0, 0, 24, ...Buffer.from("ftypisom")]); return b; };
const pdf = (n: number) => { const b = new Uint8Array(n); b.set(PDF.slice(0, Math.min(n, PDF.length))); return b; };
const arquivo = (b: Uint8Array, nome: string, type = "") => new File([b as BlobPart], nome, { type });
const envio = (f: File): EnvioDeAnexo => ({ arquivo: f, envio: "envio-de-teste-0001", proxima: 0 });
const DOC = { id: "d1", nome: "x" };
afterEach(() => vi.unstubAllGlobals());

describe("o tamanho e o tipo do anexo da OS", () => {
  it("vídeo até 50 MB, documento até 10 MB; cada parte cabe no teto da hospedagem", () => {
    expect([passouDoLimite("video/mp4", MAX_IMAGEM_VIDEO), passouDoLimite("video/mp4", MAX_IMAGEM_VIDEO + 1)]).toEqual([null, MSG_VIDEO_OS_GRANDE]);
    expect([passouDoLimite("application/pdf", MAX_DOCUMENTO), passouDoLimite("application/pdf", MAX_DOCUMENTO + 1)]).toEqual([null, MSG_DOCUMENTO_GRANDE]);
    expect(PARTE_BYTES).toBeLessThan(4.5 * 1024 * 1024);
    expect(ENVIO_DIRETO_MAX).toBeLessThan(4.5 * 1024 * 1024);
    expect(PARTES_MAX * PARTE_BYTES).toBeGreaterThanOrEqual(MAX_IMAGEM_VIDEO);
  });
  it("o tipo sai dos bytes: a foto não entra por aqui (pede equipamento e legenda), nem página disfarçada", async () => {
    expect([tipoDoAnexoGrande(mp4(100), "a.mp4"), tipoDoAnexoGrande(PDF, "a.pdf"), tipoDoAnexoGrande(PNG, "a.png")]).toEqual(["video/mp4", "application/pdf", null]);
    expect(await problemaDoAnexo(arquivo(mp4(100), "a.mp4"))).toBeNull();
    expect(await problemaDoAnexo(arquivo(new Uint8Array(Buffer.from("<html><script>1</script>")), "a.mp4"))).toBe(MSG_VIDEO_OS_TIPO);
    expect(await problemaDoAnexo(arquivo(new Uint8Array(Buffer.from("<html><script>1</script>")), "a.pdf"))).toBe(MSG_TIPO_NAO_PERMITIDO);
  });
});

describe("o envio no navegador", () => {
  it("documento pequeno vai num pedido só; vídeo vai sempre em partes", async () => {
    const urls: string[] = [];
    vi.stubGlobal("fetch", async (url: string) => { urls.push(String(url)); return Response.json({ tipo: "documento", documento: DOC }); });
    expect(await enviarAnexoDaOs("os1", envio(arquivo(pdf(1000), "a.pdf")), () => {}, 0)).toEqual({ ok: true, dados: { tipo: "documento", documento: DOC } });
    expect(await enviarAnexoDaOs("os1", envio(arquivo(mp4(1000), "a.mov")), () => {}, 0)).toEqual({ ok: true, dados: { tipo: "documento", documento: DOC } });
    expect(urls[0]).toBe("/api/ordens/os1/anexos");
    expect(urls[1]).toContain("/api/ordens/os1/anexos/partes?");
  });
  it("grande: na ordem, com andamento; a internet cai e o envio continua da parte que faltou", async () => {
    let caiu = true; const partes: string[] = [], andamento: number[] = [];
    vi.stubGlobal("fetch", async (url: string) => {
      const q = new URL(url, "http://x").searchParams, n = Number(q.get("parte"));
      if (n === 1 && caiu) throw new TypeError("rede");
      partes.push(`${n}/${q.get("partes")}`);
      return Response.json(n === 2 ? { documento: DOC } : { recebida: n });
    });
    const e = envio(arquivo(pdf(PARTE_BYTES * 2 + 10), "grande.pdf"));
    expect(await enviarAnexoDaOs("os1", e, (p) => andamento.push(p), 0)).toEqual({ ok: false, erro: MSG_SEM_CONEXAO_ENVIO, tentarDeNovo: true });
    expect(e.proxima).toBe(1);
    caiu = false;
    expect(await enviarAnexoDaOs("os1", e, (p) => andamento.push(p), 0)).toEqual({ ok: true, dados: { tipo: "documento", documento: DOC } });
    expect(partes).toEqual(["0/3", "1/3", "2/3"]);
    expect(andamento.at(-1)).toBe(100);
  });
  it("faltou parte no servidor: recomeça sozinho uma vez; a recusa mostra o motivo", async () => {
    let n = 0;
    vi.stubGlobal("fetch", async () => { n++; return Response.json({ erro: "O arquivo chegou incompleto. Envie de novo.", recomecar: true }, { status: 409 }); });
    expect(await enviarAnexoDaOs("os1", envio(arquivo(mp4(100), "a.mp4")), () => {}, 0)).toEqual({ ok: false, erro: "O arquivo chegou incompleto. Envie de novo.", tentarDeNovo: true });
    expect(n).toBe(2);
  });
});
