// @vitest-environment happy-dom
/**
 * Contagens no cabeçalho padrão das listas: a página usa o CabecalhoLista (título, ⓘ e total) com a Nova contagem no
 * lugar do Novo, só para quem aprova; a Nova contagem é o BotaoNovo da casa e continua abrindo o mesmo formulário.
 */
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {}, back: () => {} }),
  usePathname: () => "/estoque/contagens", useSearchParams: () => new URLSearchParams(""),
}));

const ler = (arq: string) => readFileSync(arq, "utf8");
let root: Root | undefined;
afterEach(() => { act(() => root?.unmount()); root = undefined; document.body.innerHTML = ""; });

describe("Contagens: o alto da lista", () => {
  it("a página usa o cabeçalho padrão, com a Nova contagem só para quem aprova; Voltar continua", () => {
    const src = ler("app/(dashboard)/estoque/contagens/page.tsx");
    expect(src).toContain('import { CabecalhoLista } from "@/components/listagem/cabecalho-lista";');
    expect(src).toMatch(/<CabecalhoLista\s+titulo="Contagens" total=\{contagens\.length\}/);
    expect(src).toContain("novo={gestor ? <NovaContagem ");
    expect(src).toContain('{voltar && <Link href={voltar}');
    expect(src).not.toContain('<h1 className="page-title">');
  });

  it("Nova contagem é o primário da casa e abre o formulário", async () => {
    const { NovaContagem } = await import("@/components/estoque/contagem/nova-contagem");
    const caixa = document.body.appendChild(document.createElement("div"));
    root = createRoot(caixa);
    await act(async () => { root!.render(createElement(NovaContagem, { pessoas: [{ id: "p1", nome: "Ana" }], veiculos: [], categorias: [] })); });
    const botao = document.querySelector("[data-nova-contagem]") as HTMLElement;
    expect(botao.className).toContain("btn-primary");
    expect(botao.getAttribute("title")).toBe("Nova contagem");
    expect(document.querySelector("[data-modal]")).toBeNull();
    await act(async () => { botao.click(); });
    expect(document.querySelector("[data-modal]")?.textContent).toContain("Abrir contagem");
  });
});
