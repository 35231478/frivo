// @vitest-environment happy-dom
/**
 * Varredura de documentos (PR 7c) — DOC-09: um cabeçalho e um rodapé únicos para os documentos.
 *  - cabeçalho: timbre da empresa; à direita "<Rótulo> Nº", o número (tabular, sem mono) e "Emitido em dd/mm/aaaa às hh:mm";
 *    título central em caixa alta;
 *  - rodapé: "Empresa · CNPJ"; na impressão, "Empresa · CNPJ · Página x de y" no pé de cada folha (@page);
 *  - os documentos (relatórios, OS, orçamento, medição, recibo) usam os dois.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { CabecalhoDocumento, RodapeDocumento, textoCss, textoEmissao, textoRodape, CabecalhoDasFolhas, nomeDaFolha } from "@/components/documento/timbre-empresa";
import { RelatorioDocumento } from "@/components/relatorio/relatorio-documento";

const RAIZ = path.resolve(__dirname, "../..");
const ler = (f: string) => readFileSync(path.join(RAIZ, f), "utf8");
const EMPRESA = { nome: "Polar Climatização Ltda", nomeFantasia: "Polar Clima", cnpj: "11111111000111" };

function montar(html: string) {
  const d = document.createElement("div");
  d.innerHTML = html;
  return d;
}
const texto = (el: Element | null | undefined) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();

describe("DOC-09: o cabeçalho único", () => {
  it("rótulo com Nº, número sem mono, emissão por extenso e título em caixa alta", () => {
    const d = montar(renderToStaticMarkup(createElement(CabecalhoDocumento, {
      empresa: EMPRESA, rotulo: "Orçamento", numero: "ORC-2026-0015", titulo: "Proposta comercial", emitidoEm: "2026-10-26T17:05:00Z", // 14:05 no horário de Brasília
    })));
    expect(texto(d.querySelector("[data-rotulo-documento]"))).toBe("Orçamento Nº");
    const numero = d.querySelector("[data-numero-documento]")!;
    expect(texto(numero)).toBe("ORC-2026-0015");
    expect(numero.className).toContain("tabular-nums");
    expect(numero.className).not.toContain("font-mono");
    expect(texto(d.querySelector("[data-emissao-documento]"))).toBe("Emitido em 26/10/2026 às 14:05");
    expect(texto(d.querySelector("[data-titulo-documento]"))).toBe("PROPOSTA COMERCIAL");
    expect(texto(d.querySelector("[data-timbre-nome]"))).toBe("Polar Clima");
  });

  it("sem título, nada de h1; semIniciais tira o quadrado das iniciais quando não há logo", () => {
    const com = montar(renderToStaticMarkup(createElement(CabecalhoDocumento, { empresa: EMPRESA, rotulo: "Recibo", numero: "CR-900" })));
    expect(com.querySelector("[data-titulo-documento]")).toBeNull();
    expect(texto(com.querySelector("[data-timbre]"))).toContain("PO");
    const sem = montar(renderToStaticMarkup(createElement(CabecalhoDocumento, { empresa: EMPRESA, rotulo: "Medição", numero: "MED-1", semIniciais: true })));
    expect(texto(sem.querySelector("[data-timbre]"))).not.toMatch(/^PO/);
  });

  it("textoEmissao: o mesmo formato em todos, no horário de Brasília", () => {
    expect(textoEmissao("2026-12-08T12:07:00Z")).toBe("Emitido em 08/12/2026 às 09:07");
  });
});

describe("DOC-09: o rodapé único", () => {
  it("'Empresa · CNPJ' na tela; na impressão, no pé de cada folha com 'Página x de y'", () => {
    const html = renderToStaticMarkup(createElement(RodapeDocumento, { empresa: EMPRESA, children: "Documento eletrônico" }));
    const d = montar(html);
    expect(texto(d.querySelector("[data-rodape-empresa]"))).toBe("Polar Clima · CNPJ 11.111.111/0001-11");
    expect(texto(d.querySelector("[data-rodape-extra]"))).toBe("Documento eletrônico");
    const css = d.querySelector("style")!.textContent!;
    // À esquerda o documento e a empresa (espaço e hífen que não partem no CNPJ); à direita, a página
    expect(css).toContain("@bottom-left");
    expect(css).toContain(`"${textoCss("Polar Clima · CNPJ\u00a011.111.111/0001\u201111")}"`);
    expect(css).toMatch(/@bottom-right \{ content: "Página " counter\(page\) " de " counter\(pages\)/);
  });

  it("`documento`: o número vai para o pé de cada folha e não abre uma folha só para ele no fim", () => {
    const d = montar(renderToStaticMarkup(createElement(RodapeDocumento, { empresa: EMPRESA, documento: "Orçamento Nº 2026-0042" })));
    expect(d.querySelector("style")!.textContent).toContain(textoCss("Orçamento\u00a0Nº\u00a02026-0042 · Polar Clima"));
    expect(d.querySelector("[data-rodape-documento]")!.className).toContain("print:hidden");
    expect(texto(d.querySelector("[data-rodape-numero]"))).toBe("Orçamento Nº 2026-0042");
  });

  it("sem acréscimo, o rodapé do fim some na impressão (o pé da folha já tem tudo)", () => {
    const d = montar(renderToStaticMarkup(createElement(RodapeDocumento, { empresa: EMPRESA })));
    expect(d.querySelector("[data-rodape-documento]")!.className).toContain("print:hidden");
    expect(d.querySelector("[data-rodape-extra]")).toBeNull();
  });

  it("o nome da empresa não quebra o CSS: aspas, barra invertida e '<' viram escape", () => {
    const css = textoCss('Clima "Bom" \\ </style>');
    expect(css).not.toContain('"');
    expect(css).not.toContain("<");
    expect(css).toBe("Clima \\22 Bom\\22  \\5c  \\3c /style\\3e ");
    expect(textoRodape({ nome: "Razão", nomeFantasia: "  ", cnpj: "11111111000111" })).toBe("Razão · CNPJ 11.111.111/0001-11");
  });
});

describe("Cabeçalho da 2ª folha em diante (orçamento e proposta)", () => {
  const css = (p: Partial<Parameters<typeof CabecalhoDasFolhas>[0]> = {}) => montar(renderToStaticMarkup(createElement(CabecalhoDasFolhas, {
    empresa: { ...EMPRESA, telefone: "6530001000", email: "contato@polar.exemplo" } as any, documento: "Orçamento Nº 2026-0042", cliente: "Clínica Vitta Ltda", folha: nomeDaFolha("ORC-2026-0042"), ...p,
  }))).querySelector("style")!.textContent!;

  it("empresa, CNPJ e contato à esquerda; documento e cliente à direita; a 1ª folha fica só com o timbre", () => {
    const c = css();
    expect(c).toContain(`@page folha-ORC-2026-0042 { @top-left { content: "Polar Clima\\a CNPJ 11.111.111/0001-11 · Tel. (65) 3000-1000 · contato${textoCss("@")}polar.exemplo"`);
    expect(c).toContain(`@top-right { content: "Orçamento Nº 2026-0042\\a Cliente${textoCss(":")} Clínica Vitta Ltda"`);
    expect(c).toMatch(/@page folha-ORC-2026-0042:first \{ @top-left \{ content: none; \} @top-right \{ content: none; \} \}/);
    expect(c).toContain('[data-folha="folha-ORC-2026-0042"] { page: folha-ORC-2026-0042; }');
  });
  it("nome longo é cortado; aspas e barra não quebram o CSS; código com caractere solto vira nome de folha válido", () => {
    const c = css({ cliente: `Condomínio "Alto" ${"x".repeat(90)}` });
    expect(c).toContain(textoCss('Condomínio "Alto"'));
    expect(c).not.toContain("x".repeat(70));
    expect(nomeDaFolha("ORC 12/3")).toBe("folha-ORC-12-3");
  });
  it("vários documentos na mesma impressão: cada um com a sua folha, no cabeçalho e no rodapé", () => {
    const pe = (folha?: string) => montar(renderToStaticMarkup(createElement(RodapeDocumento, { empresa: EMPRESA, documento: "Orçamento Nº 1", folha }))).querySelector("style")!.textContent!;
    expect(pe("folha-ORC-1")).toMatch(/^@page folha-ORC-1 \{ @bottom-left/);
    expect(pe()).toMatch(/^@page \{ @bottom-left/);
    for (const arquivo of ["components/orcamento/orcamento-documento.tsx", "components/orcamento/proposta-documento.tsx"]) {
      const fonte = ler(arquivo);
      expect(fonte).toContain("data-folha={folha}");
      expect(fonte).toContain("<CabecalhoDasFolhas");
      expect(fonte).toMatch(/<RodapeDocumento [^\n]*folha=\{folha\}/);
    }
  });
});

describe("DOC-09: os documentos usam o cabeçalho e o rodapé únicos", () => {
  it.each([
    "components/relatorio/relatorio-os-documento.tsx",
    "components/relatorio/relatorio-documento.tsx",
    "components/relatorio/relatorio-geral-documento.tsx",
    "components/relatorio/atividade-documento.tsx",
    "components/medicao/medicao-documento.tsx",
    "components/orcamento/orcamento-documento.tsx",
    "app/(impressao)/financeiro/contas-receber/[id]/recibo/page.tsx",
  ])("%s", (arquivo) => {
    const fonte = ler(arquivo);
    expect(fonte).toContain("<CabecalhoDocumento");
    expect(fonte).toContain("<RodapeDocumento");
    // nada dos formatos antigos
    expect(fonte).not.toMatch(/Tel[:.] /);
    expect(fonte).not.toContain("documento gerado em");
  });

  it("relatório do link: um cabeçalho, uma emissão, o rodapé no fim", () => {
    const d = montar(renderToStaticMarkup(createElement(RelatorioDocumento, {
      relatorio: { numero: "REL-1", tipo: "MANUTENCAO", status: "RASCUNHO", mesReferencia: 12, anoReferencia: 2026, valorFinanceiro: 0, observacao: null, criadoEm: "2026-12-08T12:40:00.000Z" },
      empresa: EMPRESA,
      os: { numero: "OS-1226", descricao: "Preventiva", criadoEm: "2026-12-04T12:00:00.000Z", cliente: { nome: "Clínica Vitta", cpfCnpj: "22222222000122" }, atividades: [] } as any,
      equipamentos: [],
    })));
    expect(d.querySelectorAll("[data-identificacao-documento]")).toHaveLength(1);
    // Relatório único (d): o número do documento é o da OS
    expect(texto(d.querySelector("[data-rotulo-documento]"))).toBe("Ordem de serviço Nº");
    expect(texto(d.querySelector("[data-numero-documento]"))).toBe("OS-1226");
    expect(d.querySelectorAll("[data-emissao-documento]")).toHaveLength(1);
    expect(d.querySelectorAll("[data-rodape-documento]")).toHaveLength(1);
    expect(texto(d.querySelector("[data-documento-cliente]"))).toMatch(/^CNPJ /);
  });
});
