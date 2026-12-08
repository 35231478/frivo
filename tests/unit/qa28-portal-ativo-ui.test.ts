// @vitest-environment happy-dom
/**
 * QA-28: ao liberar o acesso de um contato, a chave "Portal ativo" ligava (o servidor liga o portal do cliente), mas a
 * frase embaixo dela era fixa: "Desligado, nenhum contato deste cliente acessa o portal." Lida com a chave ligada,
 * parecia dizer que o portal continuava desligado.
 * Com o #579 (o acesso é pelo convite), a chave saiu da aba Portal: não há mais frase para contradizer a chave.
 * Sobra um aviso, só no cadastro antigo desligado que tem contato com acesso, dizendo como religar.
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

async function montar(portalAtivo: boolean, contatosCliente: any[] = []) {
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  const { ClienteForm } = await import("@/components/forms/cliente-form");
  caixa = document.createElement("div"); document.body.appendChild(caixa);
  root = createRoot(caixa);
  const initialData = {
    id: "cl1", nome: "Clínica Vitta Ltda", nomeFantasia: "Clínica Vitta", tipoPessoa: "JURIDICA", cpfCnpj: "11.111.111/0001-11",
    ativo: true, statusFinanceiro: "ADIMPLENTE", logo: null, unidades: [], anexos: [], contatosCliente, interacoes: [], _count: { contratos: 0 }, portalAtivo,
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

const chave = () => [...caixa.querySelectorAll<HTMLButtonElement>("button[role='switch']")].find((b) => b.closest("div")?.parentElement?.textContent?.includes("Portal ativo"));
const texto = () => (caixa.textContent ?? "").replace(/\s+/g, " ");
const aviso = () => caixa.querySelector("[data-portal-legado-desligado]");
const comAcesso = { id: "ct1", nome: "Sérgio Nakamura", email: "sergio@x.test", tipo: "OUTRO", principal: true, ativo: true, temAcesso: true };

describe("QA-28: sem a chave Portal ativo, nada na aba diz desligado quando o portal está ligado", () => {
  it("portal ligado: sem a chave, sem frase de desligado e sem aviso", async () => {
    await montar(true, [comAcesso]);
    expect(chave()).toBeUndefined();
    expect(texto()).not.toContain("Desligado");
    expect(aviso()).toBeNull();
  });

  it("cadastro antigo desligado, com contato com acesso: só o aviso de como religar", async () => {
    await montar(false, [comAcesso]);
    expect(chave()).toBeUndefined();
    expect(aviso()?.textContent).toContain("Salvar o acesso de um contato ou enviar o convite religa.");
  });

  it("desligado sem ninguém com acesso: nada a avisar (o 1º acesso liberado liga o portal)", async () => {
    await montar(false, []);
    expect(aviso()).toBeNull();
    const src = readFileSync(path.resolve(__dirname, "../../components/forms/cliente-form.tsx"), "utf8");
    expect(src).not.toContain('label="Portal ativo"');
    expect(src).toContain("onAcessoLiberado={() => setPortalAtivo(true)}");
  });
});
