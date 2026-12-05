/**
 * R1 (teste de campo 05/12) — FOTO DO ATENDIMENTO fora do banco (lib/arquivos/foto-atendimento), sem banco:
 *  - gravar com o armazenamento LIGADO (em memória): a foto vai com os mesmos bytes, a miniatura (≤ 320 px, com a
 *    orientação do celular aplicada) vai junto, a linha fica com a chave e a `url` vazia;
 *  - DESLIGADO ou com falha: a foto fica no banco (`url`) e marcada pendente; nada sobra no armazenamento;
 *  - ler: a linha no banco e a linha no armazenamento devolvem o MESMO conteúdo (bytes, data URL, resposta da rota);
 *  - multiempresa: chave de outra empresa nunca é lida (404 na rota, fora do relatório);
 *  - armazenamento fora do ar: 503 na rota e a foto fica de fora do relatório (nunca quebra).
 */
import { afterEach, describe, expect, it } from "vitest";
import sharp from "sharp";
import { definirArmazenamento } from "@/lib/arquivos/armazenamento";
import { armazenamentoEmMemoria } from "@/lib/arquivos/memoria";
import { chaveDaEmpresa, dataUrlDe, sha256Hex } from "@/lib/arquivos/chave";
import { LIMITE_REPASSAR_BYTES } from "@/lib/arquivos/servidor";
import {
  conteudoFotoAtendimento, guardarFotoAtendimento, lerFotoAtendimento, resolverFotosAtendimento, respostaFotoAtendimento,
} from "@/lib/arquivos/foto-atendimento";
import { JPEG as JPEG_SO_CABECALHO, PDF } from "./arquivos-exemplo";

/** Foto EM PÉ (600 × 1000) */
const emPe = async () => new Uint8Array(await sharp({ create: { width: 600, height: 1000, channels: 3, background: "#3a7bd5" } }).jpeg({ quality: 90 }).toBuffer());
/** Foto deitada (1000 × 600) gravada com EXIF "girar 90°" (orientação 6): na tela, fica em pé */
const comExif = async () => new Uint8Array(await sharp({ create: { width: 1000, height: 600, channels: 3, background: "#d53a3a" } }).jpeg({ quality: 90 }).withMetadata({ orientation: 6 }).toBuffer());
const dimensoes = async (b: Uint8Array) => { const m = await sharp(b).metadata(); return [m.width, m.height]; };

afterEach(() => definirArmazenamento(undefined));

describe("guardarFotoAtendimento", () => {
  it("ligado: a foto vai como chegou, a miniatura vai junto; a linha fica com a chave e a url vazia", async () => {
    const mem = armazenamentoEmMemoria();
    definirArmazenamento(mem);
    const foto = await emPe();
    const g = (await guardarFotoAtendimento("e1", foto))!;
    expect(g.campos).toMatchObject({ url: "", arquivoPendente: false, sha256: sha256Hex(foto), tamanho: foto.length });
    expect(g.campos.chaveArquivo).toMatch(/^e1\/atendimento-foto\/\d{4}\/\d{2}\/[0-9a-f]{32}\.jpg$/);
    expect(g.campos.chaveMiniatura).toMatch(/^e1\/atendimento-miniatura\/\d{4}\/\d{2}\/[0-9a-f]{32}\.jpg$/);
    expect(chaveDaEmpresa(g.campos.chaveArquivo, "e1") && chaveDaEmpresa(g.campos.chaveMiniatura, "e1")).toBe(true);
    expect(g.guardados.map((x) => x.chave)).toEqual([g.campos.chaveArquivo, g.campos.chaveMiniatura]);
    // os MESMOS bytes (zoom, IA, proposta); a miniatura pequena e em pé
    expect(sha256Hex(mem.arquivos.get(g.campos.chaveArquivo!)!.bytes)).toBe(sha256Hex(foto));
    const mini = mem.arquivos.get(g.campos.chaveMiniatura!)!.bytes;
    expect(await dimensoes(mini)).toEqual([192, 320]);
    expect(mini.length).toBeLessThan(foto.length);
    expect(mem.arquivos.get(g.campos.chaveArquivo!)!.cacheSegundos).toBeGreaterThan(0);
  });

  it("a miniatura aplica a orientação do celular (EXIF) e sai sem metadados", async () => {
    const mem = armazenamentoEmMemoria();
    definirArmazenamento(mem);
    const g = (await guardarFotoAtendimento("e1", await comExif()))!;
    const mini = mem.arquivos.get(g.campos.chaveMiniatura!)!.bytes;
    expect(await dimensoes(mini)).toEqual([192, 320]);
    expect((await sharp(mini).metadata()).orientation).toBeUndefined();
  });

  it("imagem que o servidor não abre: a foto vai, sem miniatura (a leitura da miniatura cai na própria foto)", async () => {
    const mem = armazenamentoEmMemoria();
    definirArmazenamento(mem);
    const g = (await guardarFotoAtendimento("e1", JPEG_SO_CABECALHO))!;
    expect(g.campos.chaveArquivo).toBeTruthy();
    expect(g.campos.chaveMiniatura).toBeNull();
    expect(g.guardados).toHaveLength(1);
    const m = await lerFotoAtendimento("e1", g.campos, { miniatura: true });
    expect(m.ok && sha256Hex(m.bytes)).toBe(sha256Hex(JPEG_SO_CABECALHO));
  });

  it("desligado: a foto vai para o banco como hoje (data URL pelo tipo real) e fica pendente", async () => {
    definirArmazenamento(null);
    const foto = await emPe();
    const g = (await guardarFotoAtendimento("e1", foto))!;
    expect(g.campos).toEqual({ url: dataUrlDe("image/jpeg", foto), chaveArquivo: null, chaveMiniatura: null, sha256: null, tamanho: foto.length, arquivoPendente: true });
    expect(g.guardados).toEqual([]);
  });

  it.each(["gravar", "ler", "corromper"] as const)("falha ao %s: banco e pendente, nada sobra no armazenamento", async (falha) => {
    const mem = armazenamentoEmMemoria();
    definirArmazenamento(mem);
    mem.falhar.add(falha);
    const g = (await guardarFotoAtendimento("e1", await emPe()))!;
    expect(g.campos.arquivoPendente).toBe(true);
    expect(g.campos.url).toMatch(/^data:image\/jpeg;base64,/);
    expect(mem.arquivos.size).toBe(0);
  });

  it("não é imagem: null (nada é gravado)", async () => {
    const mem = armazenamentoEmMemoria();
    definirArmazenamento(mem);
    expect(await guardarFotoAtendimento("e1", PDF)).toBeNull();
    expect(mem.arquivos.size).toBe(0);
  });
});

describe("leitura: a linha no banco e a linha no armazenamento dão o mesmo conteúdo", () => {
  async function duasLinhas() {
    const foto = await emPe();
    definirArmazenamento(null);
    const noBanco = (await guardarFotoAtendimento("e1", foto))!.campos;
    const mem = armazenamentoEmMemoria();
    definirArmazenamento(mem);
    const fora = (await guardarFotoAtendimento("e1", foto))!.campos;
    return { foto, noBanco, fora, mem };
  }

  it("bytes, data URL e resolvedor", async () => {
    const { foto, noBanco, fora } = await duasLinhas();
    for (const l of [noBanco, fora]) {
      const r = await lerFotoAtendimento("e1", l);
      expect(r.ok && [r.tipo, sha256Hex(r.bytes)]).toEqual(["image/jpeg", sha256Hex(foto)]);
      expect(await conteudoFotoAtendimento("e1", l)).toBe(noBanco.url);
    }
    const prontas = await resolverFotosAtendimento("e1", [{ id: "b", ...noBanco }, { id: "f", ...fora }]);
    expect(prontas.map((l) => [l.id, l.url])).toEqual([["b", noBanco.url], ["f", noBanco.url]]);
  });

  it("a miniatura: a do armazenamento, ou gerada na hora para a linha do banco (as duas ≤ 320 px, em pé)", async () => {
    const { noBanco, fora, mem } = await duasLinhas();
    const a = await lerFotoAtendimento("e1", fora, { miniatura: true });
    expect(a.ok && sha256Hex(a.bytes)).toBe(sha256Hex(mem.arquivos.get(fora.chaveMiniatura!)!.bytes));
    const b = await lerFotoAtendimento("e1", noBanco, { miniatura: true });
    expect(b.ok && b.tipo).toBe("image/jpeg");
    expect(b.ok && (await dimensoes(b.bytes))).toEqual([192, 320]);
  });

  it("a resposta da rota: mesmos bytes e cabeçalhos de segurança; a do armazenamento com cache longo", async () => {
    const { foto, noBanco, fora } = await duasLinhas();
    for (const l of [noBanco, fora]) {
      const r = await respostaFotoAtendimento("e1", l);
      expect(r.status).toBe(200);
      expect(sha256Hex(new Uint8Array(await r.arrayBuffer()))).toBe(sha256Hex(foto));
      expect([r.headers.get("Content-Type"), r.headers.get("X-Content-Type-Options"), r.headers.get("Content-Security-Policy")])
        .toEqual(["image/jpeg", "nosniff", "default-src 'none'; sandbox"]);
    }
    expect((await respostaFotoAtendimento("e1", fora)).headers.get("Cache-Control")).toMatch(/immutable/);
    const mini = await respostaFotoAtendimento("e1", fora, { miniatura: true });
    expect(mini.status).toBe(200);
    expect(Number(mini.headers.get("Content-Length"))).toBeLessThan(foto.length);
  });

  it("foto grande no armazenamento vai ao endereço assinado (que abre só agora)", async () => {
    const { fora, mem } = await duasLinhas();
    const r = await respostaFotoAtendimento("e1", { ...fora, tamanho: LIMITE_REPASSAR_BYTES + 1 });
    expect(r.status).toBe(302);
    expect(mem.abrirEndereco(r.headers.get("Location")!)).toBeTruthy();
    expect(mem.abrirEndereco(r.headers.get("Location")!, Date.now() + 10 * 60_000)).toBeNull();
  });

  it("multiempresa: a chave de outra empresa nunca é lida (404, fora do relatório, sem endereço assinado)", async () => {
    const { fora } = await duasLinhas();
    expect(await lerFotoAtendimento("e2", fora)).toEqual({ ok: false, motivo: "sem-foto" });
    expect(await lerFotoAtendimento("e2", fora, { miniatura: true })).toEqual({ ok: false, motivo: "sem-foto" });
    expect((await respostaFotoAtendimento("e2", fora)).status).toBe(404);
    expect((await respostaFotoAtendimento("e2", { ...fora, tamanho: LIMITE_REPASSAR_BYTES + 1 })).status).toBe(404);
    expect(await conteudoFotoAtendimento("e2", fora)).toBeNull();
    expect(await resolverFotosAtendimento("e2", [fora])).toEqual([]);
  });

  it("armazenamento fora do ar: 503 na rota; o relatório segue sem aquela foto; a do banco continua", async () => {
    const { noBanco, fora, mem } = await duasLinhas();
    mem.falhar.add("ler");
    expect((await respostaFotoAtendimento("e1", fora)).status).toBe(503);
    definirArmazenamento(null);
    expect(await lerFotoAtendimento("e1", fora)).toEqual({ ok: false, motivo: "indisponivel" });
    const prontas = await resolverFotosAtendimento("e1", [{ id: "b", ...noBanco }, { id: "f", ...fora }]);
    expect(prontas.map((l) => l.id)).toEqual(["b"]);
  });

  it("conteúdo que não é imagem (gravado no passado) nunca é servido", async () => {
    const l = { url: dataUrlDe("image/png", new TextEncoder().encode("<svg onload=alert(1)>")), chaveArquivo: null };
    expect((await respostaFotoAtendimento("e1", l)).status).toBe(404);
  });
});
