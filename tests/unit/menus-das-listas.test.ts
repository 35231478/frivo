/** Nomes do menu Ações, botão Conciliar e traço nos campos vazios, como no Conta Azul (auditoria, linhas 712, 714, 715, 716, 719 e 720) */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const ler = (p: string) => readFileSync(p, "utf8");

describe("listas do financeiro e de Clientes", () => {
  it("receber e pagar com os mesmos nomes no menu Ações (o Cancelar do pagar fica: decisão do Edione, linha 33)", () => {
    const receber = ler("components/financeiro/conta-receber-acoes.tsx"), pagar = ler("components/financeiro/conta-pagar-acoes.tsx");
    for (const nome of ["Editar lançamento", "Ver detalhes do lançamento", "Clonar lançamento"]) for (const t of [receber, pagar]) expect(t).toContain(nome);
    // A parcela tira o lançamento parcelado inteiro, nos dois lados
    expect(receber).toContain('rotulo="Excluir lançamento"');
    for (const t of [receber, pagar]) expect(t).toContain("Excluir lançamento parcelado");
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
  it("Histórico: data e hora sem o \"às\"", () => {
    const h = ler("components/historico/historico-view.tsx");
    expect(h.match(/formatarData\(l\.quando, "dd\/MM\/yyyy HH:mm"\)/g)).toHaveLength(2);
    expect(h).not.toContain("formatarDataHora");
  });
  it("grupo e categoria na mesma gaveta, com o mesmo campo Descrição", () => {
    const plano = ler("components/financeiro/plano-categorias.tsx");
    const gaveta = plano.slice(plano.indexOf("data-form-categoria"));
    expect(gaveta.match(/label="Descrição"/g)).toHaveLength(1);
    expect(gaveta).not.toContain('<FormField label="Nome do grupo"');
    expect(plano).toContain("? \"Editar\" : \"Nova\"} categoria ${deTipo(f.tipo)}");
  });
  it("Ações da conta › Editar abre a página com os dois cartões fechados", () => {
    expect(ler("components/financeiro/conta-financeira-topo.tsx")).toMatch(/id="editar-conta" icone=\{Pencil\} href=\{`\/financeiro\/contas-financeiras\/\$\{encodeURIComponent\(conta\.id\)\}\/editar`\}/);
  });
});
