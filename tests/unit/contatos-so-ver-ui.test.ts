// @vitest-environment happy-dom
/**
 * Ficha do cliente para quem só visualiza clientes: cada contato abre e mostra telefone e e-mail; Novo contato, Editar,
 * Tornar principal e Inativar (a rota pede Clientes › Editar) não aparecem. Antes a lista vinha inteira travada.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement as h } from "react";
import { createRoot, type Root } from "react-dom/client";
import { readFileSync } from "node:fs";
import { ContatosManager } from "@/components/forms/contatos-manager";
import { PermissoesProvider } from "@/components/providers/permissoes-provider";
import { montarPermissoes } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }), usePathname: () => "/clientes/c1", useSearchParams: () => new URLSearchParams() }));

let caixa: HTMLDivElement;
let raiz: Root;
beforeEach(() => { caixa = document.createElement("div"); document.body.appendChild(caixa); raiz = createRoot(caixa); });
afterEach(() => { act(() => raiz.unmount()); caixa.remove(); });

const contato = (id: string, principal: boolean) => ({ id, clienteId: "c1", nome: `Contato ${id}`, cargo: "Síndico", tipo: "OUTRO", telefone: "(11) 3333-4444", whatsapp: null, email: `${id}@predio.com.br`, principal, ativo: true }) as any;
const abrir = (clientes: string[]) => {
  act(() => {
    raiz.render(h(PermissoesProvider as any, { role: "OPERADOR", permissoes: montarPermissoes({ clientes } as any) },
      h(ContatosManager, { clienteId: "c1", contatosIniciais: [contato("a", true), contato("b", false)], titulo: h("h2", null, "Contatos (2)") })));
  });
  const linha = [...caixa.querySelectorAll("button")].find((b) => b.textContent!.includes("Contato b"))!;
  act(() => linha.click());
  return [...caixa.querySelectorAll("button")].map((b) => b.textContent!.trim());
};

describe("contatos do cliente: ver e editar", () => {
  it("só visualizar: abre o contato e vê os dados, sem botão que a rota recusa", () => {
    const botoes = abrir(["visualizar"]);
    expect(caixa.textContent).toContain("b@predio.com.br");
    expect(caixa.textContent).toContain("(11) 3333-4444");
    expect(botoes.filter((b) => /Novo contato|Editar|Tornar principal|Inativar/.test(b))).toEqual([]);
  });

  it("com Editar: os botões de sempre", () => {
    const botoes = abrir(["visualizar", "editar"]);
    for (const b of ["Novo contato", "Editar", "Tornar principal", "Inativar"]) expect(botoes.some((x) => x.includes(b)), b).toBe(true);
  });

  it("a ficha não trava a lista de contatos (travada, o contato não abria)", () => {
    const ficha = readFileSync("components/forms/cliente-form.tsx", "utf8").split("data-contatos-cliente>")[1].split("</aside>")[0];
    expect(ficha).toContain("<ContatosManager");
    expect(ficha).not.toContain("<fieldset");
  });
});
