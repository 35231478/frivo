/**
 * CPF e CNPJ gravados só com os números (planilha, integração) aparecem com a pontuação na edição, nos locais e nos
 * documentos da obra; salvar sem mexer não vira mudança no Histórico.
 */
import { describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {}, back: () => {} }),
  useSearchParams: () => new URLSearchParams(), usePathname: () => "/clientes/c1/editar",
}));

import { ClienteForm } from "@/components/forms/cliente-form";
import { diferencasDoCliente } from "@/lib/clientes/alteracoes";
import { diferencasDoLocal } from "@/lib/localizacoes/alteracoes-server";

const campo = (inicial: Record<string, unknown>) => {
  const h = renderToStaticMarkup(createElement(ClienteForm as any, { clienteId: "c1", initialData: { id: "c1", nome: "Clínica Boa Vida", ativo: true, ...inicial } }));
  return h.match(/<input[^>]*name="cpfCnpj"[^>]*>/)?.[0] ?? "";
};

describe("documento com a máscara", () => {
  it("histórico: o mesmo número com e sem pontuação não é mudança; número diferente é, e sai com a máscara", () => {
    expect(diferencasDoCliente({ cpfCnpj: "11222333000181" }, { cpfCnpj: "11.222.333/0001-81" })).toEqual([]);
    expect(diferencasDoCliente({ cpfCnpj: "11222333000181" }, { cpfCnpj: "52998224725" })).toEqual([
      { campo: "cpfCnpj", rotulo: "CPF/CNPJ", de: "11.222.333/0001-81", para: "529.982.247-25" },
    ]);
    // passaporte: como foi escrito
    expect(diferencasDoCliente({ cpfCnpj: null }, { cpfCnpj: "FX 90211" })[0].para).toBe("FX 90211");
    expect(diferencasDoLocal({ cnpj: "11222333000181" }, { cnpj: "11.222.333/0001-81" })).toEqual([]);
  });

  it("edição do cadastro: empresa e pessoa com a máscara; estrangeiro como está gravado", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(campo({ tipoPessoa: "JURIDICA", cpfCnpj: "11222333000181" })).toBeTruthy();
    const fonte = readFileSync("components/forms/cliente-form.tsx", "utf8");
    expect(fonte).toContain('initialData.tipoPessoa === "ESTRANGEIRA" ? initialData.cpfCnpj ?? "" : formatarDocumento(initialData.cpfCnpj ?? "")');
  });

  it("nenhuma tela escreve o CNPJ do local ou da empresa como veio do banco", () => {
    for (const f of ["components/forms/unidades-manager.tsx", "components/localizacoes/localizacoes-lista.tsx", "components/admin/empresas-admin.tsx",
      ...["relatorio", "medicao", "aditivo", "termo"].map((x) => `app/(publico)/obra/${x}/[token]/page.tsx`)]) {
      expect(readFileSync(f, "utf8"), f).not.toMatch(/(CNPJ |>)\$?\{\w+(\.empresa)?\.(cnpj|documento)\}/);
    }
  });
});
