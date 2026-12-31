// @vitest-environment happy-dom
/**
 * PORTAL – RODADA 2 (D) — aceitar o chamado NA GAVETA de Solicitações, num DOM de verdade (dados fictícios):
 *  - "Aceitar" não sai da tela: a gaveta se alarga (no celular, tela cheia) e mostra o agendamento no padrão das
 *    outras gavetas (o mesmo bloco de dia/hora da gaveta Editar OS, o mesmo seletor de quem executa);
 *  - vem preenchido: prioridade da urgência do cliente, tipo de OS sugerido pelo tipo do problema, equipamento do
 *    cliente e o CONTRATO pela regra (travado / escolher com sugestão / sem contrato);
 *  - sem dia, hora ou quem executa não envia (cada erro no campo); "Aceitar e agendar" manda tudo, tira da lista e avisa;
 *  - mudar a prioridade avisa que fica no histórico; erro do servidor fica no painel; Voltar e Esc voltam à lista;
 *  - a MESMA regra de contrato na tela Nova OS.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesTotais } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 30_000 });
const nav = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push, refresh: nav.refresh, replace: nav.replace, back: () => {} }),
  usePathname: () => "/calendario", useSearchParams: () => new URLSearchParams(""),
}));
const avisos = vi.hoisted(() => ({ toast: vi.fn() }));
vi.mock("@/components/ui/avisos", async (original) => ({ ...(await original<object>()), toast: avisos.toast, confirmar: vi.fn(async () => true) }));

let root: Root | undefined, caixa: HTMLDivElement;
const $ = <T extends Element = HTMLElement>(sel: string) => document.querySelector(sel) as T | null;
const $$ = (sel: string) => [...document.querySelectorAll(sel)] as HTMLElement[];
const txt = (el: Element | null | undefined) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const esperar = () => act(async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0)); });
const clicar = async (el: Element | null) => { expect(el, "elemento para clicar").toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
async function digitar(el: Element | null, v: string) {
  expect(el, "campo").toBeTruthy();
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  await act(async () => { Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, v); el!.dispatchEvent(new Event("input", { bubbles: true })); });
  await esperar();
}
async function escolher(el: Element | null, v: string) {
  expect(el, "select").toBeTruthy();
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(el, v); el!.dispatchEvent(new Event("change", { bubbles: true })); });
  await esperar();
}

const LISTA = [
  { id: "s1", numero: "CHM-1", canal: "Portal do cliente", prioridade: "ALTA", descricao: "[Vazando água / pingando] Split da recepção pingando", criadoEm: "2026-12-03T12:00:00.000Z", urgenciaCliente: "Urgente: Equipamento parado", cliente: "Clínica Fictícia", endereco: "Matriz", equipamento: "Split recepção", contato: null, fotos: 0 },
  { id: "s2", numero: "CHM-2", canal: "Portal do cliente", prioridade: "NORMAL", descricao: "Barulho no split", criadoEm: "2026-12-03T13:00:00.000Z", urgenciaCliente: null, cliente: "Clínica Fictícia", endereco: "Anexo", equipamento: null, contato: null, fotos: 0 },
];
const ACEITE_S1 = {
  id: "s1", numero: "CHM-1", cliente: "Clínica Fictícia", unidadeId: "un1", unidade: "Matriz",
  descricao: "[Vazando água / pingando] Split da recepção pingando", descricaoOriginal: "[Vazando água / pingando] Split da recepção pingando",
  observacoes: null, prioridade: "ALTA", urgenciaCliente: "Urgente: Equipamento parado", tipoProblema: "Vazando água / pingando", tipoOsSugeridoId: "to1",
  equipamentoId: "eq9", equipamentos: [{ id: "eq9", nome: "Split recepção" }, { id: "eq8", nome: "Split sala 2" }],
  contrato: { modo: "travado", contratoId: "ct1", opcoes: [{ id: "ct1", numero: "CT-38" }] },
};
const ACEITE_S2 = {
  ...ACEITE_S1, id: "s2", numero: "CHM-2", unidadeId: "un2", unidade: "Anexo", descricao: "Barulho no split", descricaoOriginal: "Barulho no split",
  prioridade: "NORMAL", urgenciaCliente: null, tipoProblema: null, tipoOsSugeridoId: null, equipamentoId: null, equipamentos: [],
  contrato: { modo: "escolher", contratoId: "ct2", opcoes: [{ id: "ct1", numero: "CT-38" }, { id: "ct2", numero: "CT-40" }] },
};

/** CAL-03: os tipos ativos chegam da página do calendário (a gaveta não busca /api/tipos-os) */
const TIPOS_ATIVOS = [{ id: "to1", nome: "Corretiva" }, { id: "to2", nome: "Preventiva" }];

let respostas: Record<string, { status: number; corpo: unknown }>;
const chamadas: { url: string; metodo: string; corpo: any }[] = [];
beforeEach(() => {
  chamadas.length = 0; nav.refresh.mockClear(); avisos.toast.mockClear();
  window.localStorage.clear();
  respostas = {
    "/api/solicitacoes/contador": { status: 200, corpo: { total: 2, maisRecenteEm: LISTA[1].criadoEm } },
    "/api/solicitacoes": { status: 200, corpo: LISTA },
    "/api/solicitacoes/s1/aceite": { status: 200, corpo: ACEITE_S1 },
    "/api/solicitacoes/s2/aceite": { status: 200, corpo: ACEITE_S2 },
    "POST /api/solicitacoes/s1/aceitar": { status: 200, corpo: { ok: true, id: "s1", numero: "CHM-1", data: "2026-12-10" } },
    "/api/tecnicos": { status: 200, corpo: [{ id: "t1", nome: "Caio", competencias: [{ id: "to1" }, { id: "to2" }] }] },
    "/api/equipes": { status: 200, corpo: [{ id: "eq1", nome: "Alfa", cor: null, liderId: "t1", membroIds: ["t1"] }] },
    "/api/veiculos": { status: 200, corpo: [] },
    "/api/contratos": { status: 200, corpo: [] },
    "/api/clientes": { status: 200, corpo: [{ id: "c1", nome: "Clínica Fictícia" }] },
    "/api/unidades": { status: 200, corpo: [{ id: "un1", nome: "Matriz" }, { id: "un2", nome: "Anexo" }] },
  };
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const metodo = String(init.method ?? "GET");
    chamadas.push({ url, metodo, corpo: init.body ? JSON.parse(String(init.body)) : null });
    const chave = Object.keys(respostas).filter((k) => { const [m, u] = k.includes(" ") ? k.split(" ") : ["GET", k]; return m === metodo && url.startsWith(u); })
      .sort((a, b) => b.length - a.length)[0];
    const r = chave ? respostas[chave] : { status: 200, corpo: {} };
    return new Response(JSON.stringify(r.corpo), { status: r.status, headers: { "Content-Type": "application/json" } });
  }));
});
afterEach(async () => { await act(async () => root?.unmount()); root = undefined; caixa?.remove(); vi.unstubAllGlobals(); document.body.innerHTML = ""; });

async function montarGaveta(props: Record<string, unknown> = {}) {
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  const { SolicitacoesGaveta } = await import("@/components/calendario/solicitacoes-gaveta");
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  await act(async () => {
    root!.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes: permissoesTotais(), children: createElement(SolicitacoesGaveta, { totalInicial: 2, tiposOs: TIPOS_ATIVOS, ...props, children: createElement("div", { "data-calendario": "" }, "calendário") }) }));
  });
  await esperar();
  await clicar($("[data-gaveta-aba]"));
}
const aceitarDe = (id: string) => clicar($(`[data-aceitar-solicitacao="${id}"]`));
const post = () => chamadas.find((c) => c.metodo === "POST");
const escolherEquipe = async () => { await clicar($("[data-seletor-equipe] button")); await clicar($('[data-opcao-equipe="eq1"]')); };

describe("aceitar na gaveta de Solicitações", () => {
  it("outra visita entrou no horário com a tela aberta: diz qual e só agenda assim mesmo no segundo toque", async () => {
    await montarGaveta(); await aceitarDe("s1"); await escolherEquipe();
    respostas["POST /api/solicitacoes/s1/aceitar"] = { status: 409, corpo: { erro: "Conflito de horário: OS-9 às 10:00.", codigo: "CONFLITO", conflitos: ["OS-9 às 10:00"], ids: ["v9"] } };
    expect(txt($("[data-aceitar-e-agendar]"))).toBe("Aceitar e agendar");
    await clicar($("[data-aceitar-e-agendar]"));
    expect(txt($("[data-aceite-gaveta]"))).toContain("Conflito de horário: OS-9 às 10:00.");
    expect(txt($("[data-aceitar-e-agendar]"))).toBe("Agendar assim mesmo");
    respostas["POST /api/solicitacoes/s1/aceitar"] = { status: 200, corpo: { ok: true } };
    await clicar($("[data-aceitar-e-agendar]"));
    expect(chamadas.filter((c) => c.metodo === "POST").map((c) => c.corpo.conflitosVistos)).toEqual([[], ["v9"]]);
    expect($("[data-aceite-gaveta]")).toBeNull();
  });

  it("Aceitar não sai da tela: a gaveta se alarga (tela cheia no celular) e mostra o agendamento já preenchido", async () => {
    await montarGaveta();
    expect($$("[data-solicitacao]")).toHaveLength(2);
    await aceitarDe("s1");
    expect(nav.push).not.toHaveBeenCalled();
    const gaveta = $("[data-gaveta]")!;
    expect(gaveta.getAttribute("data-gaveta-aceitando")).toBe("s1");
    expect(gaveta.className).toContain("md:w-[42rem]");
    expect(gaveta.className).toContain("md:transition-[width]");
    expect(gaveta.className).toContain("h-[100dvh]");
    expect($$("[data-solicitacao]")).toHaveLength(0);
    // o MESMO bloco de dia/hora da gaveta Editar OS e o MESMO seletor de quem executa
    expect(txt($("[data-aceite-gaveta] [data-agenda-os] legend"))).toBe("Agendamento do atendimento");
    expect($('input[aria-label="Dia"]')).toBeTruthy();
    expect($('input[aria-label="Hora"]')).toBeTruthy();
    expect($("[data-aceite-gaveta] [data-seletor-execucao]")).toBeTruthy();
    // o tipo de OS vem ANTES de quem executa (ele filtra quem tem a competência)
    expect($("[data-tipo-os-aceite]")!.compareDocumentPosition($("[data-aceite-gaveta] [data-seletor-execucao]")!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // preenchido: prioridade da urgência, tipo de OS sugerido, equipamento do cliente, contrato travado
    expect($<HTMLSelectElement>("[data-prioridade-aceite]")!.value).toBe("ALTA");
    expect(txt($("[data-aceite-gaveta] [data-urgencia-cliente]"))).toBe("Cliente informou: Urgente: Equipamento parado");
    expect($<HTMLSelectElement>("[data-tipo-os-aceite]")!.value).toBe("to1");
    expect([...$<HTMLSelectElement>("[data-tipo-os-aceite]")!.options].map((o) => o.text)).toEqual(["Sem tipo", "Corretiva", "Preventiva"]);
    expect(chamadas.some((c) => c.url.startsWith("/api/tipos-os")), "os tipos vêm da página").toBe(false);
    expect(txt($("[data-tipo-os-sugerido]"))).toBe("Sugerido por “Vazando água / pingando”: Corretiva");
    expect(txt($("[data-equipamento-aceite]"))).toContain("Split recepção");
    expect($("[data-equipamento-do-cliente]")).toBeTruthy();
    expect(txt($("[data-contrato-travado]"))).toMatch(/^CT-38\s*· único contrato vigente deste local$/);
    expect($("[data-contrato-escolher]")).toBeNull();
    expect($("[data-aviso-reclassificar]")).toBeNull();
  });

  it("sem dia, hora ou quem executa não envia: cada erro no seu campo", async () => {
    await montarGaveta();
    await aceitarDe("s1");
    await digitar($('input[aria-label="Dia"]'), "");
    await digitar($('input[aria-label="Hora"]'), "");
    await clicar($("[data-aceitar-e-agendar]"));
    expect(post()).toBeUndefined();
    const erro = (nome: string) => txt($(`[data-campo-nome="${nome}"]`));
    expect(erro("dataHora")).toContain("Escolha o dia do atendimento.");
    expect(erro("horaAceite")).toContain("Escolha a hora do atendimento.");
    expect(erro("execucao")).toContain("Escolha quem executa");
  });

  it("mostra quem está livre e perto na hora escolhida; um toque põe em Quem executa e a lista some", async () => {
    respostas["/api/despacho/livres"] = { status: 200, corpo: { livres: 1, opcoes: [{ id: "t1", nome: "Caio", texto: "Livre, a 2,3 km", livre: true, km: 2.3, noDia: 1 }] } };
    await montarGaveta();
    await aceitarDe("s1");
    await act(async () => { await new Promise((r) => setTimeout(r, 350)); });
    expect(chamadas.find((c) => c.url.startsWith("/api/despacho/livres"))?.url).toMatch(/tipo=to1&unidade=un1/);
    await clicar($("[data-escolher-livre='t1']"));
    expect($("[data-quem-esta-livre]")).toBeNull();
    await clicar($("[data-aceitar-e-agendar]"));
    expect(post()?.corpo).toMatchObject({ tecnicoIds: ["t1"], tipoOsId: "to1" });
  });

  it("24/12: abre com o dia de hoje e a hora sugerida, como na Nova OS; falta só quem executa", async () => {
    await montarGaveta();
    await aceitarDe("s1");
    expect($<HTMLInputElement>('input[aria-label="Dia"]')!.value).toMatch(/^\d{2}\/\d{2}\/\d{4}$/);
    expect($<HTMLInputElement>('input[aria-label="Hora"]')!.value).toMatch(/^\d{2}:\d{2}$/);
    await escolherEquipe();
    await clicar($("[data-aceitar-e-agendar]"));
    expect(post()?.corpo.dataHora).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
  });

  it("Aceitar e agendar manda tudo pela rota de sempre, tira da lista, avisa e o calendário recarrega; reclassificar avisa antes", async () => {
    await montarGaveta();
    await aceitarDe("s1");
    await digitar($('input[aria-label="Dia"]'), "10/12/2026");
    await digitar($('input[aria-label="Hora"]'), "09:30");
    await escolherEquipe();
    await escolher($("[data-prioridade-aceite]"), "NORMAL");
    expect(txt($("[data-aviso-reclassificar]"))).toBe("A reclassificação da urgência fica registrada no histórico.");
    await digitar($("[data-observacao-aceite]"), "Levar escada");
    await clicar($("[data-aceitar-e-agendar]"));
    expect(post()).toMatchObject({
      url: "/api/solicitacoes/s1/aceitar",
      corpo: {
        dataHora: "2026-12-10T09:30", prioridade: "NORMAL", tipoOsId: "to1", contratoId: "ct1", equipamentoId: "eq9", unidadeId: "un1",
        descricao: "[Vazando água / pingando] Split da recepção pingando", observacoes: "Levar escada", equipeId: "eq1", tecnicoIds: ["t1"],
      },
    });
    expect(avisos.toast).toHaveBeenCalledWith("Solicitação CHM-1 aceita e agendada para 10/12/2026 às 09:30.");
    expect(nav.refresh).toHaveBeenCalled();
    expect($("[data-gaveta]")!.getAttribute("data-gaveta-aceitando")).toBeNull();
    expect($$("[data-solicitacao]").map((a) => a.getAttribute("data-solicitacao"))).toEqual(["s2"]);
    expect(txt($("[data-gaveta-total]"))).toContain("1 pendente");
  });

  it("mais de um contrato: escolher, já com o sugerido; sem urgência do cliente, nada de aviso; Voltar e Esc voltam à lista", async () => {
    await montarGaveta();
    await aceitarDe("s2");
    const sel = $<HTMLSelectElement>("[data-contrato-escolher]")!;
    expect(sel.value).toBe("ct2");
    expect([...sel.options].map((o) => o.text)).toEqual(["Sem contrato", "CT-38", "CT-40 (sugerido)"]);
    expect(txt($("[data-contrato-dica]"))).toBe("Mais de um contrato vigente: sugerido o que cobre este local.");
    expect($<HTMLSelectElement>("[data-tipo-os-aceite]")!.value).toBe("");
    await escolher($("[data-prioridade-aceite]"), "ALTA");
    expect($("[data-aviso-reclassificar]")).toBeNull();
    await clicar($("[data-voltar-solicitacoes]"));
    expect($$("[data-solicitacao]")).toHaveLength(2);
    expect($("[data-gaveta]")!.className).not.toContain("md:w-[42rem]");
    await aceitarDe("s2");
    await act(async () => { window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })); });
    await esperar();
    expect($("[data-gaveta]"), "Esc no aceite não fecha a gaveta").toBeTruthy();
    expect($$("[data-solicitacao]")).toHaveLength(2);
  });

  it("sem contrato vigente: 'Sem contrato'; o servidor recusa (já tratada por outra pessoa): o erro fica no painel", async () => {
    respostas["/api/solicitacoes/s1/aceite"] = { status: 200, corpo: { ...ACEITE_S1, contrato: { modo: "sem-contrato", contratoId: null, opcoes: [] } } };
    respostas["POST /api/solicitacoes/s1/aceitar"] = { status: 409, corpo: { erro: "Esta solicitação já foi tratada (aceita ou recusada) por outra pessoa. Atualize a página." } };
    await montarGaveta();
    await aceitarDe("s1");
    expect(txt($("[data-sem-contrato]"))).toBe("Sem contrato");
    await digitar($('input[aria-label="Dia"]'), "10/12/2026");
    await digitar($('input[aria-label="Hora"]'), "09:30");
    await escolherEquipe();
    await clicar($("[data-aceitar-e-agendar]"));
    expect(post()!.corpo.contratoId).toBeNull();
    expect(txt($("[data-aceite-gaveta]"))).toContain("Esta solicitação já foi tratada (aceita ou recusada) por outra pessoa. Atualize a página.");
    expect($("[data-gaveta]")!.getAttribute("data-gaveta-aceitando")).toBe("s1");
    expect(avisos.toast).not.toHaveBeenCalled();
  });
});

describe("com as conversas do WhatsApp na mesma caixa (#393)", () => {
  const CONVERSA = {
    id: "wa1", titulo: "Recepção Fictícia", telefone: "+55 11 90000-0000", cliente: "Clínica Fictícia", previa: "O split parou de novo",
    ultimaMensagemEm: "2026-12-03T12:40:00.000Z", abertaEm: "2026-12-03T12:30:00.000Z", atendenteNome: null, minha: false, naoLida: true, aguardandoResposta: true,
  };
  it("os chamados e as conversas na ordem de chegada; aceitar na gaveta esconde as duas e, aceito, a conversa continua lá", async () => {
    respostas["/api/atendimento/caixa"] = { status: 200, corpo: [CONVERSA] };
    await montarGaveta({ totalInicial: 3, canalWhatsapp: true });
    const ordem = () => $$("[data-solicitacao], [data-solicitacao-whatsapp]").map((a) => a.getAttribute("data-solicitacao") ?? `wa:${a.getAttribute("data-solicitacao-whatsapp")}`);
    expect(ordem()).toEqual(["s1", "wa:wa1", "s2"]);
    expect(txt($("[data-gaveta-total]"))).toContain("portal, QR Code e WhatsApp");
    // a conversa não se aceita: abre no Atendimento
    expect($("[data-solicitacao-whatsapp] [data-aceitar-solicitacao]")).toBeNull();
    expect($("[data-solicitacao-whatsapp] [data-abrir-conversa]")!.getAttribute("href")).toBe("/atendimento?c=wa1");
    await aceitarDe("s1");
    expect($("[data-gaveta]")!.getAttribute("data-gaveta-aceitando")).toBe("s1");
    expect($$("[data-solicitacao], [data-solicitacao-whatsapp], [data-abrir-atendimento]")).toHaveLength(0);
    await digitar($('input[aria-label="Dia"]'), "10/12/2026");
    await digitar($('input[aria-label="Hora"]'), "09:30");
    await escolherEquipe();
    await clicar($("[data-aceitar-e-agendar]"));
    expect(post()!.url).toBe("/api/solicitacoes/s1/aceitar");
    expect(ordem()).toEqual(["wa:wa1", "s2"]);
    expect(txt($("[data-gaveta-total]"))).toContain("2 pendentes");
    expect($("[data-abrir-atendimento]")).toBeTruthy();
  });
});

describe("Loja de Módulos: Contratos desligado", () => {
  it("o aceite na gaveta não mostra o campo de contrato e manda contratoId nulo", async () => {
    respostas["/api/solicitacoes/s1/aceite"] = { status: 200, corpo: { ...ACEITE_S1, contrato: null } };
    await montarGaveta();
    await aceitarDe("s1");
    expect($("[data-contrato-travado], [data-contrato-escolher], [data-sem-contrato]")).toBeNull();
    expect([...document.querySelectorAll("label")].some((l) => txt(l) === "Contrato")).toBe(false);
    await digitar($('input[aria-label="Dia"]'), "10/12/2026");
    await digitar($('input[aria-label="Hora"]'), "09:30");
    await escolherEquipe();
    await clicar($("[data-aceitar-e-agendar]"));
    expect(post()!.corpo.contratoId).toBeNull();
  });
});

describe("a mesma regra de contrato na tela Nova OS", () => {
  async function montarNovaOs(url: string) {
    window.history.replaceState(null, "", url);
    const [{ PermissoesProvider }, { default: NovaOrdemPage }] = await Promise.all([
      import("@/components/providers/permissoes-provider"), import("@/app/(dashboard)/ordens/nova/page"),
    ]);
    caixa = document.createElement("div");
    document.body.appendChild(caixa);
    root = createRoot(caixa);
    await act(async () => { root!.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes: permissoesTotais(), children: createElement(NovaOrdemPage) })); });
    await esperar();
  }
  const pedidos = () => chamadas.filter((c) => c.url.startsWith("/api/contratos/atendimento")).map((c) => c.url);

  it("um só vigente: preenchido e travado (e o 'Chamado do cliente' aparece, porque há contrato)", async () => {
    respostas["/api/contratos/atendimento"] = { status: 200, corpo: { modo: "travado", contratoId: "ct1", opcoes: [{ id: "ct1", numero: "CT-38" }] } };
    await montarNovaOs("/ordens/nova?clienteId=c1");
    expect(pedidos()).toEqual(["/api/contratos/atendimento?clienteId=c1"]);
    expect(txt($("[data-contrato-travado]"))).toMatch(/^CT-38\s*· único vigente$/);
    expect($("[data-e-chamado]")).toBeTruthy();
  });

  it("mais de um: escolher com o sugerido marcado; nenhum: 'Sem contrato'; a rota falhou: a lista de antes", async () => {
    respostas["/api/contratos/atendimento"] = { status: 200, corpo: { modo: "escolher", contratoId: "ct2", opcoes: [{ id: "ct1", numero: "CT-38" }, { id: "ct2", numero: "CT-40" }] } };
    await montarNovaOs("/ordens/nova?clienteId=c1");
    const sel = $<HTMLSelectElement>("[data-contrato-escolher]")!;
    expect(sel.value).toBe("ct2");
    expect([...sel.options].map((o) => o.text)).toEqual(["Sem contrato", "CT-38", "CT-40 (sugerido)"]);
    await act(async () => root!.unmount()); caixa.remove(); chamadas.length = 0;

    respostas["/api/contratos/atendimento"] = { status: 200, corpo: { modo: "sem-contrato", contratoId: null, opcoes: [] } };
    await montarNovaOs("/ordens/nova?clienteId=c1");
    expect(txt($("[data-sem-contrato]"))).toBe("Sem contrato");
    expect($("[data-e-chamado]")).toBeNull();
    await act(async () => root!.unmount()); caixa.remove();

    respostas["/api/contratos/atendimento"] = { status: 500, corpo: { erro: "falhou" } };
    respostas["/api/contratos"] = { status: 200, corpo: [{ id: "ct9", numero: "CT-9" }] };
    await montarNovaOs("/ordens/nova?clienteId=c1");
    expect($("[data-contrato-travado]")).toBeNull();
    const antigo = [...document.querySelectorAll("label")].find((l) => txt(l) === "Contrato vinculado")!.closest(".flex-col")!.querySelector("select")!;
    expect([...antigo.options].map((o) => o.text)).toEqual(["Sem contrato", "CT-9"]);
    expect(antigo.hasAttribute("data-contrato-escolher")).toBe(false);
  });
});
