/**
 * Quatro campos por linha (24/12, aproveitamento da tela): o endereço e os dados fiscais do cadastro, a regra da tabela de
 * preços e a identificação da fatura gastavam uma linha para um ou dois campos curtos, com a tela livre ao lado.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { FormGrid } from "@/components/ui/form-field";

const ler = (p: string) => readFileSync(p, "utf8");
const bloco = (s: string, de: string, ate: string) => { const i = s.indexOf(de); expect(i).toBeGreaterThan(-1); return s.slice(i, s.indexOf(ate, i)); };

describe("quatro campos por linha", () => {
  it("a grade de quatro: uma coluna no celular, duas na tela média, quatro na larga", () => {
    const html = renderToStaticMarkup(createElement(FormGrid, { cols: 4, children: null }));
    expect(html).toContain("grid-cols-1 sm:grid-cols-2 lg:grid-cols-4");
    expect(ler("app/globals.css")).toContain('[data-form-secao] [data-form-grade="4"] > * { grid-column: span 3; }');
  });
  it("cliente: o endereço numa grade só, na ordem de sempre", () => {
    const e = bloco(ler("components/forms/cliente-form.tsx"), "data-endereco-principal>", "</SecaoCadastro>");
    expect(e.match(/<FormGrid/g)).toHaveLength(1);
    const ordem = ["<CampoCep", 'label="Logradouro"', 'label="Número"', 'label="Complemento"', 'label="Bairro"', 'label="Cidade"', 'label="UF"'].map((c) => e.indexOf(c));
    expect(ordem.every((x) => x > -1)).toBe(true);
    expect(ordem).toEqual([...ordem].sort((a, b) => a - b));
  });
  it("colaborador: o telefone na linha do RG e o endereço numa grade só", () => {
    const f = ler("components/forms/colaborador-form.tsx");
    const id = bloco(f, '<FormSection title="Identificação">', "</FormSection>"), e = bloco(f, '<FormSection title="Endereço">', "</FormSection>");
    expect(id.match(/<FormGrid/g)).toHaveLength(2);
    for (const c of ["Nome completo", "CPF", "E-mail", "RG", "Data de nascimento", "Telefone"]) expect(id).toContain(`label="${c}"`);
    expect(e.match(/<FormGrid/g)).toHaveLength(1);
    for (const c of ["Logradouro", "Número", "Complemento", "Bairro", "Cidade", "Estado"]) expect(e).toContain(`label="${c}"`);
  });
  it("cliente: os campos fiscais numa grade só, sem perder nenhum", () => {
    const f = bloco(ler("components/forms/cliente-form.tsx"), "data-secao-fiscal>", "</SecaoCadastro>");
    expect(f.match(/<FormGrid/g)).toHaveLength(1);
    for (const c of ["Razão social", "Optante pelo Simples Nacional?", "Órgão público?", "Indicador de Inscrição estadual", "Inscrição estadual", "Inscrição municipal", "Inscrição SUFRAMA"]) expect(f).toContain(`label="${c}"`);
  });
});
