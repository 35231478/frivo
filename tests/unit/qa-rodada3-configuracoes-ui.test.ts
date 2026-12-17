// @vitest-environment happy-dom
/**
 * QA rodada 3 (docs/varredura/qa.md), a parte de Configurações, na ficha do colaborador real (happy-dom, API simulada):
 *  - QA-39: desligar "Usa o app de campo" sem perfil escolhido NÃO escolhe perfil (antes caía no primeiro
 *    Supervisor/Financeiro e o colaborador era salvo com acesso ao financeiro); ligar sugere o Técnico, e desligar de
 *    novo desfaz a sugestão; perfil escolhido pelo administrador nunca muda sozinho (a ficha é aberta por quem gerencia
 *    Configurações: desde o EQ-01, só essa pessoa escolhe o perfil, e só para ela há sugestão);
 *  - QA-48: salvar o colaborador avisa "Colaborador salvo." (cadastrar: "Colaborador cadastrado.");
 *  - QA-37: o banco de demonstração dá aos técnicos de campo as competências dos tipos de OS que a demo usa.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { readFileSync } from "node:fs";
import { permissoesTotais } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 30_000 });

const nav = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push, refresh: nav.refresh, replace: () => {}, back: () => {} }),
  usePathname: () => "/colaboradores", useSearchParams: () => new URLSearchParams(),
}));
const avisos = vi.hoisted(() => ({ toasts: [] as string[] }));
vi.mock("@/components/ui/avisos", async (original) => ({
  ...(await original<object>()), toast: (m: string) => { avisos.toasts.push(m); },
}));

let root: Root | null = null, caixa: HTMLDivElement;
const chamadas: { url: string; metodo: string; corpo: any }[] = [];
const PERFIS = [
  { id: "pFin", nome: "Financeiro", tipo: "FINANCEIRO", ativo: true },
  { id: "pSup", nome: "Supervisor", tipo: "SUPERVISOR", ativo: true },
  { id: "pTec", nome: "Técnico", tipo: "TECNICO", ativo: true },
];
const esperar = () => act(async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0)); });
const txt = (el: Element | null | undefined) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const $ = (sel: string) => document.querySelector(sel) as HTMLElement | null;
const clicar = async (el: Element | null | undefined) => { expect(el, "elemento a clicar").toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
const botao = (t: string) => [...document.querySelectorAll("button")].filter((b) => txt(b) === t).at(-1) ?? null;
const chaveCampo = () => $("[data-usa-app-campo] [role='switch']");
const usaApp = () => $("[data-usa-app-campo]")!.getAttribute("data-usa-app-campo");
const gravado = () => chamadas.filter((c) => c.metodo !== "GET" && !c.url.startsWith("/api/preferencias")).at(-1)?.corpo;
/** O perfil mostrado no seletor (o texto do botão do Perfil de acesso) */
const perfilNaTela = () => txt($("[data-campo-nome='perfilAcessoId']"));

const COLAB: any = {
  id: "t1", nome: "Tiago Rocha", cpf: "529.982.247-25", telefone: "(11) 3333-4444", ativo: true, statusColaborador: "ATIVO",
  tipo: "TECNICO_CAMPO", tipoEquipe: "CAMPO", competencias: [], documentos: [], especialidades: [], perfilAcessoId: null,
  jornadaFaixas: null, jornadaEntrada: "08:00", jornadaSaida: "18:00", jornadaDias: ["SEG", "TER", "QUA", "QUI", "SEX"],
};
async function ficha(dados: any = COLAB) {
  const [{ PermissoesProvider }, { ColaboradorForm }] = await Promise.all([
    import("@/components/providers/permissoes-provider"), import("@/components/forms/colaborador-form"),
  ]);
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => {
    root!.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes: permissoesTotais(), children: createElement(ColaboradorForm, { initialData: dados, podeAcesso: true } as any) }));
  });
  await esperar();
  await clicar($("[data-aba='profissionais']"));
}

beforeAll(async () => {
  await import("@/components/providers/permissoes-provider");
  await import("@/components/forms/colaborador-form");
}, 120_000);
beforeEach(() => {
  chamadas.length = 0; avisos.toasts = []; nav.push.mockClear();
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const metodo = String(init.method ?? "GET");
    chamadas.push({ url, metodo, corpo: typeof init.body === "string" && init.body ? JSON.parse(init.body) : null });
    const corpo = url.startsWith("/api/cadastros/perfis-acesso") ? PERFIS
      : url.startsWith("/api/cadastros") || url === "/api/tipos-os" ? []
      : metodo === "PUT" ? { id: "t1" } : {};
    return new Response(JSON.stringify(corpo), { status: 200, headers: { "Content-Type": "application/json" } });
  }));
});
afterEach(async () => { await act(async () => root?.unmount()); caixa?.remove(); root = null; vi.unstubAllGlobals(); document.body.innerHTML = ""; });

describe("QA-39: o perfil de acesso não muda sozinho para Financeiro", () => {
  it("desligar 'Usa o app de campo' sem perfil: continua Sem perfil e grava sem perfil", async () => {
    await ficha();
    expect(usaApp()).toBe("sim");
    await clicar(chaveCampo());
    expect(usaApp()).toBe("nao");
    expect(perfilNaTela()).toContain("Sem perfil");
    expect(perfilNaTela()).not.toContain("Financeiro");
    await clicar(botao("Salvar alterações"));
    expect(gravado()).toMatchObject({ perfilAcessoId: null });
  });

  it("ligar sugere o Técnico; desligar de novo desfaz a sugestão", async () => {
    await ficha({ ...COLAB, tipo: "ADMINISTRATIVO", tipoEquipe: "ADMINISTRATIVO" });
    expect(usaApp()).toBe("nao");
    await clicar(chaveCampo());
    expect(perfilNaTela()).toContain("Técnico");
    await clicar(chaveCampo());
    expect(perfilNaTela()).toContain("Sem perfil");
    await clicar(botao("Salvar alterações"));
    expect(gravado()).toMatchObject({ perfilAcessoId: null });
  });

  it("perfil escolhido pelo administrador fica, ligando ou desligando", async () => {
    await ficha({ ...COLAB, perfilAcessoId: "pSup" });
    await clicar(chaveCampo());
    await clicar(chaveCampo());
    await clicar(botao("Salvar alterações"));
    expect(gravado()).toMatchObject({ perfilAcessoId: "pSup" });
  });
});

describe("QA-48: salvar o colaborador avisa", () => {
  it("'Colaborador salvo.' e volta para a lista", async () => {
    await ficha();
    await clicar(botao("Salvar alterações"));
    expect(avisos.toasts).toContain("Colaborador salvo.");
    expect(nav.push).toHaveBeenCalledWith("/colaboradores");
  });
});

describe("QA-37: a demonstração nasce com as competências que as OS dela usam", () => {
  it("o seed liga os técnicos de campo a todos os tipos de OS criados, logo depois de criá-los", () => {
    const fonte = readFileSync("scripts/vendas/seed-demo.ts", "utf8");
    const criaTipos = fonte.indexOf("for (const t of TIPOS_OS) tiposOs.set(");
    const liga = fonte.indexOf("competencias: { connect: [...tiposOs.values()]");
    expect(criaTipos).toBeGreaterThan(0);
    expect(liga).toBeGreaterThan(criaTipos);
    expect(fonte.slice(criaTipos, liga)).toContain("for (const t of campo)");
  });
});
