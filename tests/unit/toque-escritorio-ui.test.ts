// @vitest-environment happy-dom
/**
 * O dia do dono pelo celular, parte 1: o toque de 44 px das peças comuns vale só no escritório, abaixo de lg e no tablet deitado, o sino
 * abre nas Pendências quando não há notificação nova, o botão Solicitações fica abaixo do painel do sino e a Conta por
 * foto está no ⊕ do topo.
 */
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesTotais } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const push = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, refresh: () => {}, replace: vi.fn(), back: () => {} }),
  usePathname: () => "/x", useSearchParams: () => new URLSearchParams(""),
}));
const lerEGuardar = vi.fn(async () => "/financeiro/contas-pagar/nova?documento=abc");
vi.mock("@/components/financeiro/lancamento/ler-e-guardar", () => ({ lerEGuardar }));

let root: Root;
let celular = true;
const pagina = { itens: [], total: 0, naoLidas: 0, favoritas: 0, temMais: false };
beforeEach(() => {
  celular = true; push.mockClear(); lerEGuardar.mockClear(); localStorage.clear();
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("max-width") ? celular : false, addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal("fetch", vi.fn(async () => Response.json(pagina)));
  const caixa = document.createElement("div");
  document.body.replaceChildren(caixa);
  root = createRoot(caixa);
});
afterEach(() => { act(() => root.unmount()); vi.unstubAllGlobals(); });
const esperar = () => act(async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0)); });
const abaAberta = () => document.querySelector("[data-aba-sino][aria-selected=true]")?.getAttribute("data-aba-sino");

async function painel(naoLidasAntes: number, totalPendencias: number) {
  const { PainelNotificacoes } = await import("@/components/notificacoes/painel-notificacoes");
  await act(async () => { root.render(createElement(PainelNotificacoes, { key: Math.random(), pendencias: "lista", totalPendencias, naoLidasAntes, onFechar() {}, onNaoLidas() {} } as any)); });
  await esperar();
}

describe("a aba em que o sino abre", () => {
  it("no celular, sem notificação por ler: Pendências", async () => {
    await painel(0, 5);
    expect(abaAberta()).toBe("pendencias");
  });
  it("no celular, com notificação nova: Todas; depois, a última aba usada", async () => {
    await painel(2, 5);
    expect(abaAberta()).toBe("todas");
    await act(async () => { document.querySelector<HTMLElement>("[data-aba-sino=pendencias]")!.click(); });
    await painel(2, 5);
    expect(abaAberta()).toBe("pendencias");
    await painel(2, 0); // sem pendência, não abre numa lista vazia
    expect(abaAberta()).toBe("todas");
  });
  it("no computador, sempre Todas", async () => {
    celular = false;
    await painel(0, 5);
    expect(abaAberta()).toBe("todas");
    await act(async () => { document.querySelector<HTMLElement>("[data-aba-sino=pendencias]")!.click(); });
    await painel(2, 5);
    expect(abaAberta()).toBe("todas");
  });
});

describe("Conta por foto no ⊕ do topo", () => {
  async function topo(desligados: string[]) {
    const [{ NovoDoTopo }, { PermissoesProvider }, { ModulosProvider }] = await Promise.all([
      import("@/components/dashboard/novo-registro"), import("@/components/providers/permissoes-provider"), import("@/components/providers/modulos-provider")]);
    await act(async () => { root.render(createElement(PermissoesProvider, { role: "ADMIN", permissoes: permissoesTotais() } as any,
      createElement(ModulosProvider, { desligados, rotasDesligadas: [], contadores: {} } as any, createElement(NovoDoTopo)))); });
    await act(async () => { document.querySelector<HTMLElement>("[data-acao=novo-painel]")!.click(); });
  }
  it("abre a escolha do arquivo, fecha o menu, lê e vai para a Nova despesa", async () => {
    await topo([]);
    const item = document.querySelector<HTMLElement>("[data-item=novo-conta-por-foto]")!;
    expect(item.className).toContain("lg:hidden"); // o computador não muda
    const campo = document.querySelector<HTMLInputElement>("[data-foto-topo]")!;
    const abriu = vi.spyOn(campo, "click").mockImplementation(() => {});
    await act(async () => { item.click(); });
    expect(abriu).toHaveBeenCalledOnce();
    expect(document.querySelector("[role=menu]")).toBeNull();
    const foto = new File(["x"], "nota.jpg", { type: "image/jpeg" });
    Object.defineProperty(campo, "files", { value: [foto], configurable: true });
    await act(async () => { campo.dispatchEvent(new Event("change", { bubbles: true })); });
    await esperar();
    expect(lerEGuardar).toHaveBeenCalledWith(foto, true);
    expect(push).toHaveBeenCalledWith("/financeiro/contas-pagar/nova?documento=abc");
  });
  it("24/12: OS urgente, só no celular e logo depois de Ordem de serviço, abre a nova OS com a prioridade", async () => {
    await topo([]);
    const item = document.querySelector<HTMLAnchorElement>("[data-item=novo-os-urgente]")!;
    expect([item.getAttribute("href"), item.className.includes("lg:hidden")]).toEqual(["/ordens/nova?prioridade=URGENTE", true]);
    expect(item.previousElementSibling?.getAttribute("data-item")).toBe("novo-os");
  });
  it("sem o módulo de leitura, não aparece", async () => {
    await topo(["frivoIa"]);
    expect(document.querySelector("[data-item=novo-conta-por-foto]")).toBeNull();
    expect(document.querySelector("[data-foto-topo]")).toBeNull();
  });
});

describe("toque de 44 px só no escritório", () => {
  const css = readFileSync("app/globals.css", "utf8");
  const bloco = css.slice(css.indexOf("Toque de 44 px nas telas do escritório"), css.indexOf("/* Configurações: a opção achada na busca"));
  it("a área de toque do ordenar fica dentro do título da coluna: solta, cobria a conciliação inteira", () => {
    const regras = css.split("\n").filter((l) => l.includes("[data-ordenar]::before"));
    expect(regras).toHaveLength(1);
    expect(regras[0]).toContain(" th [data-ordenar]::before");
    expect(css).toContain("th:not(.sticky):has([data-ordenar]) { position: relative; }");
  });
  it("as regras valem abaixo de lg e ficam presas à casca do escritório", () => {
    expect(bloco).toContain("@media (max-width: 1023.98px)");
    const seletores = bloco.split("\n").map((l) => l.trim()).filter((l) => /^[:[.]/.test(l));
    expect(seletores.length).toBeGreaterThan(5);
    // data-teclado só entra na raiz pela casca do escritório (components/layout/mobile-shell.tsx)
    for (const s of seletores) expect(s, s).toMatch(/^(:where\(\[data-escritorio\], \[data-escritorio\] ~ \*\)|:is\(\[data-escritorio\]\[data-escritorio\], \[data-escritorio\]\[data-escritorio\] ~ \*\)|:is\(\[data-menu-celular\], \[data-menu-lateral\]\)|:root\[data-teclado\]\[data-teclado\])/);
  });
  it("tablet deitado (toque sem mouse, de 1024 para cima): as mesmas regras, e nenhuma vale com mouse", () => {
    const medias = [...bloco.matchAll(/@media ([^{]+) \{/g)].map((m) => m[1]);
    expect(medias).toContain("(max-width: 1023.98px), (pointer: coarse)");
    for (const m of medias.slice(0, 3)) expect(m).toBe("(max-width: 1023.98px), (pointer: coarse)");
    // as setas do período crescem 8 px, e o meio cede 8 px: a barra não quebra em duas linhas
    expect(bloco).toContain("[data-periodo-menu] { min-width: 12.5rem; }");
    expect(bloco).toContain("div.h-9.overflow-hidden:has(> :is(button, a, select))) { height: 46px; }");
    // o botão pequeno da lista ganha área invisível, e não altura: a linha fica como está
    expect(bloco).toMatch(/:is\(\.h-7, [^{]*::before \{\s+content: "";\s+position: absolute;/);
    expect(bloco).not.toMatch(/^.*\b(tr|td)\b[^{\n]*\{[^}]*height/m);
  });
  it("só a casca do escritório tem a marca", () => {
    expect(readFileSync("app/(dashboard)/layout.tsx", "utf8")).toContain("data-escritorio");
    for (const f of ["app/tecnico/layout.tsx", "app/(portal)/layout.tsx", "app/(portal)/portal/(protegido)/layout.tsx"]) {
      let texto = ""; try { texto = readFileSync(f, "utf8"); } catch { continue; }
      expect(texto, f).not.toContain("data-escritorio");
    }
  });
  it("o botão Solicitações fica abaixo do painel do sino", () => {
    const flutuante = readFileSync("components/calendario/solicitacoes-gaveta.tsx", "utf8").match(/"md:hidden fixed right-4[^"]*"/)![0];
    expect(flutuante).toContain("z-20");
    expect(readFileSync("components/layout/header.tsx", "utf8")).toMatch(/data-sino-menu className="[^"]*z-30/);
  });
});

describe("conversas no celular", () => {
  const css = readFileSync("app/globals.css", "utf8");
  it("o cartão ocupa o espaço entre o topo e a barra de baixo, só abaixo de lg", () => {
    const bloco = css.slice(css.indexOf("* Conversas da equipe e Atendimento abaixo de lg"));
    expect(bloco.slice(0, bloco.indexOf("[data-cartao-conversa]"))).toContain("@media (max-width: 1023.98px)");
    expect(bloco).toContain("[data-cartao-conversa] { flex: 1 1 0; height: auto;");
    for (const arq of ["components/atendimento/atendimento-tela.tsx", "components/chat/conversas-escritorio.tsx"])
      expect(readFileSync(arq, "utf8"), arq).toContain("data-cartao-conversa");
  });
  it("Assumir e Reabrir têm o nome escrito, e o painel do contato respeita o relógio e a barra do iPhone", () => {
    const tela = readFileSync("components/atendimento/atendimento-tela.tsx", "utf8");
    expect(tela).toContain("data-assumir-celular");
    expect(tela).toContain("pt-[var(--area-segura-topo)] pb-[var(--area-segura-baixo)]");
  });
});
