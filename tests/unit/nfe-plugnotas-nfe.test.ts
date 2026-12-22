/**
 * NF-e de produto (PR3) — o cliente do PlugNotas para a NF-e, contra um PlugNotas FALSO (fetch):
 * só o sandbox (a base de produção é recusada antes de enviar; o token de produção nunca é lido), x-api-key,
 * redirecionamento recusado, POST /nfe com UMA nota no array, duplicidade (409) devolve o id que já existe,
 * recusa com os campos e SEM o token, rede/tempo = incerto, configuração errada = nada enviado (não incerto),
 * consulta pelo id e pelo nosso idIntegracao (404 = não existe) e o PATCH que liga a NF-e no emitente uma vez só.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ErroPlugNotas } from "@/lib/nfse/plugnotas";
import { baseSandboxValida, consultarNfe, emitirNfe, esquecerEmitentesLigados, ligarNfeNoEmitente, sandboxDisponivel } from "@/lib/nfe/plugnotas-nfe";

const SANDBOX = "https://api.sandbox.plugnotas.com.br";
type Resp = { status: number; corpo?: unknown } | "rede" | "tempo";
let chamadas: { url: string; metodo: string; token: string | null; redirect?: RequestRedirect; json?: any }[] = [];
let respostas: Record<string, Resp> = {};

function instalar() {
  vi.stubGlobal("fetch", async (entrada: string | URL, init: RequestInit = {}) => {
    const url = String(entrada);
    const metodo = String(init.method ?? "GET");
    chamadas.push({ url, metodo, token: new Headers(init.headers).get("x-api-key"), redirect: init.redirect, json: typeof init.body === "string" ? JSON.parse(init.body) : undefined });
    const caminho = url.replace(/^https?:\/\/[^/]+/, "");
    const r = respostas[`${metodo} ${caminho}`] ?? { status: 200, corpo: {} };
    if (r === "rede") throw new TypeError("fetch failed");
    if (r === "tempo") { const e = new Error("timeout"); e.name = "TimeoutError"; throw e; }
    return new Response(r.corpo === undefined ? null : JSON.stringify(r.corpo), { status: r.status, headers: { "Content-Type": "application/json" } });
  });
}

const erroDe = async (p: Promise<unknown>) => { try { await p; return null; } catch (e) { return e as ErroPlugNotas; } };
const ENV = { ...process.env };

beforeEach(() => {
  chamadas = []; respostas = {};
  process.env.PLUGNOTAS_API_TOKEN = "token-sandbox-123";
  delete process.env.PLUGNOTAS_API_URL;
  process.env.PLUGNOTAS_API_TOKEN_PRODUCAO = "token-producao-999";
  esquecerEmitentesLigados();
  instalar();
});
afterEach(() => { vi.unstubAllGlobals(); process.env = { ...ENV }; });

describe("só o sandbox", () => {
  it("usa a base do sandbox com o token do sandbox; o de produção nunca vai", async () => {
    respostas["POST /nfe"] = { status: 200, corpo: { documents: [{ idIntegracao: "n1", id: "pn-1" }], protocol: "prot-1" } };
    await emitirNfe({ idIntegracao: "n1" });
    expect(chamadas[0]).toMatchObject({ url: `${SANDBOX}/nfe`, metodo: "POST", token: "token-sandbox-123", redirect: "error" });
    expect(JSON.stringify(chamadas)).not.toContain("token-producao-999");
  });
  it("base da produção do PlugNotas: recusa sem enviar e não conta como incerto", async () => {
    process.env.PLUGNOTAS_API_URL = "https://api.plugnotas.com.br";
    const e = await erroDe(emitirNfe({ idIntegracao: "n1" }));
    expect(e?.message).toMatch(/produção\. Nada foi enviado/);
    expect(e?.incerto).toBe(false);
    expect(chamadas).toHaveLength(0);
    expect(sandboxDisponivel()).toBe(false);
  });
  it("http fora do próprio computador é recusado; localhost passa", () => {
    expect(baseSandboxValida("http://api.sandbox.plugnotas.com.br").ok).toBe(false);
    expect(baseSandboxValida("http://localhost:4010").ok).toBe(true);
    expect(baseSandboxValida("nao-e-url").ok).toBe(false);
    expect(baseSandboxValida(SANDBOX).ok).toBe(true);
  });
  it("sem token: avisa sem chamar e não é incerto", async () => {
    delete process.env.PLUGNOTAS_API_TOKEN;
    expect(sandboxDisponivel()).toBe(false);
    const e = await erroDe(consultarNfe({ id: "x", idIntegracao: "n1", cnpj: "1" }));
    expect(e?.message).toMatch(/não está ligada/);
    expect(e?.incerto).toBe(false);
    expect(chamadas).toHaveLength(0);
  });
});

describe("emitir", () => {
  it("manda UMA nota no array e devolve o id e o protocolo", async () => {
    respostas["POST /nfe"] = { status: 200, corpo: { documents: [{ idIntegracao: "n1", id: "pn-1" }], protocol: "prot-1" } };
    expect(await emitirNfe({ idIntegracao: "n1" })).toEqual({ id: "pn-1", protocolo: "prot-1" });
    expect(chamadas[0].json).toEqual([{ idIntegracao: "n1" }]);
  });
  it("duplicidade (409): a nota já está lá, usa o id informado", async () => {
    respostas["POST /nfe"] = { status: 409, corpo: { error: { message: "Duplicidade", data: { current: { id: "pn-velho", status: "PROCESSANDO" } } } } };
    expect(await emitirNfe({ idIntegracao: "n1" })).toEqual({ id: "pn-velho", protocolo: null });
  });
  it("recusa (400) traz os campos, em NF-e, sem o token", async () => {
    respostas["POST /nfe"] = { status: 400, corpo: { error: { message: "Falha na validação token-sandbox-123", data: { fields: { "itens[0].ncm": "Inválido" } } } } };
    const e = await erroDe(emitirNfe({ idIntegracao: "n1" }));
    expect(e?.message).toContain("itens[0].ncm");
    expect(e?.message).not.toContain("token-sandbox-123");
    expect(e?.incerto).toBe(false);
  });
  it("rede, tempo e 5xx ficam incertos (pode ter chegado)", async () => {
    for (const r of ["rede", "tempo", { status: 502, corpo: {} }] as Resp[]) {
      respostas["POST /nfe"] = r;
      const e = await erroDe(emitirNfe({ idIntegracao: "n1" }));
      expect(e).toBeInstanceOf(ErroPlugNotas);
      expect(e?.incerto).toBe(true);
    }
  });
  it("200 sem o id da nota: erro, para consultar antes de reenviar", async () => {
    respostas["POST /nfe"] = { status: 200, corpo: { documents: [] } };
    expect((await erroDe(emitirNfe({ idIntegracao: "n1" })))?.message).toMatch(/Consulte antes de reenviar/);
  });
});

describe("consultar", () => {
  it("pelo id do PlugNotas: o resumo da nota", async () => {
    respostas["GET /nfe/pn-1/resumo"] = { status: 200, corpo: [{ id: "pn-1", status: "CONCLUIDO", chave: "3526" }] };
    expect(await consultarNfe({ id: "pn-1", idIntegracao: "n1", cnpj: "123" })).toMatchObject({ status: "CONCLUIDO", chave: "3526" });
  });
  it("sem id (envio sem resposta): pelo CNPJ e o nosso idIntegracao; 404 = não chegou", async () => {
    respostas["GET /nfe/12345678000190/n1-2/resumo"] = { status: 404, corpo: { error: { message: "Não encontrado" } } };
    expect(await consultarNfe({ id: null, idIntegracao: "n1-2", cnpj: "12345678000190" })).toBeNull();
    expect(chamadas[0].url).toBe(`${SANDBOX}/nfe/12345678000190/n1-2/resumo`);
  });
});

describe("ligar a NF-e no emitente", () => {
  it("PATCH em homologação, sem e-mail automático e sem numeração; repete só depois do prazo", async () => {
    await ligarNfeNoEmitente("12345678000190", "123456789");
    await ligarNfeNoEmitente("12345678000190", "123456789");
    expect(chamadas).toHaveLength(1);
    expect(chamadas[0]).toMatchObject({ url: `${SANDBOX}/empresa/12345678000190`, metodo: "PATCH" });
    expect(chamadas[0].json).toEqual({ inscricaoEstadual: "123456789", nfe: { ativo: true, tipoContrato: 0, config: { producao: false, email: { envio: false } } } });
  });
  it("recusa do PATCH: erro e tenta de novo na próxima", async () => {
    respostas["PATCH /empresa/1"] = { status: 400, corpo: { error: { message: "Inscrição estadual inválida" } } };
    expect((await erroDe(ligarNfeNoEmitente("1", "x")))?.message).toMatch(/Inscrição estadual inválida/);
    respostas["PATCH /empresa/1"] = { status: 200, corpo: {} };
    await ligarNfeNoEmitente("1", "x");
    expect(chamadas).toHaveLength(2);
  });
});
