// @vitest-environment happy-dom
/**
 * COM-1 — a marca "Ver só os próprios" no editor de perfil de acesso: aparece em Orçamentos e em OS com a explicação
 * de que LIMITA; marcar a linha inteira não a liga (marcar tudo nunca restringe sem querer); dá para ligar à mão.
 * (A matriz de perfis trocou os alternadores por caixas: cada permissão é uma caixa com o rótulo "Módulo: Ação".)
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { montarPermissoes } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn(), back: vi.fn() }), usePathname: () => "/configuracoes", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => null) }));

let root: Root | null = null, caixa: HTMLDivElement | null = null;
afterEach(async () => { await act(async () => root?.unmount()); caixa?.remove(); root = null; caixa = null; });

async function abrir() {
  const { EditorPerfil } = await import("@/components/cadastros/editores/editor-perfil");
  const item = { id: "p1", nome: "Comercial", tipo: "PERSONALIZADO", cor: "#8B5CF6", descricao: "", permissoes: montarPermissoes({ orcamentos: ["visualizar"] }) };
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root!.render(createElement(EditorPerfil, { item, aberto: true, onFechar: () => {}, onSalvo: () => {} } as any)); });
}
const chave = (rotulo: string) => document.body.querySelector<HTMLInputElement>(`input[type='checkbox'][aria-label='${rotulo}']`);
const marcada = (rotulo: string) => String(chave(rotulo)!.checked);
const clicar = async (el: Element | null) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); };

describe("editor de perfil › Ver só os próprios", () => {
  it("aparece em Orçamentos e em OS, com a explicação de que limita", async () => {
    await abrir();
    expect(chave("Orçamentos: Ver só os próprios")).toBeTruthy();
    expect(chave("Ordens de serviço: Ver só os próprios")).toBeTruthy();
    const rotulos = [...document.body.querySelectorAll("[data-acao-restritiva]")];
    expect(rotulos).toHaveLength(3); // e "Ocultar CPF, RG e documentos", na Equipe (22/12)
    // A explicação saiu do title (o celular não mostra) e foi para a ⓘ ao lado
    const dicas = [...document.querySelectorAll('[role="tooltip"]')].map((d) => d.textContent);
    for (const r of rotulos) expect(r.parentElement?.querySelector('button[aria-label^="Ajuda:"]')).toBeTruthy();
    expect(dicas).toContain("Limita: mostra só os orçamentos em que a pessoa é o vendedor.");
  });

  it("marcar a linha inteira liga o resto e deixa a marca DESLIGADA; ligar à mão funciona", async () => {
    await abrir();
    await clicar(document.body.querySelector("[data-linha='orcamentos']"));
    await clicar(document.body.querySelector("[data-linha='ordens']"));
    expect(marcada("Orçamentos: Aprovar")).toBe("true");
    expect(marcada("Orçamentos: Ver só os próprios")).toBe("false");
    expect(marcada("Ordens de serviço: Ver só os próprios")).toBe("false");
    await clicar(chave("Orçamentos: Ver só os próprios"));
    expect(marcada("Orçamentos: Ver só os próprios")).toBe("true");
  });
});
