/**
 * Frente F, item 1: clonar orçamento. A regra pura da cópia (lib/orcamentos/copia) e o que a tela liga a ela: o item
 * "Clonar orçamento" em Mais opções (com a permissão de criar) e o construtor em modo novo com a faixa "Cópia do …".
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { copiaDoOrcamento } from "@/lib/orcamentos/copia";

const ler = (f: string) => fs.readFileSync(path.resolve(__dirname, "../..", f), "utf8");

const original = {
  id: "o1", codigo: "ORC-0001", nome: "Instalação", clienteId: "c1", validadeEm: new Date("2026-12-25"), issAliquota: 5,
  cobrancaMateriais: "EMBUTIDO", unidadeId: "u1",
  servicos: [{ id: "l1", descricao: "Instalação", quantidade: 4, materiais: [{ id: "m1", descricao: "Cobre", quantidade: 3 }] }],
  produtos: [{ id: "l2", descricao: "Suporte", quantidade: 4 }],
  ordensServicoIds: ["os1"], osPreCarregadas: [{ id: "os1" }],
  proposta: { artId: "art1", artNumero: "123", responsavelTecnicoId: "rt-saiu", valorMensal: 100 },
};

describe("copiaDoOrcamento", () => {
  it("tira código, validade, OS, ART e os ids das linhas e dos materiais; mantém o conteúdo, o cliente e o local", () => {
    const c = copiaDoOrcamento(original, { cobrancaMateriais: "PECAS_A_PARTE", responsaveisTecnicos: ["rt1"], responsavelPadrao: "rt1" });
    expect(c).not.toHaveProperty("id");
    expect(c).not.toHaveProperty("codigo");
    expect(c).not.toHaveProperty("osPreCarregadas");
    expect(c.validadeEm).toBeNull();
    expect(c.ordensServicoIds).toEqual([]);
    expect(c.servicos[0]).toMatchObject({ id: "", descricao: "Instalação", quantidade: 4 });
    expect(c.servicos[0].materiais).toEqual([{ descricao: "Cobre", quantidade: 3 }]);
    expect(c.produtos[0]).toMatchObject({ id: "", descricao: "Suporte" });
    expect([c.nome, c.clienteId, c.unidadeId]).toEqual(["Instalação", "c1", "u1"]);
    expect(c.proposta).toMatchObject({ artId: null, artNumero: null, valorMensal: 100 });
    expect(c.cobrancaMateriais).toBe("PECAS_A_PARTE");
  });
  it("o responsável técnico do original só fica se a empresa ainda o tem; senão, o padrão", () => {
    expect(copiaDoOrcamento(original, { responsaveisTecnicos: ["rt1"], responsavelPadrao: "rt1" }).proposta?.responsavelTecnicoId).toBe("rt1");
    expect(copiaDoOrcamento(original, { responsaveisTecnicos: ["rt-saiu"], responsavelPadrao: "rt1" }).proposta?.responsavelTecnicoId).toBe("rt-saiu");
  });
  it("não altera o objeto original", () => {
    const antes = JSON.stringify(original);
    copiaDoOrcamento(original, { responsaveisTecnicos: [] });
    expect(JSON.stringify(original)).toBe(antes);
  });
});

describe("a tela do clone", () => {
  it("Mais opções tem Clonar orçamento, com a permissão de criar, e leva ao orçamento novo com copiarDe", () => {
    const painel = ler("components/orcamento/painel-orcamento.tsx");
    expect(painel).toMatch(/\/orcamentos\/novo\?copiarDe=/);
    expect(painel).toMatch(/desabilitado=\{!pode\("orcamentos", "criar"\)\}/);
    expect(painel).toContain("Clonar orçamento");
  });
  it("a página nova confere o escopo do original e abre o construtor com a cópia; o formulário mostra a faixa e manda copiaDeId", () => {
    const pagina = ler("app/(dashboard)/orcamentos/novo/page.tsx");
    expect(pagina).toMatch(/noEscopo\(session\.user, "orcamento", copiarDe\)/);
    expect(pagina).toMatch(/copiaDe=\{\{/);
    const form = ler("components/forms/orcamento-form.tsx");
    expect(form).toContain("data-copia-de");
    expect(form).toMatch(/copiaDeId: copiaDe\.id/);
    // Clone: validade do padrão e linhas sem preço gravado (a tabela do cliente escolhido vale como item novo)
    expect(form).toMatch(/inicial && !copiaDe \? toInputDate/);
    expect(form).toMatch(/valorGravado: copiaDe \? undefined/);
  });
});
