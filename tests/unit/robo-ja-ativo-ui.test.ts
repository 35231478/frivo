// @vitest-environment happy-dom
// O robô não clica no que já está ativo: nem ao marcar os botões, nem na hora do clique (o "Salvar" com erro abre a aba do campo).
import { describe, expect, it } from "vitest";
import { focoMudou, JA_ATIVO, marcarClicaveis } from "../robo/explorar.mjs";

const elemento = (html: string) => {
  document.body.innerHTML = html;
  return document.body.firstElementChild as HTMLElement;
};

describe("robô: o que já está ativo", () => {
  it.each([
    '<button role="tab" aria-selected="true">Identificação</button>',
    '<button aria-pressed="true">Lista</button>',
    '<button role="radio" aria-checked="true">Todas</button>',
    '<a aria-current="page">Contratos</a>',
  ])("ativo: %s", (html) => expect(elemento(html).matches(JA_ATIVO)).toBe(true));

  it.each([
    '<button role="tab" aria-selected="false">Localização</button>',
    '<button aria-pressed="false">Grade</button>',
    '<a aria-current="false">Contratos</a>',
    "<button>Salvar</button>",
  ])("clicável: %s", (html) => expect(elemento(html).matches(JA_ATIVO)).toBe(false));

  it("a marcação usa a mesma regra", () => {
    document.body.innerHTML = '<main><button role="tab" aria-selected="true">Aberta</button><button role="tab" aria-selected="false">Fechada</button></main>';
    for (const b of document.querySelectorAll("button")) {
      Object.assign(b, { __reactFiber$teste: {} });
      b.style.cssText = "opacity: 1; visibility: visible; display: block";
      b.getBoundingClientRect = () => ({ width: 80, height: 32 }) as DOMRect;
    }
    const marcados = marcarClicaveis({ seletor: "button", escopo: "conteudo", inicio: 0, jaAtivo: JA_ATIVO });
    const nomes = JSON.stringify(marcados);
    expect(nomes).toContain("Fechada");
    expect(nomes).not.toContain("Aberta");
  });
});

describe("robô: o foco como efeito do clique", () => {
  it("sair do botão clicado antes não é efeito: o botão morto é acusado", () => expect(focoMudou("BUTTON|||3", "")).toBe(false));
  it("ficar onde estava não é efeito", () => expect(focoMudou("BUTTON|||3", "BUTTON|||3")).toBe(false));
  it("ir para um campo é efeito", () => {
    expect(focoMudou("", "INPUT|busca||")).toBe(true);
    expect(focoMudou("BUTTON|||3", "INPUT|busca||")).toBe(true);
  });
});
