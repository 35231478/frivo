/**
 * O QR DO PIX DA EMPRESA lido de volta do PNG por um leitor independente (jsQR), como faria o aplicativo do banco: chave,
 * valor, identificador e código verificador, campo a campo. O PNG da página de verdade é lido em
 * orcamento-pagamento-publico-pg. Nenhum banco é chamado; dados fictícios.
 */
import { describe, expect, it } from "vitest";
import QRCode from "qrcode";
import { pixDaEmpresa } from "@/lib/financeiro/pix-estatico";
import { crcDoPix, lerPix, textoDoPng } from "../util/pix-qr-lido";

// As mesmas opções da página (lib/orcamentos/pagamento-publico-server)
const png = (codigo: string) => QRCode.toDataURL(codigo, { margin: 1, width: 280, errorCorrectionLevel: "M" });

const CASOS = [
  { tipo: "e-mail", chave: "financeiro@polar.exemplo", lida: "financeiro@polar.exemplo", valor: 648, v: "648.00", numero: "CR-9018/1", id: "CR9018P1" },
  { tipo: "CNPJ", chave: "11.222.333/0001-81", lida: "11222333000181", valor: 0.01, v: "0.01", numero: "CR-1", id: "CR1" },
  { tipo: "CPF", chave: "529.982.247-25", lida: "52998224725", valor: 1234.5, v: "1234.50", numero: "CR-3361/12", id: "CR3361P12" },
  { tipo: "celular", chave: "(31) 98888-0101", lida: "+5531988880101", valor: 0.1 + 0.2, v: "0.30", numero: "CR-2026-0042", id: "CR20260042" },
  { tipo: "aleatória", chave: "123e4567-e12b-12d1-a456-426655440000", lida: "123e4567-e12b-12d1-a456-426655440000", valor: 9999999.99, v: "9999999.99", numero: "CR-33612/3", id: "CR33612P3" },
  { tipo: "e-mail de 77 letras", chave: `${"f".repeat(60)}@polarclima.exemplo`.slice(-77), lida: `${"f".repeat(60)}@polarclima.exemplo`.slice(-77), valor: 756, v: "756.00", numero: "C".repeat(40), id: "C".repeat(25) },
];

describe("QR do Pix: do PNG de volta aos campos", () => {
  it("o verificador dos testes confere com o valor de referência do CRC e com o exemplo do Banco Central", () => {
    expect(crcDoPix("123456789")).toBe("29B1");
    const manual = "00020126580014br.gov.bcb.pix0136123e4567-e12b-12d1-a456-4266554400005204000053039865802BR5913Fulano de Tal6008BRASILIA62070503***63041D3D";
    expect(lerPix(manual)).toMatchObject({ chave: "123e4567-e12b-12d1-a456-426655440000", identificador: "***", crc: "1D3D", crcConfere: true });
  });

  it.each(CASOS)("chave $tipo, $v, $id", async ({ chave, lida, valor, v, numero, id }) => {
    const codigo = pixDaEmpresa({ chave, valor, numero, favorecido: "Polar Climatização e Engenharia Ltda", cidade: "São José dos Campos" })!;
    const imagem = await png(codigo), texto = await textoDoPng(imagem);
    expect(texto).toBe(codigo); // o QR e o copia e cola são o mesmo Pix
    expect(lerPix(texto!)).toEqual({
      ordem: ["00", "26", "52", "53", "54", "58", "59", "60", "62", "63"], formato: "01", arranjo: "br.gov.bcb.pix", chave: lida, outrosDaConta: [],
      categoria: "0000", moeda: "986", valor: v, pais: "BR", favorecido: "Polar Climatizacao e Enge", cidade: "Sao Jose dos Ca", identificador: id,
      crc: crcDoPix(texto!.slice(0, -4)), crcConfere: true,
    });
    expect(await textoDoPng(imagem, 448)).toBe(codigo); // como a tela do celular desenha (224 px em tela dupla)
  });

  it("trocou uma letra, o verificador acusa: valor, chave ou identificador", async () => {
    const codigo = pixDaEmpresa({ chave: "financeiro@polar.exemplo", valor: 648, numero: "CR-9018/1", favorecido: "Polar", cidade: "Goiânia" })!;
    for (const [de, para] of [["648.00", "848.00"], ["financeiro@", "financeira@"], ["CR9018P1", "CR9018P2"]]) {
      expect(codigo).toContain(de);
      const lido = await textoDoPng(await png(codigo.replace(de, para)));
      expect(lerPix(lido!).crcConfere, para).toBe(false);
    }
  });
});
