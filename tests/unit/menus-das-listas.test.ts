/** Nomes do menu Ações, botão Conciliar e traço nos campos vazios, como no Conta Azul (auditoria, linhas 714, 715 e 720) */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const ler = (p: string) => readFileSync(p, "utf8");

describe("listas do financeiro e de Clientes", () => {
  it("receber e pagar com os mesmos nomes no menu Ações (o Cancelar do pagar fica: decisão do Edione, linha 33)", () => {
    const receber = ler("components/financeiro/conta-receber-acoes.tsx"), pagar = ler("components/financeiro/conta-pagar-acoes.tsx");
    for (const nome of ["Editar lançamento", "Ver detalhes do lançamento", "Clonar lançamento"]) for (const t of [receber, pagar]) expect(t).toContain(nome);
    expect(receber).toContain('"Excluir parcela" : "Excluir lançamento"');
    expect(receber).not.toMatch(/: "(Editar|Ver detalhes|Excluir)"\}/);
  });
  it("Conciliar da barra com o mesmo desenho de Editar, Desvincular e Arquivar", () => {
    const barra = ler("components/financeiro/conciliacao/aba-pendentes.tsx");
    const botoes = [...barra.matchAll(/<Button size="sm"([^>]*(?:=>[^>]*)*)data-lote-/g)].map((m) => m[1]);
    expect(botoes.length).toBe(4);
    for (const b of botoes) expect(b).toContain('variant="outline"');
  });
  it("Clientes: telefone e documento vazios com o traço, como o e-mail", () => {
    const pagina = ler("app/(dashboard)/clientes/page.tsx");
    expect(pagina).toMatch(/telefone: fone \? <LinkTelefone [^\n]*: VAZIO,/);
    expect(pagina).toMatch(/documento: c\.cpfCnpj\?\.trim\(\) \? [^\n]*: VAZIO,/);
    expect(pagina).not.toMatch(/telefone: [^\n]*: null,/);
  });
});
