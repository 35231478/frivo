/**
 * 17/12, item 1: a NFS-e leva as retenções federais da fatura (Prisma real, PostgreSQL real; o PlugNotas é simulado:
 * o teste guarda o JSON que seria enviado). A medição tem IR, PIS, COFINS e CSLL; a prévia mostra a parte de cada nota
 * e o envio leva `servico[].retencao` com os mesmos valores da fatura. Medição sem retenção: a nota sai como antes.
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/nfse-retencoes-federais-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_nfse_ret_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const enviados: any[] = [];
let seq = 0;
vi.mock("@/lib/nfse/plugnotas", async (orig) => ({
  ...(await orig<typeof import("@/lib/nfse/plugnotas")>()),
  ambienteDisponivel: () => true,
  emitirNfse: vi.fn(async (ambiente: string, corpo: unknown) => {
    enviados.push({ ambiente, corpo });
    seq += 1;
    return { id: `plug-${seq}`, protocolo: `prot-${seq}` };
  }),
}));
vi.mock("@/lib/nfse/municipio", async (orig) => ({ ...(await orig<typeof import("@/lib/nfse/municipio")>()), buscarMunicipio: vi.fn(async () => null) }));
vi.setConfig({ testTimeout: 60_000 });

describe.skipIf(!URL_PG)("NFS-e com as retenções federais da fatura (PostgreSQL real)", () => {
  let prisma: any;
  let srv: typeof import("@/lib/nfse/emissao-server");

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    srv = await import("@/lib/nfse/emissao-server");

    await prisma.empresa.create({ data: { id: "e1", nome: "Termo Exemplo", cnpj: "12.345.678/0001-90", email: "e@x.com", cnaePrincipal: "4322302" } });
    await prisma.configuracao.create({ data: { empresaId: "e1", issAliquota: 5 } });
    await prisma.empresaFiscal.create({ data: {
      empresaId: "e1", status: "ATIVO", ambiente: "HOMOLOGACAO", emitenteAmbiente: "HOMOLOGACAO", emitenteCnpj: "12345678000190",
      codigoMunicipio: "5220454", municipioNome: "Senador Canedo", municipioUf: "GO", certificadoValidoAte: new Date("2030-01-01"),
    } });
    await prisma.usuario.create({ data: { id: "uA", empresaId: "e1", nome: "Ana", email: "ana@x.com", senha: "x", role: "ADMIN" } });
    await prisma.cliente.create({ data: {
      id: "c1", empresaId: "e1", nome: "Indústria Exemplo", cpfCnpj: "11.222.333/0001-81", email: "fin@exemplo.com",
      endereco: "Rua das Flores", numero: "10", bairro: "Centro", cidade: "Senador Canedo", estado: "GO", cep: "75250-000",
    } });
    await prisma.servico.createMany({ data: [
      { id: "sManu", empresaId: "e1", nome: "Manutenção", codigo: "MANU01", codigoLc116: "14.01", aliquotaISS: 5 },
      { id: "sInst", empresaId: "e1", nome: "Instalação", codigo: "INST01", codigoLc116: "07.02", aliquotaISS: 5 },
    ] });
    const medicao = (id: string, ret: Record<string, number | null>, valorRetencoes: number) => prisma.medicao.create({ data: {
      id, empresaId: "e1", clienteId: "c1", numero: id, tipo: "ADICIONAL", status: "PC_RECEBIDO", valorTotal: 1000, valorLiquido: 1000,
      tokenPublico: `tok-${id}`, ...ret, valorRetencoes,
      itens: { create: [
        { id: `${id}-a`, tipo: "SERVICO", servicoId: "sManu", descricao: "Manutenção preventiva", quantidade: 1, valorUnitario: 600, valorTotal: 600, ordem: 0 },
        { id: `${id}-b`, tipo: "SERVICO", servicoId: "sInst", descricao: "Instalação de split", quantidade: 1, valorUnitario: 400, valorTotal: 400, ordem: 1 },
      ] },
    } });
    // IR 1,5% (15,00) + PIS 0,65% (6,50) + COFINS 3% (30,00) + CSLL 1% (10,00) = 61,50 — a conta a receber sai por 938,50
    await medicao("MED-RET", { retIrAliquota: 1.5, retPisAliquota: 0.65, retCofinsAliquota: 3, retCsllAliquota: 1 }, 61.5);
    await medicao("MED-SEM", {}, 0);
  }, 240_000);

  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  it("prévia: cada nota mostra a parte dela nas retenções; as duas somam a fatura", async () => {
    const p = await srv.previaEmissao("e1", "MED-RET");
    expect(p.pendencias).toEqual([]);
    expect(p.grupos.map((g: any) => [g.codigoTributacao, g.retencoes.map((r: any) => `${r.rotulo} ${r.valor}`)])).toEqual([
      ["14.01", ["IR 9", "PIS 3.9", "COFINS 18", "CSLL 6"]],
      ["07.02", ["IR 6", "PIS 2.6", "COFINS 12", "CSLL 4"]],
    ]);
    const total = p.grupos.flatMap((g: any) => g.retencoes).reduce((s: number, r: any) => s + Math.round(r.valor * 100), 0) / 100;
    expect(total).toBe(61.5);
  });

  it("emissão (homologação): o PlugNotas recebe `retencao` em cada nota, com os valores da fatura", async () => {
    enviados.length = 0;
    const r = await srv.emitirNotas({ id: "uA", empresaId: "e1" }, "MED-RET", { origem: "MEDICAO" });
    expect(r.map((x: any) => x.status)).toEqual(["PROCESSANDO", "PROCESSANDO"]);
    expect(enviados.map((e) => e.ambiente)).toEqual(["HOMOLOGACAO", "HOMOLOGACAO"]);
    const [n1, n2] = enviados.map((e) => e.corpo.servico[0]);
    expect(n1.retencao).toEqual({ irrf: { aliquota: 1.5, valor: 9 }, pis: { aliquota: 0.65, valor: 3.9 }, cofins: { aliquota: 3, valor: 18 }, csll: { aliquota: 1, valor: 6 } });
    expect(n2.retencao).toEqual({ irrf: { aliquota: 1.5, valor: 6 }, pis: { aliquota: 0.65, valor: 2.6 }, cofins: { aliquota: 3, valor: 12 }, csll: { aliquota: 1, valor: 4 } });
    // o valor do serviço na nota continua o bruto: as retenções não mudam a nota, só a cobrança (que já saía pelo líquido)
    expect([n1.valor, n2.valor]).toEqual([{ servico: 600 }, { servico: 400 }]);
    expect(await prisma.notaFiscal.count({ where: { medicaoId: "MED-RET", ambiente: "HOMOLOGACAO" } })).toBe(2);
  });

  it("medição sem retenção: a nota sai sem o campo `retencao` (igual a antes)", async () => {
    enviados.length = 0;
    const r = await srv.emitirNotas({ id: "uA", empresaId: "e1" }, "MED-SEM", { origem: "MEDICAO" });
    expect(r.map((x: any) => x.status)).toEqual(["PROCESSANDO", "PROCESSANDO"]);
    expect(enviados).toHaveLength(2);
    for (const e of enviados) expect("retencao" in e.corpo.servico[0]).toBe(false);
  });
});
