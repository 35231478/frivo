// @vitest-environment happy-dom
/**
 * Cobertura do operacional, VO-17: na ficha do cliente, criar um contato mostrava "Contatos (0)" com o contato
 * já na lista, e o "Contato responsável" do local não oferecia o contato novo até recarregar a página.
 * O ContatosManager agora avisa a ficha (onContatos) a cada mudança nos contatos ativos.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { readFileSync } from "node:fs";
import { montarPermissoes } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 30_000 });
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {}, back: () => {} }),
  usePathname: () => "/clientes", useSearchParams: () => new URLSearchParams(),
}));

let root: Root | null = null, caixa: HTMLDivElement;
let respostas: Record<string, { status: number; corpo: unknown }> = {};
const esperar = () => act(async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0)); });
const txt = (el: Element | null | undefined) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const $ = (sel: string) => document.querySelector(sel) as HTMLElement | null;
const clicar = async (el: Element | null | undefined) => { expect(el, "elemento a clicar").toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
const botao = (t: string) => [...document.querySelectorAll("button")].filter((b) => txt(b) === t).at(-1) ?? null;
async function digitar(el: HTMLInputElement | null, valor: string) {
  expect(el, "campo").toBeTruthy();
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, valor); el!.dispatchEvent(new Event("input", { bubbles: true })); });
  await esperar();
}
const ct = (id: string, nome: string, extra: object = {}) => ({ id, nome, cargo: null, tipo: "OUTRO", telefone: null, whatsapp: null, email: null, principal: false, ativo: true, ...extra });

beforeAll(async () => {
  await import("@/components/providers/permissoes-provider");
  await import("@/components/forms/contatos-manager");
}, 120_000);
beforeEach(() => {
  respostas = {};
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const metodo = String(init.method ?? "GET");
    const chave = Object.keys(respostas).find((k) => { const [m, u] = k.split(" "); return m === metodo && url.split("?")[0] === u; });
    const r = chave ? respostas[chave] : { status: 200, corpo: {} };
    return new Response(JSON.stringify(r.corpo), { status: r.status, headers: { "Content-Type": "application/json" } });
  }));
});
afterEach(async () => { await act(async () => root?.unmount()); caixa?.remove(); root = null; vi.unstubAllGlobals(); document.body.innerHTML = ""; });

async function montar(onContatos: (ativos: { id: string; nome: string }[]) => void) {
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  const { ContatosManager } = await import("@/components/forms/contatos-manager");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => {
    root!.render(createElement(PermissoesProvider, {
      role: "OPERADOR", permissoes: montarPermissoes({ clientes: ["visualizar", "editar"] }),
      children: createElement(ContatosManager, { clienteId: "cl1", contatosIniciais: [ct("c1", "Marina Alves", { principal: true })] as any, onContatos }),
    }));
  });
  await esperar();
}

describe("VO-17: a ficha do cliente acompanha os contatos ativos", () => {
  it("criar um contato avisa a ficha com a lista nova; montar não avisa", async () => {
    const avisos: string[][] = [];
    await montar((ativos) => avisos.push(ativos.map((c) => c.nome)));
    expect(avisos).toEqual([]);
    respostas["POST /api/clientes/cl1/contatos"] = { status: 201, corpo: ct("c2", "QA Contato Novo") };
    await clicar(botao("Novo contato"));
    await digitar(document.querySelector('input[placeholder="Nome completo"]'), "QA Contato Novo");
    await clicar(botao("Salvar"));
    expect(avisos.at(-1)).toEqual(["Marina Alves", "QA Contato Novo"]);
  });

  it("inativar um contato tira ele da lista que a ficha recebe", async () => {
    const avisos: string[][] = [];
    await montar((ativos) => avisos.push(ativos.map((c) => c.nome)));
    respostas["GET /api/clientes/cl1/contatos/c1/impacto"] = { status: 200, corpo: { bloqueio: null, avisos: [] } };
    respostas["DELETE /api/clientes/cl1/contatos/c1"] = { status: 200, corpo: { ok: true } };
    await clicar([...document.querySelectorAll("button")].find((b) => txt(b).startsWith("Marina Alves")));
    await clicar($('[data-inativar-registro="inativar"]'));
    await clicar(botao("Sim, inativar"));
    expect(avisos.at(-1)).toEqual([]);
  });

  it("a ficha conta e oferece os contatos do estado, não os do carregamento", () => {
    const fonte = readFileSync("components/forms/cliente-form.tsx", "utf8");
    expect(fonte).toContain("Contatos ({contatosAtivos.length})");
    expect(fonte).toContain("contatos={contatosAtivos}");
    expect(fonte).toContain("onContatos={(ativos) => setContatosAtivos(");
    expect(fonte).not.toContain("contatosCliente?.length ?? 0})");
  });

  it("a dica do Contato responsável não cita uma aba que não existe", () => {
    const fonte = readFileSync("components/forms/unidades-manager.tsx", "utf8");
    expect(fonte).not.toContain("(aba Contatos)");
    expect(fonte).toContain("cadastrados no quadro Contatos da ficha.");
  });
});
