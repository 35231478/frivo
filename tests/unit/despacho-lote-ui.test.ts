// @vitest-environment happy-dom
/**
 * O dia do despachante (auditoria Field, lote 9) na lista de Atividades:
 *  - marcar visitas mostra a barra com "Remarcar" e "Trocar técnico"; sem "ordens › editar" não há caixa nem barra;
 *  - "Trocar técnico" já vem com quem sai (o colaborador filtrado); sem quem entra, o Confirmar diz o que falta;
 *  - "Remarcar" pede o dia; "Avisar os clientes por e-mail" vem marcado (o envio e o resultado: despacho-lote-pg);
 *  - "Passou do horário" ao lado do "Ver hoje" liga o filtro e vira etiqueta.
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
const pedidos: { url: string; corpo: any }[] = [];
const op = (id: string, nome: string, texto: string, livre = true) => ({ id, nome, texto, livre, km: null, noDia: 0 });
const LIVRES = [
  { id: "a1", sugerido: "t3", opcoes: [op("t3", "Caio", "Livre, a 2,3 km"), op("t2", "Rita", "Ocupado: OS-0014 às 10:00", false)] },
  { id: "a2", sugerido: null, opcoes: [op("t2", "Rita", "Ocupado: OS-0014 às 10:00", false)] },
];
let respostaLote: unknown = { itens: [] };
beforeEach(() => {
  nav.replace.mockClear(); nav.refresh.mockClear(); nav.qs = ""; pedidos.length = 0; localStorage.clear();
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    pedidos.push({ url: String(url), corpo: init?.body ? JSON.parse(String(init.body)) : null });
    const corpo = String(url) === "/api/atividades/lote" ? respostaLote : String(url) === "/api/despacho/quem-pode" ? { itens: LIVRES } : String(url).startsWith("/api/despacho/proximo-dia") ? { dia: "2026-12-14" } : { valor: null };
    return new Response(JSON.stringify(corpo), { status: 200, headers: { "Content-Type": "application/json" } });
  }));
});
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); root = null; caixa = null; document.body.innerHTML = ""; vi.unstubAllGlobals(); });

const esperar = () => act(async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0)); });
const $ = <T extends Element = HTMLElement>(sel: string) => document.querySelector(sel) as T | null;
const $$ = (sel: string) => [...document.querySelectorAll(sel)] as HTMLElement[];
const txt = (el: Element | null | undefined) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null | undefined) => { expect(el, "elemento a clicar").toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };

const linha = (id: string, identificador: string, colaboradorId = "t1") => ({
  id, osId: `os-${id}`, identificador, agendada: "2026-12-11T13:00:00.000Z", semHorario: false, cliente: "Hospital (fictício)",
  localizacao: "Bloco B", endereco: null, titulo: "Preventiva", tipo: null, situacao: "AGENDADA", colaborador: "João", colaboradorAvatar: null,
  colaboradorId, arquivada: false,
});
const ATIVIDADES = [linha("a1", "OS-0012"), linha("a2", "OS-0013"), linha("a3", "OS-0014", "t2")];
const OPCOES = { clientes: [], colaboradores: [{ value: "t1", label: "João" }, { value: "t2", label: "Rita" }, { value: "t3", label: "Caio" }] };

async function montar(qs = "", { podeEditar = true, atividades = ATIVIDADES } = {}) {
  nav.qs = qs;
  const [{ AtividadesListaClient }, { PermissoesProvider }] = await Promise.all([
    import("@/components/atividades/atividades-lista-client"), import("@/components/providers/permissoes-provider"),
  ]);
  const permissoes = podeEditar ? permissoesTotais() : montarPermissoes({ ordens: ["visualizar"] });
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => {
    root!.render(createElement(PermissoesProvider, { role: podeEditar ? "ADMIN" : "TECNICO", permissoes, children:
      createElement(AtividadesListaClient as any, { atividades, total: atividades.length, pagina: 1, porPagina: 25, opcoes: OPCOES }),
    }));
  });
  await esperar();
}
const marcar = async (id: string) => {
  const cx = $(`[data-tabela-pro] [data-selecao-linha="${id}"]`) ?? $(`[data-selecao-linha="${id}"]`);
  await clicar(cx);
};

const umTecnicoSo = async () => {
  await act(async () => { const s = $<HTMLSelectElement>("[data-modo-troca]")!; s.value = "um"; s.dispatchEvent(new Event("change", { bubbles: true })); });
  await esperar();
};

describe("o dia do despachante na lista de Atividades", () => {
  it("colaborador demitido com visitas marcadas: Sai já vem com o nome dele", async () => {
    await montar("", { atividades: [{ ...linha("a1", "OS-0012", "t9"), colaborador: "Rafael" }, { ...linha("a2", "OS-0013", "t9"), colaborador: "Rafael" }] });
    await marcar("a1"); await marcar("a2");
    await clicar($("[data-lote-trocar-tecnico]"));
    const janela = $("[data-janela-lote]")!;
    expect(txt(janela) + [...janela.querySelectorAll("input")].map((i) => i.value).join(" ")).toContain("Rafael (inativo)");
  });

  it("sem marcar, sem barra; marcar mostra Remarcar e Trocar técnico; sem ordens › editar, sem caixas", async () => {
    await montar();
    expect($("[data-barra-lote-atividades]")).toBeNull();
    await marcar("a1"); await marcar("a2");
    expect(txt($("[data-contagem-lote]"))).toBe("2 marcadas");
    expect($("[data-lote-remarcar]")).toBeTruthy();
    expect($("[data-lote-trocar-tecnico]")).toBeTruthy();

    act(() => root?.unmount()); caixa?.remove(); document.body.innerHTML = "";
    await montar("", { podeEditar: false });
    expect($$("[data-selecao-linha]")).toHaveLength(0);
    expect($("[data-selecao-pagina]")).toBeNull();
  });

  it("técnico faltou: cada visita já vem com quem está livre e perto; a sem ninguém livre fica como está; o cliente só é avisado se marcar", async () => {
    respostaLote = { itens: [{ id: "a1", rotulo: "OS-0012", ok: true }] };
    await montar("tecnicoId=t1&hoje=1");
    await clicar($("[data-selecao-pagina]"));
    await clicar($("[data-lote-trocar-tecnico]"));
    expect(pedidos.find((p) => p.url === "/api/despacho/quem-pode")!.corpo).toEqual({ ids: ["a1", "a2", "a3"], exceto: "t1" });
    const linhaDe = (id: string) => $(`[data-distribuir-visita="${id}"]`)!;
    expect(linhaDe("a1").querySelector("select")!.value).toBe("t3");
    expect(txt(linhaDe("a1").querySelector("select")!.selectedOptions[0])).toBe("Caio (Livre, a 2,3 km)");
    expect(txt(linhaDe("a2"))).toContain("Ninguém livre neste horário.");
    expect($<HTMLInputElement>("[data-lote-avisar] input")!.checked).toBe(false);
    await clicar($("[data-confirmar-lote]"));
    expect(pedidos.find((p) => p.url === "/api/atividades/lote")!.corpo).toMatchObject({ acao: "trocar-tecnico", ids: ["a1"], de: "t1", destinos: { a1: "t3" }, avisarClientes: false });
  });

  it("técnico faltou: marcar a página e trocar; quem sai vem do filtro; sem quem entra, o Confirmar diz o que falta", async () => {
    respostaLote = { itens: [{ id: "a1", rotulo: "OS-0012", ok: true }, { id: "a2", rotulo: "OS-0013", ok: true }, { id: "a3", rotulo: "OS-0014", ok: false, motivo: "A visita não é deste técnico." }] };
    await montar("tecnicoId=t1&hoje=1");
    await clicar($("[data-selecao-pagina]"));
    expect(txt($("[data-contagem-lote]"))).toBe("3 marcadas");
    await clicar($("[data-lote-trocar-tecnico]"));
    expect(txt($("[data-janela-lote]"))).toContain("O dia e a hora não mudam");
    expect(txt($("[data-janela-lote]"))).toContain("João"); // quem sai: o filtrado
    await umTecnicoSo();
    // Sem quem entra, o Confirmar fica parado e diz o que falta
    expect($<HTMLButtonElement>("[data-confirmar-lote]")!.disabled).toBe(true);
    expect($("[data-confirmar-lote]")!.getAttribute("title")).toBe("Escolha quem sai e quem entra.");
    expect(txt(document.body)).toContain("Trocar técnico de 3 visitas");
  });

  it("técnico faltou, sem filtro: a visita de outro técnico é contada à parte, não como falha", async () => {
    respostaLote = { itens: [{ id: "a1", rotulo: "OS-0012", ok: true }, { id: "a2", rotulo: "OS-0013", ok: true }, { id: "a3", rotulo: "OS-0014", ok: false, motivo: "A visita não é deste técnico." }] };
    await montar();
    await clicar($("[data-selecao-pagina]"));
    await clicar($("[data-lote-trocar-tecnico]"));
    expect(txt($("[data-janela-lote]"))).toContain("João"); // quem sai: o técnico com mais visitas marcadas
    await umTecnicoSo();
    await clicar($$('[data-janela-lote] [role="combobox"]')[1]);
    await clicar($('[data-opcao="t3"]'));
    await clicar($("[data-confirmar-lote]"));
    const pedido = pedidos.find((p) => p.url === "/api/atividades/lote")!;
    expect(pedido.corpo).toMatchObject({ acao: "trocar-tecnico", ids: ["a1", "a2", "a3"], de: "t1", para: "t3" });
    expect(txt($("[data-de-outros]"))).toBe("1 visita de outro técnico ficou como estava.");
    expect($$("[data-item-lote]")).toHaveLength(2);
    expect(txt(document.body)).not.toContain("não puder");
  });

  it("chuva: Remarcar pede o dia e vem com Avisar os clientes marcado", async () => {
    await montar();
    await marcar("a1");
    await clicar($("[data-lote-remarcar]"));
    expect($<HTMLInputElement>("[data-lote-avisar] input")!.checked).toBe(true);
    expect($<HTMLButtonElement>("[data-confirmar-lote]")!.disabled).toBe(true);
    expect($("[data-confirmar-lote]")!.getAttribute("title")).toBe("Informe o novo dia.");
    // Um toque põe o próximo dia com expediente depois do dia da visita; o motivo vai junto
    expect(pedidos.some((p) => p.url === "/api/despacho/proximo-dia?depois=2026-12-11")).toBe(true);
    expect(txt($("[data-proximo-dia]"))).toBe("Próximo dia útil: segunda-feira, 14/12");
    await clicar($("[data-proximo-dia]"));
    await act(async () => { const i = $<HTMLInputElement>("[data-motivo-remarcar]")!; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(i, "Chuva"); i.dispatchEvent(new Event("input", { bubbles: true })); });
    await clicar($("[data-confirmar-lote]"));
    expect(pedidos.find((p) => p.url === "/api/atividades/lote")!.corpo).toMatchObject({ acao: "remarcar", dia: "2026-12-14", motivo: "Chuva", avisarClientes: true });
  });

  it("chuva em dia cheio: Usar horários livres manda só as que chocaram e mostra a hora em que cada uma entrou", async () => {
    await montar();
    await marcar("a1"); await marcar("a2");
    await clicar($("[data-lote-remarcar]")); await clicar($("[data-proximo-dia]"));
    const corpos: any[] = [];
    const respostas = [
      [{ id: "a1", rotulo: "OS-0012", ok: true }, { id: "a2", rotulo: "OS-0013", ok: false, conflito: true, motivo: "Conflito de horário: OS-0099 às 10:00." }],
      [{ id: "a2", rotulo: "OS-0013", ok: true, hora: "16:00" }],
    ];
    vi.stubGlobal("fetch", vi.fn(async (_u: string, o?: RequestInit) => { corpos.push(JSON.parse(String(o?.body))); return new Response(JSON.stringify({ itens: respostas.shift() })); }));
    await clicar($("[data-confirmar-lote]"));
    expect(txt($("[data-confirmar-conflito-lote]"))).toBe("Mover mesmo assim");
    await clicar($("[data-horario-livre-lote]"));
    expect(corpos[1]).toMatchObject({ ids: ["a2"], horarioLivre: true, confirmarConflito: false });
    expect(txt($("[data-hora-livre]"))).toBe("Remarcada para 16:00");
    expect($("[data-horario-livre-lote]")).toBeNull();
    expect($("[data-confirmar-conflito-lote]")).toBeNull();
  });

  it("dia cheio: Escolher outro dia volta só com as que sobraram, com o motivo já escrito", async () => {
    await montar();
    await marcar("a1"); await marcar("a2");
    await clicar($("[data-lote-remarcar]")); await clicar($("[data-proximo-dia]"));
    await act(async () => { const i = $<HTMLInputElement>("[data-motivo-remarcar]")!; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(i, "Chuva"); i.dispatchEvent(new Event("input", { bubbles: true })); });
    const corpos: any[] = [], urls: string[] = [];
    const respostas = [
      [{ id: "a1", rotulo: "OS-0012", ok: true, hora: "12:15" }, { id: "a2", rotulo: "OS-0013", ok: false, conflito: true, motivo: "Sem hora livre no dia para a duração da visita." }],
      [{ id: "a2", rotulo: "OS-0013", ok: true }],
    ];
    vi.stubGlobal("fetch", vi.fn(async (u: string, o?: RequestInit) => {
      urls.push(String(u));
      if (String(u).startsWith("/api/despacho/proximo-dia")) return new Response(JSON.stringify({ dia: "2026-12-15" }));
      corpos.push(JSON.parse(String(o?.body))); return new Response(JSON.stringify({ itens: respostas.shift() }));
    }));
    await clicar($("[data-confirmar-lote]"));
    expect($("[data-horario-livre-lote]")).toBeNull();
    await clicar($("[data-outro-dia-lote]"));
    expect(urls.at(-1)).toBe("/api/despacho/proximo-dia?depois=2026-12-14");
    expect(txt($("[role=dialog]"))).toContain("Remarcar 1 visita");
    await clicar($("[data-proximo-dia]")); await clicar($("[data-confirmar-lote]"));
    expect(corpos[1]).toMatchObject({ ids: ["a2"], dia: "2026-12-15", motivo: "Chuva" });
    nav.refresh.mockClear();
    await clicar($$("[role=dialog] button").find((b) => txt(b) === "Fechar"));
    expect(nav.refresh, "a primeira leva também mudou a lista").toHaveBeenCalled();
    expect($("[data-barra-lote-atividades]")).toBeNull();
  });

  it("Passou do horário fica ao lado do Ver hoje, liga o filtro e vira etiqueta", async () => {
    await montar();
    const botao = $("[data-passou-horario]")!;
    expect(txt(botao)).toBe("Passou do horário");
    await clicar(botao);
    expect(String(nav.replace.mock.calls.at(-1)?.[0])).toContain("passouHorario=1");
    act(() => root?.unmount()); caixa?.remove(); document.body.innerHTML = "";
    await montar("passouHorario=1");
    expect(txt(document.body)).toContain("Passou do horário");
    expect($("[data-passou-horario]")!.getAttribute("aria-pressed")).toBe("true");
  });
});
