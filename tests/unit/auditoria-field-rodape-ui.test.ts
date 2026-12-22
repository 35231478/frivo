// @vitest-environment happy-dom
/**
 * Auditoria de padrão Field: o rodapé das listas do operacional.
 * "Itens por página [25]", "1 - 25 de N" e primeira, anterior, próxima e última (sem números de página).
 * Sem o estilo, o rodapé de sempre continua (o financeiro segue o Conta Azul).
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { Paginacao } from "@/components/listagem/listagem-ui";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let raiz: Root | null = null;
const montar = async (props: Parameters<typeof Paginacao>[0]) => {
  const el = document.createElement("div");
  document.body.appendChild(el);
  raiz = createRoot(el);
  await act(async () => { raiz!.render(createElement(Paginacao, props)); });
  return el;
};
afterEach(() => { act(() => raiz?.unmount()); raiz = null; document.body.innerHTML = ""; });
const texto = (el: Element | null) => el?.textContent?.replace(/\s+/g, " ").trim();

describe("rodapé no padrão do Field", () => {
  it("mostra itens por página, a faixa e os quatro botões", async () => {
    const onNavegar = vi.fn();
    const el = await montar({ total: 312, pagina: 2, porPagina: 25, onNavegar, estilo: "field", rotulo: "ordens de serviço" });
    expect(el.querySelector("[data-paginacao-field]")).not.toBeNull();
    expect(texto(el.querySelector("label"))).toContain("Itens por página");
    expect(texto(el.querySelector("[data-faixa]"))).toBe("26 - 50 de 312");
    expect([...el.querySelectorAll("[data-pagina-ir]")].map((b) => b.getAttribute("aria-label"))).toEqual([
      "Primeira página", "Página anterior", "Próxima página", "Última página",
    ]);
    expect(el.querySelector("[data-pagina]")).toBeNull();
    const opcoes = [...el.querySelectorAll("option")].map((o) => o.textContent);
    expect(opcoes).toEqual(["25", "50", "100"]);
  });

  it("cada botão vai para a página certa e trava nas pontas", async () => {
    const onNavegar = vi.fn();
    const el = await montar({ total: 312, pagina: 1, porPagina: 25, onNavegar, estilo: "field" });
    const botao = (d: string) => el.querySelector<HTMLButtonElement>(`[data-pagina-ir="${d}"]`)!;
    expect(botao("primeira").disabled).toBe(true);
    expect(botao("anterior").disabled).toBe(true);
    await act(async () => { botao("ultima").click(); });
    expect(onNavegar).toHaveBeenLastCalledWith({ pagina: "13" }, true);
    await act(async () => { botao("proxima").click(); });
    expect(onNavegar).toHaveBeenLastCalledWith({ pagina: "2" }, true);
  });

  it("sem o estilo, o rodapé de sempre", async () => {
    const el = await montar({ total: 60, pagina: 1, porPagina: 50, onNavegar: vi.fn(), rotulo: "lançamentos" });
    expect(texto(el.querySelector("[data-faixa]"))).toBe("Mostrando 1–50 de 60 lançamentos");
    expect(el.querySelector("[data-paginacao-field]")).toBeNull();
  });

  it("as listas do operacional usam o rodapé do Field", async () => {
    const { readFileSync } = await import("node:fs");
    const arquivos = [
      "components/ordens/ordens-lista-client.tsx",
      "components/atividades/atividades-lista-client.tsx",
      "app/(dashboard)/equipamentos/equipamentos-lista-client.tsx",
      "app/(dashboard)/veiculos/veiculos-lista-client.tsx",
      "app/(dashboard)/colaboradores/colaboradores-lista-client.tsx",
      "app/(dashboard)/orcamentos/page.tsx",
      "app/(dashboard)/projetos/page.tsx",
    ];
    for (const a of arquivos) expect(readFileSync(a, "utf8"), a).toContain('estilo="field"');
  });

  it("a linha da lista de OS só tem o Editar (o Cancelar fica dentro da OS)", async () => {
    const { readFileSync } = await import("node:fs");
    const lista = readFileSync("components/ordens/ordens-lista-client.tsx", "utf8");
    expect(lista).not.toContain("OsInativarBotao");
    expect(readFileSync("components/os/ficha/cabecalho-ficha.tsx", "utf8")).toContain("OsInativarBotao");
  });

  it("o operacional abre com 25 (como no Field); o resto segue com 50", async () => {
    const { lerPaginacao, TAMANHO_OPERACIONAL } = await import("@/lib/listagem");
    expect(lerPaginacao({}, TAMANHO_OPERACIONAL).porPagina).toBe(25);
    expect(lerPaginacao({ por: "50" }, TAMANHO_OPERACIONAL).porPagina).toBe(50);
    expect(lerPaginacao({}).porPagina).toBe(50);
    const { readFileSync } = await import("node:fs");
    for (const a of ["lib/os/lista-server.ts", "lib/atividades/lista-server.ts", "lib/equipamento-listagem.ts", "lib/veiculo-listagem.ts",
      "lib/colaborador-listagem.ts", "app/(dashboard)/orcamentos/page.tsx", "app/(dashboard)/projetos/page.tsx"]) {
      expect(readFileSync(a, "utf8"), a).toMatch(/lerPaginacao\(sp, TAMANHO_OPERACIONAL\)/);
    }
    expect(readFileSync("app/(dashboard)/financeiro/contas-receber/page.tsx", "utf8")).not.toContain("TAMANHO_OPERACIONAL");
  });

  it("no operacional, escolher 25 limpa a URL e 50 grava ?por=50", async () => {
    const onNavegar = vi.fn();
    const el = await montar({ total: 312, pagina: 1, porPagina: 25, onNavegar, estilo: "field", padrao: 25 });
    const sel = el.querySelector<HTMLSelectElement>("[data-por-pagina]")!;
    await act(async () => { sel.value = "50"; sel.dispatchEvent(new Event("change", { bubbles: true })); });
    expect(onNavegar).toHaveBeenLastCalledWith({ por: "50" });
    await act(async () => { sel.value = "25"; sel.dispatchEvent(new Event("change", { bubbles: true })); });
    expect(onNavegar).toHaveBeenLastCalledWith({ por: null });
  });
});
