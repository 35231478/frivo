// @vitest-environment happy-dom
/**
 * Termos de referência saiu do menu de Configurações (Edione, 07/12). Continua funcionando só dentro das
 * propostas antigas que já têm termo; nenhum dado é apagado.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { ModulosProvider } from "@/components/providers/modulos-provider";
import { PermissoesProvider } from "@/components/providers/permissoes-provider";
import { permissoesTotais } from "@/lib/permissoes";
import { ITENS_CONFIGURACOES } from "@/lib/navegacao/configuracoes";
import { temTelaConfig } from "@/components/config/telas";
import { PROPOSTA_VAZIA } from "@/components/orcamento/proposta-campos";
import { ENTIDADES_CADASTRO } from "@/lib/cadastros/registro";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  usePathname: () => "/orcamentos/o1", useSearchParams: () => new URLSearchParams(),
}));

let raiz: Root | undefined;
afterEach(() => { act(() => raiz?.unmount()); document.body.innerHTML = ""; });

async function proposta(termoReferencia: string) {
  const { PropostaCampos } = await import("@/components/orcamento/proposta-campos");
  const caixa = document.createElement("div");
  document.body.appendChild(caixa);
  raiz = createRoot(caixa);
  await act(async () => {
    raiz!.render(createElement(PermissoesProvider, { role: "ADMIN", permissoes: permissoesTotais(),
      children: createElement(ModulosProvider as any, { desligados: [] },
        createElement(PropostaCampos, {
          proposta: { ...PROPOSTA_VAZIA, termoReferencia }, onChange: () => {}, tecnicos: [],
          termoTemplates: [{ id: "t1", nome: "Termo PMOC", conteudo: "texto" }], equipamentos: [],
        })) }));
  });
  return caixa;
}

describe("Termos de referência fora de Configurações", () => {
  it("sai do menu e da gaveta de Configurações", () => {
    expect(ITENS_CONFIGURACOES.some((i) => i.id === "termos" || /termo/i.test(i.label))).toBe(false);
    expect(temTelaConfig("termos")).toBe(false);
  });

  it("proposta antiga com termo: o bloco aparece com o texto e o carregar de template", async () => {
    const c = await proposta("A CONTRATADA atende {{cliente_nome}}.");
    const bloco = c.querySelector("[data-termo-referencia]");
    expect(bloco).toBeTruthy();
    expect(bloco!.textContent).toContain("Termo de referência");
    expect((bloco!.querySelector("textarea") as HTMLTextAreaElement).value).toBe("A CONTRATADA atende {{cliente_nome}}.");
  });

  it("proposta sem termo: o bloco não aparece e o resto da proposta fica", async () => {
    const c = await proposta("   ");
    expect(c.querySelector("[data-termo-referencia]")).toBeNull();
    expect(c.textContent).not.toContain("Termo de referência");
    expect(c.textContent).toContain("Visitas por período");
  });

  it("o cadastro e a API dos termos continuam (os dados não são apagados)", () => {
    expect(ENTIDADES_CADASTRO).toContain("termos-referencia");
  });
});
