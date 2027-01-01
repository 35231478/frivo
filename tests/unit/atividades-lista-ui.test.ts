// @vitest-environment happy-dom
/**
 * O alto da lista de Atividades no cabeçalho padrão das listas (components/atividades/atividades-lista-client):
 *  - uma linha: título, total, busca (o número da OS), Filtros, Mais opções (Exportar para o Excel e Otimizador de
 *    rotas) e Nova OS; sem Atualizar (a lista se atualiza sozinha);
 *  - Ver hoje e Colunas na faixa da própria tabela;
 *  - os filtros aplicados viram etiquetas com X; Ver hoje ligado também.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { montarPermissoes, permissoesTotais } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 30_000 });

const nav = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn(), qs: "" }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push, refresh: nav.refresh, replace: nav.replace, back: () => {} }),
  usePathname: () => "/atividades", useSearchParams: () => new URLSearchParams(nav.qs),
}));

let root: Root | null = null;
let caixa: HTMLDivElement | null = null;
const chamadas: string[] = [];
beforeEach(() => {
  nav.replace.mockClear(); nav.qs = ""; chamadas.length = 0; localStorage.clear();
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    chamadas.push(String(url));
    const corpo = String(url).startsWith("/api/atividades/otimizador") ? { rotas: [] } : { valor: null };
    return new Response(JSON.stringify(corpo), { status: 200, headers: { "Content-Type": "application/json" } });
  }));
});
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); root = null; caixa = null; document.body.innerHTML = ""; vi.unstubAllGlobals(); });

const esperar = () => act(async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0)); });
const $ = <T extends Element = HTMLElement>(sel: string) => document.querySelector(sel) as T | null;
const $$ = (sel: string) => [...document.querySelectorAll(sel)] as HTMLElement[];
const txt = (el: Element | null | undefined) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null | undefined) => { expect(el, "elemento a clicar").toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
const ultimaUrl = () => String(nav.replace.mock.calls.at(-1)?.[0] ?? "");

const ATV = {
  id: "a1", osId: "os1", identificador: "OS-0012", agendada: "2026-12-11T13:00:00.000Z", semHorario: false, cliente: "Hospital (fictício)",
  localizacao: "Bloco B", endereco: "Rua A, 10 — Goiânia/GO", titulo: "Preventiva", tipo: null, situacao: "AGENDADA", colaborador: "João", colaboradorAvatar: null, arquivada: false,
};
const OPCOES = { clientes: [{ value: "c1", label: "Hospital (fictício)" }], colaboradores: [{ value: "t1", label: "João" }] };

async function montar(qs = "", { atividades = [ATV] as unknown[], podeCriar = true } = {}) {
  nav.qs = qs;
  if (root) { act(() => root!.unmount()); caixa!.remove(); }
  const [{ AtividadesListaClient }, { PermissoesProvider }] = await Promise.all([
    import("@/components/atividades/atividades-lista-client"), import("@/components/providers/permissoes-provider"),
  ]);
  const permissoes = podeCriar ? permissoesTotais() : montarPermissoes({ ordens: ["visualizar"] });
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => {
    root!.render(createElement(PermissoesProvider, { role: podeCriar ? "ADMIN" : "TECNICO", permissoes, children:
      createElement(AtividadesListaClient as any, { atividades, total: atividades.length, pagina: 1, porPagina: 50, opcoes: OPCOES }),
    }));
  });
  await esperar();
}

describe("D-58: a obra na lista de Atividades", () => {
  it("a linha e o cartão mostram a obra e a etapa; a visita sem obra fica como estava", async () => {
    const obra = { id: "p1", numero: "OBR-6", titulo: "Edifício Mirante", etapa: "3º andar: evaporadoras" };
    await montar("", { atividades: [{ ...ATV, obra }, { ...ATV, id: "a2" }] });
    const linhas = $$("[data-etapa-da-obra]");
    expect(linhas.map((l) => txt(l))).toEqual(Array(2).fill("OBR-6 · 3º andar: evaporadoras"));
    expect(linhas[0].title).toBe("OBR-6 Edifício Mirante · 3º andar: evaporadoras");
  });

  it("o filtro Obra vira etiqueta com X", async () => {
    await montar("projetoId=p1");
    expect(txt(document.body)).toContain("Obra: ");
  });
});

describe("o alto da lista de Atividades", () => {
  it("uma linha: título, total, busca, Filtros, Mais opções e Nova OS; Ver hoje e Colunas na faixa da tabela; sem Atualizar", async () => {
    await montar("clienteId=c1");
    const topo = $("[data-cabecalho-lista]")!;
    expect(txt(topo.querySelector("h1"))).toBe("Atividades");
    expect(txt(topo.querySelector("[data-total-lista]"))).toBe("1");
    expect(topo.querySelector('[data-busca-lista] input[aria-label="Pesquisar atividades"]')).not.toBeNull();
    expect(txt(topo.querySelector("[data-abrir-filtros]"))).toContain("Filtrar");
    expect(topo.querySelector("[data-nova-os-atividades]")!.getAttribute("href")).toBe("/ordens/nova");
    expect(topo.querySelector("[data-ver-hoje]")).toBeNull();
    expect(topo.querySelector("[data-colunas-menu]")).toBeNull();
    expect($("[data-tabela-pro] [data-ver-hoje]")).not.toBeNull();
    expect($("[data-tabela-pro] [data-colunas-menu]")).not.toBeNull();
    expect($("[data-atualizar-atividades]")).toBeNull();
    expect(txt($('[data-etiqueta-filtro="clienteId"]'))).toBe("Cliente: Hospital (fictício)");
  });

  it("Mais opções: Exportar para o Excel (com os filtros); o Otimizador de rotas no alto, como no Field (abre a gaveta)", async () => {
    await montar("situacao=AGENDADA");
    await clicar($("[data-cabecalho-lista] [data-mais-acoes]"));
    expect($("[data-menu-acoes] [data-exportar-atividades]")!.getAttribute("href")).toBe("/api/atividades/export?situacao=AGENDADA");
    expect($("[data-menu-acoes] [data-otimizador]")).toBeNull();
    await clicar($("[data-cabecalho-lista] button[data-otimizador]")); // no alto da lista, como no Field (um clique)
    expect($("[data-otimizador-gaveta]")).not.toBeNull();
    expect(chamadas.some((u) => u.startsWith("/api/atividades/otimizador?"))).toBe(true);
  });

  it("Ver hoje liga o atalho, que vira etiqueta; X e Limpar filtros tiram (a busca fica)", async () => {
    await montar("de=2026-12-01");
    await clicar($("[data-tabela-pro] [data-ver-hoje]"));
    expect(ultimaUrl()).toBe("/atividades?hoje=1");
    await montar("hoje=1&situacao=EM_ANDAMENTO&numero=12&arquivadas=1");
    expect($("[data-tabela-pro] [data-ver-hoje]")!.getAttribute("aria-pressed")).toBe("true");
    expect($$("[data-etiqueta-filtro]").map(txt)).toEqual(["Identificador: 12", "Situação: Em andamento", "Com as arquivadas", "Agendadas hoje"]);
    expect($<HTMLInputElement>("[data-busca-lista] input")!.value).toBe(""); // F3: o número é um filtro da gaveta
    await clicar($('[data-tirar-etiqueta="hoje"]'));
    expect(ultimaUrl()).toBe("/atividades?situacao=EM_ANDAMENTO&numero=12&arquivadas=1");
    await clicar($("[data-limpar-filtros]"));
    expect(ultimaUrl()).toBe("/atividades");
  });

  it("F3: num dia só, o dia fica à vista com o anterior e o próximo; a hora mostra o fim pela duração", async () => {
    await montar("de=2026-12-20&ate=2026-12-20", { atividades: [{ ...ATV, agendada: "2026-12-20T11:00:00.000Z", semHorario: false, duracaoMin: 90 }] });
    expect($("[data-dia-da-lista]")!.getAttribute("data-dia-da-lista")).toBe("2026-12-20");
    expect(txt($("[data-tabela-pro] [data-agendamento]"))).toBe("20/12/2026 08:00 até 09:30");
    await clicar($("[data-tabela-pro] [data-dia-seguinte]"));
    expect(ultimaUrl()).toBe("/atividades?de=2026-12-21&ate=2026-12-21");
    await clicar($("[data-tabela-pro] [data-dia-anterior]"));
    expect(ultimaUrl()).toBe("/atividades?de=2026-12-19&ate=2026-12-19");
    await montar("de=2026-12-01&ate=2026-12-31");
    expect($("[data-dia-da-lista]")).toBeNull();
  });

  it("num dia só, o endereço aparece junto do local, na tabela e no cartão; na lista geral, não", async () => {
    await montar("de=2026-12-20&ate=2026-12-20");
    expect($$("[data-endereco-dia]").map(txt)).toEqual(["Rua A, 10 — Goiânia/GO", "Rua A, 10 — Goiânia/GO"]);
    await montar("");
    expect($("[data-endereco-dia]")).toBeNull();
  });

  it("F3: o marcador guarda os filtros ligados com um nome; a aba Salvos aplica e exclui", async () => {
    await montar("situacao=CONCLUIDA&tecnicoId=t1");
    await clicar($("[data-abrir-filtros]"));
    await clicar(document.querySelector("[data-salvar-filtros]")!);
    const campo = document.querySelector<HTMLInputElement>("[data-campo-nome-filtros]")!;
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(campo, "Concluídas do João"); campo.dispatchEvent(new Event("input", { bubbles: true })); });
    await clicar(document.querySelector("[data-confirmar-salvar-filtros]")!);
    const gravado = (fetch as any).mock.calls.filter((c: any[]) => c[1]?.method === "PUT").at(-1);
    expect(gravado[0]).toBe("/api/preferencias/filtros:atividades");
    expect(JSON.parse(gravado[1].body)).toEqual({ favoritos: [], salvos: [{ nome: "Concluídas do João", params: { tecnicoId: "t1", situacao: "CONCLUIDA" } }] });
    await clicar(document.querySelector("[data-aplicar-salvo]")!);
    expect(new URLSearchParams(ultimaUrl().split("?")[1]).get("situacao")).toBe("CONCLUIDA");
    await clicar($("[data-abrir-filtros]")); // aplicar fecha a gaveta
    await clicar(document.querySelector("[data-remover-salvo]")!);
    expect(document.querySelector("[data-sem-salvos]")).not.toBeNull();
    localStorage.clear();
  });

  it("o período vira etiqueta legível; sem permissão de criar OS, sem Nova OS; lista vazia mantém Ver hoje", async () => {
    await montar("de=2026-12-01&ate=2026-12-31", { atividades: [], podeCriar: false });
    expect(txt($('[data-etiqueta-filtro="agendamento"]'))).toBe("Agendada de 01/12/2026 a 31/12/2026");
    expect($("[data-nova-os-atividades]")).toBeNull();
    expect($("[data-lista-vazia]")).not.toBeNull();
    expect($("[data-barra-lista] [data-ver-hoje]")).not.toBeNull();
  });
});

describe("17/12 (OP M4): clicar na linha ou no cartão abre a OS", () => {
  it("a linha leva à OS da atividade (o lápis, à edição da visita); o cartão do celular também", async () => {
    await montar();
    nav.push.mockClear();
    const linha = $('[data-tabela-pro] tr[data-linha="a1"]');
    expect(linha?.getAttribute("data-abrir")).toBe("/ordens/os1");
    await clicar(linha?.querySelector('[data-celula="cliente"]'));
    expect(nav.push.mock.calls.map((c) => c[0])).toEqual(["/ordens/os1"]);
    expect($('[data-editar-atividade="a1"]')?.getAttribute("href")).toBe("/ordens/os1?visita=a1"); // o lápis já abre em Editar atividade
    nav.push.mockClear();
    await clicar($('[data-cartao-atividade="a1"]'));
    expect(nav.push.mock.calls.map((c) => c[0])).toEqual(["/ordens/os1"]);
    expect($("[data-marcada]")).toBeNull();
  });
});
