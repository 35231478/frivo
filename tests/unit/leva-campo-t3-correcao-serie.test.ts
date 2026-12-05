/**
 * Correção do T3 (campo 05/12), item 4: na etiqueta da ELGIN a série costuma estar num adesivo à parte, com código de
 * barras. A série com rótulo no texto (S/N, Serial, Nº de série, No de serie, N/S, Serial No) e os códigos de barras
 * da MESMA foto da etiqueta (BarcodeDetector; sem dependência nova). Regras PURAS.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const ia = vi.hoisted(() => ({ chamarClaude: vi.fn() }));
vi.mock("@/lib/ocr-ia", async (orig) => ({ ...(await orig<typeof import("@/lib/ocr-ia")>()), chamarClaude: ia.chamarClaude }));

import { serieDoTexto } from "@/lib/texto/serie-etiqueta";
import { CAMPOS_ETIQUETA, lerEtiqueta } from "@/lib/equipamento-ocr";
import { detectorTodosNativo, lerCodigosDaFoto, separarCodigos } from "@/lib/qr/leitor";

describe("correção T3: a série na etiqueta — rótulos e código de barras", () => {
  it("aceita S/N, Serial, Serial No, Nº de série, No de serie, N/S (maiúsculas e acentos não contam)", () => {
    expect(serieDoTexto("S/N: 2206HEFI00123")).toBe("2206HEFI00123");
    expect(serieDoTexto("Pressão 4,2 MPa; Serial No. 7A1234X")).toBe("7A1234X");
    expect(serieDoTexto("Serial: XK-12345")).toBe("XK-12345");
    expect(serieDoTexto("Nº de série: 9A8B7C6")).toBe("9A8B7C6");
    expect(serieDoTexto("No de serie 55667788")).toBe("55667788");
    expect(serieDoTexto("N/S 7788AA")).toBe("7788AA");
    expect(serieDoTexto("NÚMERO DE SÉRIE - 1234ABCD")).toBe("1234ABCD");
    expect(serieDoTexto("Serial Number #SN0099")).toBe("SN0099");
  });
  it("sem rótulo, ou valor sem dígito: nada", () => {
    expect(serieDoTexto("Linha Série Eco Inverter")).toBeNull();
    expect(serieDoTexto("Carga de gás 0,8 kg R410A")).toBeNull();
    expect(serieDoTexto(null)).toBeNull();
  });

  it("a leitura da etiqueta pede os rótulos e, sem série no campo, pega a do texto (como duvidosa)", async () => {
    ia.chamarClaude.mockReset();
    const resposta = (numero_serie: string | null, outras: string | null) => ({
      legivel: true, problema_imagem: null, unidade: null, duvidosos: [], outras_informacoes: outras,
      campos: { ...Object.fromEntries(CAMPOS_ETIQUETA.map((c) => [c, null])), marca: "ELGIN", modelo: "HEFI18B2FB", numero_serie },
    });
    ia.chamarClaude.mockResolvedValue(resposta(null, "Adesivo à parte: S/N 2206HEFI00123"));
    const r = await lerEtiqueta("data:image/jpeg;base64,QUJD");
    expect(r.campos.numero_serie).toBe("2206HEFI00123");
    expect(r.duvidosos).toContain("numero_serie");
    expect(r.naoLidos).not.toContain("numero_serie");
    const [prompt] = ia.chamarClaude.mock.calls[0] as [string];
    for (const rotulo of ["S/N", "N/S", "Serial No", "Nº de série", "No de serie", "código de barras"]) expect(prompt).toContain(rotulo);
    // a do campo vale; o texto não troca
    ia.chamarClaude.mockResolvedValue(resposta("CAMPO-1", "S/N 2206HEFI00123"));
    expect((await lerEtiqueta("data:image/jpeg;base64,QUJD")).campos.numero_serie).toBe("CAMPO-1");
  });

  describe("os códigos da MESMA foto", () => {
    beforeEach(() => vi.unstubAllGlobals());
    it("separa o QR dos códigos de barras (sem repetir)", () => {
      expect(separarCodigos([
        { formato: "code_128", valor: "2206HEFI00123" }, { formato: "qr_code", valor: "QR-10" }, { formato: "ean_13", valor: "7891234567895" }, { formato: "code_128", valor: "2206HEFI00123" },
      ])).toEqual({ qr: "QR-10", barras: ["2206HEFI00123", "7891234567895"] });
      expect(separarCodigos([])).toEqual({ qr: null, barras: [] });
    });
    it("o detector nativo lê TODOS os formatos da etiqueta que o navegador tem; sem detector, nada", async () => {
      const criados: string[][] = [];
      class BD {
        constructor(o: { formats: string[] }) { criados.push(o.formats); }
        async detect() { return [{ rawValue: " 2206HEFI00123 ", format: "code_128" }, { rawValue: "", format: "ean_13" }]; }
        static async getSupportedFormats() { return ["qr_code", "code_128", "ean_13", "aztec"]; }
      }
      vi.stubGlobal("BarcodeDetector", BD);
      const d = await detectorTodosNativo();
      expect(criados).toEqual([["qr_code", "code_128", "ean_13"]]);
      expect(await d!({} as never)).toEqual([{ formato: "code_128", valor: "2206HEFI00123" }]);
      vi.unstubAllGlobals();
      expect(await detectorTodosNativo()).toBeNull();
    });
    it("lê a foto da etiqueta com o detector e devolve o QR e as barras", async () => {
      vi.stubGlobal("createImageBitmap", async () => ({ width: 100, height: 80, close() {} }));
      const foto = new Blob(["x"], { type: "image/jpeg" });
      const r = await lerCodigosDaFoto(foto, async () => [{ formato: "code_128", valor: "2206HEFI00123" }, { formato: "qr_code", valor: "QR-10" }]);
      expect(r).toEqual({ qr: "QR-10", barras: ["2206HEFI00123"] });
    });
  });
});
