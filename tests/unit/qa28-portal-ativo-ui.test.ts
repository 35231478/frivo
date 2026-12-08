// @vitest-environment happy-dom
/**
 * QA-28: ao liberar o acesso de um contato, a chave "Portal ativo" liga (o servidor liga o portal do cliente), mas a
 * frase embaixo dela era fixa: "Desligado, nenhum contato deste cliente acessa o portal." Lida com a chave ligada,
 * parecia dizer que o portal continuava desligado. Agora a frase acompanha a chave.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { readFileSync } from "node:fs";
import path from "node:path";
import { permissoesTotais } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("@/components/ui/avisos", async (orig) => ({
  ...(await orig<typeof import("@/components/ui/avisos")>()),
  toast: () => {},
}));
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/",
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {}, back: () => {} }),
}));

let root: Root; let caixa: HTMLDivElement;
const flush = async () => { for (let i = 0; i < 6; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); }); };

async function montar(portalAtivo: boolean) {
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  const { ClienteForm } = await import("@/components/forms/cliente-form");
  caixa = document.createElement("div"); document.body.appendChild(caixa);
  root = createRoot(caixa);
  const initialData = {
    id: "cl1", nome: "Clínica Vitta Ltda", nomeFantasia: "Clínica Vitta", tipoPessoa: "JURIDICA", cpfCnpj: "11.111.111/0001-11",
    ativo: true, statusFinanceiro: "ADIMPLENTE", logo: null, unidades: [], anexos: [], contatosCliente: [], interacoes: [], _count: { contratos: 0 }, portalAtivo,
  };
  await act(async () => {
    root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes: permissoesTotais(), children: createElement(ClienteForm, { initialData, abaInicial: "portal" } as any) }));
  });
  await flush();
}
beforeEach(() => {
  globalThis.fetch = vi.fn(async () => new Response("[]", { status: 200, headers: { "Content-Type": "application/json" } })) as any;
});
afterEach(async () => { await act(async () => root?.unmount()); caixa?.remove(); });

const chave = () => [...caixa.querySelectorAll<HTMLButtonElement>("button[role='switch']")].find((b) => b.closest("div")?.parentElement?.textContent?.includes("Portal ativo"))
  ?? caixa.querySelector<HTMLButtonElement>("button[role='switch']");
const texto = () => (caixa.textContent ?? "").replace(/\s+/g, " ");

describe("QA-28: a frase da chave Portal ativo acompanha a chave", () => {
  it("desligado diz desligado; ligado diz ligado; ao virar a chave, a frase vira junto", async () => {
    const { textoPortalAtivo } = await import("@/components/forms/cliente-form");
    await montar(false);
    expect(texto()).toContain(textoPortalAtivo(false));
    expect(texto()).not.toContain(textoPortalAtivo(true));
    await act(async () => { chave()!.click(); });
    await flush();
    expect(texto()).toContain(textoPortalAtivo(true));
    expect(texto()).not.toContain("Desligado");
  });

  it("cliente com o portal ligado abre dizendo ligado (não a frase de desligado)", async () => {
    const { textoPortalAtivo } = await import("@/components/forms/cliente-form");
    await montar(true);
    expect(texto()).toContain(textoPortalAtivo(true));
    expect(texto()).not.toContain(textoPortalAtivo(false));
  });

  it("as frases e a ligação com o \"liberar acesso\" (que liga a chave)", async () => {
    const { textoPortalAtivo } = await import("@/components/forms/cliente-form");
    expect(textoPortalAtivo(true)).toBe("Ligado: os contatos com acesso liberado abaixo entram no portal.");
    expect(textoPortalAtivo(false)).toBe("Desligado: nenhum contato deste cliente acessa o portal, nem os que têm acesso liberado.");
    const src = readFileSync(path.resolve(__dirname, "../../components/forms/cliente-form.tsx"), "utf8");
    expect(src).toContain("description={textoPortalAtivo(portalAtivo)}");
    expect(src).toContain("onAcessoLiberado={() => setPortalAtivo(true)}");
  });
});
