/**
 * NF-e de produto (PR4) — as regras puras do cancelamento e da carta de correção (prazos, limites, texto) e o cliente
 * do PlugNotas para os dois eventos, contra um PlugNotas FALSO (fetch): caminho, corpo, situação e recusa sem o token.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ErroPlugNotas } from "@/lib/nfse/plugnotas";
import { cancelarNfe, corrigirNfe, situacaoCancelamentoNfe, situacaoCorrecaoNfe } from "@/lib/nfe/plugnotas-nfe";
import { cancelaAte, corrigeAte, MAXIMO_CCE, podeCancelarNfe, podeCorrigirNfe, textoDoEvento } from "@/lib/nfe/nota-nfe";

const AUT = new Date("2026-12-20T10:00:00Z");
const emitida = (extra: Record<string, unknown> = {}) => ({ status: "CONCLUIDO", autorizadaEm: AUT, cancelamentoStatus: null, correcoes: [], ...extra });
const h = (horas: number) => new Date(AUT.getTime() + horas * 3_600_000);

describe("prazos e limites", () => {
  it("cancelar: só emitida, até 24 h da autorização, sem pedido pendente", () => {
    expect(cancelaAte(emitida())).toEqual(h(24));
    expect(podeCancelarNfe(emitida(), h(23.9))).toEqual({ ok: true });
    expect(podeCancelarNfe(emitida(), h(24.1))).toMatchObject({ ok: false, motivo: expect.stringMatching(/24 h.*devolução/) });
    expect(podeCancelarNfe(emitida({ status: "PROCESSANDO" }), h(1)).ok).toBe(false);
    expect(podeCancelarNfe(emitida({ status: "CANCELADO" }), h(1))).toMatchObject({ motivo: "A nota já está cancelada." });
    expect(podeCancelarNfe(emitida({ cancelamentoStatus: "PENDENTE" }), h(1)).ok).toBe(false);
    // recusado antes: pode pedir de novo
    expect(podeCancelarNfe(emitida({ cancelamentoStatus: "REJEITADO" }), h(1)).ok).toBe(true);
    expect(podeCancelarNfe(emitida({ autorizadaEm: null }), h(1)).ok).toBe(false);
  });
  it("carta de correção: até 30 dias, uma de cada vez, até 20 registradas", () => {
    expect(corrigeAte(emitida())).toEqual(h(720));
    expect(podeCorrigirNfe(emitida(), h(719)).ok).toBe(true);
    expect(podeCorrigirNfe(emitida(), h(721))).toMatchObject({ ok: false, motivo: expect.stringMatching(/30 dias/) });
    expect(podeCorrigirNfe(emitida({ correcoes: [{ status: "PENDENTE" }] }), h(1)).ok).toBe(false);
    expect(podeCorrigirNfe(emitida({ correcoes: [{ status: "REJEITADO" }] }), h(1)).ok).toBe(true);
    const vinte = Array.from({ length: MAXIMO_CCE }, () => ({ status: "CONCLUIDO" }));
    expect(podeCorrigirNfe(emitida({ correcoes: vinte }), h(1))).toMatchObject({ ok: false, motivo: expect.stringMatching(/20 cartas/) });
    expect(podeCorrigirNfe(emitida({ status: "CANCELADO" }), h(1)).ok).toBe(false);
    expect(podeCorrigirNfe(emitida({ cancelamentoStatus: "PENDENTE" }), h(1)).ok).toBe(false);
  });
  it("texto do evento: sem quebra de linha e espaços juntos", () => {
    expect(textoDoEvento("  Endereço errado:\n Rua   das Acácias  ")).toBe("Endereço errado: Rua das Acácias");
  });
});

const SANDBOX = "https://api.sandbox.plugnotas.com.br";
let chamadas: { url: string; metodo: string; token: string | null; json?: any }[] = [];
let respostas: Record<string, { status: number; corpo?: unknown } | "rede"> = {};
const ENV = { ...process.env };
beforeEach(() => {
  chamadas = []; respostas = {};
  process.env.PLUGNOTAS_API_TOKEN = "token-sandbox-123";
  delete process.env.PLUGNOTAS_API_URL;
  vi.stubGlobal("fetch", async (entrada: string | URL, init: RequestInit = {}) => {
    const url = String(entrada);
    const metodo = String(init.method ?? "GET");
    chamadas.push({ url, metodo, token: new Headers(init.headers).get("x-api-key"), json: typeof init.body === "string" ? JSON.parse(init.body) : undefined });
    const r = respostas[`${metodo} ${url.replace(SANDBOX, "")}`] ?? { status: 200, corpo: {} };
    if (r === "rede") throw new TypeError("fetch failed");
    return new Response(r.corpo === undefined ? null : JSON.stringify(r.corpo), { status: r.status });
  });
});
afterEach(() => { vi.unstubAllGlobals(); process.env = { ...ENV }; });
const erroDe = async (p: Promise<unknown>) => { try { await p; return null; } catch (e) { return e as ErroPlugNotas; } };

describe("PlugNotas: cancelamento e carta de correção", () => {
  it("cancelar: POST /nfe/{id}/cancelamento com a justificativa; recusa sem o token; rede = incerto", async () => {
    await cancelarNfe("pn-1", "Nota emitida com o cliente errado");
    expect(chamadas[0]).toMatchObject({ url: `${SANDBOX}/nfe/pn-1/cancelamento`, metodo: "POST", token: "token-sandbox-123", json: { justificativa: "Nota emitida com o cliente errado" } });
    respostas["POST /nfe/pn-2/cancelamento"] = { status: 400, corpo: { error: { message: "Prazo de cancelamento superior ao previsto token-sandbox-123" } } };
    const e = await erroDe(cancelarNfe("pn-2", "Nota emitida com o cliente errado"));
    expect(e?.message).toMatch(/Prazo de cancelamento/);
    expect(e?.message).not.toContain("token-sandbox-123");
    expect(e?.incerto).toBe(false);
    respostas["POST /nfe/pn-3/cancelamento"] = "rede";
    expect((await erroDe(cancelarNfe("pn-3", "Nota emitida com o cliente errado")))?.incerto).toBe(true);
  });
  it("situação do cancelamento: CONCLUIDO, REJEITADO com o motivo da SEFAZ, 404 = não há pedido", async () => {
    respostas["GET /nfe/pn-1/cancelamento/status"] = { status: 200, corpo: { message: "ok", data: { status: "CONCLUIDO", protocolo: "135260000001", date: "2026-12-20T12:00:00Z", justificativa: "Nota emitida com o cliente errado" } } };
    expect(await situacaoCancelamentoNfe("pn-1")).toMatchObject({ status: "CONCLUIDO", protocolo: "135260000001", data: "2026-12-20T12:00:00Z" });
    respostas["GET /nfe/pn-2/cancelamento/status"] = { status: 200, corpo: { data: { status: "REJEITADO", cStat: 501, respostaSefaz: "Rejeição: prazo de cancelamento superior ao previsto na legislação" } } };
    expect(await situacaoCancelamentoNfe("pn-2")).toMatchObject({ status: "REJEITADO", motivo: expect.stringMatching(/prazo de cancelamento/) });
    respostas["GET /nfe/pn-3/cancelamento/status"] = { status: 404, corpo: { error: { message: "não encontrado" } } };
    expect(await situacaoCancelamentoNfe("pn-3")).toBeNull();
  });
  it("carta: POST /nfe/{id}/cce com a correção devolve o protocolo; a situação traz a sequência e o texto", async () => {
    respostas["POST /nfe/pn-1/cce"] = { status: 200, corpo: { message: "ok", data: { protocolo: "prot-cce-1" } } };
    expect(await corrigirNfe("pn-1", "O endereço de entrega é Rua das Acácias, 200")).toEqual({ protocolo: "prot-cce-1" });
    expect(chamadas[0]).toMatchObject({ url: `${SANDBOX}/nfe/pn-1/cce`, metodo: "POST", json: { correcao: "O endereço de entrega é Rua das Acácias, 200" } });
    respostas["GET /nfe/pn-1/cce/status"] = { status: 200, corpo: { data: { status: "CONCLUIDO", numeroSequencia: "2", correcao: "O endereço de entrega é Rua das Acácias, 200", protocolo: "135-2" } } };
    expect(await situacaoCorrecaoNfe("pn-1")).toMatchObject({ status: "CONCLUIDO", sequencia: 2, texto: "O endereço de entrega é Rua das Acácias, 200", protocolo: "135-2" });
    respostas["GET /nfe/pn-2/cce/status"] = { status: 200, corpo: { data: { status: "REJEITADO", mensagemErro: "Rejeição: CC-e com valores" } } };
    expect(await situacaoCorrecaoNfe("pn-2")).toMatchObject({ status: "REJEITADO", motivo: "Rejeição: CC-e com valores" });
  });
});
