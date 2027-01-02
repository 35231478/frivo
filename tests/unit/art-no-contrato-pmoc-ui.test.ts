// @vitest-environment happy-dom
/**
 * Anotação do Edione (varredura operacional, PR 4): a ART cadastrada no contrato e no PMOC. A ART escolhida abre na
 * gaveta da tela de ARTs sem sair do contrato ou do PMOC (um lugar só para os dados); é um link de verdade para a ART;
 * funciona na tela só de leitura (o `fieldset disabled` do PMOC); editar segue Clientes › Editar. Dados fictícios.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 30_000 });

const nav = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: nav.refresh, replace: () => {}, back: () => {} }),
  usePathname: () => "/contratos/k1", useSearchParams: () => new URLSearchParams(),
}));

const DETALHE = {
  id: "a1", clienteId: "c1", clienteNome: "Condomínio Aurora (fictício)", numero: "SP-100", tipo: "INDIVIDUAL", responsavelTecnicoId: "t1", rtNome: "Eng. Fictício",
  registroRt: "CREA-SP 1", inicio: "2026-04-01", termino: "2027-03-22", valor: 1500, observacao: null, arquivoNome: "art.pdf", encerrada: false, substituidaPor: null,
  situacao: "VENCENDO", dias: 12, itens: [], envios: [], pmocs: [{ id: "p1", nome: "Plano Torre A" }], orcamentos: [], anteriores: [], opcoes: { contratos: [], unidades: [] },
};
const OPCOES = [{ id: "a1", numero: "SP-100", tipo: "INDIVIDUAL", termino: "2027-03-22", situacao: "VENCENDO", dias: 12, encerrada: false }];

let root: Root | null = null;
let caixa: HTMLDivElement | null = null;
const chamadas: string[] = [];
beforeEach(() => {
  chamadas.length = 0; nav.refresh.mockReset();
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    chamadas.push(url);
    const corpo = url.startsWith("/api/arts?escolher=1") ? OPCOES : url === "/api/arts?rts=1" ? [{ id: "t1", nome: "Eng. Fictício", crea: "CREA-SP 1" }] : url === "/api/arts/a1" ? DETALHE : {};
    return new Response(JSON.stringify(corpo), { status: 200, headers: { "Content-Type": "application/json" } });
  }));
});
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); root = null; caixa = null; document.body.innerHTML = ""; vi.unstubAllGlobals(); });

const esperar = () => act(async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0)); });
const txt = (el: Element | null | undefined) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const $ = <T extends Element = HTMLElement>(sel: string) => document.querySelector(sel) as T | null;
async function clicarCom(el: Element | null, init: MouseEventInit = {}) {
  expect(el, "elemento a clicar").toBeTruthy();
  let evento: MouseEvent | null = null;
  await act(async () => { evento = new MouseEvent("click", { bubbles: true, cancelable: true, button: 0, ...init }); el!.dispatchEvent(evento); });
  await esperar();
  return evento!;
}

async function montar(el: ReactElement, permissoes: Permissoes = permissoesTotais()) {
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root!.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes, children: el })); });
  await esperar();
}
async function campoArt(props: Record<string, unknown>, permissoes?: Permissoes, emLeitura = false) {
  const { CampoArt } = await import("@/components/arts/campo-art");
  const campo = createElement(CampoArt, { clienteId: "c1", artId: "a1", onChange: () => {}, ...props } as any);
  await montar(emLeitura ? createElement("fieldset", { disabled: true }, campo) : campo, permissoes);
}

describe("a ART no contrato e no PMOC (campo ART)", () => {
  it("com a ART escolhida, \"Abrir a ART\" é um link para ela e abre a gaveta ali mesmo, com os dados do cadastro", async () => {
    await campoArt({});
    const link = $<HTMLAnchorElement>("[data-abrir-art]")!;
    expect(txt(link)).toBe("Abrir a ART");
    expect(link.getAttribute("href")).toBe("/arts?art=a1");
    const ev = await clicarCom(link);
    expect(ev.defaultPrevented).toBe(true); // não sai da tela
    expect($("[data-gaveta-art]")).toBeTruthy();
    expect(txt($("[data-dados-art]"))).toContain("Eng. Fictício");
    expect(chamadas).toContain("/api/arts/a1");
    expect(chamadas).toContain("/api/arts?rts=1");
    // Editar a ART dali: o cliente não se troca
    await clicarCom($("[data-editar-art]"));
    expect($("[data-form-art]")).toBeTruthy();
    expect($("[data-campo-cliente-art]")).toBeNull();
  });

  it("Cadastrar ART abre com o responsável técnico, o registro e a vigência que a tela já tem", async () => {
    await campoArt({ artId: null, sugestao: { responsavelTecnicoId: "t1", registroRt: "CREA-SP 1", inicio: "2027-02-18", termino: "2028-02-17" } });
    await clicarCom($("[data-cadastrar-art]"));
    expect($<HTMLSelectElement>("select[data-campo-rt-art], [data-campo-rt-art] select")!.value).toBe("t1");
    expect([...document.querySelectorAll<HTMLInputElement>("[data-form-art] input")].map((i) => i.value)).toEqual(expect.arrayContaining(["CREA-SP 1", "18/02/2027", "17/02/2028"]));
  });

  it("na tela só de leitura (fieldset desligado, como o PMOC para quem não edita) a ART também abre", async () => {
    await campoArt({ podeCadastrar: false }, montarPermissoes({ clientes: ["visualizar"], pmoc: ["visualizar"] }), true);
    expect($("[data-cadastrar-art]")).toBeNull();
    await clicarCom($("[data-abrir-art]"));
    expect($("[data-gaveta-art]")).toBeTruthy();
    // sem Clientes › Editar: só ver (sem Editar nem a busca dos RTs)
    expect($("[data-editar-art]")).toBeNull();
    expect(chamadas).not.toContain("/api/arts?rts=1");
  });

  it("Ctrl e clique: abre a página da ART em outra aba (o navegador segue o link)", async () => {
    await campoArt({});
    const ev = await clicarCom($("[data-abrir-art]"), { ctrlKey: true });
    expect(ev.defaultPrevented).toBe(false);
    expect($("[data-gaveta-art]")).toBeNull();
  });

  it("sem ART escolhida, ou sem Clientes › Visualizar: sem \"Abrir a ART\"", async () => {
    await campoArt({ artId: null });
    expect($("[data-abrir-art]")).toBeNull();
    act(() => root?.unmount()); caixa?.remove(); root = null;
    await campoArt({}, montarPermissoes({ contratos: ["visualizar", "editar"] }));
    expect($("[data-abrir-art]")).toBeNull();
  });
});

describe("a ART na visualização do contrato", () => {
  it("o número da ART abre a gaveta; alterada lá, a página recarrega", async () => {
    const { AbrirArt } = await import("@/components/arts/abrir-art");
    await montar(createElement(AbrirArt, { artId: "a1", "data-link-art": true, children: "ART SP-100" }));
    await clicarCom($("[data-link-art]"));
    expect($("[data-gaveta-art]")).toBeTruthy();
    expect(nav.refresh).not.toHaveBeenCalled();
    await clicarCom($("[data-editar-art]"));
    await clicarCom($("[data-salvar-art]"));
    expect(chamadas).toContain("/api/arts/a1"); // PUT da ART (o fetch de teste só guarda a URL)
    expect(nav.refresh).toHaveBeenCalled(); // a situação e o término na tela do contrato vêm do servidor
  });
});
