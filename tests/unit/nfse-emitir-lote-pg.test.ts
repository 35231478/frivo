/**
 * "Emitir NFS-e" em lote na lista de Faturas (lacuna do Conta Azul: "Gerar notas fiscais"), pela rota única das ações em
 * massa, com o Prisma num PostgreSQL REAL. O PlugNotas é simulado (o teste guarda o que seria enviado): nada sai daqui.
 *  - as faturas aprovadas emitem pela emissão de sempre, no ambiente do emitente (homologação);
 *  - a que não foi aprovada, a que já tem nota e a de outra empresa não emitem e voltam com o motivo;
 *  - repetir o lote não manda nota em dobro;
 *  - sem Financeiro › Fiscal = 403, nada enviado.
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/nfse-emitir-lote-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, type Permissoes } from "@/lib/permissoes";
import { ENTIDADE, podeAcao } from "@/lib/acoes-massa/acoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_nfse_lote_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const enviados: { ambiente: string; corpo: any }[] = [];
let seq = 0;
vi.mock("@/lib/nfse/plugnotas", async (orig) => ({
  ...(await orig<typeof import("@/lib/nfse/plugnotas")>()),
  ambienteDisponivel: () => true,
  consultarEmpresa: vi.fn(async () => null),
  emitirNfse: vi.fn(async (ambiente: string, corpo: unknown) => {
    enviados.push({ ambiente, corpo });
    seq += 1;
    return { id: `plug-${seq}`, protocolo: `prot-${seq}` };
  }),
}));
vi.mock("@/lib/nfse/municipio", async (orig) => ({ ...(await orig<typeof import("@/lib/nfse/municipio")>()), buscarMunicipio: vi.fn(async () => null) }));
const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.setConfig({ testTimeout: 60_000 });

const FISCAL = montarPermissoes({ financeiro: ["visualizar", "medicoes", "fiscal"] });
const SO_FATURAS = montarPermissoes({ financeiro: ["visualizar", "medicoes"] });
const logar = (permissoes: Permissoes) => { sessao.atual = { user: { id: "uA", name: "Ana", email: "ana@x.com", empresaId: "e1", role: "OPERADOR", permissoes } }; };

describe("a ação na lista de Faturas", () => {
  it("Emitir NFS-e pede Financeiro › Fiscal e vai de 10 em 10", () => {
    expect(ENTIDADE.faturas.acoes["emitir-nfse"]).toMatchObject({ rotulo: "Emitir NFS-e", titulo: "Emitir NFS-e de", tamanhoParte: 10 });
    expect(podeAcao(FISCAL, "OPERADOR", "faturas", "emitir-nfse")).toBe(true);
    expect(podeAcao(SO_FATURAS, "OPERADOR", "faturas", "emitir-nfse")).toBe(false);
    // com o módulo NFS-e desligado, a ação some
    expect(podeAcao(FISCAL, "OPERADOR", "faturas", "emitir-nfse", new Set(["fiscal"]))).toBe(false);
  });
});

describe.skipIf(!URL_PG)("Emitir NFS-e em lote (PostgreSQL real, PlugNotas simulado)", () => {
  let prisma: any;
  let rota: typeof import("@/app/api/acoes-massa/route");
  const lote = async (ids: string[]) => {
    const r = await rota.POST(new NextRequest("http://x/api/acoes-massa", { method: "POST", body: JSON.stringify({ entidade: "faturas", acao: "emitir-nfse", ids }) }));
    return { status: r.status, corpo: await r.json() };
  };

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    rota = await import("@/app/api/acoes-massa/route");

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Termo Exemplo", cnpj: "12.345.678/0001-90", email: "e@x.com", cnaePrincipal: "4322302" },
      { id: "e2", nome: "Outra", cnpj: "98.765.432/0001-10", email: "o@x.com" },
    ] });
    await prisma.configuracao.create({ data: { empresaId: "e1", issAliquota: 5 } });
    await prisma.empresaFiscal.create({ data: {
      empresaId: "e1", status: "ATIVO", ambiente: "HOMOLOGACAO", emitenteAmbiente: "HOMOLOGACAO", emitenteCnpj: "12345678000190",
      codigoMunicipio: "5220454", municipioNome: "Senador Canedo", municipioUf: "GO", certificadoValidoAte: new Date("2030-01-01"),
    } });
    await prisma.usuario.create({ data: { id: "uA", empresaId: "e1", nome: "Ana", email: "ana@x.com", senha: "x" } });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Indústria Exemplo", cpfCnpj: "11.222.333/0001-81", email: "fin@exemplo.com",
        endereco: "Rua das Flores", numero: "10", bairro: "Centro", cidade: "Senador Canedo", estado: "GO", cep: "75250-000" },
      { id: "c2", empresaId: "e2", nome: "Outro", cpfCnpj: "60.701.190/0001-04" },
    ] });
    await prisma.servico.create({ data: { id: "sManu", empresaId: "e1", nome: "Manutenção", codigo: "MANU01", codigoLc116: "14.01", aliquotaISS: 5 } });
    const fatura = (id: string, status: string, o: Record<string, unknown> = {}) => prisma.medicao.create({ data: {
      id, empresaId: "e1", clienteId: "c1", numero: id, tipo: "ADICIONAL", status, valorTotal: 500, valorLiquido: 500, tokenPublico: `tok-${id}`,
      itens: { create: [{ id: `${id}-a`, tipo: "SERVICO", servicoId: "sManu", descricao: "Manutenção preventiva", quantidade: 1, valorUnitario: 500, valorTotal: 500, ordem: 0 }] },
      ...o,
    } });
    await fatura("MED-1", "PC_RECEBIDO");
    await fatura("MED-2", "PC_RECEBIDO");
    await fatura("MED-RASC", "AGUARDANDO_APROVACAO");
    await fatura("MED-MANUAL", "NF_EMITIDA", { nfs: { create: [{ numero: "777" }] } });
    await prisma.medicao.create({ data: { id: "MED-OUTRA", empresaId: "e2", clienteId: "c2", numero: "MED-OUTRA", tipo: "ADICIONAL", status: "PC_RECEBIDO", valorTotal: 1, valorLiquido: 1, tokenPublico: "tok-o" } });
  }, 240_000);

  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  it("sem Financeiro › Fiscal: 403 e nada enviado", async () => {
    logar(SO_FATURAS);
    enviados.length = 0;
    const r = await lote(["MED-1"]);
    expect(r.status).toBe(403);
    expect(enviados).toHaveLength(0);
    expect(await prisma.notaFiscal.count()).toBe(0);
  });

  it("as aprovadas emitem em homologação; as outras voltam com o motivo e o resto segue", async () => {
    logar(FISCAL);
    enviados.length = 0;
    const r = await lote(["MED-1", "MED-RASC", "MED-2", "MED-MANUAL", "MED-OUTRA"]);
    expect(r.status).toBe(200);
    const por = Object.fromEntries(r.corpo.resultados.map((x: any) => [x.id, x]));
    expect(por["MED-1"]).toMatchObject({ ok: true, detalhe: "1 nota enviada" });
    expect(por["MED-2"]).toMatchObject({ ok: true, detalhe: "1 nota enviada" });
    expect(por["MED-RASC"]).toMatchObject({ ok: false, codigo: "bloqueado" });
    expect(por["MED-RASC"].motivo).toMatch(/^Para a NFS-e sair: .*precisa estar aprovada/);
    expect(por["MED-MANUAL"]).toMatchObject({ ok: false, codigo: "bloqueado" });
    expect(por["MED-MANUAL"].motivo).toMatch(/NF registrada à mão \(nº 777\)/);
    expect(por["MED-OUTRA"]).toMatchObject({ ok: false, codigo: "nao_encontrado" });
    expect(r.corpo.resumo).toEqual({ total: 5, feitas: 2, naoPuderam: 3 });
    expect(enviados.map((e) => e.ambiente)).toEqual(["HOMOLOGACAO", "HOMOLOGACAO"]);
    const notas = await prisma.notaFiscal.findMany({ orderBy: { medicaoId: "asc" }, select: { medicaoId: true, empresaId: true, ambiente: true, emitidaPorId: true } });
    expect(notas).toEqual([
      { medicaoId: "MED-1", empresaId: "e1", ambiente: "HOMOLOGACAO", emitidaPorId: "uA" },
      { medicaoId: "MED-2", empresaId: "e1", ambiente: "HOMOLOGACAO", emitidaPorId: "uA" },
    ]);
  });

  it("repetir o lote não manda nota em dobro", async () => {
    logar(FISCAL);
    enviados.length = 0;
    const r = await lote(["MED-1", "MED-2"]);
    expect(r.corpo.resumo).toMatchObject({ feitas: 0, naoPuderam: 2 });
    for (const x of r.corpo.resultados) expect(x).toMatchObject({ ok: false, codigo: "bloqueado" });
    expect(enviados).toHaveLength(0);
    expect(await prisma.notaFiscal.count()).toBe(2);
  });
});
