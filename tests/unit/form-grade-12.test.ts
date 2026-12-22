/**
 * Formulário largo (22/12, pedido do Edione no #1312): como no Conta Azul, as linhas de campos ocupam 75% do cartão
 * numa grade de 12 colunas. Campos lado a lado, texto longo (textarea) na linha toda, campo curto (data, CEP, UF,
 * número, ano) com 3 das 12 colunas, sem esticar. Abaixo de 60rem (gaveta, modal, celular) nada muda.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ehCampoCurto } from "@/components/ui/form-field";

const css = readFileSync("app/globals.css", "utf8");
const regra = css.slice(css.indexOf("@container form-secao (min-width: 60rem)"));
const bloco = regra.slice(0, regra.indexOf("\n}\n"));

describe("grade de 12 colunas do formulário largo", () => {
  it("só vale com a seção acima de 60rem: no celular, na gaveta e no modal a grade fica como era", () => {
    expect(css).toContain("[data-form-secao] { container: form-secao / inline-size; }");
    expect(bloco).toContain("@container form-secao (min-width: 60rem)");
  });

  it("a linha de campos tem 12 colunas e ocupa 75% do cartão (não mais a metade)", () => {
    expect(bloco).toMatch(/\[data-form-grade\] \{ grid-template-columns: repeat\(12, minmax\(0, 1fr\)\); max-width: 75%; \}/);
    expect(bloco).not.toContain("calc(50% - 0.5rem)");
  });

  it("grade de 2: 6 colunas por campo; de 3: 4; o campo de 2 terços fica com 8", () => {
    expect(bloco).toMatch(/\[data-form-grade="2"\] > \* \{ grid-column: span 6; \}/);
    expect(bloco).toMatch(/\[data-form-grade="3"\] > \* \{ grid-column: span 4; \}/);
    expect(bloco).toMatch(/\[data-form-grade="3"\] > \.sm\\:col-span-2 \{ grid-column: span 8; \}/);
  });

  it("texto longo na linha toda e campo curto com 3 colunas", () => {
    expect(bloco).toMatch(/\[data-form-campo\]:has\(textarea\) \{ grid-column: 1 \/ -1; \}/);
    expect(bloco).toMatch(/\[data-form-campo\]\[data-campo-curto\] \{ grid-column: span 3; \}/);
  });
});

describe("campo curto", () => {
  it("data, hora e CEP pelo formato", () => {
    for (const f of ["data", "hora", "cep"]) expect(ehCampoCurto("Qualquer", f)).toBe(true);
    expect(ehCampoCurto("Telefone", "telefone")).toBe(false);
  });

  it("pelo rótulo: datas, prazos, CEP, UF, número e ano", () => {
    for (const r of ["Data de início", "Data de admissão", "Prazo para concluir", "Prazo necessário", "CEP", "UF", "Estado", "Número", "Ano de fabricação", "Ano modelo"]) {
      expect(ehCampoCurto(r)).toBe(true);
    }
  });

  it("campo de texto comum não é curto (placa tem placeholder longo e fica na largura da grade)", () => {
    for (const r of ["Razão social", "Logradouro", "Descrição", "Placa", "Cidade", "Database", "Prazos de entrega"]) {
      expect(ehCampoCurto(r)).toBe(false);
    }
  });
});
