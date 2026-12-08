/**
 * Fotos de lado (scripts/fotos-de-lado/corrigir.ts), sem banco: as peças puras do script.
 *  - a marca de "já girada" (comentário JPEG): lida de volta, não estraga a imagem, não vira marca de orientação;
 *  - girar: os pixels giram no sentido certo (90 = horário, 270 = para a esquerda) e o arquivo sai sem EXIF;
 *  - classificar: o que é CERTO fica fora (escritório, galeria, EXIF, paisagem, período); retrato 9:16 é candidata;
 *  - a dica do QR da etiqueta nos quatro giros; a lista conferida (CSV); os argumentos; a folha de conferência.
 */
import { describe, expect, it } from "vitest";
import sharp from "sharp";
import QRCode from "qrcode";
import { sha256Hex } from "@/lib/arquivos/chave";
import {
  analisar, classificar, dicaDoQr, eh9x16, FIM_PADRAO, folhaDeConferencia, girar, INICIO, lerArgumentos, lerCsv, lerDecisoes, lerMarca, marcar, paraCsv,
  type ItemSimulacao, type Linha,
} from "@/scripts/fotos-de-lado/corrigir";

/** Retrato 900×1600 com uma faixa vermelha em cima (o "topo" do quadro gravado) */
const retratoComFaixa = async () => new Uint8Array(await sharp({ create: { width: 900, height: 1600, channels: 3, background: "#808080" } })
  .composite([{ input: { create: { width: 900, height: 200, channels: 3, background: "#ff0000" } }, top: 0, left: 0 }])
  .jpeg({ quality: 85 }).toBuffer());

const pixel = async (b: Uint8Array, x: number, y: number) => {
  const { data, info } = await sharp(b).raw().toBuffer({ resolveWithObject: true });
  const i = (y * info.width + x) * info.channels;
  return [data[i], data[i + 1], data[i + 2]];
};
const vermelho = ([r, g, b]: number[]) => r > 200 && g < 60 && b < 60;

const PERIODO = { de: new Date(INICIO.fotos_atendimento.em), ate: new Date(FIM_PADRAO) };
const linha = (x: Partial<Linha> = {}): Linha => ({
  tabela: "fotos_atendimento", id: "f1", empresaId: "e1", criadoEm: new Date("2026-12-01T12:00:00Z"), texto: "data:image/jpeg;base64,", chaveArquivo: null,
  chaveMiniatura: null, sha256: null, tamanho: null, miniatura: null, atividadeId: "a1", origem: null, ...x,
});
const an = (largura: number, altura: number, x: Partial<Awaited<ReturnType<typeof analisar>>> = {}) => ({ tipo: "image/jpeg", largura, altura, orientacaoExif: null, marca: null, ...x });

describe("fotos de lado: a marca e o giro", () => {
  it("a marca volta igual, a imagem continua legível e sem marca de orientação", async () => {
    const b = await retratoComFaixa();
    expect(lerMarca(b)).toBeNull();
    const m = marcar(b, 270, "a".repeat(64));
    expect(lerMarca(m)).toEqual({ giro: 270, original: "a".repeat(64) });
    const meta = await sharp(m).metadata();
    expect([meta.width, meta.height, meta.orientation]).toEqual([900, 1600, undefined]);
  });

  it("girar 270 leva o topo do quadro para a esquerda; 90 para a direita; 180 para baixo", async () => {
    const b = await retratoComFaixa();
    const sha = sha256Hex(b);
    const g270 = await girar(b, 270, sha);
    expect((await analisar(g270))).toMatchObject({ tipo: "image/jpeg", largura: 1600, altura: 900, orientacaoExif: null, marca: { giro: 270, original: sha } });
    expect(vermelho(await pixel(g270, 50, 450))).toBe(true);
    expect(vermelho(await pixel(g270, 1550, 450))).toBe(false);
    const g90 = await girar(b, 90, sha);
    expect(vermelho(await pixel(g90, 1550, 450))).toBe(true);
    expect(vermelho(await pixel(g90, 50, 450))).toBe(false);
    const g180 = await girar(b, 180, sha);
    expect((await analisar(g180))).toMatchObject({ largura: 900, altura: 1600 });
    expect(vermelho(await pixel(g180, 450, 1550))).toBe(true);
  });

  it("analisar lê a marca de orientação (EXIF) quando ela existe", async () => {
    const comExif = new Uint8Array(await sharp({ create: { width: 160, height: 90, channels: 3, background: "#000" } }).jpeg().withMetadata({ orientation: 6 }).toBuffer());
    expect(await analisar(comExif)).toMatchObject({ tipo: "image/jpeg", largura: 160, altura: 90, orientacaoExif: 6, marca: null });
    expect(await analisar(new TextEncoder().encode("não é imagem"))).toMatchObject({ tipo: null, largura: 0 });
  });

  it("9:16 em retrato: 900×1600 e 720×1280 sim; 1200×1600 (3:4) e paisagem não", () => {
    expect(eh9x16(900, 1600)).toBe(true);
    expect(eh9x16(720, 1280)).toBe(true);
    expect(eh9x16(1200, 1600)).toBe(false);
    expect(eh9x16(1600, 900)).toBe(false);
  });
});

describe("fotos de lado: classificar", () => {
  it("retrato 9:16 do app no período é candidata; outro retrato é duvidosa", () => {
    expect(classificar(linha(), an(900, 1600), PERIODO)).toEqual({ classe: "candidata", motivo: "retrato 9:16 da câmera do app no período" });
    expect(classificar(linha(), an(1200, 1600), PERIODO).classe).toBe("duvidosa");
  });

  it("o que é certo fica fora", () => {
    const fora = (l: Partial<Linha>, a: Parameters<typeof classificar>[1] = an(900, 1600)) => classificar(linha(l), a, PERIODO);
    expect(fora({ tabela: "os_anexos", atividadeId: null }).motivo).toBe("enviada pelo escritório");
    expect(fora({ tabela: "os_anexos", origem: "GALERIA" }).motivo).toBe("da galeria do celular (já sai em pé)");
    expect(fora({ tabela: "os_comentarios_fotos", origem: "ESCRITORIO" }).motivo).toBe("enviada pelo escritório");
    expect(fora({ criadoEm: new Date("2026-11-10T12:00:00Z") }).motivo).toBe("fora do período");
    expect(fora({ criadoEm: new Date("2026-12-11T12:00:00Z") }).motivo).toBe("fora do período");
    // o chat só a partir da câmera do chat (06/12, PR #442)
    expect(fora({ tabela: "os_comentarios_fotos", origem: "APP", criadoEm: new Date("2026-12-01T12:00:00Z") }).motivo).toBe("fora do período");
    expect(fora({ tabela: "os_comentarios_fotos", origem: "APP", criadoEm: new Date("2026-12-07T12:00:00Z") }).classe).toBe("candidata");
    expect(fora({}, an(1600, 900)).classe).toBe("fora");
    expect(fora({}, an(900, 1600, { orientacaoExif: 6 })).motivo).toMatch(/^tem marca de orientação \(EXIF 6\)/);
    expect(fora({}, an(1600, 900, { marca: { giro: 270, original: "a".repeat(64) } })).motivo).toBe("já corrigida (girada 270°)");
    expect(fora({}, an(900, 1600, { tipo: "image/png" })).motivo).toBe("não é JPEG (o app só grava JPEG)");
    expect(fora({}, null).classe).toBe("fora");
  });
});

describe("fotos de lado: a dica do QR", () => {
  it("o giro que põe o QR em pé, nos quatro lados; sem QR, nenhuma dica", async () => {
    const qr = await QRCode.toBuffer("https://exemplo.teste/e/EQ-123", { type: "png", width: 360, margin: 4 });
    const foto = new Uint8Array(await sharp({ create: { width: 900, height: 1600, channels: 3, background: "#ffffff" } })
      .composite([{ input: qr, top: 600, left: 270 }]).jpeg({ quality: 90 }).toBuffer());
    expect(await dicaDoQr(foto)).toBe(0);
    for (const [gravado, dica] of [[90, 270], [180, 180], [270, 90]] as const) {
      const deLado = new Uint8Array(await sharp(foto).rotate(gravado).jpeg({ quality: 90 }).toBuffer());
      expect(await dicaDoQr(deLado)).toBe(dica);
    }
    expect(await dicaDoQr(await retratoComFaixa())).toBeNull();
  });
});

describe("fotos de lado: a lista conferida e os argumentos", () => {
  const sha = "b".repeat(64);
  it("CSV: ida e volta com vírgula e aspas; a lista ignora giro 0 e vazio", () => {
    const csv = paraCsv(["tabela", "id", "giro", "sha256", "motivo"], [
      { tabela: "fotos_atendimento", id: "f1", giro: 270, sha256: sha, motivo: 'retrato, "9:16"' },
      { tabela: "os_anexos", id: "a1", giro: 0, sha256: sha },
      { tabela: "os_comentarios_fotos", id: "c1", giro: "", sha256: sha },
    ]);
    expect(lerCsv(csv)[0].motivo).toBe('retrato, "9:16"');
    expect(lerDecisoes(csv)).toEqual([{ tabela: "fotos_atendimento", id: "f1", giro: 270, sha256: sha }]);
  });

  it("a lista recusa giro, tabela, sha256 e foto repetida inválidos", () => {
    const l = (s: string) => () => lerDecisoes(`tabela,id,giro,sha256\n${s}\n`);
    expect(l(`fotos_atendimento,f1,45,${sha}`)).toThrow(/Giro inválido/);
    expect(l(`usuarios,f1,90,${sha}`)).toThrow(/Tabela desconhecida/);
    expect(l("fotos_atendimento,f1,90,")).toThrow(/sha256/);
    expect(l(`fotos_atendimento,f1,90,${sha}\nfotos_atendimento,f1,270,${sha}`)).toThrow(/repetida/);
  });

  it("argumentos: simulação é o padrão; uma empresa; --aplicar só com a lista ou o manifesto", () => {
    expect(lerArgumentos(["--empresa", "e1"])).toMatchObject({ modo: "simular", empresa: "e1", aplicar: false });
    expect(lerArgumentos(["--empresa", "e1", "--aplicar", "--decisoes", "d.csv", "--limite", "5", "--lote", "2"]))
      .toMatchObject({ modo: "aplicar", aplicar: true, decisoes: "d.csv", limite: 5, lote: 2 });
    expect(lerArgumentos(["--empresa", "e1", "--desfazer", "m.jsonl"])).toMatchObject({ modo: "desfazer", aplicar: false, manifesto: "m.jsonl" });
    expect(lerArgumentos(["--empresa", "e1", "--de", "2026-11-20", "--tabela", "os_anexos"])).toMatchObject({ de: new Date("2026-11-20"), tabelas: ["os_anexos"] });
    expect(() => lerArgumentos([])).toThrow(/UMA empresa/);
    expect(() => lerArgumentos(["--empresa", "e1,e2"])).toThrow(/UMA empresa/);
    expect(() => lerArgumentos(["--empresa", "e1", "--aplicar"])).toThrow(/--decisoes/);
    expect(() => lerArgumentos(["--empresa", "e1", "--decisoes", "d.csv"])).toThrow(/só vale com --aplicar/);
    expect(() => lerArgumentos(["--empresa", "e1", "--limite", "0"])).toThrow(/inteiro maior que zero/);
    expect(() => lerArgumentos(["--empresa", "e1", "--tabela", "usuarios"])).toThrow(/Tabela desconhecida/);
    expect(() => lerArgumentos(["--empresa", "e1", "--de", "ontem"])).toThrow(/data inválida/);
  });

  it("a folha de conferência: tudo dentro do arquivo, em pé é o padrão, uma escolha por foto", () => {
    const item = (id: string, classe: "candidata" | "duvidosa"): ItemSimulacao => ({
      tabela: "fotos_atendimento", id, empresa_id: "e1", criado_em: "2026-12-01T12:00:00.000Z", onde: "banco", referencia: "banco", largura: 900, altura: 1600,
      proporcao: "0.5625", exif_orientacao: "", classe, motivo: "", periodo: "antes da correção", dica_qr: "", giro: "", sha256: sha,
    });
    const html = folhaDeConferencia("e1", [item("f1", "candidata"), item("f2", "duvidosa")], new Map([["fotos_atendimento:f1", "data:image/jpeg;base64,AA=="]]));
    expect(html).not.toMatch(/(src|href)="https?:/);
    expect(html.match(/<figure /g)).toHaveLength(2);
    expect(html.match(/value="0" checked/g)).toHaveLength(2);
    expect(html).toContain("Retrato 9:16 da câmera do app (1)");
    expect(html).toContain("Outro retrato do app no período (1)");
    expect(html).toContain(`data-sha="${sha}"`);
  });
});
