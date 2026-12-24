// @vitest-environment happy-dom
/**
 * Anotações 01/12 (F) num DOM de verdade: "Cancelar contagem" com o motivo (o mesmo componente na lista, na tela de
 * contar e na conferência), "Excluir" a contagem sem nada contado, a tela de contar só mostra o cancelar para quem
 * aprova, e o campo "Controla estoque" do produto diz o que o Sim e o Não fazem. Dados fictícios.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const navegacao = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: navegacao.refresh, push: navegacao.push, replace: vi.fn() }), usePathname: () => "/estoque/contagens", useSearchParams: () => new URLSearchParams() }));
const avisos = vi.hoisted(() => ({ toasts: [] as string[], confirmar: vi.fn(async () => true) }));
vi.mock("@/components/ui/avisos", () => ({ toast: (m: string) => avisos.toasts.push(m), confirmar: avisos.confirmar }));

const DADOS = {
  id: "c1", numero: "CNT-7", local: "Almoxarifado", categoria: null, situacao: "ABERTA", recontagem: false,
  itens: [{ id: "i1", produtoId: "p1", nome: "Capacitor 35uF", codigo: 12, gtin: null, unidade: "un", quantidade: null, recontar: false, incluido: false }],
};
let root: Root; let caixa: HTMLDivElement;
let pedidos: { url: string; metodo: string; corpo: any }[];
let resposta: { status: number; corpo: unknown } | null;

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} })); // celular
  avisos.toasts = []; avisos.confirmar.mockClear(); avisos.confirmar.mockImplementation(async () => true);
  navegacao.push.mockClear(); navegacao.refresh.mockClear();
  pedidos = []; resposta = null;
  vi.stubGlobal("fetch", vi.fn(async (entrada: RequestInfo | URL, init?: RequestInit) => {
    const url = String(entrada); const metodo = init?.method ?? "GET";
    const corpo = init?.body ? JSON.parse(String(init.body)) : undefined;
    pedidos.push({ url, metodo, corpo });
    if (resposta && metodo !== "GET") return new Response(JSON.stringify(resposta.corpo), { status: resposta.status });
    const r = url.includes("?para=contar") ? DADOS : { ok: true };
    return new Response(JSON.stringify(r), { status: 200, headers: { "content-type": "application/json" } });
  }));
});
afterEach(() => { if (root) act(() => root.unmount()); caixa?.remove(); document.body.innerHTML = ""; vi.unstubAllGlobals(); });

const $ = <T extends Element = HTMLElement>(s: string) => (document.body.querySelector(s) as T | null);
const texto = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const esperar = async () => { for (let i = 0; i < 6; i++) await act(async () => { await new Promise((r) => setTimeout(r, 2)); }); };
const clicar = async (el: Element | null | undefined) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
const digitar = async (el: Element | null, valor: string) => {
  expect(el).toBeTruthy();
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, valor); el!.dispatchEvent(new Event("input", { bubbles: true })); });
  await esperar();
};
async function montar(el: ReactElement) {
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root.render(el); });
  await esperar();
}

describe("Cancelar contagem", () => {
  it("pede o motivo; sem motivo não envia; com motivo envia e vai para onde mandaram", async () => {
    const { CancelarContagem } = await import("@/components/estoque/contagem/acoes-contagem");
    await montar(createElement(CancelarContagem, { id: "c1", numero: "CNT-7", depois: "/estoque/contagens" }));
    await clicar($('[data-cancelar="c1"]'));
    expect(texto(document.body)).toContain("Cancelar o inventário CNT-7");
    await clicar($("[data-confirmar-cancelamento]"));
    expect(texto($('[role="alert"]'))).toBe("Informe o motivo.");
    expect(pedidos.filter((p) => p.metodo === "POST")).toEqual([]);
    await digitar($("[data-motivo-cancelamento]"), "Abri no local errado");
    await clicar($("[data-confirmar-cancelamento]"));
    expect(pedidos.find((p) => p.metodo === "POST")).toMatchObject({ url: "/api/estoque/contagens/c1/cancelar", corpo: { motivo: "Abri no local errado" } });
    expect(avisos.toasts).toContain("Inventário cancelado.");
    expect(navegacao.push).toHaveBeenCalledWith("/estoque/contagens");
  });

  it("o erro do servidor aparece no próprio pedido (e não sai da tela)", async () => {
    resposta = { status: 409, corpo: { erro: "O inventário já foi concluído. Atualize a página." } };
    const { CancelarContagem } = await import("@/components/estoque/contagem/acoes-contagem");
    await montar(createElement(CancelarContagem, { id: "c1", numero: "CNT-7" }));
    await clicar($('[data-cancelar="c1"]'));
    await digitar($("[data-motivo-cancelamento]"), "Duplicada");
    await clicar($("[data-confirmar-cancelamento]"));
    expect(texto($('[role="alert"]'))).toBe("O inventário já foi concluído. Atualize a página.");
    expect(navegacao.refresh).not.toHaveBeenCalled();
  });
});

describe("Excluir inventário", () => {
  /** A exclusão mora no menu Ações da lista: aqui, um botão ligado a ela */
  async function botaoExcluir() {
    const { useExcluirInventario } = await import("@/components/estoque/contagem/acoes-contagem");
    return function Botao() { const { excluir } = useExcluirInventario({ id: "c1", numero: "CNT-7" }); return createElement("button", { type: "button", onClick: excluir, "data-excluir": "c1" }, "Excluir"); };
  }

  it("confirma, exclui pelo DELETE e recarrega a lista; o 409 vira aviso", async () => {
    await montar(createElement(await botaoExcluir()));
    await clicar($('[data-excluir="c1"]'));
    expect(avisos.confirmar).toHaveBeenCalledWith(expect.objectContaining({ titulo: "Excluir o inventário CNT-7?", perigo: true }));
    expect(pedidos.find((p) => p.metodo === "DELETE")?.url).toBe("/api/estoque/contagens/c1");
    expect(navegacao.refresh).toHaveBeenCalled();
    resposta = { status: 409, corpo: { erro: "Este inventário já tem produtos contados: use \"Cancelar inventário\", com o motivo." } };
    navegacao.refresh.mockClear();
    await clicar($('[data-excluir="c1"]'));
    expect(avisos.toasts.at(-1)).toMatch(/Cancelar inventário/);
    expect(navegacao.refresh).not.toHaveBeenCalled();
  });

  it("quem desiste na confirmação não exclui", async () => {
    avisos.confirmar.mockImplementation(async () => false);
    await montar(createElement(await botaoExcluir()));
    await clicar($('[data-excluir="c1"]'));
    expect(pedidos.some((p) => p.metodo === "DELETE")).toBe(false);
  });
});

describe("Trocar quem conta (ES-09)", () => {
  const PESSOAS = [{ id: "u1", nome: "Caio Contador" }, { id: "u2", nome: "Bia Contadora" }];
  const escolher = async (sel: HTMLSelectElement | null, v: string) => {
    expect(sel).toBeTruthy();
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(sel, v); sel!.dispatchEvent(new Event("change", { bubbles: true })); });
    await esperar();
  };

  it("abre com quem conta hoje; trocar manda o PATCH e recarrega; o mesmo nome só fecha", async () => {
    resposta = { status: 200, corpo: { ok: true, responsavelId: "u2", responsavel: "Bia Contadora" } };
    const { TrocarQuemConta } = await import("@/components/estoque/contagem/acoes-contagem");
    await montar(createElement(TrocarQuemConta, { id: "c1", numero: "CNT-7", responsavelId: "u1", pessoas: PESSOAS }));
    await clicar($('[data-trocar-quem-conta="c1"]'));
    expect(texto(document.body)).toContain("Trocar quem conta o CNT-7");
    const sel = $<HTMLSelectElement>("[data-form-trocar-quem-conta] select");
    expect(sel!.value).toBe("u1");
    await clicar($("[data-confirmar-troca]"));
    expect(pedidos.filter((p) => p.metodo === "PATCH")).toEqual([]);
    expect($("[data-form-trocar-quem-conta]")).toBeNull();

    await clicar($('[data-trocar-quem-conta="c1"]'));
    await escolher($<HTMLSelectElement>("[data-form-trocar-quem-conta] select"), "u2");
    await clicar($("[data-confirmar-troca]"));
    expect(pedidos.find((p) => p.metodo === "PATCH")).toMatchObject({ url: "/api/estoque/contagens/c1", corpo: { responsavelId: "u2" } });
    expect(avisos.toasts).toContain("Agora quem conta é Bia Contadora.");
    expect(navegacao.refresh).toHaveBeenCalled();
  });

  it("a recusa do servidor aparece no campo e não recarrega", async () => {
    resposta = { status: 409, corpo: { erro: "Só o inventário em andamento troca quem conta." } };
    const { TrocarQuemConta } = await import("@/components/estoque/contagem/acoes-contagem");
    await montar(createElement(TrocarQuemConta, { id: "c1", numero: "CNT-7", responsavelId: "u1", pessoas: PESSOAS }));
    await clicar($('[data-trocar-quem-conta="c1"]'));
    await escolher($<HTMLSelectElement>("[data-form-trocar-quem-conta] select"), "u2");
    await clicar($("[data-confirmar-troca]"));
    expect(texto($("[data-form-trocar-quem-conta]"))).toContain("Só o inventário em andamento troca quem conta.");
    expect(navegacao.refresh).not.toHaveBeenCalled();
  });

  it("aparece na lista e na conferência só com a contagem aberta", async () => {
    const { readFileSync } = await import("node:fs");
    expect(readFileSync("components/estoque/contagem/lista-inventarios.tsx", "utf8")).toMatch(/gestor && aberto && <ItemMenu id="trocar"/);
    expect(readFileSync("components/estoque/contagem/conferencia.tsx", "utf8")).toMatch(/aberta && <ItemMenu id="trocar"/);
  });
});

describe("Tela de contar", () => {
  it("quem só conta não vê o cancelar; quem aprova vê e, cancelada, volta para a lista", async () => {
    const { Contar } = await import("@/components/estoque/contagem/contar");
    await montar(createElement(Contar, { contagemId: "c1", voltar: "/estoque/contagens" }));
    expect($("[data-cancelar-contar]")).toBeNull();
    act(() => root.unmount()); caixa.remove();
    await montar(createElement(Contar, { contagemId: "c1", voltar: "/estoque/contagens", podeCancelar: true }));
    await clicar($('[data-cancelar-contar] [data-cancelar="c1"]'));
    await digitar($("[data-motivo-cancelamento]"), "Contagem repetida");
    await clicar($("[data-confirmar-cancelamento]"));
    expect(pedidos.find((p) => p.metodo === "POST")?.url).toBe("/api/estoque/contagens/c1/cancelar");
    expect(navegacao.push).toHaveBeenCalledWith("/estoque/contagens");
  });
});

describe("Produto: Controla estoque", () => {
  it("o Sim e o Não dizem o que acontece (saldo, alertas, contagens)", async () => {
    const { CADASTROS } = await import("@/lib/cadastros/registro");
    const campo = CADASTROS.produtos.campos.find((c) => c.key === "controlaEstoque");
    expect(campo?.rotulosBooleano).toEqual({ sim: expect.stringMatching(/contagens/), nao: expect.stringMatching(/fora das contagens/) });
    expect(campo?.ajuda).toMatch(/contagens/);
  });
});

describe("Cadastro padrão: rótulo do booleano", () => {
  it("o campo usa os rótulos do registro quando existem (um jeito só para todos os booleanos)", async () => {
    const { readFileSync } = await import("node:fs");
    const fonte = readFileSync("components/cadastros/cadastro-padrao.tsx", "utf8");
    expect(fonte).toMatch(/c\.rotulosBooleano\?\.sim \?\? "Sim"/);
    expect(fonte).toMatch(/c\.rotulosBooleano\?\.nao \?\? "Não"/);
  });
});
