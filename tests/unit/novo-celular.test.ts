// @vitest-environment happy-dom
/** Novo no menu Mais do celular: criar de qualquer tela, só o que a pessoa pode criar */
import { readFileSync } from "node:fs";
import { act, createElement as h } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import { NovoCelular } from "@/components/layout/novo-celular";
import { PermissoesProvider } from "@/components/providers/permissoes-provider";
import { montarPermissoes, permissoesTotais } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => "/", useSearchParams: () => new URLSearchParams("") }));

async function itens(permissoes: unknown, role: string) {
  const caixa = document.createElement("div");
  const raiz = createRoot(caixa);
  await act(async () => { raiz.render(h(PermissoesProvider, { permissoes, role, children: h(NovoCelular) } as any)); });
  const botao = caixa.querySelector<HTMLButtonElement>("[data-novo-celular] button");
  await act(async () => { botao?.click(); });
  const lista = [...caixa.querySelectorAll("[data-novo]")].map((a) => a.getAttribute("href"));
  act(() => raiz.unmount());
  return { botao: !!botao, lista };
}

describe("Novo no menu Mais do celular", () => {
  it("mostra só o que a pessoa pode criar, e some para quem não cria nada", async () => {
    expect((await itens(permissoesTotais(), "ADMIN")).lista).toEqual([
      "/ordens/nova", "/orcamentos/novo", "/orcamentos/novo?venda=avulsa", "/clientes/novo", "/equipamentos/novo", "/contratos/novo", "/colaboradores/novo",
      "/clientes/novo?perfil=fornecedor", "/configuracoes?aba=operacao&secao=produtos&novo=1", "/configuracoes?aba=operacao&secao=servicos&novo=1", "/compras/pedidos/novo?movimento=COMPRA",
      "/financeiro/contas-receber/nova", "/financeiro/contas-pagar/nova",
    ]);
    expect((await itens(montarPermissoes({ clientes: ["criar"] }), "OPERADOR")).lista).toEqual(["/clientes/novo"]);
    expect((await itens(montarPermissoes({ ordens: ["visualizar"] }), "OPERADOR")).botao).toBe(false);
  });

  it("fica só na gaveta do celular", () => {
    expect(readFileSync("components/layout/sidebar.tsx", "utf8")).toContain('{variant === "mobile" && <NovoCelular />}');
  });
});
