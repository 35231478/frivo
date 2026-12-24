// @vitest-environment happy-dom
/** Diferença 309: Usuários em cartões agrupados por perfil, com tipo de usuário, login e Pendente. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesTotais } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(), usePathname: () => "/configuracoes/usuarios",
  useRouter: () => ({ replace: () => {}, push: () => {}, refresh: () => {} }),
}));

let root: Root; let caixa: HTMLDivElement;
const esperar = async (n = 10) => { for (let i = 0; i < n; i++) await act(async () => { await new Promise((r) => setTimeout(r, 5)); }); };
const $ = (sel: string) => caixa.querySelector<HTMLElement>(sel);
const $$ = (sel: string) => [...caixa.querySelectorAll<HTMLElement>(sel)];

const pf = (id: string, nome: string, tipo: string, ativo = true) => ({ id, nome, tipo, cor: "#0EA5E9", ativo });
const u = (id: string, nome: string, role: string, perfilAcesso: unknown, resto: object = {}) => ({ id, nome, email: `${id}@x.com`, role, ativo: true, perfilAcesso, ultimoAcesso: "2026-12-20T12:00:00.000Z", ...resto });
const itens = [
  u("a1", "Ana Dona", "ADMIN", null),
  u("a2", "Bia Sócia", "ADMIN", pf("p1", "Atendimento", "ADMINISTRATIVO"), { ultimoAcesso: null }),
  u("b1", "Caio Atende", "OPERADOR", pf("p1", "Atendimento", "ADMINISTRATIVO")),
  u("b2", "Davi Atende", "OPERADOR", pf("p1", "Atendimento", "ADMINISTRATIVO"), { ultimoAcesso: null, acesso: { situacao: "CONVITE_EXPIRADO", convite: null } }),
  u("c1", "Eva Contadora", "OPERADOR", pf("p2", "Contabilidade", "CONTADOR", false)),
  u("e1", "Gil Solto", "OPERADOR", null, { ultimoAcesso: null }),
  u("d1", "Fábio Campo", "OPERADOR", pf("p3", "Rua", "TECNICO")),
];
const urls: string[] = [];

async function abrir() {
  urls.length = 0;
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    urls.push(String(url));
    return { ok: true, status: 200, json: async () => ({ itens, total: itens.length, pagina: 1, porPagina: 50, contagens: { ativos: 7, inativos: 0, todos: 7 } }) };
  }));
  const [{ UsuariosTela }, { PermissoesProvider }] = await Promise.all([import("@/components/cadastros/telas/usuarios"), import("@/components/providers/permissoes-provider")]);
  caixa = document.createElement("div"); document.body.replaceChildren(caixa); root = createRoot(caixa);
  await act(async () => { root.render(createElement(PermissoesProvider, { role: "ADMIN", permissoes: permissoesTotais(), children: createElement(UsuariosTela, { usuarioAtualId: "a1" }) } as any)); });
  await esperar();
}
const cartao = (id: string) => $(`[data-cartao="${id}"]`)!;
afterEach(async () => { await act(async () => root?.unmount()); vi.unstubAllGlobals(); });

describe("309: Usuários em cartões agrupados por perfil", () => {
  it("um grupo por perfil, o administrador à parte mesmo com perfil gravado; tipo, login e Pendente em cada cartão", async () => {
    await abrir();
    expect($$("[data-grupo-cartoes]").map((g) => [g.querySelector("h3")!.textContent!.trim(), [...g.querySelectorAll("[data-cartao]")].map((c) => c.getAttribute("data-cartao"))])).toEqual([
      ["Administrador 2", ["a1", "a2"]], ["Atendimento 2", ["b1", "b2"]], ["Contabilidade 1", ["c1"]], ["Rua 1", ["d1"]], ["Sem perfil de acesso 1", ["e1"]],
    ]);
    expect(itens.map((i) => cartao(i.id).querySelector("[data-tipo-usuario]")!.textContent)).toEqual([
      "Administrador, acesso total", "Administrador, acesso total", "Escritório", "Escritório", "Contador, somente leitura", "Sem acesso até ter um perfil", "Colaborador de campo",
    ]);
    expect(itens.map((i) => cartao(i.id).querySelector("[data-login-usuario]")!.textContent)).toEqual(itens.map((i) => i.email));
    expect($$("[data-usuario-pendente]").map((e) => e.closest("[data-cartao]")!.getAttribute("data-cartao"))).toEqual(["a2", "b2", "e1"]);
    expect(cartao("b2").querySelector("[data-situacao-acesso]")!.getAttribute("data-situacao-acesso")).toBe("CONVITE_EXPIRADO");
    expect(cartao("c1").textContent).toContain("perfil inativo · sem acesso");
    expect(cartao("a1").textContent).toContain("acesso atual");
    // Sem a tabela, e o servidor ordena pelo perfil (o grupo não se parte entre as páginas)
    expect($("table")).toBeNull();
    expect(urls.find((x) => x.includes("/api/cadastros/usuarios?"))).toMatch(/[?&]ordem=perfil(&|$)/);
    // As ações continuam; a chave do acesso não aparece no próprio cartão
    expect([cartao("b1").querySelectorAll("[data-abrir-acesso]").length, cartao("a1").querySelectorAll("[data-abrir-acesso]").length]).toEqual([1, 0]);
  });

  it("o nome abre a ficha", async () => {
    await abrir();
    await act(async () => { cartao("b1").querySelector<HTMLElement>("[data-editar-usuario]")!.click(); });
    await esperar();
    expect([...document.querySelectorAll("input")].map((i) => i.value)).toEqual(expect.arrayContaining(["Caio Atende", "b1@x.com"]));
  });
});
