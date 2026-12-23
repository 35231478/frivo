/** Vídeo do chamado (portal): o tipo pelos bytes, o envio em partes que continua de onde parou e as telas. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { MSG_VIDEO_GRANDE, MSG_VIDEO_TIPO, VIDEO_MAX_BYTES, VIDEO_MAX_PARTES, VIDEO_PARTE_BYTES, pareceVideo, tipoDeVideo } from "@/lib/portal/video";
import { MSG_VIDEO_PAROU, enviarVideo, problemaDoVideo, type EnvioDeVideo } from "@/lib/portal/enviar-video";

const caixa = (marca: string) => new Uint8Array([0, 0, 0, 24, ...Buffer.from("ftyp"), ...Buffer.from(marca), 0, 0, 0, 0]);
const video = (tamanho: number) => { const b = new Uint8Array(tamanho); b.set(caixa("isom")); return new File([b], "ar.mp4", { type: "video/mp4" }); };
const envio = (tamanho: number): EnvioDeVideo => ({ arquivo: video(tamanho), envio: "envio-de-teste-0001", proxima: 0 });
afterEach(() => vi.unstubAllGlobals());

describe("tipo do vídeo pelos bytes", () => {
  it("MP4, MOV, 3GP e WEBM passam; foto do iPhone, áudio e página disfarçada não", () => {
    expect(["isom", "mp42", "avc1", "qt  ", "3gp5"].map((m) => tipoDeVideo(caixa(m)))).toEqual(["video/mp4", "video/mp4", "video/mp4", "video/quicktime", "video/3gpp"]);
    expect(tipoDeVideo(new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, ...new Array(12).fill(0)]))).toBe("video/webm");
    expect([caixa("heic"), caixa("M4A "), new Uint8Array(Buffer.from("<html><script>alert(1)</script>")), new Uint8Array(3)].map(tipoDeVideo)).toEqual([null, null, null, null]);
  });
  it("a tela recusa o grande e o que não é vídeo antes de gastar a internet", async () => {
    expect(await problemaDoVideo(video(1000))).toBeNull();
    expect(await problemaDoVideo({ size: VIDEO_MAX_BYTES + 1 } as File)).toBe(MSG_VIDEO_GRANDE);
    expect(await problemaDoVideo(new File(["texto qualquer aqui"], "x.mp4"))).toBe(MSG_VIDEO_TIPO);
    expect([pareceVideo({ type: "", name: "IMG_1.MOV" }), pareceVideo({ type: "image/jpeg", name: "a.jpg" })]).toEqual([true, false]);
    expect(VIDEO_PARTE_BYTES).toBeLessThan(4.5 * 1024 * 1024); // o teto do corpo na hospedagem
    expect(VIDEO_MAX_PARTES * VIDEO_PARTE_BYTES).toBeGreaterThanOrEqual(VIDEO_MAX_BYTES);
  });
});

it("limite de vídeos: de 1 a 100, inteiro", async () => {
  const { limiteDeVideosSchema: l } = await import("@/lib/portal/limite-video");
  expect([1, 5, 100].every((n) => l.safeParse(n).success)).toBe(true);
  expect([0, -1, 101, 1.5, null, "5", NaN].some((n) => l.safeParse(n).success)).toBe(false);
});

describe("envio em partes", () => {
  it("manda na ordem, com o mesmo id, e informa o andamento", async () => {
    const partes: string[] = [], andamento: number[] = [];
    vi.stubGlobal("fetch", async (url: string) => { const q = new URL(url, "http://x").searchParams; partes.push(`${q.get("parte")}/${q.get("partes")}`); return Response.json(q.get("parte") === "2" ? { id: "a1" } : { recebida: 1 }); });
    expect(await enviarVideo("os1", envio(VIDEO_PARTE_BYTES * 2 + 10), (n) => andamento.push(n), 0)).toBeNull();
    expect(partes).toEqual(["0/3", "1/3", "2/3"]);
    expect(andamento).toEqual([0, 33, 67, 100]);
  });
  it("a internet cai no meio: avisa, e tentar de novo continua da parte que faltou", async () => {
    let caiu = true; const partes: string[] = [];
    vi.stubGlobal("fetch", async (url: string) => { const n = new URL(url, "http://x").searchParams.get("parte")!; if (n === "1" && caiu) throw new TypeError("rede"); partes.push(n); return Response.json(n === "1" ? { id: "a1" } : { recebida: 0 }); });
    const e = envio(VIDEO_PARTE_BYTES + 10);
    expect(await enviarVideo("os1", e, () => {}, 0)).toBe(MSG_VIDEO_PAROU);
    expect(e.proxima).toBe(1);
    caiu = false;
    expect(await enviarVideo("os1", e, () => {}, 0)).toBeNull();
    expect(partes).toEqual(["0", "1"]);
  });
  it("o servidor perdeu uma parte: recomeça sozinho uma vez só; a recusa mostra o motivo", async () => {
    let n = 0;
    vi.stubGlobal("fetch", async () => { n++; return Response.json({ erro: "O vídeo chegou incompleto. Envie de novo.", recomecar: true }, { status: 409 }); });
    expect(await enviarVideo("os1", envio(100), () => {}, 0)).toBe("O vídeo chegou incompleto. Envie de novo.");
    expect(n).toBe(2);
  });
});
