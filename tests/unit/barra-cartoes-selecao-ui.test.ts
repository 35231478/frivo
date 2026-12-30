// @vitest-environment happy-dom
/** Lista em cartões do celular: a setinha da seleção abre as opções sem marcar a página, e Limpar seleção limpa. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }), usePathname: () => "/ordens", useSearchParams: () => new URLSearchParams() }));

let root: Root, caixa: HTMLDivElement;
afterEach(() => { act(() => root.unmount()); caixa.remove(); document.body.innerHTML = ""; });
const $ = (s: string) => document.body.querySelector<HTMLElement>(s);
const tocar = (s: string) => act(async () => { expect($(s), s).toBeTruthy(); $(s)!.click(); });
const marcadas = () => [...document.body.querySelectorAll<HTMLInputElement>("[data-selecao-linha]")].filter((i) => i.checked).length;

async function montar(massa: boolean) {
  const [{ BarraCartoes }, linhas, emMassa] = await Promise.all([import("@/components/listagem/barra-cartoes"), import("@/components/listagem/selecao-linhas"), import("@/components/acoes-massa/selecao")]);
  const [Provider, Caixa, Linha]: any[] = massa
    ? [emMassa.SelecaoMassaProvider, emMassa.CheckboxPaginaComMenu, emMassa.CheckboxLinha]
    : [linhas.SelecaoLinhasProvider, linhas.CheckboxSelecaoPaginaComMenu, linhas.CheckboxSelecao];
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => root.render(createElement(Provider, { entidade: "ordens", idsPagina: ["a", "b", "c"], total: 9, filtro: {}, chave: "1" },
    createElement(BarraCartoes, { colunas: [{ id: "sel", titulo: "Selecionar a página", cabecalho: createElement(Caixa) }] }),
    ...["a", "b", "c"].map((id) => createElement(Linha, { key: id, id, rotulo: id })))));
}

describe.each([["Ordens de serviço", true], ["Atividades", false]])("Selecionar a página no celular: %s", (_, massa) => {
  it("a setinha só abre as opções; Limpar seleção limpa; o texto continua marcando", async () => {
    await montar(massa);
    await tocar("[data-abrir-menu-selecao]");
    expect($("[data-opcoes-selecao]")).toBeTruthy();
    expect(marcadas()).toBe(0);
    await tocar("[data-opcao-selecao='pagina']");
    expect(marcadas()).toBe(3);
    await tocar("[data-abrir-menu-selecao]"); await tocar("[data-opcao-selecao='limpar']");
    expect(marcadas()).toBe(0);
    await tocar("[data-selecionar-pagina] > span:last-child");
    expect(marcadas()).toBe(3);
  });
});

it("a área de toque da setinha não cobre a caixa Selecionar todos: cresce só para a direita", async () => {
  await montar(false);
  expect($("[data-abrir-menu-selecao]")!.classList.contains("alvo-direita")).toBe(true);
  const css = (await import("node:fs")).readFileSync("app/globals.css", "utf8");
  // Depois da regra geral dos 44 px, que centraliza a área no botão
  const regra = css.indexOf(".alvo-direita::before { left: 0 !important; transform: translate(0, -50%) !important; }");
  expect(regra).toBeGreaterThan(css.lastIndexOf("translate(-50%, -50%);\n  }\n  /* As engrenagens"));
  expect(regra).toBeGreaterThan(0);
});
