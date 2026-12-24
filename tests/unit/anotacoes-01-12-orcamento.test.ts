// @vitest-environment happy-dom
/**
 * Anotações 01/12 (Frivo) — PR A, orçamento: as regras puras e as telas que não têm teste próprio.
 *  - "voltar ao padrão" aparece quando o item da composição foi mudado (quantidade ≠ padrão, "não usado", alterado à
 *    mão nos metros); o avulso não tem padrão a voltar;
 *  - a descrição cadastrada do serviço sai do campo do nome e vai para a linha própria dela, embaixo; editar recompõe
 *    o texto único que o orçamento grava ("Nome — descrição"), sem aparar o que está sendo digitado;
 *  - documento cancelado: a marca "CANCELADO - NÃO VÁLIDO" (a versão interna também), nada nos outros status;
 *  - disponível: sem "faltam" antes da aprovação (mostrarFalta=false); com ele, o aviso de sempre.
 */
import { afterEach, describe, expect, it } from "vitest";
import { act, createElement, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { materialMudado } from "@/lib/orcamentos/materiais";
import { juntarPartesDoItem, partesEditaveisDoItem, partesItemDocumento } from "@/lib/orcamentos/proposta";
import { documentoCancelado, TEXTO_CANCELADO } from "@/lib/orcamentos/documento-opcoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let caixa: HTMLDivElement | null = null;
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); root = null; caixa = null; document.body.innerHTML = ""; });
const esperar = () => act(async () => { for (let i = 0; i < 4; i++) await new Promise((r) => setTimeout(r, 0)); });
const $ = <T extends Element = HTMLElement>(sel: string) => document.querySelector(sel) as T | null;
async function digitar(el: Element | null | undefined, v: string) {
  expect(el).toBeTruthy();
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  await act(async () => { Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, v); el!.dispatchEvent(new Event("input", { bubbles: true })); });
  await esperar();
}

describe("voltar ao padrão (materialMudado)", () => {
  it("mudou da composição = sim; no padrão, avulso ou sem padrão = não", () => {
    expect(materialMudado({ quantidade: 3, quantidadePadrao: 3 })).toBe(false);
    expect(materialMudado({ quantidade: 5, quantidadePadrao: 3 })).toBe(true);
    expect(materialMudado({ quantidade: 0, quantidadePadrao: 1 })).toBe(true); // "não usado"
    expect(materialMudado({ quantidade: 3, quantidadePadrao: 3, alteradoMao: true })).toBe(true);
    expect(materialMudado({ quantidade: 2, quantidadePadrao: 0 })).toBe(false); // avulso
    expect(materialMudado({ quantidade: 0.1 + 0.2, quantidadePadrao: 0.3 })).toBe(false); // arredonda em 3 casas
  });
});

describe("descrição do item em linha própria", () => {
  it("separa o nome da descrição sem aparar o que se digita e junta de volta; vazia tira a descrição", () => {
    expect(partesEditaveisDoItem("Instalação split — Até 12.000 BTU", "Instalação split")).toEqual({ nome: "Instalação split", detalhe: "Até 12.000 BTU" });
    // nome mudado à mão: pelo 1º separador; o espaço do fim fica (a pessoa ainda está digitando)
    expect(partesEditaveisDoItem("Instalação  — Até 12.000 BTU ", "Instalação split")).toEqual({ nome: "Instalação ", detalhe: "Até 12.000 BTU " });
    expect(partesEditaveisDoItem("Item digitado", null)).toEqual({ nome: "Item digitado", detalhe: null });
    expect(juntarPartesDoItem("Instalação split", "Até 12.000 BTU")).toBe("Instalação split — Até 12.000 BTU");
    expect(juntarPartesDoItem("Instalação split", "   ")).toBe("Instalação split");
    expect(juntarPartesDoItem("Instalação split", null)).toBe("Instalação split");
    // o documento lê igual ao que o construtor grava (um jeito só)
    const gravado = juntarPartesDoItem("Instalação split", "Até 12.000 BTU");
    expect(partesItemDocumento(gravado, { vinculado: true, nome: "Instalação split" })).toEqual({ nome: "Instalação split", detalhe: "Até 12.000 BTU" });
  });

  it("na tabela de itens: o nome no campo da linha e a descrição embaixo; editar qualquer um recompõe o texto gravado", async () => {
    const { ItensTabela } = await import("@/components/orcamento/itens-tabela");
    const catalogo = [{ id: "s1", nome: "Instalação split", descricao: "Até 12.000 BTU, com suporte", unidade: "un", valorPadrao: 500 }];
    let atual: any[] = [];
    function Tela() {
      const [itens, setItens] = useState<any[]>([{ id: "l1", catalogoId: "s1", descricao: "Instalação split — Até 12.000 BTU, com suporte", quantidade: 1, valorUnitario: 500 }]);
      atual = itens;
      return createElement(ItensTabela, { titulo: "Serviços", labelAdicionar: "Pesquisar", catalogo, itens, onChange: setItens, totalEditavel: true });
    }
    caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
    await act(async () => { root!.render(createElement(Tela)); });
    const nome = $<HTMLInputElement>("[aria-label='Descrição do item']")!;
    const desc = $<HTMLTextAreaElement>("[data-descricao-cadastrada]")!;
    expect(nome.value).toBe("Instalação split");
    expect(desc.value).toBe("Até 12.000 BTU, com suporte");
    // a descrição fica DEPOIS do campo do nome, na mesma célula (linha própria)
    expect(nome.compareDocumentPosition(desc) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await digitar(desc, "Até 18.000 BTU ");
    expect(atual[0].descricao).toBe("Instalação split — Até 18.000 BTU ");
    expect($<HTMLTextAreaElement>("[data-descricao-cadastrada]")!.value).toBe("Até 18.000 BTU "); // o espaço não some
    await digitar($("[aria-label='Descrição do item']"), "Instalação de split");
    expect(atual[0].descricao).toBe("Instalação de split — Até 18.000 BTU ");
    // apagar a descrição tira a linha dela
    await digitar($("[data-descricao-cadastrada]"), "");
    expect(atual[0].descricao).toBe("Instalação de split");
    expect($("[data-descricao-cadastrada]")).toBeNull();
  });

  it("item digitado à mão (sem catálogo) continua um campo só", async () => {
    const { ItensTabela } = await import("@/components/orcamento/itens-tabela");
    const html = renderToStaticMarkup(createElement(ItensTabela, {
      titulo: "Serviços", labelAdicionar: "Pesquisar", catalogo: [], onChange: () => {},
      itens: [{ id: "l1", descricao: "Visita técnica — urgente", quantidade: 1, valorUnitario: 100 }],
    }));
    expect(html).not.toContain("data-descricao-cadastrada");
    expect(html).toMatch(/<textarea[^>]*aria-label="Descrição do item"[^>]*>Visita técnica — urgente<\/textarea>/);
  });
});

describe("documento cancelado", () => {
  it("só o CANCELADO leva a marca, com o texto combinado", async () => {
    expect(documentoCancelado("CANCELADO")).toBe(true);
    for (const s of ["RASCUNHO", "ENVIADO", "APROVADO", "REPROVADO", "CONVERTIDA", null, undefined]) expect(documentoCancelado(s)).toBe(false);
    expect(TEXTO_CANCELADO).toBe("CANCELADO - NÃO VÁLIDO");
    const { OrcamentoDocumento } = await import("@/components/orcamento/orcamento-documento");
    const props = (status: string) => ({
      versao: "interna",
      orcamento: { codigo: "ORC-9", nome: "Teste", status, criadoEm: new Date("2026-12-01T12:00:00Z"), totalServicos: 100, totalProdutos: 0, totalGeral: 100, servicos: [{ descricao: "Limpeza", quantidade: 1, valorUnitario: 100, valorTotal: 100 }], produtos: [] },
      empresa: { nome: "Clima Exemplo", cnpj: "12345678000190" }, cliente: { nome: "Cliente Exemplo", cpfCnpj: "22101333000111" },
    });
    const cancelado = renderToStaticMarkup(createElement(OrcamentoDocumento as any, props("CANCELADO")));
    expect(cancelado).toContain('data-marca-cancelado="tela"');
    expect(cancelado.split("CANCELADO - NÃO VÁLIDO").length - 1).toBe(3); // tela + faixa e marca d'água da impressão
    expect(renderToStaticMarkup(createElement(OrcamentoDocumento as any, props("ENVIADO")))).not.toContain("data-marca-cancelado");
    const { PropostaDocumento } = await import("@/components/orcamento/proposta-documento");
    const proposta = renderToStaticMarkup(createElement(PropostaDocumento as any, {
      orcamento: { ...props("CANCELADO").orcamento, tipo: "PROPOSTA_CONTRATO" }, empresa: props("x").empresa, cliente: props("x").cliente, responsavelTecnico: null, equipamentos: [],
    }));
    expect(proposta).toContain('data-marca-cancelado="impressao"');
  });
});

describe("disponível antes da aprovação", () => {
  it("mostrarFalta=false: só o disponível, sem 'faltam' nem atenção; com ele, o aviso de sempre", async () => {
    const { Disponivel } = await import("@/components/orcamento/estoque-margem");
    const sit = { disponivel: 2, unidade: "un" } as any;
    const antes = renderToStaticMarkup(createElement(Disponivel, { quantidade: 5, situacao: sit, mostrarFalta: false }));
    expect(antes).toContain("Disponível 2 un");
    expect(antes).not.toMatch(/faltam|data-falta/);
    const depois = renderToStaticMarkup(createElement(Disponivel, { quantidade: 5, situacao: sit }));
    expect(depois).toMatch(/faltam 3/);
    expect(depois).toContain('data-falta="3"');
  });
});
