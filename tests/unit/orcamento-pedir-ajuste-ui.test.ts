// @vitest-environment happy-dom
/**
 * PC2-13: "Pedir ajuste" no link do orçamento (o mesmo que o portal abre), num DOM de verdade:
 *  - a caixa de resposta tem três caminhos: Aprovar, Recusar e Pedir ajuste;
 *  - Pedir ajuste abre o formulário (nome + o que precisa mudar), valida antes de enviar, faz o POST certo, mostra o
 *    erro do servidor e volta;
 *  - a regra pura: o pedido em aberto sai da linha do tempo (o último evento do ciclo é o pedido, em rascunho).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { ajusteEmAberto, detalheDoAjuste, lerAjuste } from "@/lib/orcamentos/ajuste";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const nav = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: nav.refresh, replace: () => {}, back: () => {} }),
  usePathname: () => "/orcamento/tk1", useSearchParams: () => new URLSearchParams(),
}));
vi.mock("react-signature-canvas", async () => {
  const React = await import("react");
  return { default: React.forwardRef((_p: any, ref: any) => {
    React.useImperativeHandle(ref, () => ({ isEmpty: () => false, clear: () => {}, getCanvas: () => ({ toDataURL: () => "data:image/png;base64,QQ==" }) }));
    return React.createElement("canvas");
  }) };
});

let root: Root;
let caixa: HTMLDivElement;
let resposta: { status: number; corpo: unknown };
const chamadas: { url: string; metodo: string; corpo: any }[] = [];

beforeEach(() => {
  chamadas.length = 0; nav.refresh.mockClear(); resposta = { status: 200, corpo: { ok: true } };
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    chamadas.push({ url, metodo: String(init.method ?? "GET"), corpo: typeof init.body === "string" ? JSON.parse(init.body) : null });
    return new Response(JSON.stringify(resposta.corpo), { status: resposta.status, headers: { "Content-Type": "application/json" } });
  }));
});
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); vi.unstubAllGlobals(); document.body.innerHTML = ""; });

const esperar = () => act(async () => { for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0)); });
const $ = (sel: string) => document.querySelector(sel) as HTMLElement | null;
const clicar = async (el: Element | null) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
async function digitar(el: Element | null, v: string) {
  expect(el).toBeTruthy();
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  await act(async () => { Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, v); el!.dispatchEvent(new Event("input", { bubbles: true })); });
  await esperar();
}
async function montar(extra: { nomeSugerido?: string } = {}) {
  const { RespostaPublica } = await import("@/components/orcamento/resposta-publica");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root.render(createElement(RespostaPublica, { token: "tk1", ...extra })); });
  await esperar();
}

describe("Pedir ajuste no link do orçamento", () => {
  it("três caminhos: Aprovar, Recusar e Pedir ajuste, com o texto que explica os três", async () => {
    await montar();
    expect($("[data-abrir-aprovacao]")?.textContent).toContain("Aprovar proposta");
    expect($("[data-abrir-recusa]")?.textContent).toBe("Recusar");
    expect($("[data-abrir-ajuste]")?.textContent).toBe("Pedir ajuste");
    expect($("[data-resposta-publica]")?.textContent).toContain("Para mudar algo, peça ajuste.");
  });

  it("aberto pelo portal, o nome do contato já vem nos três caminhos; pelo link, o campo começa vazio", async () => {
    await montar({ nomeSugerido: "Paula Reis" });
    await clicar($("[data-abrir-ajuste]"));
    expect(($("[data-ajuste-nome]") as HTMLInputElement).value).toBe("Paula Reis");
    await clicar([...caixa.querySelectorAll("button")].find((b) => b.textContent === "Voltar") as HTMLElement);
    await clicar($("[data-abrir-recusa]"));
    expect(($("[data-recusa-nome]") as HTMLInputElement).value).toBe("Paula Reis");
    await clicar([...caixa.querySelectorAll("button")].find((b) => b.textContent === "Voltar") as HTMLElement);
    await clicar($("[data-abrir-aprovacao]"));
    expect((caixa.querySelector("input[id$='-nome']") as HTMLInputElement).value).toBe("Paula Reis");
    await act(async () => { root.unmount(); });
    await montar();
    await clicar($("[data-abrir-aprovacao]"));
    expect((caixa.querySelector("input[id$='-nome']") as HTMLInputElement).value).toBe("");
  });

  it("o formulário valida antes de enviar, faz o POST com o nome e o comentário e atualiza a página", async () => {
    await montar();
    await clicar($("[data-abrir-ajuste]"));
    expect($("[data-form-ajuste]")).not.toBeNull();
    expect($("[data-form-ajuste]")?.textContent).toContain("O orçamento volta para a empresa revisar e enviar de novo.");
    await clicar($("[data-confirmar-ajuste]"));
    expect($("[role=alert]")?.textContent).toContain("Informe seu nome.");
    await digitar($("[data-ajuste-nome]"), "Juliana Ramos");
    await clicar($("[data-confirmar-ajuste]"));
    expect($("[role=alert]")?.textContent).toContain("Conte o que precisa mudar.");
    expect(chamadas).toHaveLength(0);
    await digitar($("[data-ajuste-comentario]"), "  Dividir em 3 vezes  ");
    await clicar($("[data-confirmar-ajuste]"));
    expect(chamadas).toEqual([{ url: "/api/publico/orcamentos/tk1/ajuste", metodo: "POST", corpo: { nome: "Juliana Ramos", comentario: "Dividir em 3 vezes" } }]);
    expect(nav.refresh).toHaveBeenCalledTimes(1);
  });

  it("antes de a página responder (internet lenta), os três botões chegam desligados, e não calados; depois, ligados", async () => {
    const [{ renderToString }, { RespostaPublica }] = await Promise.all([import("react-dom/server"), import("@/components/orcamento/resposta-publica")]);
    caixa = document.body.appendChild(document.createElement("div"));
    caixa.innerHTML = renderToString(createElement(RespostaPublica, { token: "tk1" }));
    const botoes = () => ["[data-abrir-aprovacao]", "[data-abrir-recusa]", "[data-abrir-ajuste]"].map((s) => ($(s) as HTMLButtonElement).disabled);
    expect(botoes()).toEqual([true, true, true]);
    expect($("[data-abrir-aprovacao]")!.getAttribute("aria-busy")).toBe("true");
    const { hydrateRoot } = await import("react-dom/client");
    await act(async () => { root = hydrateRoot(caixa, createElement(RespostaPublica, { token: "tk1" })); });
    await esperar();
    expect(botoes()).toEqual([false, false, false]);
  });

  it("registrada a resposta, a confirmação vem para a tela com o foco; sair do formulário sem responder não rola", async () => {
    const { ResultadoDaResposta } = await import("@/components/public/atualizar-pagina");
    const resultado = () => createElement(ResultadoDaResposta, { "data-aviso-ajuste": "", children: "Ajuste pedido" });
    const antes = Element.prototype.scrollIntoView;
    const rolar = vi.fn();
    Element.prototype.scrollIntoView = rolar;
    for (const [abrir, campos, confirmar] of [
      ["[data-abrir-ajuste]", ["[data-ajuste-nome]", "[data-ajuste-comentario]"], "[data-confirmar-ajuste]"],
      ["[data-abrir-recusa]", ["[data-recusa-nome]", "#recusa-motivo"], "[data-confirmar-recusa]"],
    ] as const) {
      rolar.mockClear();
      await montar();
      await clicar($(abrir));
      await clicar([...document.querySelectorAll("button")].find((b) => b.textContent === "Voltar") ?? null);
      await clicar($(abrir));
      for (const c of campos) await digitar($(c), "Juliana Ramos");
      await clicar($(confirmar));
      expect(rolar, "ainda com o formulário na tela").not.toHaveBeenCalled();
      // A página atualizada sai do servidor sem o formulário, com o aviso do resultado
      await act(async () => { root.render(resultado()); });
      expect(rolar).toHaveBeenCalledTimes(1);
      expect(document.activeElement).toBe($("[data-aviso-ajuste]"));
      act(() => root.unmount()); caixa.remove();
    }
    Element.prototype.scrollIntoView = antes;
  });

  it("erro do servidor fica na tela; voltar devolve os três caminhos", async () => {
    resposta = { status: 410, corpo: { erro: "Orçamento vencido: a validade terminou." } };
    await montar();
    await clicar($("[data-abrir-ajuste]"));
    await digitar($("[data-ajuste-nome]"), "Juliana Ramos");
    await digitar($("[data-ajuste-comentario]"), "Dividir em 3 vezes");
    await clicar($("[data-confirmar-ajuste]"));
    expect($("[role=alert]")?.textContent).toContain("Orçamento vencido: a validade terminou.");
    expect(nav.refresh).not.toHaveBeenCalled();
    await clicar([...document.querySelectorAll("[data-form-ajuste] button")].find((b) => b.textContent === "Voltar") ?? null);
    expect($("[data-abrir-ajuste]")).not.toBeNull();
  });
});

describe("o pedido em aberto (regra pura)", () => {
  const ev = (tipo: string, minuto: number, detalhe: string | null = null) => ({ tipo, detalhe, criadoEm: new Date(Date.UTC(2026, 11, 17, 12, minuto)) });

  it("em rascunho, com o pedido como último evento do ciclo: o pedido, com quem e o comentário", () => {
    const eventos = [ev("ENVIADO_EMAIL", 1), ev("VISUALIZADO", 2), ev("AJUSTE_PEDIDO", 3, detalheDoAjuste(" Juliana ", " Dividir em 3: sem juros ")), ev("LINK_COPIADO", 4)];
    expect(ajusteEmAberto("RASCUNHO", eventos)).toEqual({ quem: "Juliana", comentario: "Dividir em 3: sem juros", em: new Date(Date.UTC(2026, 11, 17, 12, 3)) });
    // a ordem da lista não importa
    expect(ajusteEmAberto("RASCUNHO", [...eventos].reverse())?.quem).toBe("Juliana");
  });

  it("reenviado, com o status mudado pela equipe ou fora do rascunho: sem pedido em aberto", () => {
    const pedido = ev("AJUSTE_PEDIDO", 3, "Juliana: Dividir");
    expect(ajusteEmAberto("RASCUNHO", [pedido, ev("ENVIADO_EMAIL", 5)])).toBeNull();
    expect(ajusteEmAberto("RASCUNHO", [pedido, ev("STATUS", 5)])).toBeNull();
    expect(ajusteEmAberto("ENVIADO", [pedido])).toBeNull();
    expect(ajusteEmAberto("RASCUNHO", [])).toBeNull();
    expect(ajusteEmAberto("RASCUNHO", [ev("VISUALIZADO", 1)])).toBeNull();
  });

  it("o evento sem nome: só o comentário", () => {
    expect(lerAjuste({ detalhe: "Dividir em 3", criadoEm: "2026-12-17T12:00:00Z" })).toMatchObject({ quem: null, comentario: "Dividir em 3" });
  });

  it("a linha do tempo tem o rótulo do pedido; a ficha e a página pública mostram o pedido", () => {
    const ler = (p: string) => readFileSync(join(process.cwd(), p), "utf8");
    expect(ler("lib/orcamentos/ciclo.ts")).toContain('AJUSTE_PEDIDO: "Ajuste pedido pelo cliente"');
    expect(ler("app/(dashboard)/orcamentos/[id]/page.tsx")).toContain("{ajuste && <AvisoAjustePedido ajuste={ajuste} />}");
    // Também durante a edição, onde o ajuste é feito
    expect(ler("app/(dashboard)/orcamentos/[id]/editar/page.tsx")).toContain("ajuste={ajuste}");
    expect(ler("components/forms/orcamento-form.tsx")).toContain("{ajuste && <AvisoAjustePedido ajuste={ajuste} editando />}");
    expect(ler("app/(publico)/orcamento/[token]/page.tsx")).toContain('orcamento.status === "RASCUNHO" && !ajuste');
  });
});
