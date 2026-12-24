/** Importações: o boleto em PDF lido pelo texto do arquivo, sem IA (lib/importacoes/boleto-no-pdf). Documentos fictícios. */
import { describe, expect, it } from "vitest";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { boletosDoTexto } from "@/lib/importacoes/boleto-no-pdf";
import { textosDoPdf } from "@/lib/importacoes/pagina-lancamento";

const HOJE = new Date("2026-11-03T12:00:00Z");
const A = { linha: "00191111111111111111511170000001416260000018735", barras: "00194162600000187351111111111111111117000000", valor: 187.35, venc: "2026-11-10" };
const B = { linha: "23791111111111111111511170000134216260000379672", barras: "23792162600003796721111111111111111117000013", valor: 3796.72, venc: "2026-11-10" };
const impressa = (l: string) => l.replace(/(.{5})(.{5})(.{5})(.{6})(.{5})(.{6})(.)(.{14})/, "$1.$2 $3.$4 $5.$6 $7 $8");
const pagina = (l: string, extra = "") => `Beneficiário Polar Peças CNPJ 11.444.777/0001-61 Pagador Vento Norte 11.222.333/0001-81 Nosso número 109/00012345-6 ${extra} ${l} Vencimento`;

describe("boleto em PDF, pelo texto", () => {
  it("a linha digitável impressa dá o valor, o vencimento, a página e os CNPJs da página", () => {
    const [b] = boletosDoTexto(["Capa sem boleto, telefone 62 3333-0200", pagina(impressa(A.linha))], HOJE);
    expect(b.leitura).toMatchObject({ tipo: "BOLETO", origem: "boleto", linhaDigitavel: A.linha, codigoBarras: A.barras, valor: A.valor, vencimento: A.venc, pagina: 2, fornecedorDocumento: null });
    expect(b.cnpjs).toEqual(["11444777000161", "11222333000181"]);
  });
  it("o código do banco colado na linha não atrapalha", () => {
    expect(boletosDoTexto([pagina(`001-9 ${impressa(A.linha)}`)], HOJE)[0].leitura.codigoBarras).toBe(A.barras);
  });
  it("carnê: um boleto por página, sem repetir a 2ª via; dígito errado e texto sem boleto não viram nada", () => {
    const r = boletosDoTexto([pagina(impressa(A.linha)), pagina(impressa(B.linha)), pagina(impressa(A.linha))], HOJE);
    expect(r.map((x) => x.leitura.valor)).toEqual([A.valor, B.valor]);
    const errada = A.linha.slice(0, 5) + ((Number(A.linha[5]) + 1) % 10) + A.linha.slice(6);
    expect(boletosDoTexto([pagina(impressa(errada)), "Pedido 123456789", ""], HOJE)).toEqual([]);
  });
  it("a chave de acesso de uma nota (44 dígitos) não é boleto", () => {
    expect(boletosDoTexto(["Chave 5226 1020 1112 2200 0141 5500 1000 0052 0010 0052 0017"], HOJE)).toEqual([]);
  });
  it("num PDF de verdade", async () => {
    const pdf = await PDFDocument.create(), fonte = await pdf.embedFont(StandardFonts.Helvetica);
    pdf.addPage([595, 300]).drawText(impressa(B.linha), { x: 30, y: 200, size: 11, font: fonte });
    expect(boletosDoTexto((await textosDoPdf(await pdf.save())).textos, HOJE)[0].leitura).toMatchObject({ valor: B.valor, vencimento: B.venc, pagina: 1 });
  });
});
