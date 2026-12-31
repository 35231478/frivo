// @vitest-environment happy-dom
/**
 * Dica (ⓘ + balão): o tooltip ÚNICO do sistema (Princípio 7).
 *  - acessível: botão "Ajuda: <rótulo>", aria-describedby → role="tooltip" (no DOM mesmo fechado);
 *  - mouse: hover abre, sair fecha, clique não fecha; toque: alterna, toque fora fecha;
 *  - teclado: foco abre, Esc fecha; rolar a tela fecha;
 *  - balão no body (não é cortado por gaveta/tabela) e sempre dentro da tela;
 *  - atalhos `dica` em FormField, FormSection, CardTitulo e PageHeader.
 */
import { afterEach, describe, expect, it } from "vitest";
import { act, createElement, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { Dica } from "@/components/ui/dica";
import { FormField, FormSection } from "@/components/ui/form-field";
import { CardTitulo } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root, caixa: HTMLDivElement;
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); Object.assign(window, { innerWidth: 1024, innerHeight: 768 }); });

async function montar(el: ReactElement) {
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  await act(async () => { root.render(el); });
}
const botao = (el: ParentNode = caixa) => el.querySelector("[data-dica]") as HTMLButtonElement;
const balao = (b = botao()) => document.getElementById(b.getAttribute("aria-describedby")!) as HTMLElement;
const aberta = (b = botao()) => !balao(b).hidden;
const disparar = async (alvo: EventTarget, tipo: string, init: Record<string, unknown> = {}) => {
  await act(async () => {
    const Ev = tipo.startsWith("pointer") ? (globalThis.PointerEvent ?? MouseEvent) : tipo.startsWith("key") ? KeyboardEvent : Event;
    alvo.dispatchEvent(new (Ev as any)(tipo, { bubbles: true, cancelable: true, ...init }));
  });
};
const hover = async (b: HTMLElement, entrar: boolean) =>
  disparar(b, entrar ? "pointerover" : "pointerout", { pointerType: "mouse", relatedTarget: document.body });
const tocar = async (b: HTMLElement) => {
  await disparar(b, "pointerdown", { pointerType: "touch" });
  await act(async () => { b.focus(); });
  await act(async () => { b.click(); });
};
const retangulo = (b: HTMLElement, r: { left: number; top: number; w?: number; h?: number }) => {
  const w = r.w ?? 18, h = r.h ?? 18;
  b.getBoundingClientRect = () => ({ left: r.left, right: r.left + w, top: r.top, bottom: r.top + h, width: w, height: h, x: r.left, y: r.top, toJSON: () => ({}) });
};

describe("acessibilidade", () => {
  it("botão com nome 'Ajuda: <rótulo>' descrito pelo balão (role tooltip), presente mesmo fechado", async () => {
    await montar(createElement(Dica, { texto: "Código do serviço na lista da LC 116.", rotulo: "Serviço (LC 116)" }));
    const b = botao();
    expect([b.tagName, b.type, b.getAttribute("aria-label"), b.getAttribute("aria-expanded")]).toEqual(["BUTTON", "button", "Ajuda: Serviço (LC 116)", "false"]);
    const t = balao();
    expect([t.getAttribute("role"), t.hidden, t.textContent]).toEqual(["tooltip", true, "Código do serviço na lista da LC 116."]);
    // Sem rótulo: nome genérico
    act(() => root.unmount()); caixa.remove();
    await montar(createElement(Dica, { texto: "x" }));
    expect(botao().getAttribute("aria-label")).toBe("Mais informações");
  });

  it("teclado: foco abre, Esc fecha; Enter alterna", async () => {
    await montar(createElement(Dica, { texto: "Explicação", rotulo: "Campo" }));
    const b = botao();
    await act(async () => { b.focus(); });
    expect([aberta(), b.getAttribute("aria-expanded")]).toEqual([true, "true"]);
    await disparar(document, "keydown", { key: "Escape" });
    expect(aberta()).toBe(false);
    await act(async () => { b.click(); }); // Enter/Espaço viram clique sem ponteiro
    expect(aberta()).toBe(true);
    await act(async () => { b.click(); });
    expect(aberta()).toBe(false);
    await act(async () => { b.click(); });
    await act(async () => { b.blur(); });
    expect(aberta()).toBe(false);
  });

  it.each([["gaveta", "@/components/ui/drawer", "Drawer"], ["modal", "@/components/ui/modal", "Modal"]])("dentro de %s: Esc fecha só o balão; o Esc seguinte é que fecha o painel", async (_n, caminho, nome) => {
    const Painel = ((await import(/* @vite-ignore */ caminho)) as any)[nome];
    let fechou = 0;
    await montar(createElement(Painel, { aberto: true, onFechar: () => { fechou++; }, titulo: "Novo tipo de OS" },
      createElement("input", { "data-campo": true, defaultValue: "Higienização" }), createElement(Dica, { texto: "Explicação", rotulo: "Campo" })));
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    const b = botao(document);
    await act(async () => { b.focus(); });
    expect(aberta(b)).toBe(true);
    // a tecla nasce no ⓘ focado (como no navegador) e sobe até o documento
    await disparar(b, "keydown", { key: "Escape" });
    expect(aberta(b)).toBe(false);
    expect(fechou, "o painel não fecha junto com o balão").toBe(0);
    expect((document.querySelector("[data-campo]") as HTMLInputElement).value).toBe("Higienização");
    await disparar(b, "keydown", { key: "Escape" });
    expect(fechou).toBe(1);
  });
});

describe("mouse e toque", () => {
  it("mouse: hover abre e sair fecha; o clique com o mouse não fecha", async () => {
    await montar(createElement(Dica, { texto: "Explicação" }));
    const b = botao();
    await hover(b, true);
    expect(aberta()).toBe(true);
    await disparar(b, "pointerdown", { pointerType: "mouse" });
    await act(async () => { b.click(); });
    expect(aberta()).toBe(true);
    await hover(b, false);
    expect(aberta()).toBe(false);
  });

  it("mouse: ir do ícone para dentro do balão não fecha (WCAG 1.4.13); sair do balão fecha", async () => {
    await montar(createElement(Dica, { texto: "Explicação" }));
    const b = botao();
    await hover(b, true);
    expect(aberta()).toBe(true);
    await disparar(b, "pointerout", { pointerType: "mouse", relatedTarget: balao() });
    expect(aberta()).toBe(true);
    await disparar(balao(), "pointerout", { pointerType: "mouse", relatedTarget: document.body });
    expect(aberta()).toBe(false);
  });

  it("toque: abre (o foco do toque não anula o clique), segundo toque fecha, toque fora fecha", async () => {
    await montar(createElement(Dica, { texto: "Explicação" }));
    const b = botao();
    await tocar(b);
    expect(aberta()).toBe(true);
    await tocar(b);
    expect(aberta()).toBe(false);
    await tocar(b);
    await disparar(document.body, "pointerdown", { pointerType: "touch" });
    expect(aberta()).toBe(false);
  });

  it("toque no próprio balão não fecha; rolar a tela fecha", async () => {
    await montar(createElement(Dica, { texto: "Explicação" }));
    const b = botao();
    await tocar(b);
    await disparar(balao(), "pointerdown", { pointerType: "touch" });
    expect(aberta()).toBe(true);
    // O aviso atrasado de uma rolagem que já acabou: o botão está no lugar
    await disparar(window, "scroll");
    expect(aberta()).toBe(true);
    const em = b.getBoundingClientRect();
    b.getBoundingClientRect = () => ({ ...em, top: em.top - 40, bottom: em.bottom - 40, left: em.left, right: em.right }) as DOMRect;
    await disparar(window, "scroll");
    expect(aberta()).toBe(false);
  });

  it("o clique na dica não aciona o que está em volta (card clicável, label)", async () => {
    let cliques = 0;
    await montar(createElement("button", { type: "button", onClick: () => { cliques++; } }, createElement(Dica, { texto: "x" })));
    await act(async () => { botao().click(); });
    expect([cliques, aberta()]).toEqual([0, true]);
  });
});

describe("posição: no body e sempre dentro da tela", () => {
  it("balão vai para o body (não é cortado por gaveta/tabela com rolagem)", async () => {
    await montar(createElement("div", { style: { overflow: "hidden", height: "10px" } }, createElement(Dica, { texto: "x" })));
    expect(balao().parentElement).toBe(document.body);
    expect(balao().className).toContain("fixed");
  });

  it("centralizado no ícone; perto da borda direita encosta na margem; perto do rodapé abre para cima", async () => {
    Object.assign(window, { innerWidth: 1024, innerHeight: 768 });
    await montar(createElement(Dica, { texto: "x" }));
    const b = botao();
    retangulo(b, { left: 500, top: 100 });
    await act(async () => { b.click(); });
    expect([balao().style.left, balao().style.width, balao().style.top, balao().style.bottom]).toEqual(["377px", "264px", "124px", ""]);
    await act(async () => { b.click(); });
    retangulo(b, { left: 1010, top: 700 });
    await act(async () => { b.click(); });
    expect([balao().style.left, balao().style.top, balao().style.bottom]).toEqual(["752px", "", "74px"]);
  });

  it("celular estreito: o balão encolhe para caber; perto da borda esquerda não sai da tela", async () => {
    Object.assign(window, { innerWidth: 240, innerHeight: 640 });
    await montar(createElement(Dica, { texto: "x", lado: "esquerda" }));
    const b = botao();
    retangulo(b, { left: 4, top: 50 });
    await act(async () => { b.click(); });
    expect([balao().style.left, balao().style.width]).toEqual(["8px", "224px"]);
  });
});

describe("atalho `dica` nos componentes-base", () => {
  it("FormField: ⓘ ao lado do rótulo, fora do <label> (clicar na dica não foca o campo)", async () => {
    await montar(createElement(FormField, { label: "CNAE", dica: "Atividade econômica principal.", children: createElement("input") }));
    const b = botao();
    expect([b.getAttribute("aria-label"), b.closest("label"), balao().textContent]).toEqual(["Ajuda: CNAE", null, "Atividade econômica principal."]);
    expect(caixa.querySelector("label")!.textContent).toBe("CNAE");
  });

  it("FormField sem dica não mostra ⓘ; erro continua visível na tela", async () => {
    await montar(createElement(FormField, { label: "CNPJ", error: "CNPJ inválido. Confira o campo.", children: createElement("input") }));
    expect(botao()).toBeNull();
    expect(caixa.textContent).toContain("CNPJ inválido. Confira o campo.");
  });

  it("FormSection, CardTitulo e PageHeader", async () => {
    await montar(createElement("div", null,
      createElement(FormSection, { title: "Tributação", dica: "Regras do ISS.", children: "c" }),
      createElement(CardTitulo, { dica: "Dados que saem na nota.", children: "Emitente" }),
      createElement(PageHeader, { title: "Dados fiscais", backHref: "/", dica: "Emissão de NFS-e." }),
    ));
    const nomes = [...caixa.querySelectorAll("[data-dica]")].map((b) => [b.getAttribute("aria-label"), balao(b as HTMLButtonElement).textContent]);
    expect(nomes).toEqual([["Ajuda: Tributação", "Regras do ISS."], ["Ajuda: Emitente", "Dados que saem na nota."], ["Ajuda: Dados fiscais", "Emissão de NFS-e."]]);
  });
});

describe("no formulário, só com o teclado", () => {
  const tela = () => createElement("div", { role: "dialog" },
    createElement(Dica, { texto: "Da janela", rotulo: "Janela" }),
    createElement(FormField, { label: "Categoria", dica: "Do campo", children: createElement("input", { id: "com" }) }),
    createElement(FormField, { label: "Descrição", children: createElement("input", { id: "sem" }) }));
  const f1 = (id: string) => disparar(document.getElementById(id)!, "keydown", { key: "F1" });

  it("o Tab não para no ⓘ; fora do formulário, para", async () => {
    await montar(tela());
    expect([...caixa.querySelectorAll("[data-dica]")].map((b) => (b as HTMLElement).tabIndex)).toEqual([-1, -1]);
    act(() => root.unmount()); caixa.remove();
    await montar(createElement(Dica, { texto: "x" }));
    expect(botao().tabIndex).toBe(0);
  });
  it("F1 abre a dica do campo e, sem ela, a da janela; o Tab fecha", async () => {
    await montar(tela());
    const [janela, campo] = [...caixa.querySelectorAll<HTMLButtonElement>("[data-dica]")];
    await f1("com");
    expect([aberta(janela), aberta(campo)]).toEqual([false, true]);
    await disparar(document.getElementById("com")!, "keydown", { key: "Tab" });
    expect(aberta(campo)).toBe(false);
    await f1("sem");
    expect([aberta(janela), aberta(campo)]).toEqual([true, false]);
  });
});
