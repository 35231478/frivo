/** As travas do medidor com a IA de verdade: sem autorização nada roda, e o teto vale até com chamadas ao mesmo tempo */
import { describe, expect, it, vi } from "vitest";
import { TAREFAS, type Tarefa } from "./helpers/prova-ia/conferir-dia";
import { FRASES_NOVAS } from "./helpers/prova-ia/frases-novas";
import { bancoLocal, clienteComTeto, custoDaResposta, lerPedido, piorCusto, placar, TetoAtingido, TETO_MAXIMO_USD, type Medida } from "./helpers/prova-ia/medidor";

vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => null) }));

const LOCAL = "postgresql://a:b@localhost:5432/postgres";
const completo = { MEDIR_IA: "real", PG_TESTE_URL: LOCAL, MEDIR_TETO_USD: "5", MEDIDOR_ANTHROPIC_API_KEY: "chave-ficticia", MEDIR_SAIDA: "/tmp/medida" };
const req = { model: "claude-opus-5-5", max_tokens: 1000, messages: [{ role: "user", content: "a".repeat(2000) }] };
const resposta = (usage: Record<string, number>, model = "claude-opus-5-5") => ({ model, usage, stop_reason: "end_turn", content: [] });
const api = (create: (...a: any[]) => Promise<unknown>) => ({ beta: { messages: { create } } }) as any;
const pergunta = (c: any) => c.beta.messages.create(req, {});

describe("quem autoriza a medida paga", () => {
  it("sem nada escrito fica parado, mesmo com a chave do sistema no ambiente", () => {
    expect(lerPedido({ ANTHROPIC_API_KEY: "chave-ficticia", PG_TESTE_URL: LOCAL }).modo).toBe("parado");
  });
  it("o ensaio não pede chave nem teto", () => {
    expect(lerPedido({ MEDIR_IA: "ensaio", PG_TESTE_URL: LOCAL })).toMatchObject({ modo: "ensaio", chave: "", tetoUsd: 0, porta: "aberta" });
  });
  it("com tudo escrito, vale o teto pedido", () => {
    expect(lerPedido(completo)).toMatchObject({ modo: "real", tetoUsd: 5, amostra: 50 });
  });
  it.each([
    ["sem teto", { MEDIR_TETO_USD: undefined }, /MEDIR_TETO_USD/], ["teto zero", { MEDIR_TETO_USD: "0" }, /MEDIR_TETO_USD/],
    ["teto acima do máximo", { MEDIR_TETO_USD: String(TETO_MAXIMO_USD + 1) }, /MEDIR_TETO_USD/], ["teto que não é número", { MEDIR_TETO_USD: "cinco" }, /MEDIR_TETO_USD/],
    ["só a chave do sistema", { MEDIDOR_ANTHROPIC_API_KEY: undefined, ANTHROPIC_API_KEY: "chave-ficticia" }, /MEDIDOR_ANTHROPIC_API_KEY/],
    ["no CI", { CI: "true" }, /CI/], ["sem onde guardar", { MEDIR_SAIDA: undefined }, /MEDIR_SAIDA/],
    ["banco de fora", { PG_TESTE_URL: "postgresql://a:b@banco.exemplo.com/producao" }, /local/], ["sem banco", { PG_TESTE_URL: undefined }, /local/],
    ["amostra fora da faixa", { MEDIR_AMOSTRA: "51" }, /MEDIR_AMOSTRA/], ["modo desconhecido", { MEDIR_IA: "sim" }, /MEDIR_IA/],
  ])("%s: não roda", (_, muda, motivo) => {
    expect(() => lerPedido({ ...completo, ...muda })).toThrow(motivo);
  });
  it("nome parecido com localhost não é banco local", () => {
    expect(bancoLocal("postgresql://a:b@localhost.exemplo.com/x")).toBe(false);
    expect(bancoLocal("postgresql://localhost@banco.exemplo.com/x")).toBe(false);
  });
});

describe("o teto", () => {
  it("a chamada que não cabe no teto não sai", async () => {
    const create = vi.fn(async () => resposta({ input_tokens: 10, output_tokens: 10 }));
    const { cliente, conta } = clienteComTeto(api(create), piorCusto(req) * 0.9);
    await expect(pergunta(cliente)).rejects.toBeInstanceOf(TetoAtingido);
    expect(create).not.toHaveBeenCalled();
    expect(conta).toMatchObject({ parou: true, gasto: 0, chamadas: 0 });
  });
  it("dez ao mesmo tempo, cada uma no pior custo: o gasto fica no teto", async () => {
    const teto = piorCusto(req) * 3.5;
    // o máximo que a resposta pode custar, no modelo mais caro
    const create = vi.fn(async () => { await Promise.resolve(); return resposta({ cache_creation_input_tokens: 1000, output_tokens: 1000 }, "outro-modelo"); });
    const { cliente, conta } = clienteComTeto(api(create), teto);
    const r = await Promise.allSettled(Array.from({ length: 10 }, () => pergunta(cliente)));
    expect(create).toHaveBeenCalledTimes(3);
    expect(r.filter((x) => x.status === "fulfilled")).toHaveLength(3);
    expect(conta.gasto).toBeLessThanOrEqual(teto);
    expect(conta.reservado).toBeCloseTo(0);
  });
  it("sem resposta conta pelo pior custo; recusada pela API não conta", async () => {
    const semResposta = clienteComTeto(api(async () => { throw new Error("tempo esgotado"); }), 5);
    await expect(pergunta(semResposta.cliente)).rejects.toThrow("tempo");
    expect(semResposta.conta.gasto).toBeCloseTo(piorCusto(req));
    const recusada = clienteComTeto(api(async () => { throw Object.assign(new Error("recusada"), { status: 400 }); }), 5);
    await expect(pergunta(recusada.cliente)).rejects.toThrow("recusada");
    expect(recusada.conta.gasto).toBe(0);
  });
  it("limite de ritmo espera e tenta de novo; o SDK não repete por conta própria", async () => {
    let n = 0;
    const opcoes: any[] = [], esperas: number[] = [];
    const { cliente, conta } = clienteComTeto(api(async (_r, o) => { opcoes.push(o); if (n++ === 0) throw Object.assign(new Error("ritmo"), { status: 429 }); return resposta({ input_tokens: 100, output_tokens: 10 }); }), 5, { esperar: async (ms) => { esperas.push(ms); } });
    await pergunta(cliente);
    expect(esperas).toHaveLength(1);
    expect(opcoes.every((o) => o.maxRetries === 0)).toBe(true);
    expect(conta.gasto).toBeCloseTo((100 * 4 + 10 * 20) / 1e6);
  });
  it("outro modelo na resposta: conta pelo preço mais alto", () => {
    expect(custoDaResposta(resposta({ input_tokens: 1e6 }), req.model)).toBe(4);
    expect(custoDaResposta(resposta({ input_tokens: 1e6 }, "outro-modelo"), req.model)).toBe(5);
  });
});

describe("as frases e o placar", () => {
  it("50 pedidos e 50 parecidas por tarefa, sem repetir", () => {
    const todas = (Object.keys(TAREFAS) as Tarefa[]).flatMap((t) => {
      expect([t, FRASES_NOVAS[t].pedidos.length, FRASES_NOVAS[t].parecidas.length]).toEqual([t, 50, 50]);
      return [...FRASES_NOVAS[t].pedidos.map((x) => x.fala), ...FRASES_NOVAS[t].parecidas];
    });
    expect(new Set(todas).size).toBe(400);
  });
  it("separa o que a IA fez do que a regra por palavras teria parado", () => {
    const m = (lista: Medida["lista"], certa: boolean, regraPara: boolean): Medida => ({ tarefa: "despesa", n: 0, lista, fala: "", certa, regraPara, leuAntes: false, veio: "", custoUsd: 0.01 });
    const p = placar([m("pedido", true, false), m("pedido", true, true), m("pedido", false, false), m("parecida", false, true), m("parecida", false, false), m("parecida", true, true)]);
    expect(p).toMatchObject({ pedidos: 3, parecidas: 3, ia: { certas: 2, alarmes: 2 }, comRegra: { certas: 1, alarmes: 1 } });
    expect(p.custoUsd).toBeCloseTo(0.06);
  });
});
