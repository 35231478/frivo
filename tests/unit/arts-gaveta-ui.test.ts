// @vitest-environment happy-dom
/**
 * Varredura do Operacional (16/12): a ART encerrada à mão travava (sem Editar, Excluir nem voltar). Agora a gaveta
 * oferece "Reabrir ART" e "Excluir" (a rota recusa a que está em uso). A renovada (substituída) segue sem ações.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 30_000 });
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: () => {}, replace: vi.fn(), back: () => {} }), usePathname: () => "/arts", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/components/ui/avisos", () => ({ confirmar: vi.fn(async () => true), toast: vi.fn() }));

const ART = (extra: Record<string, unknown> = {}) => ({
  id: "a1", clienteId: "c1", clienteNome: "Cliente (fictício)", clientes: [{ id: "c1", nome: "Cliente (fictício)" }], clientesResumo: "Cliente (fictício)", numero: "SP-1", tipo: "INDIVIDUAL", responsavelTecnicoId: null, rtNome: null,
  registroRt: null, inicio: "2026-01-01", termino: "2026-12-31", valor: null, observacao: null, arquivoNome: null, encerrada: false, substituidaPor: null,
  situacao: "VIGENTE", dias: 15, itens: [], opcoes: { contratos: [], unidades: [], clientes: [] }, envios: [], pmocs: [], orcamentos: [], anteriores: [], ...extra,
});

let root: Root; let caixa: HTMLDivElement;
let atual: ReturnType<typeof ART>;
beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    if (init?.method === "PUT") { const acao = (init.body as FormData).get("acao"); atual = ART({ encerrada: acao === "encerrar", situacao: acao === "encerrar" ? "ENCERRADA" : "VIGENTE" }); }
    return new Response(JSON.stringify(String(url) === "/api/arts/a1" ? atual : { ok: true }), { status: 200, headers: { "Content-Type": "application/json" } });
  }));
});
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); vi.unstubAllGlobals(); document.body.innerHTML = ""; });

const esperar = () => act(async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0)); });
const $ = (sel: string) => document.querySelector(sel) as HTMLElement | null;
const clicar = async (el: Element | null) => { expect(el).not.toBeNull(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };

async function abrir(art: ReturnType<typeof ART>, perms = { podeEditar: true, podeExcluir: true }) {
  atual = art;
  const { GavetaArt } = await import("@/components/arts/gaveta-art");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root.render(createElement(GavetaArt, { artId: "a1", onFechar: () => {}, onAlterada: () => {}, clientes: [], rts: [], ...perms })); });
  await esperar();
}
const acaoEnviada = () => vi.mocked(fetch).mock.calls.filter((c) => (c[1] as RequestInit | undefined)?.method === "PUT").map((c) => ((c[1] as RequestInit).body as FormData).get("acao"));

describe("ART múltipla: itens de clientes diferentes", () => {
  const AURORA = { id: "c1", nome: "Condomínio Aurora (fictício)" }, HOTEL = { id: "c2", nome: "Hotel Brisa (fictício)" };
  const item = (extra: Record<string, unknown>) => ({
    id: "i1", clienteId: "c1", clienteNome: AURORA.nome, contratoId: "k1", contratoNumero: "CT-1", unidadeId: null, unidadeNome: null, contratante: null, inicio: "2026-01-01", termino: "2026-12-31",
    arquivoNome: null, encerrado: false, substituidoPorArtId: null, situacao: "VIGENTE", dias: 200, ...extra,
  });
  const MULTIPLA = () => ART({
    tipo: "MULTIPLA", clienteNome: AURORA.nome, clientes: [AURORA, HOTEL], clientesResumo: `${AURORA.nome} e mais 1`,
    itens: [item({}), item({ id: "i2", clienteId: "c2", clienteNome: HOTEL.nome, contratoId: "k2", contratoNumero: "CT-2", termino: "2026-02-10", situacao: "VENCENDO", dias: 12 })],
    opcoes: { contratos: [{ id: "k1", numero: "CT-1" }], unidades: [], clientes: [AURORA, HOTEL] },
  });
  const escolher = async (sel: string, valor: string) => {
    const el = $(sel) as HTMLSelectElement;
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(el, valor); el.dispatchEvent(new Event("change", { bubbles: true })); });
    await esperar();
  };

  it("cada item mostra o cliente e a situação dele; incluir pede o cliente e lista os contratos do escolhido", async () => {
    const enviados: FormData[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === "POST") enviados.push(init.body as FormData);
      const corpo = String(url).includes("opcoes=1") ? { contratos: [{ id: "k2", numero: "CT-2" }], unidades: [{ id: "u2", nome: "Recepção" }] } : init?.method ? { id: "i9" } : atual;
      return new Response(JSON.stringify(corpo), { status: 200, headers: { "Content-Type": "application/json" } });
    }));
    await abrir(MULTIPLA());
    expect([...document.querySelectorAll("[data-cliente-item]")].map((e) => e.textContent)).toEqual([AURORA.nome, HOTEL.nome]);
    expect($("[data-item-art='i2']")!.textContent).toContain("vence em 12 dias");
    expect($("[data-dados-art]")!.textContent).toContain("e mais 1");
    expect($("[data-dados-art]")!.textContent).not.toContain("vence em"); // o prazo é de cada item
    await clicar($("[data-incluir-item-art]"));
    await clicar($("[data-salvar-item-art]"));
    expect($("[data-erro-item-art]")!.textContent).toBe("Escolha o cliente.");
    expect(enviados).toHaveLength(0);
    await escolher("[data-campo-cliente-item]", "c2");
    expect(vi.mocked(fetch).mock.calls.some((c) => String(c[0]) === "/api/arts?opcoes=1&clienteId=c2")).toBe(true);
    expect([...document.querySelectorAll("[data-campo-contrato-item] option")].map((o) => o.textContent)).toContain("CT-2");
    await escolher("[data-campo-contrato-item]", "k2");
    await clicar($("[data-salvar-item-art]"));
    expect([enviados[0].get("clienteId"), enviados[0].get("contratoId")]).toEqual(["c2", "k2"]);
  });

  it("contrato que já está em outra ART: diz qual é; Manter não muda nada e guarda o preenchido, Mover inclui", async () => {
    const { confirmar, toast } = await import("@/components/ui/avisos");
    const enviados: FormData[] = [];
    vi.stubGlobal("fetch", vi.fn(async (_url: string, init?: RequestInit) => {
      const f = init?.body as FormData | undefined;
      if (init?.method === "POST") enviados.push(f!);
      const recusa = init?.method === "POST" && f!.get("moverDe") !== "a9";
      return new Response(JSON.stringify(recusa ? { erro: "O contrato CT-1 já está na ART SP-9.", artAtual: { id: "a9", numero: "SP-9", contratoNumero: "CT-1" } } : init?.method ? { id: "i9" } : atual), { status: recusa ? 409 : 200, headers: { "Content-Type": "application/json" } });
    }));
    await abrir({ ...MULTIPLA(), itens: [] });
    await clicar($("[data-incluir-item-art]"));
    await escolher("[data-campo-cliente-item]", "c1");
    await escolher("[data-campo-contrato-item]", "k1");
    vi.mocked(confirmar).mockResolvedValueOnce(false);
    await clicar($("[data-salvar-item-art]"));
    expect(vi.mocked(confirmar).mock.lastCall![0]).toMatchObject({ confirmarTexto: "Mover", cancelarTexto: "Manter", mensagem: expect.stringContaining("O contrato CT-1 está na ART SP-9.") });
    expect(enviados).toHaveLength(1);
    expect(($("[data-campo-contrato-item]") as HTMLSelectElement).value).toBe("k1");
    expect($("[data-erro-item-art]")).toBeNull();
    await clicar($("[data-salvar-item-art]"));
    expect(enviados.map((f) => f.get("moverDe"))).toEqual([null, null, "a9"]);
    expect($("[data-form-item-art]")).toBeNull();
    expect(toast).toHaveBeenCalledWith("Contrato movido para a ART SP-1.");
  });
});

describe("ART: encerrar e reabrir pela gaveta", () => {
  it("aberta: Excluir e Encerrar; depois de encerrar: Excluir e Reabrir, que volta a ART", async () => {
    await abrir(ART());
    expect($("[data-excluir-art]")).toBeTruthy();
    expect($("[data-reabrir-art]")).toBeNull();
    await clicar($("[data-encerrar-art]"));
    expect($("[data-encerrar-art]")).toBeNull();
    expect($("[data-excluir-art]")).toBeTruthy();
    await clicar($("[data-reabrir-art]"));
    expect(acaoEnviada()).toEqual(["encerrar", "reabrir"]);
    expect($("[data-encerrar-art]")).toBeTruthy();
  });

  it("renovada (substituída por outra): nenhuma das ações", async () => {
    await abrir(ART({ encerrada: true, situacao: "ENCERRADA", substituidaPor: { id: "a2", numero: "SP-2" } }));
    expect($("[data-reabrir-art]")).toBeNull();
    expect($("[data-excluir-art]")).toBeNull();
    expect($("[data-encerrar-art]")).toBeNull();
  });

  it("só com Excluir: encerrada mostra Excluir, sem Reabrir", async () => {
    await abrir(ART({ encerrada: true, situacao: "ENCERRADA" }), { podeEditar: false, podeExcluir: true });
    expect($("[data-excluir-art]")).toBeTruthy();
    expect($("[data-reabrir-art]")).toBeNull();
  });
});
