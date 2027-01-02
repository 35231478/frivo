// @vitest-environment happy-dom
/** O botão "Trocar técnico" na janela da demissão e na barra da lista de OS sem técnico */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement, type ReactElement, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { montarPermissoes, permissoesTotais } from "@/lib/permissoes";
import { SEM_TECNICO_ATIVO } from "@/lib/despacho/regras";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 30_000 });
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {}, back: () => {} }),
  usePathname: () => "/ordens", useSearchParams: () => new URLSearchParams("tecnico=sem"),
}));

let root: Root | null = null, caixa: HTMLDivElement;
const pedidos: { url: string; corpo: any }[] = [];
let abertas: any, impacto: any;
const linha = { id: "v1", osId: "o1", identificador: "OS-1", agendada: "2027-03-15T12:00:00.000Z", semHorario: false, cliente: "Cliente Exemplo", localizacao: null, endereco: null, titulo: "Visita", tipo: null, situacao: "AGENDADA", colaborador: null, colaboradorAvatar: null, arquivada: false };
beforeEach(() => {
  pedidos.length = 0;
  abertas = { linhas: [linha], restantes: 0, semData: ["OS-3"], emAndamento: [], colaboradores: [{ value: "bia", label: "Bia" }] };
  impacto = { bloqueio: null, avisos: [], usuarioVinculado: null, visitasAbertas: 2 };
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    pedidos.push({ url: String(url), corpo: init?.body ? JSON.parse(String(init.body)) : null });
    const u = String(url);
    const corpo = u.endsWith("/impacto") ? impacto : u === "/api/despacho/abertas" ? abertas
      : u === "/api/despacho/quem-pode" ? { itens: [{ id: "v1", sugerido: "bia", opcoes: [{ id: "bia", nome: "Bia", texto: "Livre", livre: true }] }] }
      : u === "/api/atividades/lote" ? { itens: [{ id: "v1", rotulo: "OS-1", ok: true }] } : {};
    return new Response(JSON.stringify(corpo), { status: 200, headers: { "Content-Type": "application/json" } });
  }));
});
afterEach(() => { act(() => root?.unmount()); root = null; caixa?.remove(); document.body.innerHTML = ""; vi.unstubAllGlobals(); });
const esperar = () => act(async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0)); });
const $ = <T extends Element = HTMLElement>(s: string) => document.querySelector(s) as T | null;
const clicar = async (s: string) => { expect($(s), s).toBeTruthy(); await act(async () => { $(s)!.click(); }); await esperar(); };
async function montar(el: ReactElement, permissoes = permissoesTotais()) {
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root!.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes, children: el })); });
  await esperar();
}
const lote = () => pedidos.find((p) => p.url === "/api/atividades/lote")?.corpo;

describe("trocar técnico das visitas abertas", () => {
  const ficha = async () => createElement((await import("@/components/colaborador/cabecalho-colaborador")).CabecalhoColaborador as any, { id: "rui", nome: "Rui", ativo: true, dataDemissao: null, motivoDemissao: null });

  it("demissão: o botão diz quantas visitas, abre a troca com quem sai já definido e relê os vínculos no fim", async () => {
    await montar(await ficha());
    await clicar("[data-demitir-colaborador]");
    expect($("[data-trocar-quem-sai]")!.textContent!.trim()).toBe("Trocar técnico de 2 visitas");
    await clicar("[data-trocar-quem-sai]");
    expect(pedidos.find((p) => p.url === "/api/despacho/abertas")!.corpo).toEqual({ tecnicoId: "rui" });
    expect($('[data-janela-lote="trocar-tecnico"]')).toBeTruthy();
    expect($("[data-modal-demitir]")).toBeTruthy();
    await clicar("[data-confirmar-lote]");
    expect(lote()).toMatchObject({ de: "rui", ids: ["v1"], destinos: { v1: "bia" } });
    impacto = { ...impacto, visitasAbertas: 0 };
    await act(async () => { [...document.querySelectorAll<HTMLButtonElement>("[data-janela-lote] button")].find((b) => b.textContent === "Fechar")!.click(); });
    await esperar();
    expect($("[data-modal-demitir]")).toBeTruthy();
    expect($("[data-trocar-quem-sai]")).toBeNull();
  });

  it("demissão: sem OS › editar, ou sem visita marcada, não há botão", async () => {
    await montar(await ficha(), montarPermissoes({ equipes: ["visualizar", "gerenciar", "excluir"], ordens: ["visualizar"] }));
    await clicar("[data-demitir-colaborador]");
    expect($("[data-modal-demitir]")).toBeTruthy();
    expect($("[data-trocar-quem-sai]")).toBeNull();
  });

  it("lista de OS sem técnico: troca as OS marcadas e diz quais não têm visita marcada", async () => {
    const [{ SelecaoMassaProvider, CheckboxLinha }, { BarraAcoesMassa }, { TrocarTecnicoDasOs }] = await Promise.all([
      import("@/components/acoes-massa/selecao"), import("@/components/acoes-massa/barra"), import("@/components/atividades/trocar-tecnico-das-abertas"),
    ]);
    await montar(createElement(SelecaoMassaProvider, { entidade: "ordens", idsPagina: ["o1", "o3"], total: 2, children: [
      createElement(CheckboxLinha, { key: 1, id: "o1" }), createElement(CheckboxLinha, { key: 2, id: "o3" }),
      createElement<{ extra: ReactNode }>(BarraAcoesMassa, { key: 3, extra: createElement(TrocarTecnicoDasOs) }),
    ] }));
    for (const c of document.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')) await act(async () => { c.click(); });
    await esperar();
    await clicar('[data-acao-massa="trocar-tecnico"]');
    expect(pedidos.find((p) => p.url === "/api/despacho/abertas")!.corpo).toEqual({ osIds: ["o1", "o3"] });
    expect($("[data-fora-da-troca]")!.textContent).toBe("Sem visita marcada: OS-3. Agendar na OS.");
    // A barra é flutuante: dentro dela, a janela abria cortada no rodapé
    expect(caixa.contains($('[data-janela-lote="trocar-tecnico"]'))).toBe(false);
    expect($("[data-lote-avisar]")).toBeNull();
    await clicar("[data-confirmar-lote]");
    expect(lote()).toMatchObject({ de: SEM_TECNICO_ATIVO, ids: ["v1"], destinos: { v1: "bia" } });
  });
});
