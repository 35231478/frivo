/**
 * O padrão dos documentos impressos (docs/varredura/pdfs.md). A folha em si é conferida no Chromium por
 * tests/pdfs/gerar.mjs; aqui fica o que a sustenta: o total no mesmo grupo da última linha e o cabeçalho único.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { CorpoTabela, DOC, LinhaAssinatura } from "@/components/documento/estilo-documento";
import { EmPartes, TimbreEmpresa } from "@/components/documento/timbre-empresa";
import { CabecalhoListaImpressa } from "@/components/financeiro/cabecalho-lista-impressa";
import { MedicaoDocumento } from "@/components/medicao/medicao-documento";

const EMPRESA = { nome: "Clima Fictícia Ltda", cnpj: "11222333000181", telefone: "6533334444", email: "contato@ficticia.example.com", logo: "data:image/png;base64,AAAA" };
const linhas = (n: number) => Array.from({ length: n }, (_, i) => createElement("tr", { key: i }, createElement("td", null, `item ${i + 1}`)));
const corpo = (p: object) => renderToStaticMarkup(createElement("table", null, createElement(CorpoTabela, { colunas: 5, linhas: linhas(3), ...p })));

describe("CorpoTabela: o total na folha da última linha", () => {
  it("a última linha e o fechamento ficam no mesmo grupo, que não parte", () => {
    const h = corpo({ fecho: "Total R$ 10,00" });
    expect(h.match(/<tbody/g)).toHaveLength(2);
    expect(h).toMatch(/<tbody class="break-inside-avoid"><tr><td>item 3<\/td><\/tr><tr data-fecho-tabela="true"><td colSpan="5" class="p-0">Total R\$ 10,00/);
    expect(h.indexOf("item 2")).toBeLessThan(h.indexOf("break-inside-avoid"));
  });
  it("um item só: um grupo só; sem fechamento, a tabela comum; última linha enorme pode partir", () => {
    expect(corpo({ linhas: linhas(1), fecho: "Total" }).match(/<tbody/g)).toHaveLength(1);
    expect(corpo({}).match(/<tbody/g)).toHaveLength(1);
    expect(corpo({ fecho: "Total", partir: true })).not.toContain("break-inside-avoid");
  });
});

it("a logo larga ou alta não fica presa num quadrado", () => {
  const h = renderToStaticMarkup(createElement(TimbreEmpresa, { empresa: EMPRESA }));
  const classe = /class="([^"]*)" data-logo-empresa/.exec(h)![1];
  expect(classe).toContain("w-auto");
  expect(classe).toContain("object-contain");
  expect(classe).not.toMatch(/(^| )(sm:)?w-(16|20)( |$)/);
});

it("o contato continua um texto só, com os pontos entre as partes", () => {
  const texto = renderToStaticMarkup(createElement(EmPartes, { texto: "Tel. (65) 3333-4444 · a@b.example.com · www.b.example.com" })).replace(/<[^>]+>/g, "");
  expect(texto).toBe("Tel. (65) 3333-4444 · a@b.example.com · www.b.example.com");
});

describe("medição: a mesma tabela e o mesmo total do orçamento", () => {
  const medicao = (itens: object[]) => renderToStaticMarkup(createElement(MedicaoDocumento, {
    empresa: EMPRESA, cliente: { nome: "Mercado Exemplo Ltda", cpfCnpj: null },
    medicao: { numero: "MED-1", tipo: "MENSAL_FIXO", status: "APROVADA", criadoEm: "2026-12-23T12:00:00Z", valorTotal: 1250.5, descontoValor: 0, descontoPercent: 0, valorLiquido: 1250.5, itens },
  } as any));
  it("colunas por extenso, R$ só no nome da coluna, total uma vez", () => {
    const h = medicao([{ descricao: "Limpeza", quantidade: 1, valorUnitario: 1250.5, valorTotal: 1250.5 }]);
    expect([...h.matchAll(/<th [^>]*>([^<]*)</g)].map((m) => m[1])).toEqual(["#", "Descrição", "Quantidade", "Valor unitário (R$)", "Valor total (R$)"]);
    expect(h).toContain(">1.250,50</td>");
    expect(h.match(/data-totais-medicao/g)).toHaveLength(1);
    expect(h).toContain(DOC.titulo);
  });
  it("sem item nenhum, o total continua no documento", () => {
    expect(medicao([]).match(/data-totais-medicao/g)).toHaveLength(1);
  });
});

describe("LinhaAssinatura: o nome, CPF ou CNPJ, e nunca sozinha numa folha", () => {
  const linha = (documento: string | null) => renderToStaticMarkup(createElement(LinhaAssinatura, { nome: "Pessoa Exemplo", documento }));
  it("o rótulo é o do documento", () => {
    expect(linha("12345678909")).toContain("CPF 123.456.789-09");
    expect(linha("11222333000181")).toContain("CNPJ 11.222.333/0001-81");
    expect(linha(null)).not.toMatch(/CPF|CNPJ/);
  });
  it("fica com o conteúdo de cima", () => expect(linha(null)).toMatch(/break-inside-avoid break-before-avoid/));
});

describe("listas de contas a pagar e a receber no papel", () => {
  it("o cabeçalho é o dos outros documentos, só no papel, com a página X de Y no pé", () => {
    const h = renderToStaticMarkup(createElement(CabecalhoListaImpressa, { empresa: EMPRESA, titulo: "Contas a pagar" }));
    expect(h).toMatch(/^<div class="hidden print:block"/);
    expect(h).toContain("data-logo-empresa");
    expect(h).toContain("CONTAS A PAGAR");
    expect(h).toContain("counter(page)");
    expect(h).toContain("counter(pages)");
  });
  it("o título que ordena sai como texto no papel: o Chrome não repete botão no cabeçalho da 2ª folha", () => {
    const css = readFileSync("app/globals.css", "utf8");
    expect(css).toContain("[data-tabela-planilha] th[data-titulo-papel] > button { display: none !important; }");
    expect(css).toContain("[data-tabela-planilha] th[data-titulo-papel]::before { content: attr(data-titulo-papel); }");
  });
});
