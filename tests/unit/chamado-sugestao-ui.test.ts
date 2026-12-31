// @vitest-environment happy-dom
/** Chamado que se resolve, na tela: a sugestão, o aceite em um toque, as alternativas, o horário tomado e o contrato por escolher. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { chaveHojeBR } from "@/lib/fuso";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 30_000 });
const toast = vi.hoisted(() => vi.fn());
vi.mock("@/components/ui/avisos", () => ({ toast }));

let root: Root | null = null;
const f = { escolher: vi.fn(), aceita: vi.fn(), tratada: vi.fn() };
const $ = (s: string) => document.querySelector(s) as HTMLElement | null;
const txt = (s: string) => ($(s)?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (s: string) => { expect($(s), s).toBeTruthy(); await act(async () => { $(s)!.click(); }); };
const DIA = chaveHojeBR(1), CURTA = `${DIA.slice(8)}/${DIA.slice(5, 7)}`;
const op = (id: string, nome: string, hora: string, x: object = {}) => ({ executor: { tipo: "tecnico", id, nome }, tecnicoIds: [id], dia: DIA, hora, motivo: `Motivo de ${nome}`, noPrazo: null, ...x });
const dados = (opcoes: object[], x: object = {}, prazo: string | null = null) => ({
  id: "s1", numero: "OS-1", descricaoOriginal: "Não gela", prioridade: "ALTA", observacoes: null, unidadeId: "u1", equipamentoId: "e1", tipoOsSugeridoId: "corr",
  contrato: { modo: "travado", contratoId: "ct", opcoes: [{ id: "ct", numero: "CT-1" }] }, sugestao: { opcoes, prazo }, ...x,
});
let leituras: unknown[] = [];
let aceite: { status: number; corpo: object }[] = [];
const enviados: any[] = [];
beforeEach(() => {
  leituras = []; aceite = []; enviados.length = 0; toast.mockClear(); Object.values(f).forEach((x) => x.mockClear());
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    if (init?.method === "POST") { enviados.push({ url, ...JSON.parse(String(init.body)) }); const r = aceite.shift() ?? { status: 200, corpo: { ok: true } }; return new Response(JSON.stringify(r.corpo), { status: r.status }); }
    return new Response(JSON.stringify(leituras.length > 1 ? leituras.shift() : leituras[0]), { status: 200 });
  }));
});
afterEach(() => { act(() => root?.unmount()); root = null; document.body.innerHTML = ""; vi.unstubAllGlobals(); });
async function montar() {
  const { SugestaoDoChamado } = await import("@/components/solicitacoes/sugestao-do-chamado");
  root = createRoot(document.body.appendChild(document.createElement("div")));
  await act(async () => { root!.render(createElement(SugestaoDoChamado, { id: "s1", onEscolher: f.escolher, onAceita: f.aceita, onTratada: f.tratada })); });
}

describe("Sugestão na solicitação", () => {
  it("mostra quem, quando e o motivo; um toque aceita com tudo o que o chamado já tem", async () => {
    leituras = [dados([op("t1", "Caio", "10:15"), op("t2", "Davi", "11:00"), op("t3", "Eli", "13:00")])];
    await montar();
    expect(txt("[data-opcao-principal]")).toBe(`Amanhã, ${CURTA} às 10:15, com CaioMotivo de CaioContrato CT-1`);
    expect(document.querySelectorAll("[data-alternativa]")).toHaveLength(2);
    expect(document.querySelectorAll("[data-aceitar-sugestao]")).toHaveLength(1);
    await clicar("[data-aceitar-sugestao]");
    expect(enviados).toEqual([{
      url: "/api/solicitacoes/s1/aceitar", dataHora: `${DIA}T10:15`, descricao: "Não gela", prioridade: "ALTA", observacoes: null, unidadeId: "u1", contratoId: "ct", equipamentoId: "e1", tipoOsId: "corr",
      tecnicoIds: ["t1"], responsavelId: "t1", equipeId: null,
    }]);
    expect(toast.mock.calls[0][0]).toMatch(/^Solicitação OS-1 aceita: .* às 10:15, com Caio\.$/);
    expect(f.aceita).toHaveBeenCalledTimes(1);
  });
  it("a alternativa tocada só é marcada; quem aceita é o botão", async () => {
    leituras = [dados([op("t1", "Caio", "10:15"), op("eq", "Equipe Sul", "11:00", { executor: { tipo: "equipe", id: "eq", nome: "Equipe Sul" }, tecnicoIds: ["t2", "t3"] })])];
    await montar();
    await clicar('[data-alternativa="equipe:eq"]');
    expect(enviados).toEqual([]);
    expect(txt("[data-opcao-principal]")).toContain("às 11:00, com Equipe Sul");
    expect($('[data-alternativa="tecnico:t1"]')).toBeTruthy();
    await clicar("[data-aceitar-sugestao]");
    expect(enviados[0]).toMatchObject({ dataHora: `${DIA}T11:00`, tecnicoIds: ["t2", "t3"], responsavelId: "t2", equipeId: "eq" });
  });
  it("horário tomado por outro aceite: avisa e mostra a sugestão nova; já tratada: sai da solicitação", async () => {
    leituras = [dados([op("t1", "Caio", "10:15")]), dados([op("t1", "Caio", "11:30")])];
    aceite = [{ status: 409, corpo: { erro: "Conflito de horário: OS-9 às 10:15.", codigo: "CONFLITO" } }, { status: 409, corpo: { erro: "Esta solicitação já foi tratada." } }];
    await montar();
    await clicar("[data-aceitar-sugestao]");
    expect(txt("[data-aviso-sugestao]")).toBe("O horário acabou de ser ocupado. Confira a nova sugestão.");
    expect(txt("[data-opcao-principal]")).toContain("às 11:30");
    expect(f.aceita).not.toHaveBeenCalled();
    await clicar("[data-aceitar-sugestao]");
    expect(toast).toHaveBeenCalledWith("Esta solicitação já foi tratada.");
    expect(f.tratada).toHaveBeenCalledTimes(1);
  });
  it("a hora que passou com a tela aberta não é gravada", async () => {
    leituras = [dados([op("t1", "Caio", "10:15", { dia: chaveHojeBR(-1) })]), dados([op("t1", "Caio", "11:30")])];
    await montar();
    await clicar("[data-aceitar-sugestao]");
    expect(enviados).toEqual([]);
    expect(txt("[data-aviso-sugestao]")).toBe("O horário sugerido já passou. Confira a nova sugestão.");
    expect(txt("[data-opcao-principal]")).toContain("às 11:30");
  });
  it("mais de um contrato sem sugerido: o contrato é escolhido no agendamento, já com quem e quando", async () => {
    leituras = [dados([op("t1", "Caio", "10:15")], { contrato: { modo: "escolher", contratoId: null, opcoes: [{ id: "a", numero: "CT-1" }, { id: "b", numero: "CT-2" }] } })];
    await montar();
    expect($("[data-aceitar-sugestao]")).toBeNull();
    await clicar("[data-escolher-contrato]");
    expect(f.escolher).toHaveBeenCalledWith(expect.objectContaining({ hora: "10:15" }));
  });
  it("fora do prazo do contrato, o aviso fica à vista; sem ninguém livre, abre o agendamento", async () => {
    leituras = [dados([op("t1", "Caio", "10:15", { noPrazo: false })], {}, "05/01/2027 às 11:00")];
    await montar();
    expect(txt("[data-fora-do-prazo]")).toBe("Depois do prazo do contrato: 05/01/2027 às 11:00.");
    act(() => root!.unmount()); document.body.innerHTML = "";
    leituras = [dados([])];
    await montar();
    expect(txt("[data-sem-sugestao]")).toContain("Nenhum colaborador livre");
    await clicar("[data-escolher-horario]");
    expect(f.escolher).toHaveBeenCalledWith(null);
  });
});
