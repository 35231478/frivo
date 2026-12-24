/**
 * NF-e de produto (PR5) — regras puras dos arquivos (quando cada um existe, o nome), dos destinatários do e-mail e do
 * atalho do motivo da falha; e o cliente do PlugNotas para baixar e enviar por e-mail, contra um PlugNotas FALSO.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ErroPlugNotas } from "@/lib/nfse/plugnotas";
import { arquivoDisponivel, atalhoDoMotivo, atalhoNoCampo, juntarAjuda, lerDestinatarios, nomeArquivoNfe } from "@/lib/nfe/arquivos-nfe";
import { baixarArquivoNfe, enviarEmailNfe } from "@/lib/nfe/plugnotas-nfe";

describe("arquivos da nota", () => {
  const emitida = { status: "CONCLUIDO", plugnotasId: "pn-1", correcoes: [] as { status: string }[] };
  it("DANFE e XML só depois de autorizada; cancelamento só cancelada; carta só com uma registrada", () => {
    expect(arquivoDisponivel(emitida, "pdf")).toEqual({ ok: true });
    expect(arquivoDisponivel(emitida, "xml")).toEqual({ ok: true });
    expect(arquivoDisponivel({ ...emitida, status: "PROCESSANDO" }, "pdf")).toMatchObject({ ok: false, motivo: expect.stringMatching(/autorizada/) });
    expect(arquivoDisponivel({ ...emitida, plugnotasId: null }, "pdf").ok).toBe(false);
    expect(arquivoDisponivel(emitida, "cancelamento-xml")).toMatchObject({ ok: false, motivo: "A nota não foi cancelada." });
    expect(arquivoDisponivel({ ...emitida, status: "CANCELADO" }, "cancelamento-xml").ok).toBe(true);
    expect(arquivoDisponivel({ ...emitida, status: "CANCELADO" }, "pdf").ok).toBe(true);
    expect(arquivoDisponivel({ ...emitida, correcoes: [{ status: "PENDENTE" }] }, "cce-pdf").ok).toBe(false);
    expect(arquivoDisponivel({ ...emitida, correcoes: [{ status: "REJEITADO" }, { status: "CONCLUIDO" }] }, "cce-xml").ok).toBe(true);
  });
  it("nome do arquivo com série e número", () => {
    expect(nomeArquivoNfe("pdf", 1, 12)).toBe("danfe-001-000000012.pdf");
    expect(nomeArquivoNfe("cancelamento-xml", 2, 7)).toBe("cancelamento-002-000000007.xml");
  });
});

describe("destinatários do e-mail", () => {
  it("separa por vírgula, ponto e vírgula ou espaço; tira repetidos; os inválidos à parte", () => {
    expect(lerDestinatarios(" Financeiro@Escola.com.br; compras@escola.com.br, financeiro@escola.com.br  x@y ")).toEqual({
      validos: ["financeiro@escola.com.br", "compras@escola.com.br"], invalidos: ["x@y"],
    });
    expect(lerDestinatarios("")).toEqual({ validos: [], invalidos: [] });
  });
});

describe("atalho do motivo da falha", () => {
  const origem = { link: "/orcamentos/o1?aba=cobranca", rotulo: "ORC-2410" };
  it("destinatário → cliente; NCM/CFOP → regras fiscais; emitente → Dados fiscais; o resto → a origem", () => {
    const cliente = { link: "/clientes/c1/editar", rotulo: "Editar o cliente" };
    expect(atalhoDoMotivo("Rejeição 232: IE do destinatário não informada", origem, "c1")).toEqual(cliente);
    expect(atalhoDoMotivo("Rejeição 778: Informado NCM inexistente", origem, "c1")).toEqual({ link: "/configuracoes/nfe-produto", rotulo: "Abrir as regras fiscais" });
    expect(atalhoDoMotivo("Rejeição 280: Certificado Transmissor inválido", origem, "c1")).toEqual({ link: "/configuracoes/dados-fiscais", rotulo: "Abrir Dados fiscais" });
    expect(atalhoDoMotivo("Rejeição 539: Duplicidade de NF-e", origem, "c1")).toEqual({ link: origem.link, rotulo: "Abrir ORC-2410 e enviar de novo" });
    expect(atalhoDoMotivo(null, null)).toBeNull();
  });
});

const SANDBOX = "https://api.sandbox.plugnotas.com.br";
let chamadas: { url: string; metodo: string; accept: string | null; json?: any }[] = [];
let resposta: (url: string) => Response | "rede";
const ENV = { ...process.env };
beforeEach(() => {
  chamadas = [];
  process.env.PLUGNOTAS_API_TOKEN = "token-sandbox-123";
  delete process.env.PLUGNOTAS_API_URL;
  resposta = () => new Response("{}", { status: 200 });
  vi.stubGlobal("fetch", async (entrada: string | URL, init: RequestInit = {}) => {
    const url = String(entrada);
    chamadas.push({ url, metodo: String(init.method ?? "GET"), accept: new Headers(init.headers).get("accept"), json: typeof init.body === "string" ? JSON.parse(init.body) : undefined });
    const r = resposta(url);
    if (r === "rede") throw new TypeError("fetch failed");
    return r;
  });
});
afterEach(() => { vi.unstubAllGlobals(); process.env = { ...ENV }; });
const erroDe = async (p: Promise<unknown>) => { try { await p; return null; } catch (e) { return e as ErroPlugNotas; } };

describe("PlugNotas: arquivos e e-mail", () => {
  it("baixa o DANFE e o XML do cancelamento pelos caminhos certos, com o Accept certo", async () => {
    resposta = (u) => u.endsWith("/pdf") ? new Response(new Uint8Array([37, 80, 68, 70]), { status: 200, headers: { "content-type": "application/pdf" } })
      : new Response("<xml/>", { status: 200, headers: { "content-type": "application/xml" } });
    const pdf = await baixarArquivoNfe("pn-1", "pdf");
    expect(pdf.contentType).toBe("application/pdf");
    expect(Array.from(pdf.bytes)).toEqual([37, 80, 68, 70]);
    expect(chamadas[0]).toMatchObject({ url: `${SANDBOX}/nfe/pn-1/pdf`, accept: "application/pdf" });
    expect((await baixarArquivoNfe("pn-1", "cancelamento-xml")).contentType).toBe("application/xml");
    expect(chamadas[1]).toMatchObject({ url: `${SANDBOX}/nfe/pn-1/cancelamento/xml`, accept: "application/xml" });
    await baixarArquivoNfe("pn-1", "cce-pdf");
    expect(chamadas[2].url).toBe(`${SANDBOX}/nfe/pn-1/cce/pdf`);
  });
  it("202 (gerando) pede para tentar de novo; JSON no lugar do PDF = erro sem o token; rede = incerto", async () => {
    resposta = () => new Response(JSON.stringify({ message: "Processando" }), { status: 202, headers: { "content-type": "application/json" } });
    expect((await erroDe(baixarArquivoNfe("pn-1", "pdf")))?.message).toMatch(/ainda está gerando/);
    resposta = () => new Response(JSON.stringify({ error: { message: "Nota não encontrada token-sandbox-123" } }), { status: 404, headers: { "content-type": "application/json" } });
    const e = await erroDe(baixarArquivoNfe("pn-1", "xml"));
    expect(e?.message).not.toContain("token-sandbox-123");
    expect(e?.status).toBe(422);
    resposta = () => "rede";
    expect((await erroDe(baixarArquivoNfe("pn-1", "pdf")))?.incerto).toBe(true);
  });
  it("e-mail: POST /nfe/{id}/email com os destinatários; recusa vira erro", async () => {
    await enviarEmailNfe("pn-1", ["a@x.com.br", "b@x.com.br"]);
    expect(chamadas[0]).toMatchObject({ url: `${SANDBOX}/nfe/pn-1/email`, metodo: "POST", json: { destinatarios: ["a@x.com.br", "b@x.com.br"] } });
    resposta = () => new Response(JSON.stringify({ error: { message: "E-mail inválido" } }), { status: 400 });
    expect((await erroDe(enviarEmailNfe("pn-1", ["a@x.com.br"])))?.message).toMatch(/E-mail inválido/);
  });
});

describe("a rejeição com o jeito de resolver", () => {
  it("junta a sugestão do emissor, sem repetir nem inventar", () => {
    expect(juntarAjuda("Rejeicao: IE do destinatario nao informada", "Informe a inscrição estadual no cadastro.")).toBe("Rejeicao: IE do destinatario nao informada. Como resolver: Informe a inscrição estadual no cadastro.");
    expect(juntarAjuda("Rejeicao: x.", "")).toBe("Rejeicao: x.");
    expect(juntarAjuda("Rejeicao: x. Faça y.", "Faça y.")).toBe("Rejeicao: x. Faça y.");
    expect(juntarAjuda("", "")).toBe("");
  });
});

describe("o atalho do cliente abre no campo da rejeição", () => {
  const cliente = { link: "/clientes/c1/editar", rotulo: "Editar o cliente" };
  it("campo conhecido, desconhecido e atalho que não é do cliente", () => {
    expect(atalhoNoCampo(cliente, "Rejeição 232: IE do destinatário não informada")).toEqual({ link: "/clientes/c1/editar?campo=inscricaoEstadual", rotulo: "Corrigir inscrição estadual do cliente" });
    expect(atalhoNoCampo(cliente, "CEP do destinatário inválido")).toEqual({ link: "/clientes/c1/editar?campo=cep", rotulo: "Corrigir CEP do cliente" });
    expect(atalhoNoCampo(cliente, "Destinatário bloqueado na UF")).toEqual(cliente);
    const regra = { link: "/configuracoes/nfe-produto", rotulo: "Abrir as regras fiscais" };
    expect(atalhoNoCampo(regra, "NCM do CEP")).toEqual(regra);
  });
});
