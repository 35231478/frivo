/**
 * Leva de campo 05/12 — T2, item 20 (regras puras): a redução única das fotos do app (`reduzirFotoApp`), a data
 * original da foto da galeria (EXIF, senão a do arquivo), o lote "foto primeiro, classifica depois", a legenda
 * opcional, a marca de origem na galeria do escritório e o aviso (que não trava) de equipamento sem antes/depois.
 */
import { describe, expect, it } from "vitest";
import { DEGRAUS_FOTO_APP, FOTO_APP, dataDoExif, dataOriginalDaFoto, lerDataExif, reduzirFotoApp } from "@/lib/tecnico/foto-app";
import { avisoFotosAntesDepois, legendaAceita, operacoesDoLote } from "@/lib/tecnico/fotos-os";
import { fotoOsSchema } from "@/lib/execucao/acoes";
import { fotoDeAnexo } from "@/lib/os/galeria-server";
import { ORIGEM_GALERIA, partesDaGaleria, textoDaGaleria } from "@/lib/os/galeria";
import { estadoDaAtividade } from "@/lib/tecnico/offline/estado";
import { PERFIL_PADRAO } from "@/lib/os/perfil-tipo-os";

/** Um "JPEG" mínimo com o EXIF (big endian): IFD0 → ponteiro do Exif IFD → DateTimeOriginal (+ OffsetTimeOriginal) */
function jpegComExif(data: string, fuso?: string): ArrayBuffer {
  const tiff: number[] = [];
  const u16 = (n: number) => tiff.push((n >> 8) & 0xff, n & 0xff);
  const u32 = (n: number) => tiff.push((n >>> 24) & 0xff, (n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff);
  const ascii = (s: string) => [...s, "\0"].map((c) => c.charCodeAt(0));
  const nEntradas = fuso ? 2 : 1;
  const exifIfd = 8 + 2 + 12 + 4;
  const dados = exifIfd + 2 + nEntradas * 12 + 4;
  tiff.push(0x4d, 0x4d); u16(0x2a); u32(8);
  u16(1); u16(0x8769); u16(4); u32(1); u32(exifIfd); u32(0);
  u16(nEntradas);
  u16(0x9003); u16(2); u32(ascii(data).length); u32(dados);
  if (fuso) { u16(0x9011); u16(2); u32(ascii(fuso).length); u32(dados + ascii(data).length); }
  u32(0);
  tiff.push(...ascii(data), ...(fuso ? ascii(fuso) : []));
  const app1 = [...ascii("Exif"), 0, ...tiff];
  const tam = app1.length + 2;
  return new Uint8Array([0xff, 0xd8, 0xff, 0xe1, (tam >> 8) & 0xff, tam & 0xff, ...app1, 0xff, 0xd9]).buffer;
}

describe("T2 (20) · redução única das fotos do app (reduzirFotoApp)", () => {
  it("lado maior 1600 px, alvo ~200 KB: desce pelos degraus até caber; nenhum coube fica o menor", async () => {
    expect(FOTO_APP).toEqual({ ladoMax: 1600, alvoBytes: 200_000 });
    expect(DEGRAUS_FOTO_APP[0]).toEqual([1600, 0.8]);
    const chamadas: [number, number][] = [];
    const dataUrlDe = (bytes: number) => `data:image/jpeg;base64,${"A".repeat(Math.ceil((bytes * 4) / 3))}`;
    // 1º degrau já cabe
    const leve = await reduzirFotoApp(new Blob([]), async (_f, lado, q) => { chamadas.push([lado, q]); return { imagem: { dataUrl: dataUrlDe(150_000) } }; });
    expect(chamadas).toEqual([[1600, 0.8]]);
    expect(leve.qualidade).toBe(0.8);
    // Só o 1280 cabe
    chamadas.length = 0;
    const media = await reduzirFotoApp(new Blob([]), async (_f, lado, q) => { chamadas.push([lado, q]); return { imagem: { dataUrl: dataUrlDe(lado <= 1280 ? 190_000 : 400_000) } }; });
    expect(chamadas).toEqual([[1600, 0.8], [1600, 0.7], [1600, 0.6], [1280, 0.6]]);
    expect(media.qualidade).toBe(0.6);
    // Nenhum cabe: o último (o menor)
    chamadas.length = 0;
    await reduzirFotoApp(new Blob([]), async (_f, lado, q) => { chamadas.push([lado, q]); return { imagem: { dataUrl: dataUrlDe(900_000) } }; });
    expect(chamadas.at(-1)).toEqual([1024, 0.6]);
    expect(chamadas).toHaveLength(DEGRAUS_FOTO_APP.length);
  });
});

describe("T2 (20) · data original da foto da galeria", () => {
  it("EXIF DateTimeOriginal (com o fuso do EXIF; sem fuso, o de Brasília); sem EXIF, a data do arquivo", async () => {
    expect(dataDoExif("2026:11:12 14:30:05")!.toISOString()).toBe("2026-11-12T17:30:05.000Z");
    expect(dataDoExif("2026:11:12 14:30:05", "+00:00")!.toISOString()).toBe("2026-11-12T14:30:05.000Z");
    expect(dataDoExif("0000:00:00 00:00:00")).toBeNull();
    expect(dataDoExif("lixo")).toBeNull();

    expect(lerDataExif(jpegComExif("2026:11:12 14:30:05"))!.toISOString()).toBe("2026-11-12T17:30:05.000Z");
    expect(lerDataExif(jpegComExif("2026:11:12 14:30:05", "-04:00"))!.toISOString()).toBe("2026-11-12T18:30:05.000Z");
    expect(lerDataExif(new Uint8Array([0x89, 0x50, 0x4e, 0x47]).buffer)).toBeNull(); // PNG: sem EXIF
    expect(lerDataExif(new Uint8Array([0xff, 0xd8, 0xff]).buffer)).toBeNull(); // truncado: nunca lança

    const comExif = new File([jpegComExif("2026:10:01 08:00:00")], "a.jpg", { type: "image/jpeg", lastModified: Date.UTC(2026, 11, 1) });
    expect((await dataOriginalDaFoto(comExif))!.toISOString()).toBe("2026-10-01T11:00:00.000Z");
    const semExif = new File([new Uint8Array([1, 2, 3])], "b.jpg", { type: "image/jpeg", lastModified: Date.UTC(2026, 10, 20, 12) });
    expect((await dataOriginalDaFoto(semExif))!.toISOString()).toBe("2026-11-20T12:00:00.000Z");
  });
});

describe("T2 (20) · foto primeiro, classifica depois (o lote)", () => {
  it("uma operação fotoOs por foto, a MESMA referência e legenda para o lote; a da galeria leva origem e data", () => {
    const A = "data:image/jpeg;base64,/9j/AAAAAAAAAAAAAAAA", B = "data:image/jpeg;base64,/9j/BBBBBBBBBBBBBBBB";
    const lote = [
      { id: "cliente-1", dataUrl: A },
      { id: "cliente-2", dataUrl: B, galeria: { tiradaEm: "2026-11-12T17:30:05.000Z" } },
    ];
    expect(operacoesDoLote("a1", lote, "", "x")).toEqual([]); // sem referência, nada sai
    const ops = operacoesDoLote("a1", lote, "eqA", "  Placa  da condensadora ");
    expect(ops).toEqual([
      { tipo: "fotoOs", atividadeId: "a1", dados: { dataUrl: A, equipamentoId: "eqA", legenda: "Placa da condensadora", clientId: "cliente-1" } },
      { tipo: "fotoOs", atividadeId: "a1", dados: { dataUrl: B, equipamentoId: "eqA", legenda: "Placa da condensadora", clientId: "cliente-2", origem: ORIGEM_GALERIA, tiradaEm: "2026-11-12T17:30:05.000Z" } },
    ]);
    const geral = operacoesDoLote("a1", lote.slice(0, 1), "GERAL", "");
    expect(geral[0]).toMatchObject({ dados: { equipamentoId: null, legenda: null } });
    // O servidor aceita o que o app manda (o mesmo schema da fila)
    for (const o of [...ops, ...geral]) expect(fotoOsSchema.safeParse((o as { dados: unknown }).dados).success).toBe(true);
  });

  it("legenda opcional: vazia vale; escrita, de 2 a 200 caracteres; data original só com a origem galeria", () => {
    expect([legendaAceita(""), legendaAceita("   "), legendaAceita("x"), legendaAceita("Quadro")]).toEqual([true, true, false, true]);
    const base = { dataUrl: "data:image/jpeg;base64,/9j/AAAAAAAAAAAAAAAAAAAAAAAA", equipamentoId: null };
    expect(fotoOsSchema.safeParse(base).success).toBe(true);
    expect(fotoOsSchema.safeParse({ ...base, legenda: null }).success).toBe(true);
    expect(fotoOsSchema.safeParse({ ...base, legenda: "x" }).success).toBe(false);
    expect(fotoOsSchema.safeParse({ ...base, origem: "GALERIA", tiradaEm: "2026-11-12T17:30:05.000Z" }).success).toBe(true);
    expect(fotoOsSchema.safeParse({ ...base, tiradaEm: "2026-11-12T17:30:05.000Z" }).success).toBe(false);
    expect(fotoOsSchema.safeParse({ ...base, origem: "CAMERA" }).success).toBe(false);
  });

  it("a foto da galeria na fila aparece na OS com a origem e a data (antes de subir)", () => {
    const retrato = {
      cartao: { atividadeId: "a1" }, equipamentosUnidade: [], checklistsPorTipo: {}, geradoEm: new Date().toISOString(),
      execucao: { atividade: { id: "a1", titulo: "t", status: "EM_EXECUCAO", tipoOs: null }, os: { id: "o1", numero: "OS-1", status: "EM_EXECUCAO", clienteId: "c", unidadeId: null }, bloqueada: false, equipamentos: [], adicionais: [], fotosServico: [], conclusao: { pode: true, faltas: [] } },
    } as any;
    const op = (dados: object, i: number) => ({ id: `op${i}`, tipo: "fotoOs", atividadeId: "a1", em: new Date().toISOString(), criadoEm: new Date().toISOString(), estado: "pendente", tentativas: 0, dados }) as any;
    const x = estadoDaAtividade(retrato, [
      op({ dataUrl: "data:x", equipamentoId: null, legenda: null, clientId: "c1" }, 1),
      op({ dataUrl: "data:y", equipamentoId: null, legenda: null, clientId: "c2", origem: "GALERIA", tiradaEm: "2026-11-12T17:30:05.000Z" }, 2),
    ]);
    expect(x.fotosServico!.map((f) => [f.clientId, f.legenda, f.origem ?? null, f.tiradaEm ?? null])).toEqual([
      ["c1", null, null, null],
      ["c2", null, "GALERIA", "2026-11-12T17:30:05.000Z"],
    ]);
  });
});

describe("T2 (20) · o escritório vê que a foto veio da galeria", () => {
  it("fotoDeAnexo marca a galeria com a data original; a foto do app sem legenda não é 'sem referência'", () => {
    const base = { id: "an1", legenda: null, equipamentoId: null, criadoEm: new Date("2026-11-13T10:00:00Z"), criadoPor: { nome: "Rafael" } };
    const ativ = { id: "a1", titulo: "Vistoria", status: "EM_EXECUCAO" };
    const daGaleria = fotoDeAnexo("os1", { ...base, atividade: ativ, origem: "GALERIA", tiradaEm: new Date("2026-11-12T17:30:05Z") });
    expect(daGaleria.galeria).toEqual({ tiradaEm: "2026-11-12T17:30:05.000Z" });
    expect(daGaleria.semReferencia).toBeUndefined();
    expect(fotoDeAnexo("os1", { ...base, atividade: ativ }).galeria).toBeUndefined();
    expect(fotoDeAnexo("os1", { ...base, atividade: null }).semReferencia).toBe(true); // anexo antigo do escritório
    expect(textoDaGaleria("2026-11-12T17:30:05.000Z", () => "12/11/2026 14:30")).toBe("Da galeria · tirada em 12/11/2026 14:30");
    expect(textoDaGaleria(null, () => "x")).toBe("Da galeria");
    // Em duas partes: a tela quebra antes da data e nunca a corta
    expect(partesDaGaleria("2026-11-12T17:30:05.000Z", () => "12/11/2026 14:30")).toEqual({ rotulo: "Da galeria · tirada em", data: "12/11/2026 14:30" });
    expect(partesDaGaleria(null, () => "x")).toEqual({ rotulo: "Da galeria", data: null });
  });
});

describe("T2 (20) · aviso ao concluir equipamento sem antes/depois (não trava)", () => {
  it("só quando o tipo de OS tem as abas Antes/Depois", () => {
    const f = (m: "ANTES" | "DEPOIS" | null) => ({ momento: m });
    expect(avisoFotosAntesDepois(PERFIL_PADRAO, [])).toBe("Sem foto de antes e de depois");
    expect(avisoFotosAntesDepois(PERFIL_PADRAO, [f("ANTES"), f(null)])).toBe("Sem foto de depois");
    expect(avisoFotosAntesDepois(PERFIL_PADRAO, [f("DEPOIS")])).toBe("Sem foto de antes");
    expect(avisoFotosAntesDepois(PERFIL_PADRAO, [f("ANTES"), f("DEPOIS")])).toBeNull();
    expect(avisoFotosAntesDepois({ ...PERFIL_PADRAO, etapasEquipamento: "FOTOS" }, [])).toBeNull(); // vistoria
  });
});
