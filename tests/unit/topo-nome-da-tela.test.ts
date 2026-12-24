// @vitest-environment happy-dom
/**
 * O nome da tela sempre inteiro no topo (24/12): em 1280 o caminho dos relatórios cortava todas as partes, com a pesquisa em
 * largura fixa. A pesquisa encolhe; se faltar, somem a empresa e depois o meio, nunca o fim. O teste não calcula largura:
 * aqui fica a regra (a ordem em que cada parte sai da linha), e a medida foi conferida no navegador.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";

const rota = vi.hoisted(() => ({ atual: "/relatorios/financeiro/pagamentos" }));
vi.mock("next/navigation", () => ({ usePathname: () => rota.atual, useRouter: () => ({ push: () => {}, refresh: () => {} }), useSearchParams: () => new URLSearchParams() }));

async function trilha() {
  const { Header } = await import("@/components/layout/header");
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  const session = { user: { id: "u1", name: "Ana Teste", email: "ana@exemplo.com", empresaId: "e1", empresaNome: "Clima Fictício", role: "ADMIN", permissoes: {}, perfilNome: "Perfil" } } as any;
  const html = renderToStaticMarkup(createElement(PermissoesProvider as any, { role: "ADMIN", permissoes: {} }, createElement(Header, { session })));
  const d = document.createElement("div"); d.innerHTML = html;
  return d.querySelector<HTMLElement>("[data-trilha]")!;
}

describe("o caminho no topo", () => {
  beforeEach(() => { rota.atual = "/financeiro/relatorios/pagamentos"; });
  it("a leitura segue do começo ao fim, e a linha reserva o lugar do fim para o começo", async () => {
    const nav = await trilha(); const partes = [...nav.children] as HTMLElement[];
    expect(partes.length).toBeGreaterThan(2);
    expect(partes[0].querySelector("[data-trilha-empresa]")?.textContent).toBe("Clima Fictício");
    expect(partes.at(-1)!.querySelector("[data-trilha-tela]")).not.toBeNull();
    // `order` 0 = o nome da tela, o primeiro a garantir lugar; a empresa, o último
    expect(partes.map((p) => Number(p.style.order))).toEqual(partes.map((_, i) => partes.length - 1 - i));
    expect(nav.className).toContain("flex-row-reverse"); expect(nav.className).toContain("flex-wrap"); expect(nav.className).toContain("overflow-hidden");
  });
  it("a seta acompanha a parte de antes: sem a empresa, o caminho não começa por uma seta", async () => {
    const partes = [...(await trilha()).children];
    expect(partes.at(-1)!.querySelector("svg")).toBeNull();
    for (const p of partes.slice(0, -1)) expect(p.lastElementChild!.tagName.toLowerCase()).toBe("svg");
  });
  it("a pesquisa encolhe antes do caminho e volta à largura cheia com o cursor nela", () => {
    const b = readFileSync("components/layout/busca-global.tsx", "utf8"), h = readFileSync("components/layout/header.tsx", "utf8");
    expect(b).not.toContain("md:w-64"); expect(b).toContain("md:basis-64"); expect(b).toContain("md:min-w-[4.5rem] min-[1100px]:min-w-[9rem]"); expect(b).toContain("md:focus-within:min-w-[16rem]");
    expect(h).toContain("sm:shrink-[999]");
  });
});
