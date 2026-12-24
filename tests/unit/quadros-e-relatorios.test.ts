/** Quadros de situação largos em Produtos e a engrenagem antes da seta nos Relatórios (auditoria do Conta Azul, 704 e 705) */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const ler = (p: string) => readFileSync(p, "utf8");

describe("quadros de situação e grupos de relatórios", () => {
  it("Produtos e Serviços usam a mesma faixa de quadros de Clientes", () => {
    const lista = ler("components/cadastros/cadastro-padrao.tsx");
    expect(lista).toContain("abas={contaAzul && !def.faixas ? (");
    expect(lista).toContain("<FaixaQuantidade");
    expect(ler("components/clientes/topo-lista-clientes.tsx")).toContain("FaixaQuantidade");
  });
  it("a seta fica na ponta direita de todos os grupos e a engrenagem vem antes dela", () => {
    const grupo = ler("components/financeiro/relatorios-view.tsx");
    expect(grupo).toMatch(/data-configurar-grupo=\{g\.id\}\s+className="absolute right-11 /);
    expect(grupo).toContain('configurar && "pr-10"');
  });
});
