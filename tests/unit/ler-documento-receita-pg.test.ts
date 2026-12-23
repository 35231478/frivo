/**
 * NOVA RECEITA › PREENCHER COM A AJUDA DA IA (prova de 22/12, linha 60).
 *  - Leitores puros: o XML da NFS-e (padrão nacional) e o da NF-e emitidos pela empresa viram a receita (o cliente é o
 *    tomador ou o destinatário); a resposta da IA é conferida (CNPJ com dígito, datas e parcelas que fecham).
 *  - POST /api/contas-receber/ler-documento com PostgreSQL real: lê e não grava nada; cliente achado só na empresa da
 *    sessão (cadastro com máscara também); avisos (emitida por outro CNPJ, homologação, cliente fora do cadastro, valor
 *    líquido menor); conta já lançada (nota ligada à conta ou mesmo número do cliente); foto pela IA simulada, com o
 *    custo em ia_uso; sem o módulo Frivo IA ou sem Financeiro › contas a receber: 403.
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/ler-documento-receita-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais } from "@/lib/permissoes";
import { xmlNfseNacional } from "./helpers/nfse-nacional";
import { descricaoDaLeituraReceita, lerDocumentoReceitaSemIa, lerXmlReceita } from "@/lib/financeiro/documento-receita";
import { sanearLeituraReceitaIa } from "@/lib/financeiro/documento-receita-ia";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_ler_receita_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const ia = vi.hoisted(() => ({ pedidos: [] as any[], resposta: null as any }));
vi.mock("@anthropic-ai/sdk", async (original) => {
  const real: any = await original();
  class Falsa extends real.default {
    constructor(opts: any) {
      super({ ...opts, apiKey: "chave-de-teste" });
      (this as any).beta = { messages: { create: async (p: any) => { ia.pedidos.push(p); return ia.resposta; } } };
    }
  }
  return { ...real, default: Falsa };
});

const EMPRESA = "12345678000190";
const VITTA = "11222333000181";
const nfse = (o: Parameters<typeof xmlNfseNacional>[0] = {}) =>
  xmlNfseNacional({ emitenteCnpj: EMPRESA, emitenteNome: "Clima Total", tomadorCnpj: VITTA, numero: "28732", valor: "4300.00", tpAmb: "1",
    competencia: "2026-12-15", servico: "Manutenção preventiva de 12 splits - dezembro", ...o });
const bytes = (s: string) => new TextEncoder().encode(s);
const HOJE = new Date("2026-12-22T15:00:00Z");

/** O que a IA "leu": tudo vazio, menos o que o teste passar */
const lido = (campos: Record<string, unknown>) => ({
  legivel: true, problema_imagem: null, tipo: null, cliente_documento: null, cliente_nome: null, numero_documento: null, data_emissao: null,
  valor_total: null, vencimento: null, parcelas: [], descricao: null, chave_nfe: null, emitente_documento: null, duvidosos: [], ...campos,
});

describe("Leitura da receita: XML e IA (puros)", () => {
  it("NFS-e emitida pela empresa: cliente = tomador, competência, valor do serviço, líquido e o serviço na descrição", () => {
    const l = lerXmlReceita(nfse({ valorLiquido: "4085.00" }));
    expect(l).toMatchObject({
      origem: "xml_nfse", tipo: "NFSE", clienteDocumento: VITTA, clienteNome: "Empresa Exemplo", numeroDocumento: "28732",
      dataEmissao: "2026-12-15", valor: 4300, valorLiquido: 4085, vencimento: null, emitenteDocumento: EMPRESA, homologacao: false,
      descricao: "Manutenção preventiva de 12 splits - dezembro",
    });
    expect(descricaoDaLeituraReceita(l)).toBe("Manutenção preventiva de 12 splits - dezembro");
    expect(lerXmlReceita(nfse({ tpAmb: "2" })).homologacao).toBe(true);
  });

  it("NF-e: cliente = destinatário; as duplicatas viram as parcelas; sem descrição, o documento e o cliente", () => {
    const l = lerXmlReceita(readFileSync(path.resolve(__dirname, "fixtures/nfe/nfe-4521-frigelar.xml"), "utf8"));
    expect(l).toMatchObject({ tipo: "NFE", clienteDocumento: EMPRESA, clienteNome: "CLIMA TOTAL LTDA", numeroDocumento: "4521", valor: 1749.3,
      vencimento: "2026-11-14", emitenteDocumento: VITTA });
    expect(l.parcelas).toHaveLength(3);
    expect(descricaoDaLeituraReceita(l)).toBe("NF-e 4521 · Clima Total Ltda");
    expect(descricaoDaLeituraReceita(l, "Clima Total")).toBe("NF-e 4521 · Clima Total");
  });

  it("XML que não é nota: erro claro; foto e PDF pedem a IA; arquivo estranho: erro", () => {
    expect(lerDocumentoReceitaSemIa(bytes("<pedido><n>1</n></pedido>"))).toEqual({ ok: false, precisaIa: false, erro: expect.stringMatching(/NF-e ou da NFS-e/) });
    expect(lerDocumentoReceitaSemIa(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toEqual({ ok: false, precisaIa: true, tipo: "imagem" });
    expect(lerDocumentoReceitaSemIa(bytes("%PDF-1.4"))).toEqual({ ok: false, precisaIa: true, tipo: "pdf" });
    expect(lerDocumentoReceitaSemIa(bytes("olá"))).toMatchObject({ ok: false, precisaIa: false });
  });

  it("IA: CNPJ com dígito errado fica vazio; datas fora da faixa caem; parcelas que fecham entram; ilegível = 422", () => {
    const l = sanearLeituraReceitaIa(lido({
      tipo: "CONTRATO", cliente_documento: "11.222.333/0001-82", cliente_nome: "Clínica Vitta", valor_total: 1200, data_emissao: "2031-01-01",
      vencimento: "2026-12-30", descricao: "Contrato de manutenção   mensal", duvidosos: ["valor", "inexistente"],
      parcelas: [{ vencimento: "2027-01-10", valor: 600 }, { vencimento: "2027-02-10", valor: 600 }],
    }), HOJE);
    expect(l).toMatchObject({ origem: "ia", tipo: "CONTRATO", clienteDocumento: null, clienteNome: "Clínica Vitta", dataEmissao: null, valor: 1200,
      vencimento: "2027-01-10", descricao: "Contrato de manutenção mensal", duvidosos: ["valor"] });
    expect(l.parcelas).toHaveLength(2);
    expect(sanearLeituraReceitaIa(lido({ cliente_documento: VITTA, valor_total: 50 }), HOJE).clienteDocumento).toBe(VITTA);
    expect(() => sanearLeituraReceitaIa(lido({ legivel: false, problema_imagem: "foto borrada" }), HOJE)).toThrow(/foto borrada/);
    expect(() => sanearLeituraReceitaIa(lido({ vencimento: "2026-12-30" }), HOJE)).toThrow(/cliente ou valor/);
  });
});

async function ler(arquivo: Uint8Array) {
  const { POST } = await import("@/app/api/contas-receber/ler-documento/route");
  const fd = new FormData();
  fd.append("arquivo", new File([new Uint8Array(arquivo)], "doc"));
  const res = await POST(new NextRequest("http://localhost/api/contas-receber/ler-documento", { method: "POST", body: fd }));
  return { status: res.status, json: await res.json().catch(() => null) };
}
const como = (empresaId: string, permissoes = permissoesTotais()) => {
  sessao.atual = { user: { id: `u-${empresaId}`, name: "Ana", email: `${empresaId}@x.com`, empresaId, role: "OPERADOR", permissoes, tecnicoId: null } };
};

describe.skipIf(!URL_PG)("Ler documento da Nova receita (PostgreSQL real)", () => {
  let prisma: any;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    process.env.ANTHROPIC_API_KEY ||= "chave-de-teste";
    (globalThis as any).prisma = undefined;
    vi.resetModules(); // um import do topo já carrega o prisma, antes de o endereço deste banco existir
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total", cnpj: "12.345.678/0001-90", email: "e1@x.com" },
      { id: "e2", nome: "Frio Norte", cnpj: "98.765.432/0001-10", email: "e2@x.com" },
      { id: "e3", nome: "Gelo Sul", cnpj: "55.666.777/0001-88", email: "e3@x.com" },
    ] });
    await prisma.usuario.createMany({ data: ["e1", "e2", "e3"].map((e) => ({ id: `u-${e}`, empresaId: e, nome: "Ana", email: `${e}@x.com`, senha: "x" })) });
    await prisma.empresaModulo.createMany({ data: [{ empresaId: "e1", modulo: "frivoIa", ativo: true }, { empresaId: "e2", modulo: "frivoIa", ativo: true }] });
    // A Vitta: na e1 com máscara (cadastro antigo); a Hotel só na e2
    await prisma.cliente.createMany({ data: [
      { id: "c-vitta", empresaId: "e1", nome: "Clínica Vitta Diagnósticos Ltda", nomeFantasia: "Clínica Vitta", cpfCnpj: "11.222.333/0001-81" },
      { id: "c-hotel-e2", empresaId: "e2", nome: "Hotel Ipê Real", cpfCnpj: "33444555000162" },
    ] });
  }, 180_000);

  afterAll(async () => {
    if (!prisma) return;
    await prisma.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma.$disconnect();
  });

  it("NFS-e da empresa: o cliente do cadastro (achado com máscara), sem aviso, e nada gravado", async () => {
    como("e1");
    const r = await ler(bytes(nfse()));
    expect(r.status).toBe(200);
    expect(r.json.cliente).toEqual({ id: "c-vitta", nome: "Clínica Vitta", ativo: true });
    expect(r.json.leitura).toMatchObject({ tipo: "NFSE", valor: 4300, numeroDocumento: "28732" });
    expect(r.json.conferir).toEqual(["valor"]);
    expect(r.json.naoLidos).toEqual(["vencimento"]);
    expect(r.json.avisos).toEqual([]);
    expect(r.json.duplicadas).toEqual([]);
    expect(await prisma.contaReceber.count()).toBe(0);
    expect(await prisma.cliente.count()).toBe(2);
  });

  it("avisos: emitida por outro CNPJ, homologação, cliente fora do cadastro (o de outra empresa não aparece) e valor líquido menor", async () => {
    como("e1");
    const r = await ler(bytes(nfse({ emitenteCnpj: "98765432000110", tomadorCnpj: "33444555000162", tpAmb: "2", valorLiquido: "4085.00" })));
    expect(r.status).toBe(200);
    expect(r.json.cliente).toBeNull();
    expect(r.json.avisos.map((a: string) => a.replace(/\u00a0/g, " "))).toEqual([
      "A NFS-e 28732 foi emitida pelo CNPJ 98.765.432/0001-10, não pela empresa. Confira antes de salvar.",
      "A NFS-e 28732 é de homologação (teste), sem valor fiscal.",
      "Cliente Empresa Exemplo (33.444.555/0001-62) fora do cadastro: cadastre e escolha no campo Cliente.",
      "Valor líquido da nota: R$ 4.085,00 (com retenções). Informe as retenções na conta.",
    ]);
    como("e2");
    const r2 = await ler(bytes(nfse({ emitenteCnpj: "98765432000110", tomadorCnpj: "33444555000162" })));
    expect(r2.json.cliente).toMatchObject({ id: "c-hotel-e2" });
  });

  it("conta já lançada: a nota ligada à conta e a conta do cliente com o mesmo número; só da empresa", async () => {
    como("e1");
    await prisma.contaReceber.createMany({ data: [
      { id: "cr-nota", empresaId: "e1", clienteId: "c-vitta", numero: "CR-10", descricao: "Fatura OS-12", valor: 4300, status: "A_RECEBER", dataVencimento: new Date("2027-01-10T00:00:00Z") },
      { id: "cr-ref", empresaId: "e1", clienteId: "c-vitta", numero: "CR-11", descricao: "Lançada à mão", valor: 4300, status: "A_RECEBER", codigoReferencia: "28732" },
      { id: "cr-canc", empresaId: "e1", clienteId: "c-vitta", numero: "CR-12", descricao: "Cancelada", valor: 4300, status: "CANCELADO", codigoReferencia: "28732" },
      { id: "cr-e2", empresaId: "e2", clienteId: "c-hotel-e2", numero: "CR-90", descricao: "Da outra", valor: 1, status: "A_RECEBER", codigoReferencia: "28732" },
    ] });
    await prisma.notaFiscal.create({ data: {
      empresaId: "e1", clienteId: "c-vitta", contaReceberId: "cr-nota", origem: "OS", ambiente: "PRODUCAO", grupo: "g1", valorServicos: 4300,
      discriminacao: "Manutenção", tomadorCpfCnpj: VITTA, tomadorNome: "Clínica Vitta", numero: "28732", status: "CONCLUIDO",
    } });
    const r = await ler(bytes(nfse()));
    expect(r.json.duplicadas).toEqual([
      { id: "cr-nota", numero: "CR-10", descricao: "Fatura OS-12", valor: 4300, vencimento: "2027-01-10", motivo: "nota" },
      { id: "cr-ref", numero: "CR-11", descricao: "Lançada à mão", valor: 4300, vencimento: null, motivo: "numero" },
    ]);
  });

  it("foto: lida pela IA (simulada), o cliente pelo CNPJ conferido e o custo em ia_uso", async () => {
    como("e1");
    ia.resposta = { id: "m", type: "message", role: "assistant", model: "claude-opus-5-5", stop_reason: "end_turn",
      content: [{ type: "text", text: JSON.stringify(lido({ tipo: "CONTRATO", cliente_documento: VITTA, valor_total: 1200, descricao: "Contrato mensal", vencimento: "2027-01-10" })) }],
      usage: { input_tokens: 1500, output_tokens: 300, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } };
    const antes = await prisma.iaUso.count();
    const r = await ler(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46]));
    expect(r.status).toBe(200);
    expect(r.json.leitura).toMatchObject({ origem: "ia", tipo: "CONTRATO", valor: 1200, descricao: "Contrato mensal" });
    expect(r.json.cliente).toMatchObject({ id: "c-vitta" });
    expect(r.json.conferir).toEqual(["valor", "vencimento"]);
    expect(await prisma.iaUso.count()).toBe(antes + 1);
    expect(ia.pedidos.at(-1).system ?? JSON.stringify(ia.pedidos.at(-1))).toMatch(/RECEITA/);
  });

  it("sem o módulo Frivo IA: 403; sem Financeiro › contas a receber: 403", async () => {
    como("e3");
    const r = await ler(bytes(nfse()));
    expect(r.status).toBe(403);
    expect(r.json).toMatchObject({ modulo: "frivoIa" });
    como("e1", montarPermissoes({ financeiro: ["visualizar"] }));
    expect((await ler(bytes(nfse()))).status).toBe(403);
  });
});
