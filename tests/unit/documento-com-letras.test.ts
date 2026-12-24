/**
 * O documento com letras não perde nenhuma na tela: o do cadastro estrangeiro sai como foi digitado e o CNPJ alfanumérico
 * ganha a pontuação. O botão de copiar da lista de clientes copia o que se vê e diz o tipo certo.
 */
import { describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { formatarCpfCnpj } from "@/lib/utils";
import { formatarDocumento } from "@/lib/documento";
import { CopiarDocumento } from "@/components/clientes/copiar-documento";

vi.mock("@/components/ui/avisos", () => ({ toast: () => {} }));

describe("documento com letras", () => {
  it.each([formatarCpfCnpj, formatarDocumento])("estrangeiro como foi digitado, CNPJ alfanumérico com a pontuação, CPF e CNPJ como sempre", (f) => {
    expect(f("CL-7788123")).toBe("CL-7788123");
    expect(f("AR 20.123.456-789")).toBe("AR 20.123.456-789");
    expect(f("12abc34501de35")).toBe("12.ABC.345/01DE-35");
    expect(f("12.ABC.345/01DE-35")).toBe("12.ABC.345/01DE-35");
    expect(f("52998224725")).toBe("529.982.247-25");
    expect(f("11222333000181")).toBe("11.222.333/0001-81");
    expect(f("11.222.333/0001-81")).toBe("11.222.333/0001-81");
  });
  it("sem documento, nada", () => { for (const v of [null, undefined, "", "  "]) expect(formatarCpfCnpj(v)).toBe(""); });
  it("copiar diz o que copia", () => {
    const html = (documento: string) => renderToStaticMarkup(createElement(CopiarDocumento, { documento }));
    expect(html("CL-7788123")).toContain('aria-label="Copiar documento CL-7788123"');
    expect(html("12ABC34501DE35")).toContain('aria-label="Copiar CNPJ 12.ABC.345/01DE-35"');
    expect(html("52998224725")).toContain('aria-label="Copiar CPF 529.982.247-25"');
  });
});
