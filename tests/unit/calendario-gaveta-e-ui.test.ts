// @vitest-environment happy-dom
/**
 * CALENDÁRIO — a gaveta da OS/visita redesenhada (anotações de 01/12):
 *  - a ordem de quem agenda: cliente/local, equipamentos, responsável/equipe, dia, hora, prazo, tipo, observações
 *    (prioridade e descrição em "Mais detalhes", no fim);
 *  - a visita "sem horário" (PMOC/obra) abre com a hora vazia e a SUGESTÃO "Usar 08:30": clicar preenche, nada vai ao
 *    servidor até o Salvar; mudar só o dia de uma visita sem horário não exige hora (continua sem);
 *  - a sugestão de prazo "Usar dd/mm" preenche o prazo, também só gravado no Salvar;
 *  - o calendário do prazo abre no mês do dia da visita, com ela marcada; Esc fecha só o calendário;
 *  - a OS sem visita: o "Dia agendado" (a antiga data prevista) vai pelo PATCH sem atividade; apagar tira da agenda;
 *    OS com visitas agendadas não muda o dia por aqui;
 *  - o cartão mostra "sem horário" (nunca "12:00" nem "--:--") e fica depois dos que têm hora.
 * Dados fictícios.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesTotais } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 30_000 });

const nav = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push, refresh: nav.refresh, replace: nav.replace, back: () => {} }),
  usePathname: () => "/calendario", useSearchParams: () => new URLSearchParams(""),
}));
vi.mock("@/components/ui/avisos", async (original) => ({
  ...(await original<object>()), toast: vi.fn(), confirmar: vi.fn(async () => true),
}));

let root: Root, caixa: HTMLDivElement;
const esperar = () => act(async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0)); });
const txt = (el: Element | null | undefined) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const $ = <T extends Element = HTMLElement>(sel: string, dentro: ParentNode = document) => dentro.querySelector(sel) as T | null;
const $$ = (sel: string, dentro: ParentNode = document) => [...dentro.querySelectorAll(sel)] as HTMLElement[];
const clicar = async (el: Element | null | undefined) => { expect(el, "elemento a clicar").toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
async function digitar(el: Element | null | undefined, v: string) {
  expect(el, "campo a preencher").toBeTruthy();
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  await act(async () => { Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, v); el!.dispatchEvent(new Event("input", { bubbles: true })); });
  await esperar();
}
const tecla = async (alvo: EventTarget, key: string) => { await act(async () => { alvo.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true })); }); await esperar(); };
async function montar(el: ReactElement) {
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  await act(async () => { root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes: permissoesTotais(), children: createElement("div", null, el) })); });
  await esperar();
}

/* ───────── o servidor de mentira ───────── */
const chamadas: { url: string; metodo: string; corpo: any }[] = [];
const servidor = { os: null as any, sugestao: null as any };
const VISITA = {
  id: "at-1", status: "AGENDADA", dataAgendada: "2026-11-17T15:00:00.000Z", semHorario: true,
  tipoOs: { id: "t1", nome: "Preventiva PMOC" }, tecnico: { id: "tc1", nome: "Rui Campos" }, equipe: { id: "eq1", nome: "Alfa" },
  tecnicosEquipe: [{ tecnico: { id: "tc2", nome: "Lia Prado" } }],
  equipamentos: [{ equipamento: { id: "eqp1", nome: "Split sala 3", marca: "Marca X", modelo: "M1", patrimonio: "PAT-001" } }],
};
const OS = {
  id: "a1", numero: "OS-0147", chamadoNumero: null, status: "AGENDADA", prioridade: "NORMAL", responsavelId: null, responsavel: null,
  previsaoConclusao: "2026-11-17T15:00:00.000Z", prazoExecucao: null, descricao: "Preventiva mensal (fictícia)", observacoes: "",
  cliente: { id: "c1", nome: "Clínica Exemplo Ltda", nomeFantasia: "Clínica Exemplo" },
  unidade: { id: "u1", nome: "Matriz", cidade: "Campinas", estado: "SP" },
  equipamento: null, atividades: [VISITA],
};
const json = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status, headers: { "Content-Type": "application/json" } });
beforeEach(() => {
  chamadas.length = 0;
  servidor.os = OS;
  servidor.sugestao = { hora: { hora: "08:30", motivo: "primeiro horário livre do técnico no expediente (08:00–18:00)" }, prazo: { dias: 2, data: "2026-11-19", motivo: "média de 2 dias em 12 OS deste tipo" } };
  nav.push.mockReset(); nav.refresh.mockReset();
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const u = String(url), metodo = init?.method ?? "GET";
    const corpo = init?.body ? JSON.parse(String(init.body)) : null;
    chamadas.push({ url: u, metodo, corpo });
    if (u.startsWith("/api/usuarios")) return json([{ id: "u9", nome: "Ana Souza" }]);
    if (u.startsWith("/api/ordens/a1/sugestao")) return json(servidor.sugestao);
    if (u.startsWith("/api/tipos-os") || u.startsWith("/api/tecnicos") || u.startsWith("/api/equipes") || u.startsWith("/api/veiculos")) return json([]);
    if (metodo === "GET") return json({ ...servidor.os, trava: null });
    if (metodo === "PUT") return json({ ...servidor.os, ...corpo });
    if (metodo === "PATCH") return json({ ok: true });
    return json({}, 404);
  }));
});
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); vi.unstubAllGlobals(); document.body.innerHTML = ""; });

const CELULAS = Array.from({ length: 7 }, (_, i) => ({ dateKey: `2026-11-${15 + i}`, dayNum: 15 + i, inMonth: true, isToday: false, rowIndex: 0 }));
const OPCOES = { clientes: [{ value: "c1", label: "Clínica Exemplo" }], tiposOs: [], tecnicos: [], unidades: [] };
const card = (id: string, dia: string, extra: Record<string, unknown> = {}) => ({
  chave: `${id}:${dia}`, id, numero: "OS-0147", origem: "RECORRENTE", atividadeId: "at-1", clienteId: "c1", tecnicoId: null, tipoOsId: null,
  clienteCurto: "Clínica Exemplo", clienteCompleto: "Clínica Exemplo Ltda", unidadeId: null, unidade: null, tipoOs: null, hora: null,
  dataFmt: "17/11/2026", tecnicoNome: null, tecnicoAvatar: null, status: "AGENDADA", prioridade: "NORMAL", atrasada: false, ...extra,
});
async function abrirCalendario(eventos: Record<string, unknown[]>) {
  const { CalendarioGrid } = await import("@/components/calendario/calendario-grid");
  await montar(createElement(CalendarioGrid, { celulas: CELULAS, eventosPorDia: eventos, opcoes: OPCOES } as any));
}
const cartao = (dia: string) => $(`[data-dia="${dia}"] [data-cartao-os]`);
const gaveta = () => $("[data-editar-os]");
const escritas = () => chamadas.filter((c) => c.metodo !== "GET");
const SEM_HORARIO = { "2026-11-17": [card("a1", "2026-11-17")] };

describe("Gaveta da OS/visita — a ordem de quem agenda", () => {
  it("cliente/local, equipamentos, responsável/equipe, dia, hora, prazo, tipo, observações — e prioridade/descrição no fim", async () => {
    await abrirCalendario(SEM_HORARIO);
    await clicar(cartao("2026-11-17"));
    const ordem = ["[data-cliente-os]", "[data-equipamentos-os]", "[data-responsavel-os]", "[data-dia-os]", "[data-hora-os]", "[data-prazo-os]", "[data-tipo-os]", "[data-observacoes-os]", "[data-prioridade-os]", "[data-descricao-os]"]
      .map((sel) => { const el = $(sel, gaveta()!); expect(el, sel).toBeTruthy(); return el!; });
    for (let i = 1; i < ordem.length; i++) {
      expect(ordem[i - 1].compareDocumentPosition(ordem[i]) & Node.DOCUMENT_POSITION_FOLLOWING, `${i - 1} antes de ${i}`).toBeTruthy();
    }
    // só leitura, com os links
    expect(txt($("[data-cliente-os]"))).toContain("Clínica Exemplo · Matriz — Campinas/SP");
    expect($<HTMLAnchorElement>("[data-link-cliente-os]")!.getAttribute("href")).toBe("/clientes/c1");
    expect($$("[data-equipamento-os]").map(txt)).toEqual(["PAT-001 · Split sala 3"]);
    expect($<HTMLAnchorElement>("[data-equipamento-os]")!.getAttribute("href")).toBe("/equipamentos/eqp1");
    expect(txt($("[data-equipe-visita]"))).toBe("Na visita: Rui Campos, Lia Prado · Equipe Alfa");
    expect(txt($("[data-tipo-os]"))).toContain("Preventiva PMOC");
    expect(txt($("[data-mais-detalhes-os] legend"))).toBe("Mais detalhes");
    // a "Data prevista" não é mais um campo da gaveta (um jeito só de mudar o dia)
    expect($("input[aria-label='Data prevista']")).toBeNull();
  });
});

describe("Visita sem horário — a sugestão de horário (nunca gravada sozinha)", () => {
  it("abre com a hora vazia ('sem horário') e a sugestão; clicar preenche e NADA vai ao servidor até o Salvar", async () => {
    await abrirCalendario(SEM_HORARIO);
    await clicar(cartao("2026-11-17"));
    const hora = $<HTMLInputElement>('input[aria-label="Hora da visita"]')!;
    expect(hora.value).toBe("");
    expect(hora.placeholder).toBe("sem horário");
    const pedido = chamadas.find((c) => c.url.startsWith("/api/ordens/a1/sugestao"));
    expect(pedido?.url).toBe("/api/ordens/a1/sugestao?data=2026-11-17&atividadeId=at-1");
    expect(txt($("[data-sugestao-hora]"))).toContain("Usar 08:30");
    expect(txt($("[data-sugestao-hora]"))).toContain("primeiro horário livre do técnico");

    await clicar($("[data-sugestao-hora]"));
    expect(hora.value).toBe("08:30");
    expect($("[data-sugestao-hora]"), "preenchido: a sugestão some").toBeNull();
    expect(escritas(), "só preencheu").toEqual([]);

    await clicar($("[data-salvar-os]"));
    expect(escritas()).toEqual([{ url: "/api/ordens/a1", metodo: "PATCH", corpo: { data: "2026-11-17", hora: "08:30", atividadeId: "at-1", antes: { agenda: "2026-11-17 " } } }]);
    expect(txt($('[data-dia="2026-11-17"] [data-hora-card]'))).toBe("08:30");
  });

  it("sem clicar na sugestão, mudar só o dia NÃO exige hora: o PATCH vai sem hora e a visita continua sem horário", async () => {
    await abrirCalendario(SEM_HORARIO);
    await clicar(cartao("2026-11-17"));
    await digitar($('input[aria-label="Dia da visita"]'), "19/11/2026");
    await clicar($("[data-salvar-os]"));
    expect(escritas()).toEqual([{ url: "/api/ordens/a1", metodo: "PATCH", corpo: { data: "2026-11-19", atividadeId: "at-1", antes: { agenda: "2026-11-17 " } } }]);
    expect(txt($('[data-dia="2026-11-19"] [data-hora-card]'))).toBe("sem horário");
  });

  it("24/12, celular: mudar o dia oferece o motivo, que vai no mesmo PATCH; sem mudar o dia, o campo não aparece", async () => {
    await abrirCalendario(SEM_HORARIO);
    await clicar(cartao("2026-11-17"));
    expect($("[data-motivo-reagendar]")).toBeNull();
    await digitar($('input[aria-label="Dia da visita"]'), "19/11/2026");
    const motivo = $<HTMLSelectElement>("[data-motivo-reagendar]")!;
    expect(motivo.closest(".lg\\:hidden"), "o computador fica como está").toBeTruthy();
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(motivo, "Cliente não estava no local"); motivo.dispatchEvent(new Event("change", { bubbles: true })); });
    await clicar($("[data-salvar-os]"));
    expect(escritas()).toEqual([{ url: "/api/ordens/a1", metodo: "PATCH", corpo: { data: "2026-11-19", atividadeId: "at-1", antes: { agenda: "2026-11-17 " }, motivo: "Cliente não estava no local" } }]);
  });

  it("visita com hora marcada não mostra sugestão de horário", async () => {
    await abrirCalendario({ "2026-11-17": [card("a1", "2026-11-17", { hora: "09:00" })] });
    await clicar(cartao("2026-11-17"));
    expect($<HTMLInputElement>('input[aria-label="Hora da visita"]')!.value).toBe("09:00");
    expect($("[data-sugestao-hora]")).toBeNull();
  });

  it("o servidor não sugere nada (sem expediente no dia): nenhum botão, e a gaveta segue normal", async () => {
    servidor.sugestao = { hora: null, prazo: null };
    await abrirCalendario(SEM_HORARIO);
    await clicar(cartao("2026-11-17"));
    expect($("[data-sugestao-hora]")).toBeNull();
    expect($("[data-sugestao-prazo]")).toBeNull();
  });
});

describe("Prazo — a sugestão pela média do tipo e o calendário no mês da visita", () => {
  it("'Usar 19/11' preenche o prazo (dia da visita + a média) e só o Salvar grava", async () => {
    await abrirCalendario(SEM_HORARIO);
    await clicar(cartao("2026-11-17"));
    expect(txt($("[data-sugestao-prazo]"))).toBe("Usar 19/11 (média de 2 dias em 12 OS deste tipo)");
    await clicar($("[data-sugestao-prazo]"));
    expect($<HTMLInputElement>('input[aria-label="Prazo para concluir"]')!.value).toBe("19/11/2026");
    expect($("[data-sugestao-prazo]"), "já é o sugerido").toBeNull();
    expect(escritas()).toEqual([]);
    await clicar($("[data-salvar-os]"));
    expect(escritas()).toEqual([{ url: "/api/ordens/a1", metodo: "PUT", corpo: { prazoExecucao: "2026-11-19", antes: expect.objectContaining({ prazoExecucao: "" }) } }]);
  });

  it("a sugestão acompanha o dia: mudou o dia da visita, o prazo sugerido anda junto", async () => {
    await abrirCalendario(SEM_HORARIO);
    await clicar(cartao("2026-11-17"));
    await digitar($('input[aria-label="Dia da visita"]'), "20/11/2026");
    expect(txt($("[data-sugestao-prazo]"))).toContain("Usar 22/11");
  });

  it("o calendário do prazo abre no mês da visita (campo vazio), com o dia da visita marcado; Esc fecha SÓ o calendário", async () => {
    await abrirCalendario(SEM_HORARIO);
    await clicar(cartao("2026-11-17"));
    await clicar($("[data-prazo-os] [data-abrir-calendario]"));
    const pop = $("[data-calendario-popover]")!;
    expect(pop.getAttribute("role")).toBe("dialog");
    expect(txt($("[data-mes-calendario]", pop))).toBe("Novembro de 2026");
    const marcado = $('[data-dia-destaque]', pop)!;
    expect(marcado.getAttribute("data-dia-calendario")).toBe("2026-11-17");
    expect(marcado.getAttribute("aria-current")).toBe("date");
    expect(marcado.getAttribute("aria-label")).toContain("17 de novembro de 2026, dia da visita");
    await tecla(document.activeElement ?? pop, "Escape");
    expect($("[data-calendario-popover]")).toBeNull();
    expect(gaveta(), "a gaveta continua aberta").toBeTruthy();
  });
});

describe("InputData — o calendário da casa (só com referencia/destaque)", () => {
  async function campo(props: Record<string, unknown>) {
    const { InputData } = await import("@/components/ui/input-data");
    const onChange = vi.fn();
    await montar(createElement(InputData, { "aria-label": "Prazo", value: "", onChange, ...props }));
    return onChange;
  }

  it("abre no mês da referência, anda de mês, e escolher um dia preenche dd/mm/aaaa e fecha", async () => {
    const onChange = await campo({ referencia: "2027-01-10", destaque: "2027-01-10" });
    await clicar($("[data-abrir-calendario]"));
    expect($("[data-abrir-calendario]")!.getAttribute("aria-expanded")).toBe("true");
    expect(txt($("[data-mes-calendario]"))).toBe("Janeiro de 2027");
    await clicar($("[data-mes-seguinte]"));
    expect(txt($("[data-mes-calendario]"))).toBe("Fevereiro de 2027");
    await clicar($("[data-mes-anterior]"));
    await clicar($('[data-dia-calendario="2027-01-15"]'));
    expect(onChange).toHaveBeenLastCalledWith("2027-01-15");
    expect($<HTMLInputElement>("[data-input-data]")!.value).toBe("15/01/2027");
    expect($("[data-calendario-popover]")).toBeNull();
  });

  it("as setas andam pelos dias (virando o mês) e Enter/clique escolhe", async () => {
    const onChange = await campo({ referencia: "2026-11-30" });
    await clicar($("[data-abrir-calendario]"));
    expect((document.activeElement as HTMLElement).getAttribute("data-dia-calendario")).toBe("2026-11-30");
    await tecla(document.activeElement!, "ArrowRight");
    expect(txt($("[data-mes-calendario]"))).toBe("Dezembro de 2026");
    expect((document.activeElement as HTMLElement).getAttribute("data-dia-calendario")).toBe("2026-12-01");
    await clicar(document.activeElement);
    expect(onChange).toHaveBeenLastCalledWith("2026-12-01");
  });

  it("com valor, abre no mês do valor (não no da referência); clique fora fecha", async () => {
    await campo({ value: "2026-03-05", referencia: "2026-11-17", destaque: "2026-11-17" });
    await clicar($("[data-abrir-calendario]"));
    expect(txt($("[data-mes-calendario]"))).toBe("Março de 2026");
    await act(async () => { document.body.dispatchEvent(new MouseEvent("mousedown", { bubbles: true })); });
    await esperar();
    expect($("[data-calendario-popover]")).toBeNull();
  });

  it("sem referencia/destaque: o calendário do aparelho, como sempre (sem balão)", async () => {
    await campo({});
    const nativo = $<HTMLInputElement>('input[type="date"]')!;
    expect(nativo).toBeTruthy();
    const showPicker = vi.fn();
    (nativo as any).showPicker = showPicker;
    await clicar($("[data-abrir-calendario]"));
    expect(showPicker).toHaveBeenCalled();
    expect($("[data-calendario-popover]")).toBeNull();
  });
});

describe("OS sem visita — o Dia agendado (a antiga data prevista) é o único campo de dia", () => {
  const SEM_VISITA = { "2026-11-18": [card("a1", "2026-11-18", { atividadeId: null, hora: null })] };

  it("mudar dia e hora vai pelo PATCH do reagendar, sem atividade", async () => {
    servidor.os = { ...OS, atividades: [], previsaoConclusao: "2026-11-18T00:00:00.000Z" };
    await abrirCalendario(SEM_VISITA);
    await clicar(cartao("2026-11-18"));
    expect($("[data-visita-gaveta]")).toBeNull();
    expect($<HTMLInputElement>('input[aria-label="Dia agendado"]')!.value).toBe("18/11/2026");
    await digitar($('input[aria-label="Dia agendado"]'), "20/11/2026");
    await digitar($('input[aria-label="Hora agendada"]'), "10:00");
    await clicar($("[data-salvar-os]"));
    expect(escritas()).toEqual([{ url: "/api/ordens/a1", metodo: "PATCH", corpo: { data: "2026-11-20", hora: "10:00", antes: { agenda: "2026-11-18 " } } }]);
  });

  it("apagar o dia tira a OS da agenda (PUT previsaoConclusao: null)", async () => {
    servidor.os = { ...OS, atividades: [], previsaoConclusao: "2026-11-18T00:00:00.000Z" };
    await abrirCalendario(SEM_VISITA);
    await clicar(cartao("2026-11-18"));
    await digitar($('input[aria-label="Dia agendado"]'), "");
    await clicar($("[data-salvar-os]"));
    expect(escritas()).toEqual([{ url: "/api/ordens/a1", metodo: "PUT", corpo: { previsaoConclusao: null, antes: expect.any(Object) } }]);
  });

  it("OS com visita agendada (fora do período): o dia segue a última visita e não se muda por aqui", async () => {
    await abrirCalendario(SEM_VISITA);
    await clicar(cartao("2026-11-18"));
    expect($<HTMLInputElement>('input[aria-label="Dia agendado"]')!.disabled).toBe(true);
    expect($<HTMLInputElement>('input[aria-label="Hora agendada"]')!.disabled).toBe(true);
  });
});

describe("O cartão do calendário — a hora à vista, ou 'sem horário'", () => {
  it("'sem horário' no cartão, na lista do dia e no balão; e fica DEPOIS dos que têm hora", async () => {
    const { CalendarioGrid } = await import("@/components/calendario/calendario-grid");
    await montar(createElement(CalendarioGrid, {
      celulas: CELULAS, opcoes: OPCOES,
      eventosPorDia: { "2026-11-17": [card("a1", "2026-11-17", { hora: "09:00", clienteCurto: "Padaria Fictícia" }), card("a2", "2026-11-17")] },
    } as any));
    const horas = $$('[data-dia="2026-11-17"] [data-hora-card]');
    expect(horas.map(txt)).toEqual(["09:00", "sem horário"]);
    expect(horas[1].hasAttribute("data-sem-horario")).toBe(true);
    expect(horas[0].className).toContain("font-semibold");
    expect($$('[data-dia="2026-11-17"] [data-hora-card]').some((h) => /12:00|--:--/.test(txt(h)))).toBe(false);
    await clicar($('[data-dia-mobile="2026-11-17"]'));
    expect($$("[data-hora-lista]").map(txt)).toEqual(["09:00", "sem horário"]);
  });

  // Agenda (anotação do Edione, 07/12): as OS antigas sem hora ficam no grupo "A definir horário", sem regravar nada
  it("o grupo 'A definir horário' aparece uma vez, depois das com hora, no dia e na lista do dia; sem elas, não aparece", async () => {
    const { CalendarioGrid } = await import("@/components/calendario/calendario-grid");
    await montar(createElement(CalendarioGrid, {
      celulas: CELULAS, opcoes: OPCOES,
      eventosPorDia: {
        "2026-11-17": [card("a2", "2026-11-17"), card("a1", "2026-11-17", { hora: "09:00" }), card("a3", "2026-11-17")],
        "2026-11-18": [card("b1", "2026-11-18", { hora: "10:00" })],
      },
    } as any));
    const dia = $('[data-dia="2026-11-17"]')!;
    const grupos = dia.querySelectorAll("[data-grupo-a-definir]");
    expect(grupos.length).toBe(1);
    expect(txt(grupos[0] as HTMLElement)).toBe("A definir horário");
    // O título vem depois do cartão das 09:00 e antes dos dois sem hora
    const ordem = Array.from(dia.querySelectorAll("[data-hora-card], [data-grupo-a-definir]")).map((e) => txt(e as HTMLElement));
    expect(ordem).toEqual(["09:00", "A definir horário", "sem horário", "sem horário"]);
    expect($('[data-dia="2026-11-18"] [data-grupo-a-definir]')).toBeNull();
    await clicar($('[data-dia-mobile="2026-11-17"]'));
    expect($$("[role=dialog] [data-grupo-a-definir]")).toHaveLength(1);
    expect($$("[role=dialog] [data-hora-lista], [role=dialog] [data-grupo-a-definir]").map(txt)).toEqual(["09:00", "A definir horário", "sem horário", "sem horário"]);
  });
});

describe("O painel de Atividades da OS — 'sem horário' também", () => {
  it("a visita só com o dia mostra a data e 'sem horário' (nunca o 12:00 gravado); a com hora mostra a hora", async () => {
    const { OsAtividades } = await import("@/components/os/os-atividades");
    const base = { titulo: "Preventiva", status: "AGENDADA", prazo: null, duracaoMin: null, observacao: null, resumo: null, tipoOs: null, tipoOsId: null,
      tecnicoId: null, tecnico: null, equipe: null, tecnicosEquipe: [], veiculo: null, equipamentos: [], respostas: [] };
    await montar(createElement(OsAtividades, { osId: "os1", atividades: [
      { ...base, id: "x1", dataAgendada: "2026-11-17T15:00:00.000Z", semHorario: true },
      { ...base, id: "x2", dataAgendada: "2026-11-18T12:30:00.000Z", semHorario: false },
    ], clienteId: "c1", unidadeId: null } as any));
    expect($$("[data-agendada-atividade]").map(txt)).toEqual(["17/11/2026 · sem horário", "18/11/2026 às 09:30"]);
  });
});
