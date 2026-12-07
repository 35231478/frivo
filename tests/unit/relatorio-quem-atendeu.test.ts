/**
 * "Quem atendeu" (anotação 07/12): as regras puras (ordem, "responsável", foto) e a foto redonda do PDF.
 */
import { describe, expect, it } from "vitest";
import sharp from "sharp";
import { quemAtendeu } from "@/lib/relatorio-os/quem-atendeu";
import { fotoRedonda } from "@/lib/relatorio-os/quem-atendeu-server";
import type { ExecutorRelatorio } from "@/lib/relatorio-os/executado-por";

const ex = (tecnicoId: string, nome: string, funcao: string | null, foto = false): ExecutorRelatorio =>
  ({ tecnicoId, nome, funcao, registro: null, concluidoEm: null, assinatura: null, foto });

describe("quemAtendeu", () => {
  it("o responsável primeiro, com 'responsável' junto da função quando há mais de uma pessoa", () => {
    const p = quemAtendeu([ex("t2", "Diego", "Técnico de campo"), ex("t1", "Rafael", "Técnico de campo", true), ex("t3", "Paulo", null)], "t1");
    expect(p.map((x) => x.nome)).toEqual(["Rafael", "Diego", "Paulo"]);
    expect(p[0]).toMatchObject({ responsavel: true, funcao: "Técnico de campo · responsável", foto: true });
    expect(p[1]).toMatchObject({ responsavel: false, funcao: "Técnico de campo", foto: false });
    expect(p[2].funcao).toBeNull();
  });

  it("sozinho, sem 'responsável'; sem executores, vazio", () => {
    expect(quemAtendeu([ex("t1", "Rafael", "Técnico de campo")], "t1")[0]).toMatchObject({ responsavel: false, funcao: "Técnico de campo" });
    expect(quemAtendeu([], "t1")).toEqual([]);
  });
});

describe("fotoRedonda (PDF)", () => {
  it("quadrada, recortada no círculo (canto transparente), em pé mesmo gravada deitada", async () => {
    const emPe = await sharp({ create: { width: 300, height: 400, channels: 3, background: "#7a9cb0" } }).jpeg().toBuffer();
    const deitada = await sharp(emPe).rotate(-90).jpeg().withMetadata({ orientation: 6 }).toBuffer();
    const png = await fotoRedonda(deitada);
    expect(png).not.toBeNull();
    const { data, info } = await sharp(png!).raw().toBuffer({ resolveWithObject: true });
    expect([info.width, info.height, info.channels]).toEqual([128, 128, 4]);
    expect(data[3]).toBe(0); // canto (0,0): transparente
    expect(data[(64 * 128 + 64) * 4 + 3]).toBe(255); // centro: opaco
  });

  it("arquivo que não é imagem: null (o PDF sai com as iniciais)", async () => {
    expect(await fotoRedonda(new Uint8Array([1, 2, 3]))).toBeNull();
  });
});
