// @vitest-environment happy-dom
/**
 * A resposta do cliente nos links públicos com a internet lenta (varredura "quem entra de fora", 24/12):
 *  - o botão segue travado até a página nova estar na tela: tocar de novo não envia outra vez;
 *  - o aviso do resultado recebe o foco só para quem acabou de responder;
 *  - assinatura dos planos: já assinado em outra aba atualiza a página; planos mudados limpa o desenho e pede conferência.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement as h, Suspense, use, useState, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MSG_PLANOS_ATUALIZADOS, MSG_SEM_CONEXAO, corpoVersaoNova } from "@/lib/publico/ja-respondido";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const nav = vi.hoisted(() => ({ refresh: vi.fn(), limpar: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: nav.refresh, push: () => {}, replace: () => {} }), usePathname: () => "/x", useSearchParams: () => new URLSearchParams() }));
vi.mock("react-signature-canvas", async () => {
  const React = await import("react");
  return { default: React.forwardRef((_p: any, ref: any) => {
    React.useImperativeHandle(ref, () => ({ isEmpty: () => false, clear: nav.limpar, getCanvas: () => ({ toDataURL: () => "data:image/png;base64,QQ==" }) }));
    return React.createElement("canvas");
  }) };
});

let root: Root;
let caixa: HTMLDivElement;
let responder: () => Response | Promise<Response>;
/** A página nova chega quando o teste mandar (a rede lenta) */
let chegou: () => void;
const envios: string[] = [];
const json = (status: number, corpo: unknown) => new Response(JSON.stringify(corpo), { status, headers: { "Content-Type": "application/json" } });
const esperar = () => act(async () => { for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0)); });
const $ = (s: string) => document.querySelector(s) as HTMLElement | null;
const tocar = async (s: string) => { expect($(s), s).toBeTruthy(); await act(async () => { $(s)!.click(); }); await esperar(); };
async function digitar(s: string, v: string) {
  const el = $(s) as HTMLInputElement; expect(el, s).toBeTruthy();
  const proto = el.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  await act(async () => { Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, v); el.dispatchEvent(new Event("input", { bubbles: true })); });
}

/** A página pública: `router.refresh()` pede a versão nova, que demora; enquanto isso a antiga segue na tela */
function Pagina({ antes, depois }: { antes: ReactNode; depois: ReactNode }) {
  const [nova, setNova] = useState<Promise<boolean> | null>(null);
  nav.refresh.mockImplementation(() => setNova(new Promise<boolean>((r) => { chegou = () => r(true); })));
  return h(Suspense, { fallback: "carregando" }, h(Conteudo, { nova, antes, depois }));
}
function Conteudo({ nova, antes, depois }: { nova: Promise<boolean> | null; antes: ReactNode; depois: ReactNode }) {
  return h("div", null, nova && use(nova) ? depois : antes);
}
async function montar(antes: ReactNode, depois: ReactNode) {
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root.render(h(Pagina, { antes, depois })); }); await esperar();
}
const aviso = async () => h((await import("@/components/public/atualizar-pagina")).ResultadoDaResposta, { "data-resultado": true, children: "Respondido." });

beforeEach(() => {
  envios.length = 0; nav.refresh.mockReset(); nav.limpar.mockReset(); responder = () => json(200, { ok: true }); chegou = () => {};
  vi.stubGlobal("fetch", vi.fn(async (url: string) => { envios.push(url); return responder(); }));
});
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); vi.unstubAllGlobals(); });

describe("rede lenta: um toque, um envio, e o resultado na frente da pessoa", () => {
  const casos: { nome: string; abrir: () => Promise<ReactNode>; preencher: () => Promise<void>; botao: string }[] = [
    { nome: "recusar orçamento", abrir: async () => h((await import("@/components/orcamento/resposta-publica")).RespostaPublica, { token: "t" }),
      preencher: async () => { await tocar("[data-abrir-recusa]"); await digitar("[data-recusa-nome]", "Juliana Ramos"); await digitar("[data-recusa-motivo]", "Preço acima do esperado"); }, botao: "[data-confirmar-recusa]" },
    { nome: "pedir ajuste", abrir: async () => h((await import("@/components/orcamento/resposta-publica")).RespostaPublica, { token: "t" }),
      preencher: async () => { await tocar("[data-abrir-ajuste]"); await digitar("[data-ajuste-nome]", "Juliana Ramos"); await digitar("[data-ajuste-comentario]", "Dividir em 3 vezes"); }, botao: "[data-confirmar-ajuste]" },
    { nome: "assinar os planos", abrir: async () => h((await import("@/components/public/assinar-planos")).AssinarPlanos, { token: "t", versao: "v1", planos: 2 }),
      preencher: async () => { await digitar("[data-assinar-nome]", "Juliana Ramos"); await digitar("[data-assinar-cpf]", "529.982.247-25"); }, botao: "[data-confirmar-assinatura]" },
  ];
  for (const c of casos) {
    it(`${c.nome}: travado até a página chegar; o aviso recebe o foco`, async () => {
      await montar(await c.abrir(), await aviso());
      await c.preencher();
      await tocar(c.botao);
      expect(envios).toHaveLength(1);
      // O servidor já gravou e a página nova ainda não chegou: o botão continua travado
      expect(($(c.botao) as HTMLButtonElement).disabled).toBe(true);
      await tocar(c.botao);
      expect(envios).toHaveLength(1);
      await act(async () => { chegou(); }); await esperar();
      expect($(c.botao)).toBeNull();
      expect(document.activeElement).toBe($("[data-resultado]"));
    });
  }

  it("quem abre o link já respondido não perde o lugar na página", async () => {
    await montar(await aviso(), null);
    expect($("[data-resultado]")).not.toBeNull();
    expect(document.activeElement).toBe(document.body);
  });
});

describe("orçamento enviado de novo com a página aberta", () => {
  const pagina = async (versao: string) => h((await import("@/components/orcamento/resposta-publica")).RespostaPublica, { token: "t", versao });
  const corpos = () => vi.mocked(fetch).mock.calls.map(([, i]) => JSON.parse(String(i?.body)).versao);
  it("aprovar: avisa, traz a versão nova e limpa a assinatura; a resposta seguinte vai com a versão lida", async () => {
    responder = () => json(409, corpoVersaoNova());
    await montar(await pagina("1-1000.00"), await pagina("2-1500.00"));
    await tocar("[data-abrir-aprovacao]");
    await digitar("input[id$=-nome]", "Juliana Ramos"); await digitar("input[id$=-cpf]", "529.982.247-25");
    await tocar("[data-confirmar-aprovacao]");
    expect(nav.refresh).toHaveBeenCalledTimes(1);
    expect(nav.limpar).toHaveBeenCalledTimes(1);
    await act(async () => { chegou(); }); await esperar();
    expect($("[role=alert]")!.textContent).toContain("A empresa enviou uma versão nova deste orçamento.");
    responder = () => json(200, { ok: true });
    await tocar("[data-confirmar-aprovacao]");
    expect(corpos()).toEqual(["1-1000.00", "2-1500.00"]);
  });
  it("aberto pelo portal: o nome do contato já vem e continua na versão nova, que pede outra assinatura", async () => {
    responder = () => json(409, corpoVersaoNova());
    const doPortal = async (versao: string) => h((await import("@/components/orcamento/resposta-publica")).RespostaPublica, { token: "t", versao, nomeSugerido: "Paula do Portal" });
    await montar(await doPortal("1-1000.00"), await doPortal("2-1500.00"));
    await tocar("[data-abrir-aprovacao]");
    await digitar("input[id$=-cpf]", "529.982.247-25");
    await tocar("[data-confirmar-aprovacao]");
    expect([corpos(), nav.limpar.mock.calls.length]).toEqual([["1-1000.00"], 1]);
    await act(async () => { chegou(); }); await esperar();
    expect(($("input[id$=-nome]") as HTMLInputElement).value).toBe("Paula do Portal");
    responder = () => json(200, { ok: true });
    await tocar("[data-confirmar-aprovacao]");
    const ultimo = JSON.parse(String(vi.mocked(fetch).mock.calls.at(-1)![1]?.body));
    expect([ultimo.versao, ultimo.nome]).toEqual(["2-1500.00", "Paula do Portal"]);
  });
  it("recusar: a resposta não vale pela versão antiga e a página se atualiza", async () => {
    responder = () => json(409, corpoVersaoNova());
    await montar(await pagina("1-1000.00"), await pagina("2-1500.00"));
    await tocar("[data-abrir-recusa]"); await digitar("[data-recusa-nome]", "Juliana Ramos"); await digitar("[data-recusa-motivo]", "Preço acima do esperado");
    await tocar("[data-confirmar-recusa]");
    expect(nav.refresh).toHaveBeenCalledTimes(1);
    expect(corpos()).toEqual(["1-1000.00"]);
    await act(async () => { chegou(); }); await esperar();
    expect($("[role=alert]")!.textContent).toContain("Confira o valor e os itens");
  });
});

describe("assinatura dos planos de manutenção", () => {
  async function assinar() {
    await montar(h((await import("@/components/public/assinar-planos")).AssinarPlanos, { token: "t", versao: "v1", planos: 1 }), await aviso());
    await digitar("[data-assinar-nome]", "Juliana Ramos"); await digitar("[data-assinar-cpf]", "529.982.247-25");
    await tocar("[data-confirmar-assinatura]");
  }
  it("já assinado em outra aba: a página se atualiza e mostra quem assinou", async () => {
    responder = () => json(409, { erro: "Os planos já foram assinados.", jaRespondido: true });
    await assinar();
    await act(async () => { chegou(); }); await esperar();
    expect($("[data-assinar-planos]")).toBeNull();
    expect($("[data-resultado]")).not.toBeNull();
  });
  it("planos mudados: atualiza a lista, limpa o desenho e pede conferência", async () => {
    responder = () => json(409, { erro: "Os planos mudaram", planosMudaram: true });
    await assinar();
    expect(nav.refresh).toHaveBeenCalledTimes(1);
    expect(nav.limpar).toHaveBeenCalledTimes(1);
    expect($("[data-erro-assinar]")?.textContent).toBe(MSG_PLANOS_ATUALIZADOS);
  });
  it("sem conexão: a mesma frase das outras páginas, e o botão volta", async () => {
    responder = () => { throw new TypeError("Failed to fetch"); };
    await assinar();
    expect($("[data-erro-assinar]")?.textContent).toBe(MSG_SEM_CONEXAO);
    expect(($("[data-confirmar-assinatura]") as HTMLButtonElement).disabled).toBe(false);
    expect(nav.refresh).not.toHaveBeenCalled();
  });
});
