/**
 * Varredura de documentos (PR 7b), DOC-83 — o documento e o relatório mensal do PMOC guardados pelo conteúdo:
 *  - a mesma versão (gerador + modelo + anexos) não gera de novo; dois pedidos ao mesmo tempo, uma geração só;
 *  - mudou o modelo ou o anexo, muda a versão; falhou, nada fica guardado;
 *  - a resposta do link leva a versão como ETag e devolve 304 para quem já tem o arquivo; sem o pedido (rotas internas),
 *    como antes ("private, no-store", sem ETag).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { esquecerPdfsGuardados, pdfPeloConteudo, versaoDoConteudo } from "@/lib/pdf-pelo-conteudo";
import { respostaPdf } from "@/lib/pmoc-documento-server";

const pdf = (n: number) => ({ bytes: new Uint8Array([37, 80, 68, 70, n]), nomeArquivo: "PMOC 2027 — Hospital.pdf" });

describe("DOC-83: PDF pelo conteúdo", () => {
  beforeEach(() => esquecerPdfsGuardados());

  it("a versão muda com o gerador, o modelo e o anexo; não muda com o mesmo conteúdo", () => {
    const m = { nome: "PMOC 2027", geradoEm: "08/12/2026", linhas: [1, 2] };
    const v = versaoDoConteudo("g1", m, [new Uint8Array([1])]);
    expect(versaoDoConteudo("g1", { ...m }, [new Uint8Array([1])])).toBe(v);
    expect(versaoDoConteudo("g2", m, [new Uint8Array([1])])).not.toBe(v);
    expect(versaoDoConteudo("g1", { ...m, geradoEm: "09/12/2026" }, [new Uint8Array([1])])).not.toBe(v);
    expect(versaoDoConteudo("g1", m, [new Uint8Array([2])])).not.toBe(v);
    expect(versaoDoConteudo("g1", m, [null])).not.toBe(v);
  });

  it("a mesma versão gera uma vez só, mesmo com dois pedidos ao mesmo tempo", async () => {
    const gerar = vi.fn(async () => pdf(1));
    const [a, b] = await Promise.all([pdfPeloConteudo("v1", gerar), pdfPeloConteudo("v1", gerar)]);
    const c = await pdfPeloConteudo("v1", gerar);
    expect(gerar).toHaveBeenCalledTimes(1);
    expect([a.bytes, b.bytes, c.bytes].every((x) => x[4] === 1)).toBe(true);
    await pdfPeloConteudo("v2", async () => pdf(2));
    expect((await pdfPeloConteudo("v2", gerar)).bytes[4]).toBe(2);
    expect(gerar).toHaveBeenCalledTimes(1);
  });

  it("a geração que falhou não fica guardada: o próximo pedido gera de novo", async () => {
    await expect(pdfPeloConteudo("vx", async () => { throw new Error("falhou"); })).rejects.toThrow("falhou");
    const gerar = vi.fn(async () => pdf(3));
    expect((await pdfPeloConteudo("vx", gerar)).bytes[4]).toBe(3);
    expect(gerar).toHaveBeenCalledTimes(1);
  });

  it("guarda só as últimas versões (a usada há mais tempo sai primeiro)", async () => {
    for (let i = 0; i < 45; i++) await pdfPeloConteudo(`n${i}`, async () => pdf(i));
    const gerar = vi.fn(async () => pdf(99));
    await pdfPeloConteudo("n44", gerar); // das últimas: guardada
    expect(gerar).toHaveBeenCalledTimes(0);
    await pdfPeloConteudo("n0", gerar); // a primeira já saiu
    expect(gerar).toHaveBeenCalledTimes(1);
  });

  it("a resposta do link: ETag da versão e 304 para quem já tem; a interna, sem ETag e sem guardar", async () => {
    const comVersao = { ...pdf(1), versao: "abc123" };
    const pedido = (etag?: string) => new Request("http://frivo.test/relatorio/pmoc/tok", etag ? { headers: { "If-None-Match": etag } } : {});
    const primeira = respostaPdf(comVersao, true, pedido());
    expect(primeira.status).toBe(200);
    expect(primeira.headers.get("etag")).toBe('"abc123"');
    expect(primeira.headers.get("cache-control")).toBe("private, no-cache");
    const de_novo = respostaPdf(comVersao, true, pedido('"abc123"'));
    expect(de_novo.status).toBe(304);
    expect(await de_novo.text()).toBe("");
    expect(respostaPdf(comVersao, true, pedido('"outra"')).status).toBe(200);
    const interna = respostaPdf(comVersao, false);
    expect(interna.headers.get("etag")).toBeNull();
    expect(interna.headers.get("cache-control")).toBe("private, no-store");
  });
});
