// @vitest-environment happy-dom
/**
 * Junção de 16/12: Atendimento (/atendimento, o WhatsApp com os clientes) e Conversas (/conversas, o chat interno com o
 * campo) viram duas abas da mesma tela. Não são a mesma coisa, então as duas rotas e as permissões ficam como eram:
 *  - a barra de abas (AbasDaTela): a ativa com aria-current; com uma aba só, não aparece;
 *  - o menu: um item só ("Atendimento"), que acende nas duas rotas e aparece para quem vê qualquer uma delas; com o
 *    módulo Atendimento desligado (o padrão) o item continua e abre as Conversas;
 *  - as páginas: cada aba só para quem pode abrir a página dela (o módulo desligado tira a aba do WhatsApp);
 *  - a altura: com a barra, o cartão do chat encolhe o tanto dela (sem rolagem dupla).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ModulosProvider } from "@/components/providers/modulos-provider";
import { Sidebar } from "@/components/layout/sidebar";
import { AbasDaTela } from "@/components/layout/abas-da-tela";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
Object.defineProperty(window, "innerWidth", { configurable: true, value: 1440 });

const estado = { caminho: "/dashboard", ligado: true, role: "ADMIN" as string, permissoes: permissoesTotais() as Permissoes };

vi.mock("next-auth/react", () => ({ signOut: () => {}, useSession: () => ({ data: null, update: vi.fn() }) }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }),
  usePathname: () => estado.caminho,
  useSearchParams: () => new URLSearchParams(),
  redirect: (u: string) => { throw new Error(`redirect:${u}`); },
}));
vi.mock("@/components/ui/avisos", () => ({ confirmar: async () => true, toast: () => {} }));
vi.mock("@/lib/auth", () => ({
  auth: async () => ({ user: { id: "u1", empresaId: "emp1", role: estado.role, permissoes: estado.permissoes } }),
}));
vi.mock("@/lib/modulos/servidor", () => ({ temModulo: vi.fn(async (_e: string, m: string) => (m === "whatsapp" ? estado.ligado : true)) }));
vi.mock("@/components/atendimento/atendimento-tela", () => ({ AtendimentoTela: () => createElement("div", { "data-tela-atendimento": "" }) }));
vi.mock("@/components/chat/conversas-escritorio", () => ({
  ConversasEscritorio: ({ abas }: { abas?: React.ReactNode }) => createElement("div", { "data-tela-conversas": "" }, abas),
}));

let caixa: HTMLDivElement;
let raiz: Root;
beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 200, headers: { "Content-Type": "application/json" } })));
  localStorage.clear();
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  raiz = createRoot(caixa);
  Object.assign(estado, { caminho: "/dashboard", ligado: true, role: "ADMIN", permissoes: permissoesTotais() });
});
afterEach(() => {
  act(() => raiz.unmount());
  caixa.remove();
  vi.unstubAllGlobals();
});

const sessao = (permissoes: Permissoes, role = "OPERADOR") =>
  ({ user: { id: "u1", name: "Gabi", email: "g@x.com", empresaId: "e1", role, permissoes, perfilNome: "Gestor", empresaNome: "Clima Total" } }) as any;

function montarMenu(opc: { permissoes?: Permissoes; role?: string; desligados?: string[]; caminho?: string } = {}) {
  estado.caminho = opc.caminho ?? "/dashboard";
  act(() => {
    raiz.render(createElement(ModulosProvider as any, { desligados: opc.desligados ?? [] },
      createElement(Sidebar as any, { session: sessao(opc.permissoes ?? permissoesTotais(), opc.role ?? "ADMIN"), variant: "desktop" })));
  });
}
const links = (rotulo: string) => [...caixa.querySelectorAll("nav a")].filter((a) => a.textContent?.trim() === rotulo) as HTMLAnchorElement[];

describe("AbasDaTela", () => {
  it("duas abas: a da rota atual com aria-current, a outra sem", () => {
    estado.caminho = "/conversas";
    act(() => { raiz.render(createElement(AbasDaTela, { abas: [{ href: "/atendimento", label: "Clientes (WhatsApp)" }, { href: "/conversas", label: "Equipe" }] })); });
    const abas = [...caixa.querySelectorAll("[data-abas-da-tela] a")] as HTMLAnchorElement[];
    expect(abas.map((a) => [a.textContent, a.getAttribute("href"), a.getAttribute("aria-current")])).toEqual([
      ["Clientes (WhatsApp)", "/atendimento", null],
      ["Equipe", "/conversas", "page"],
    ]);
  });

  it("uma aba só: a barra não aparece", () => {
    act(() => { raiz.render(createElement(AbasDaTela, { abas: [{ href: "/conversas", label: "Equipe" }] })); });
    expect(caixa.querySelector("[data-abas-da-tela]")).toBeNull();
  });
});

describe("Menu: Atendimento e Conversas num item só", () => {
  it("um item Atendimento, sem o Conversas separado", () => {
    montarMenu();
    expect(links("Atendimento")).toHaveLength(1);
    expect(links("Atendimento")[0].getAttribute("href")).toBe("/atendimento");
    expect(links("Conversas")).toHaveLength(0);
    expect(caixa.querySelector('nav a[href="/conversas"]')).toBeNull();
  });

  it("módulo Atendimento desligado (o padrão): o item continua e abre as Conversas", () => {
    montarMenu({ desligados: ["whatsapp"] });
    expect(links("Atendimento")).toHaveLength(1);
    expect(links("Atendimento")[0].getAttribute("href")).toBe("/conversas");
  });

  it("quem só vê as OS (sem o Atendimento): o item aponta para as Conversas", () => {
    montarMenu({ permissoes: montarPermissoes({ ordens: ["visualizar"] }), role: "OPERADOR" });
    expect(links("Atendimento").map((a) => a.getAttribute("href"))).toEqual(["/conversas"]);
  });

  it("quem só atende o WhatsApp (sem OS nem Conversas): o item abre o Atendimento", () => {
    montarMenu({ permissoes: montarPermissoes({ atendimento: ["atender"] }), role: "OPERADOR" });
    expect(links("Atendimento").map((a) => a.getAttribute("href"))).toEqual(["/atendimento"]);
  });

  it("sem nenhuma das duas, o item some", () => {
    montarMenu({ permissoes: montarPermissoes({ clientes: ["visualizar"] }), role: "OPERADOR" });
    expect(links("Atendimento")).toHaveLength(0);
  });

  it("o item acende nas duas rotas (e numa conversa aberta)", () => {
    for (const caminho of ["/atendimento", "/conversas"]) {
      montarMenu({ caminho });
      expect(links("Atendimento")[0].getAttribute("aria-current"), caminho).toBe("page");
    }
    montarMenu({ caminho: "/conversas", desligados: ["whatsapp"] });
    expect(links("Atendimento")[0].getAttribute("aria-current")).toBe("page");
    montarMenu({ caminho: "/dashboard" });
    expect(links("Atendimento")[0].getAttribute("aria-current")).toBeNull();
  });
});

async function paginaAtendimento() {
  const { default: Pagina } = await import("@/app/(dashboard)/atendimento/page");
  return renderToStaticMarkup(await Pagina({ searchParams: Promise.resolve({}) }));
}
async function paginaConversas() {
  const { default: Pagina } = await import("@/app/(dashboard)/conversas/page");
  return renderToStaticMarkup(await Pagina({ searchParams: Promise.resolve({}) }));
}
const abasNoHtml = (html: string) => [...html.matchAll(/<a[^>]*href="([^"]+)"[^>]*>([^<]+)<\/a>/g)].map((m) => [m[1], m[2]]);

describe("As páginas: a barra no topo, cada aba para quem pode abrir", () => {
  it("Atendimento, com tudo: as duas abas, a do WhatsApp ativa, e a altura da barra descontada", async () => {
    estado.caminho = "/atendimento";
    const html = await paginaAtendimento();
    expect(html).toContain("data-abas-da-tela");
    expect(abasNoHtml(html)).toEqual([["/atendimento", "Clientes (WhatsApp)"], ["/conversas", "Equipe"]]);
    expect(html).toMatch(/aria-current="page"[^>]*href="\/atendimento"/);
    expect(html).toContain("--altura-abas:3.25rem");
  });

  it("Conversas, com o módulo ligado e quem atende: as duas abas", async () => {
    estado.caminho = "/conversas";
    const html = await paginaConversas();
    expect(abasNoHtml(html)).toEqual([["/atendimento", "Clientes (WhatsApp)"], ["/conversas", "Equipe"]]);
    expect(html).toMatch(/aria-current="page"[^>]*href="\/conversas"/);
    expect(html).toContain("--altura-abas:3.25rem");
  });

  it("Conversas, com o módulo Atendimento desligado: sem a aba do WhatsApp, logo sem barra nem desconto de altura", async () => {
    estado.ligado = false;
    const html = await paginaConversas();
    expect(html).toContain("data-tela-conversas");
    expect(html).not.toContain("data-abas-da-tela");
    expect(html).not.toContain("--altura-abas");
  });

  it("Conversas, de quem não atende nem vê todas: sem a aba do WhatsApp", async () => {
    estado.role = "OPERADOR";
    estado.permissoes = montarPermissoes({ ordens: ["visualizar"] });
    const html = await paginaConversas();
    expect(html).not.toContain("data-abas-da-tela");
  });

  it("Atendimento, de quem não abre as Conversas: sem a aba da equipe", async () => {
    estado.role = "OPERADOR";
    estado.permissoes = montarPermissoes({ atendimento: ["atender"] });
    const html = await paginaAtendimento();
    expect(html).toContain("data-tela-atendimento");
    expect(html).not.toContain("data-abas-da-tela");
  });

  it("o cartão das duas telas desconta a altura da barra (1366x768 sem rolagem dupla)", () => {
    for (const arq of ["components/atendimento/atendimento-tela.tsx", "components/chat/conversas-escritorio.tsx"]) {
      expect(readFileSync(join(process.cwd(), arq), "utf8"), arq).toContain("h-[calc(100dvh-11rem-var(--altura-abas,0px))]");
    }
  });
});
