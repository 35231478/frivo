/**
 * Teste de campo 05/12 (defeito do R1 no celular): o PDF da OS-4473 (15 equipamentos, 215 fotos) tinha 7,2 MB e não
 * abria no iPhone em 4G fraco. As fotos dentro do PDF agora saem com lado maior até 600 px e qualidade ~60:
 *  - cada foto: lado maior ≤ 600 px, inteira (proporção mantida) e na orientação certa (EXIF de rotação aplicado);
 *  - uma visita de 200 fotos de textura difícil (15 equipamentos, com foto em pé e com EXIF): TODAS entram e o PDF
 *    fica abaixo de 3 MB.
 */
import { beforeAll, describe, expect, it, vi } from "vitest";
import sharp from "sharp";
import { ALVO_BYTES_FOTO_PDF, LADO_FOTO_PDF, reduzirFotoPdf } from "@/lib/arquivos/foto-reduzir";
import { gerarRelatorioAtividadePdf, MAX_FOTOS_PDF, type DadosRelatorioAtividadePdf } from "@/lib/relatorio-atividade-pdf";
import type { BlocoEquipamento, FotoRelatorio } from "@/lib/relatorio-os/dados";
import { comoDataUrl, fotoTexturizada, imagensDoPdf } from "./r1-pdf-util";

vi.setConfig({ testTimeout: 240_000 });

const TRES_MB = 3 * 1024 * 1024;
const EQUIPAMENTOS = 15, FOTOS = 200;

let paisagem: string[] = [], retrato = "", exif = "";
beforeAll(async () => {
  paisagem = (await Promise.all([1, 2, 3, 4].map((s) => fotoTexturizada(2000, 1500, s * 7)))).map((b) => comoDataUrl(b));
  retrato = comoDataUrl(await fotoTexturizada(1500, 2000, 5));
  // gravada deitada com a orientação 6 no EXIF: no celular aparece EM PÉ
  exif = comoDataUrl(await fotoTexturizada(2000, 1500, 9, { orientacao: 6 }));
}, 120_000);

describe("foto dentro do PDF", () => {
  it("lado maior até 600 px, proporção mantida, perto do alvo de tamanho; EXIF de rotação aplicado", async () => {
    const original = await fotoTexturizada(4032, 3024, 3);
    const r = (await reduzirFotoPdf(original))!;
    const m = await sharp(r).metadata();
    expect(Math.max(m.width!, m.height!)).toBeLessThanOrEqual(LADO_FOTO_PDF);
    expect(m.width! / m.height!).toBeCloseTo(4032 / 3024, 1);
    expect(r.length).toBeLessThanOrEqual(ALVO_BYTES_FOTO_PDF * 1.5);

    const deitada = await fotoTexturizada(2000, 1500, 4, { orientacao: 6 });
    const d = await sharp((await reduzirFotoPdf(deitada))!).metadata();
    expect(d.height!).toBeGreaterThan(d.width!);
    expect(d.orientation ?? 1).toBe(1);
  });
});

describe("a visita de 200 fotos", () => {
  it("todas as fotos entram, inteiras e na orientação certa, e o PDF fica abaixo de 3 MB", async () => {
    const fotos = (i: number, n: number): FotoRelatorio[] => Array.from({ length: n }, (_, k) => {
      const url = k === 0 ? retrato : k === 1 ? exif : paisagem[(i + k) % 4];
      return { url, legenda: k < n / 2 ? "Antes do serviço" : "Depois do serviço", momento: k < n / 2 ? "ANTES" as const : "DEPOIS" as const };
    });
    const porEquipamento = Array.from({ length: EQUIPAMENTOS }, (_, i) => Math.floor(FOTOS / EQUIPAMENTOS) + (i < FOTOS % EQUIPAMENTOS ? 1 : 0));
    const bloco = (i: number): BlocoEquipamento => ({
      id: `q${i}`, local: { principal: `Sala ${i + 1}`, complemento: null, unidade: "Escola" }, titulo: `Split sala ${i + 1}`, descricao: "Split",
      fabricante: "Daikin FTXS", tag: null, numeroSerie: null, checklist: [], observacoes: [], fotos: fotos(i, porEquipamento[i]),
      resumoChecklist: { ok: 0, atencao: 0, naoSeAplica: 0, medicoes: 0, foraDaFaixa: 0 }, checklistTipo: [],
    });
    const x: DadosRelatorioAtividadePdf = {
      empresa: { nome: "Polar Clima Ltda", nomeFantasia: "Polar Clima" },
      os: { numero: "OS-4473", criadoEm: new Date("2026-12-01T12:00:00Z"), dataConclusao: new Date("2026-12-05T18:00:00Z"), cliente: { nome: "Escola Exemplo" }, unidade: { nome: "Escola" } },
      atividade: { titulo: "Higienização", tecnico: { nome: "Rafael Moura" }, dataAgendada: new Date("2026-12-05T11:00:00Z"), duracaoMin: null },
      equipamentos: Array.from({ length: EQUIPAMENTOS }, (_, i) => bloco(i)), adicionais: [], fotosServico: [], materiais: [], aceite: null,
      numero: "REL-4473", geradoEm: new Date("2026-12-05T18:05:00Z"),
    };
    const gerado = await gerarRelatorioAtividadePdf(x, { maxFotos: MAX_FOTOS_PDF });
    const imgs = await imagensDoPdf(gerado.bytes);
    console.log(`PDF de ${FOTOS} fotos: ${(gerado.bytes.length / 1024 / 1024).toFixed(2)} MB`);
    expect(imgs).toHaveLength(FOTOS);
    expect(gerado.bytes.length).toBeLessThan(TRES_MB);
    for (const i of imgs) expect(Math.max(i.largura, i.altura)).toBeLessThanOrEqual(LADO_FOTO_PDF);
    expect(imgs.filter((i) => i.altura > i.largura)).toHaveLength(EQUIPAMENTOS * 2); // a em pé e a do EXIF, por equipamento
  });
});
