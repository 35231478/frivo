// @vitest-environment happy-dom
// O robô não clica no que já está ativo: nem ao marcar os botões, nem na hora do clique (o "Salvar" com erro abre a aba do campo).
import { describe, expect, it } from "vitest";
import { contarGiros } from "../robo/checagens.mjs";
import { estadoDaTela, focoMudou, JA_ATIVO, marcarClicaveis } from "../robo/explorar.mjs";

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

describe("robô: o que conta como efeito e como girando", () => {
  it("abrir uma seção (<details>) é efeito do clique no título", () => {
    document.body.innerHTML = '<details><summary data-robo-alvo="1">Observações</summary><p>Texto</p></details>';
    const antes = estadoDaTela("1").alvo;
    (document.querySelector("details") as HTMLDetailsElement).open = true;
    expect(estadoDaTela("1").alvo).not.toBe(antes);
  });

  it("com uma janela aberta, só conta o que gira dentro dela", () => {
    const comTamanho = () => document.querySelectorAll("*").forEach((e) => { (e as HTMLElement).getBoundingClientRect = () => ({ width: 80, height: 32 }) as DOMRect; });
    const giro = '<i class="animate-spin" style="visibility:visible;display:block;opacity:1"></i>';
    document.body.innerHTML = `<button>${giro}</button>`; comTamanho();
    expect(contarGiros()).toBe(1);
    document.body.innerHTML = `<button>${giro}</button><div role="dialog">Não dá para excluir</div>`; comTamanho();
    expect(contarGiros()).toBe(0);
    document.body.innerHTML = `<div role="dialog"><button>${giro}</button></div>`; comTamanho();
    expect(contarGiros()).toBe(1);
  });

  it("com duas janelas, vale a que está na frente, mesmo vindo antes na página", () => {
    const giro = '<i class="animate-spin" style="visibility:visible;display:block;opacity:1"></i>';
    document.body.innerHTML = `<div role="dialog" data-confirmacao>Excluir a equipe?</div><div role="dialog" id="gaveta"><button>${giro}</button></div>`;
    document.querySelectorAll("*").forEach((e) => { (e as HTMLElement).getBoundingClientRect = () => ({ left: 0, top: 0, width: 80, height: 32 }) as DOMRect; });
    const doc = document as unknown as { elementFromPoint?: () => Element | null };
    const original = doc.elementFromPoint;
    try {
      doc.elementFromPoint = () => document.querySelector("[data-confirmacao]");
      expect(contarGiros()).toBe(0);
      doc.elementFromPoint = () => document.querySelector("#gaveta button");
      expect(contarGiros()).toBe(1);
    } finally { doc.elementFromPoint = original; }
  });
});
