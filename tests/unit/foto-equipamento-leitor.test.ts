/**
 * FOTO DO EQUIPAMENTO — o leitor (lib/arquivos/foto-equipamento-ref + foto-equipamento), sem banco:
 *  - o formato de cada valor: data URL antiga, referência "arquivo:<chave>" nova, e o resto (inválido);
 *  - o endereço para o <img>: data URL fica; arquivo vira a rota com o id da foto; inválido some;
 *  - a rota acha a foto pelo id (mesmo depois de reordenar) ou pela posição;
 *  - ler: os dois formatos dão os mesmos bytes; chave de outra empresa, HTML disfarçado e bytes que não são imagem
 *    nunca são lidos; armazenamento desligado ou fora do ar = "indisponível" (503), não "sem foto";
 *  - a resposta: tipo pelos bytes, nosniff, sandbox, cache longo só para "arquivo:".
 */
import { afterEach, describe, expect, it } from "vitest";
import { definirArmazenamento } from "@/lib/arquivos/armazenamento";
import { armazenamentoEmMemoria } from "@/lib/arquivos/memoria";
import { novaChave } from "@/lib/arquivos/chave";
import {
  chaveDaFoto, ehFotoArquivo, formatoDaFoto, fotoDaChave, idDaFotoArquivo, ROTA_FOTO, srcDaFoto, srcsDasFotos,
} from "@/lib/arquivos/foto-equipamento-ref";
import { escolherFoto, fotoEquipamentoComoDataUrl, lerFotoEquipamento, respostaFotoEquipamento } from "@/lib/arquivos/foto-equipamento";
import { HTML, JPEG, PNG, dataUrl } from "./arquivos-exemplo";

afterEach(() => definirArmazenamento(undefined));

const ID = "a".repeat(32);
const CHAVE = `emp_1/equipamento-foto/2027/04/${ID}.jpg`;
const REF = fotoDaChave(CHAVE);
const ANTIGA = dataUrl("image/png", PNG);

describe("o formato de cada foto", () => {
  it("data URL de imagem, arquivo:<chave de foto de equipamento> e o resto", () => {
    expect(formatoDaFoto(ANTIGA)).toBe("data-url");
    expect(formatoDaFoto("data:image/jpeg;name=x.jpg;base64,AAAA")).toBe("data-url");
    expect(formatoDaFoto(REF)).toBe("arquivo");
    expect(formatoDaFoto(fotoDaChave(novaChave("emp_9", "equipamento-foto", "image/jpeg")))).toBe("arquivo");
    // Outro tipo de arquivo, caminho torto, URL, HTML, vazio: inválido
    for (const v of [`arquivo:emp_1/chat/2027/04/${ID}.jpg`, `arquivo:emp_1/equipamento-foto/2027/04/../${ID}.jpg`, "arquivo:", "https://x.com/a.jpg",
      dataUrl("text/html", HTML), "", null, undefined, 42])
      expect(formatoDaFoto(v)).toBe("invalido");
  });
  it("chave e id da foto de arquivo (null para data URL)", () => {
    expect(ehFotoArquivo(REF)).toBe(true);
    expect(chaveDaFoto(REF)).toBe(CHAVE);
    expect(idDaFotoArquivo(REF)).toBe(ID);
    expect(chaveDaFoto(ANTIGA)).toBeNull();
    expect(idDaFotoArquivo(ANTIGA)).toBeNull();
  });
  it("o endereço do <img>: data URL fica, arquivo vira a rota com o id, inválido some", () => {
    const rota = ROTA_FOTO.escritorio("eq 1");
    expect(rota).toBe("/api/equipamentos/eq%201/foto");
    expect(srcDaFoto(ANTIGA, rota)).toBe(ANTIGA);
    expect(srcDaFoto(REF, rota)).toBe(`/api/equipamentos/eq%201/foto?f=${ID}`);
    expect(srcDaFoto("https://evil.example/x.jpg", rota)).toBeNull();
    expect(srcsDasFotos([REF, "lixo", ANTIGA], ROTA_FOTO.portal("e1"))).toEqual([`/api/portal/equipamentos/e1/foto?f=${ID}`, ANTIGA]);
    expect(srcsDasFotos(undefined, rota)).toEqual([]);
  });
});

describe("qual foto a rota serve", () => {
  const outra = fotoDaChave(`emp_1/equipamento-foto/2027/04/${"b".repeat(32)}.jpg`);
  it("pelo id: acha onde estiver; id que saiu da lista = nada", () => {
    expect(escolherFoto([ANTIGA, REF], { f: ID })).toBe(REF);
    expect(escolherFoto([REF, ANTIGA], { f: ID })).toBe(REF); // reordenada
    expect(escolherFoto([outra, ANTIGA], { f: ID })).toBeNull(); // tirada
    expect(escolherFoto([REF], { f: "../x" })).toBeNull();
  });
  it("pela posição, de 0 a 4 (0 = a capa)", () => {
    expect(escolherFoto([REF, ANTIGA], {})).toBe(REF);
    expect(escolherFoto([REF, ANTIGA], { i: "1" })).toBe(ANTIGA);
    expect(escolherFoto([REF, ANTIGA], { i: "9" })).toBeNull();
    expect(escolherFoto(null, { i: 0 })).toBeNull();
  });
});

describe("ler a foto, nos dois formatos", () => {
  it("data URL antiga: lida do banco, com o tipo pelos bytes (mesmo sem armazenamento)", async () => {
    definirArmazenamento(null);
    const r = await lerFotoEquipamento("emp_1", ANTIGA);
    expect(r).toEqual({ ok: true, bytes: PNG, tipo: "image/png" });
    // MIME mentiroso no prefixo: vale o dos bytes
    expect(await lerFotoEquipamento("emp_1", dataUrl("image/png", JPEG))).toMatchObject({ ok: true, tipo: "image/jpeg" });
  });
  it("arquivo: lido do armazenamento, só da empresa dona da chave", async () => {
    const m = armazenamentoEmMemoria();
    m.arquivos.set(CHAVE, { bytes: JPEG, mime: "image/jpeg" });
    definirArmazenamento(m);
    expect(await lerFotoEquipamento("emp_1", REF)).toEqual({ ok: true, bytes: JPEG, tipo: "image/jpeg" });
    expect(await lerFotoEquipamento("emp_2", REF)).toEqual({ ok: false, motivo: "sem-foto" });
    expect(await fotoEquipamentoComoDataUrl("emp_1", REF)).toBe(dataUrl("image/jpeg", JPEG));
    expect(await fotoEquipamentoComoDataUrl("emp_1", ANTIGA)).toBe(ANTIGA);
  });
  it("nunca lê o que não é imagem: HTML disfarçado no banco, bytes estranhos no armazenamento, URL solta", async () => {
    const m = armazenamentoEmMemoria();
    m.arquivos.set(CHAVE, { bytes: HTML, mime: "image/jpeg" });
    definirArmazenamento(m);
    expect(await lerFotoEquipamento("emp_1", dataUrl("image/png", HTML))).toEqual({ ok: false, motivo: "sem-foto" });
    expect(await lerFotoEquipamento("emp_1", REF)).toEqual({ ok: false, motivo: "sem-foto" });
    expect(await lerFotoEquipamento("emp_1", "https://evil.example/a.jpg")).toEqual({ ok: false, motivo: "sem-foto" });
    expect(await lerFotoEquipamento("emp_1", null)).toEqual({ ok: false, motivo: "sem-foto" });
  });
  it("arquivo que sumiu = sem foto; armazenamento desligado ou falhando = indisponível (a foto continua lá)", async () => {
    const m = armazenamentoEmMemoria();
    definirArmazenamento(m);
    expect(await lerFotoEquipamento("emp_1", REF)).toEqual({ ok: false, motivo: "sem-foto" });
    m.arquivos.set(CHAVE, { bytes: JPEG, mime: "image/jpeg" });
    m.falhar.add("ler");
    expect(await lerFotoEquipamento("emp_1", REF)).toEqual({ ok: false, motivo: "indisponivel" });
    definirArmazenamento(null);
    expect(await lerFotoEquipamento("emp_1", REF)).toEqual({ ok: false, motivo: "indisponivel" });
    expect(await fotoEquipamentoComoDataUrl("emp_1", REF)).toBeNull();
  });
});

describe("a resposta da rota", () => {
  it("a imagem com os cabeçalhos de segurança; cache longo só para arquivo (nunca muda)", async () => {
    const m = armazenamentoEmMemoria();
    m.arquivos.set(CHAVE, { bytes: JPEG, mime: "image/jpeg" });
    definirArmazenamento(m);
    const r = await respostaFotoEquipamento("emp_1", REF);
    expect(r.status).toBe(200);
    expect(r.headers.get("content-type")).toBe("image/jpeg");
    expect(r.headers.get("x-content-type-options")).toBe("nosniff");
    expect(r.headers.get("content-security-policy")).toContain("sandbox");
    expect(r.headers.get("cache-control")).toContain("immutable");
    expect(new Uint8Array(await r.arrayBuffer())).toEqual(JPEG);
    const antiga = await respostaFotoEquipamento("emp_1", ANTIGA);
    expect(antiga.headers.get("content-type")).toBe("image/png");
    expect(antiga.headers.get("cache-control")).toBe("private, max-age=86400");
  });
  it("sem foto: 404 sem redirect; outra empresa: 404; indisponível: 503 sem cache", async () => {
    definirArmazenamento(armazenamentoEmMemoria());
    const nada = await respostaFotoEquipamento("emp_1", "https://evil.example/x");
    expect(nada.status).toBe(404);
    expect(nada.headers.get("location")).toBeNull();
    expect((await respostaFotoEquipamento("emp_2", REF)).status).toBe(404);
    definirArmazenamento(null);
    const fora = await respostaFotoEquipamento("emp_1", REF);
    expect(fora.status).toBe(503);
    expect(fora.headers.get("cache-control")).toBe("no-store");
  });
});
