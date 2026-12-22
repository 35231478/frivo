// @vitest-environment node
/** Segunda rodada do que sai do sistema (docs/varredura/VARREDURA-SAIDAS.md): mensagens de WhatsApp, ART e logo. */
import { describe, expect, it } from "vitest";
import sharp from "sharp";
import { PDFDocument } from "pdf-lib";
import { whatsappLink } from "@/lib/utils";
import { numeroArt } from "@/lib/arts/rotulo";
import { embutirLogo } from "@/lib/pmoc-documento-pdf";
import { AVISO_LOGO_CLARA, prepararLogo } from "@/lib/logo-server";
import { mensagemDoBoleto } from "@/components/financeiro/conta-receber-acoes";

const url = (tipo: string, b: Buffer) => `data:image/${tipo};base64,${b.toString("base64")}`;
const letra = (cor: string) => Buffer.from(`<svg width="600" height="200"><rect x="100" y="60" width="300" height="80" fill="${cor}"/></svg>`);

describe("WhatsApp", () => {
  it("sem número, ou só com o número local, abre para escolher o contato (nunca wa.me/55)", () => {
    for (const n of [null, "", "99999-1234"]) expect(whatsappLink(n, "oi")).toBe("https://wa.me/?text=oi");
  });
  it("o 0 da frente do DDD sai; o DDI não se repete", () => {
    for (const n of ["(62) 99999-1234", "062 99999-1234", "+55 62 99999-1234"]) expect(whatsappLink(n, "oi")).toBe("https://wa.me/5562999991234?text=oi");
  });
  it("a mensagem do boleto diz quem cobra", () => {
    const conta = { clienteNome: "Vitta", valor: 10, valorRecebido: 0, status: "PENDENTE", boletoVencimento: "2026-12-30", remetente: { empresa: "Polar", pix: null } };
    expect(mensagemDoBoleto(conta as any, "123")).toMatch(/\n\nPolar$/);
  });
});

describe("número da ART", () => {
  it("o 'ART' digitado junto não se repete; número que não tem não muda", () => {
    expect(["ART-1020039", "ART nº 1020039", "art 1020039", "1020039", "ARTE-7", "ART"].map(numeroArt)).toEqual(["1020039", "1020039", "1020039", "1020039", "ARTE-7", "ART"]);
  });
});

describe("logo", () => {
  it("a pesada (acima de 600 KB) e a WEBP entram no PDF, sem deformar", async () => {
    const doc = await PDFDocument.create();
    const ruido = await sharp({ create: { width: 1600, height: 800, channels: 3, background: "#888", noise: { type: "gaussian", mean: 128, sigma: 60 } } }).jpeg({ quality: 90 }).toBuffer();
    expect(ruido.length).toBeGreaterThan(600_000);
    const grande = (await embutirLogo(doc, url("jpeg", ruido)))!;
    expect([grande.width, grande.height]).toEqual([900, 450]);
    const webp = (await embutirLogo(doc, url("webp", await sharp(letra("#0f3d66")).webp().toBuffer())))!;
    expect([webp.width, webp.height]).toEqual([600, 200]);
    expect(await embutirLogo(doc, "data:image/png;base64,AAAA")).toBeNull();
  }, 20_000);
  it("branca com fundo transparente ganha fundo escuro e avisa; a colorida e a branca com fundo próprio ficam como vieram", async () => {
    const branca = await prepararLogo(url("png", await sharp(letra("#ffffff")).png().toBuffer()));
    expect(branca.aviso).toBe(AVISO_LOGO_CLARA);
    const { channels } = await sharp(Buffer.from(branca.logo.split(",")[1], "base64")).stats();
    expect(channels[0].min).toBeLessThan(80);
    expect(channels[0].max).toBeGreaterThan(240);
    const cor = url("png", await sharp(letra("#0f3d66")).png().toBuffer());
    expect(await prepararLogo(cor)).toEqual({ logo: cor, aviso: null });
    const comFundo = url("png", await sharp(letra("#ffffff")).flatten({ background: "#ffffff" }).png().toBuffer());
    expect(await prepararLogo(comFundo)).toEqual({ logo: comFundo, aviso: null });
  });
});
