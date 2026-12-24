// @vitest-environment happy-dom
/**
 * QA-26: cliente sem contato, abas Portal e Comunicação. Na ficha em consulta o "Cadastrar contatos" ficava desativado
 * (dentro do fieldset da consulta) e nada dizia que era preciso ir em Editar. Agora:
 *  - consulta: é um link para a edição já em Dados › Contatos (/clientes/[id]/editar?aba=geral#contatos), que funciona;
 *  - edição: continua botão, que volta para a aba Dados e rola até os contatos;
 *  - consulta, aba Portal: os botões de acesso ficam desligados e uma linha diz para editar (com o link já na aba Portal).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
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
const rolagens: string[] = [];

async function montar(extra: Record<string, unknown>) {
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  const { ClienteForm } = await import("@/components/forms/cliente-form");
  caixa = document.createElement("div"); document.body.appendChild(caixa);
  root = createRoot(caixa);
  await act(async () => {
    root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes: permissoesTotais(), children: createElement(ClienteForm, { initialData: CLIENTE, ...extra }) }));
  });
  await flush();
}

beforeEach(() => {
  rolagens.length = 0;
  (HTMLElement.prototype as any).scrollIntoView = function () { rolagens.push(this.id); };
  globalThis.fetch = vi.fn(async () => new Response("[]", { status: 200, headers: { "Content-Type": "application/json" } })) as any;
});
afterEach(async () => { await act(async () => root?.unmount()); caixa?.remove(); });

const CLIENTE: any = {
  id: "cl1", nome: "Clínica Vitta Ltda", nomeFantasia: "Clínica Vitta",
  tipoPessoa: "JURIDICA", cpfCnpj: "11.111.111/0001-11", ativo: true, statusFinanceiro: "ADIMPLENTE",
  logo: null, unidades: [], anexos: [], contatosCliente: [], interacoes: [], _count: { contratos: 0 },
};
const painel = (id: string) => caixa.querySelector(`#${id}, [data-painel="${id}"]`) ?? caixa;
const atalho = (aba: string) => (painel(aba) as HTMLElement).querySelector("[data-atalho-contatos]") as HTMLElement | null;

describe("Ficha em consulta, aba Portal: o caminho para dar acesso", () => {
  it("consulta: a linha com o link para editar já na aba Portal; na edição, não aparece", async () => {
    await montar({ consulta: true, abaInicial: "portal" });
    const dica = painel("portal").querySelector("[data-portal-consulta]") as HTMLElement;
    expect(dica.textContent).toBe("Para dar acesso, reenviar o convite ou revogar, edite o cliente.");
    expect(dica.querySelector("a")!.getAttribute("href")).toBe("/clientes/cl1/editar?aba=portal");
    await act(async () => root.unmount()); caixa.remove();
    await montar({ abaInicial: "portal" });
    expect(caixa.querySelector("[data-portal-consulta]")).toBeNull();
  });
});

describe("QA-26: Cadastrar contatos sem beco na ficha em consulta", () => {
  for (const aba of ["portal", "comunicacao"]) {
    it(`consulta, aba ${aba}: link para a edição em Contatos, fora do bloqueio da consulta`, async () => {
      await montar({ consulta: true, abaInicial: aba });
      const a = atalho(aba)!;
      expect(a).toBeTruthy();
      expect(a.tagName).toBe("A");
      expect(a.getAttribute("data-atalho-contatos")).toBe("editar");
      expect(a.getAttribute("href")).toBe("/clientes/cl1/editar#contatos");
      expect(a.textContent?.trim()).toBe("Cadastrar contatos");
      // Portal: a trava da consulta fica só em volta dos acessos. Comunicação: dentro da trava, e um link não é desativado por ela
      if (aba === "portal") expect(a.closest("fieldset[disabled]")).toBeNull();
      else expect(a.closest("fieldset[disabled]")).not.toBeNull();
      expect((a as any).disabled).toBeUndefined();
    });

    it(`edição, aba ${aba}: botão que abre Contatos e rola até lá`, async () => {
      await montar({ abaInicial: aba });
      const b = atalho(aba)!;
      expect(b.tagName).toBe("BUTTON");
      expect((b as HTMLButtonElement).disabled).toBe(false);
      vi.stubGlobal("requestAnimationFrame", (f: () => void) => { f(); return 0; });
      await act(async () => { b.click(); });
      await flush();
      vi.unstubAllGlobals();
      expect(caixa.querySelector("[data-aba='contatos'][aria-expanded='true']")).toBeTruthy();
      expect(rolagens).toContain("contatos");
      expect(caixa.querySelector("#contatos h3")?.textContent).toBe("Contatos");
    });
  }
});
