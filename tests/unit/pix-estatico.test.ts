/** O Pix da empresa com o valor e o identificador da cobrança (lib/financeiro/pix-estatico): o formato do QR estático, campo a campo. */
import { describe, expect, it } from "vitest";
import { cpfValido } from "@/lib/documento";
import { chaveParaOQr, identificadorDoPix, pixDaEmpresa } from "@/lib/financeiro/pix-estatico";

/** Lê o QR de volta: id → valor (o formato é tamanho e conteúdo, sem separador) */
function lerQr(s: string): Record<string, string> {
  const r: Record<string, string> = {};
  for (let i = 0; i < s.length;) { const n = Number(s.slice(i + 2, i + 4)); r[s.slice(i, i + 2)] = s.slice(i + 4, i + 4 + n); i += 4 + n; }
  return r;
}
const base = { chave: "financeiro@polar.exemplo", valor: 300, numero: "CR-3361/1", favorecido: "Polar Climatização Ltda", cidade: "São José dos Campos" };

describe("Pix estático da empresa", () => {
  it("leva a chave, o valor, o favorecido, a cidade e o identificador da cobrança", () => {
    const r = lerQr(pixDaEmpresa(base)!);
    expect(lerQr(r["26"])).toEqual({ "00": "br.gov.bcb.pix", "01": "financeiro@polar.exemplo" });
    expect(r).toMatchObject({ "00": "01", "52": "0000", "53": "986", "54": "300.00", "58": "BR", "59": "Polar Climatizacao Ltda", "60": "Sao Jose dos Ca" });
    expect(lerQr(r["62"])["05"]).toBe("CR3361P1");
  });

  it("o código verificador confere com o exemplo do manual do Banco Central (CRC16 CCITT-FALSE)", () => {
    // Manual de Padrões para Iniciação do Pix, QR estático de exemplo: chave aleatória, sem valor e com txid ***
    const manual = "00020126580014br.gov.bcb.pix0136123e4567-e12b-12d1-a456-4266554400005204000053039865802BR5913Fulano de Tal6008BRASILIA62070503***63041D3D";
    const nosso = pixDaEmpresa({ chave: "123e4567-e12b-12d1-a456-426655440000", valor: 1, numero: "***", favorecido: "Fulano de Tal", cidade: "BRASILIA" })!;
    // O mesmo código, com o valor a mais (campo 54); o do manual confirma a conta do verificador
    expect(nosso.slice(0, -4)).toBe(manual.slice(0, -4).replace("5802BR", "54041.005802BR"));
    const crc = (t: string) => { let c = 0xffff; for (const b of Buffer.from(t)) { c ^= b << 8; for (let i = 0; i < 8; i++) c = c & 0x8000 ? ((c << 1) ^ 0x1021) & 0xffff : (c << 1) & 0xffff; } return c.toString(16).toUpperCase().padStart(4, "0"); };
    expect(crc(manual.slice(0, -4))).toBe("1D3D");
    expect(nosso.slice(-4)).toBe(crc(nosso.slice(0, -4)));
  });

  it("o identificador só tem letras e números, e a parcela não se confunde com outro número", () => {
    expect(identificadorDoPix("CR-3361/2")).toBe("CR3361P2");
    expect(identificadorDoPix("CR-33612")).toBe("CR33612");
    expect(identificadorDoPix("CR-2026-0042")).toBe("CR20260042");
    expect(identificadorDoPix("X".repeat(40))).toHaveLength(25);
  });

  it("chave como digitada no cadastro; a inválida, a vazia e a que pode ser de outra pessoa não geram Pix", () => {
    expect(chaveParaOQr("11.222.333/0001-81")).toBe("11222333000181");
    expect(chaveParaOQr("(31) 98888-0101")).toBe("+5531988880101");
    expect(chaveParaOQr("31988880101")).toBe("+5531988880101");
    expect(chaveParaOQr(" Financeiro@Polar.exemplo ")).toBe("financeiro@polar.exemplo");
    for (const ruim of [null, "", "   ", "chave errada", "123", "119.900.000-00"]) expect(chaveParaOQr(ruim), String(ruim)).toBeNull();
    // 11 números soltos: é CPF válido e também celular com DDD. Pontuada, a chave diz o que é
    const ambigua = Array.from({ length: 2000 }, (_, n) => `1199${String(n).padStart(7, "0")}`).find(cpfValido)!;
    expect(chaveParaOQr(ambigua)).toBeNull();
    expect(chaveParaOQr(`(${ambigua.slice(0, 2)}) ${ambigua.slice(2)}`)).toBe(`+55${ambigua}`);
    expect(pixDaEmpresa({ ...base, chave: null })).toBeNull();
    expect(pixDaEmpresa({ ...base, valor: 0 })).toBeNull();
  });
});
