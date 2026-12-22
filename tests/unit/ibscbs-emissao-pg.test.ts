/**
 * Reforma tributária — a classificação do IBS/CBS na emissão da NFS-e (Prisma real, PostgreSQL real; o PlugNotas é
 * simulado: o teste guarda o JSON que seria enviado e responde o GET /empresa com ou sem o Padrão Nacional):
 *  - Padrão Nacional + padrão da empresa: `versaoEsquema` RTC009 e `servico[].ibscbs`; a nota guarda a classificação;
 *  - serviço com classificação própria: nota separada, com a dele (CST sem tributação: sem cIndOp);
 *  - falta o cIndOp: 409 com a pendência e NADA é gravado nem enviado;
 *  - emitente fora do Padrão Nacional, ou empresa sem classificação: a nota sai como antes (sem RTC009);
 *  - multiempresa: o padrão de outra empresa não vale;
 *  - parte 4: quem destaca (regime regular) grava na nota as alíquotas do envio; a prévia e a nota emitida levam
 *    o que o painel de totais precisa; o corpo enviado continua só com a classificação (quem calcula é a Sefin).
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/ibscbs-emissao-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_ibscbs_emis_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const estado = vi.hoisted(() => ({ enviados: [] as any[], seq: 0, nacional: true }));
vi.mock("@/lib/nfse/plugnotas", async (orig) => ({
  ...(await orig<typeof import("@/lib/nfse/plugnotas")>()),
  ambienteDisponivel: () => true,
  consultarEmpresa: vi.fn(async () => ({ nfse: { config: { nfseNacional: estado.nacional } } })),
  emitirNfse: vi.fn(async (ambiente: string, corpo: unknown) => {
    estado.enviados.push({ ambiente, corpo });
    estado.seq += 1;
    return { id: `plug-${estado.seq}`, protocolo: `prot-${estado.seq}` };
  }),
}));
vi.mock("@/lib/nfse/municipio", async (orig) => ({ ...(await orig<typeof import("@/lib/nfse/municipio")>()), buscarMunicipio: vi.fn(async () => null) }));
vi.setConfig({ testTimeout: 60_000 });

describe.skipIf(!URL_PG)("NFS-e com a classificação do IBS/CBS (PostgreSQL real)", () => {
  let prisma: any;
  let srv: typeof import("@/lib/nfse/emissao-server");
  const emitir = (medicaoId: string, empresaId = "e1") => srv.emitirNotas({ id: empresaId === "e1" ? "uA" : "uB", empresaId }, medicaoId, { origem: "MEDICAO" });
  const corpos = () => estado.enviados.map((e) => e.corpo);

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    srv = await import("@/lib/nfse/emissao-server");

    for (const [e, cnpj, u] of [["e1", "12345678000190", "uA"], ["e2", "98765432000110", "uB"]] as const) {
      await prisma.empresa.create({ data: { id: e, nome: `Empresa ${e}`, cnpj, email: `${e}@x.com`, cnaePrincipal: "4322302" } });
      await prisma.configuracao.create({ data: { empresaId: e, issAliquota: 5 } });
      await prisma.empresaFiscal.create({ data: {
        empresaId: e, status: "ATIVO", ambiente: "HOMOLOGACAO", emitenteAmbiente: "HOMOLOGACAO", emitenteCnpj: cnpj,
        codigoMunicipio: "5220454", municipioNome: "Senador Canedo", municipioUf: "GO", certificadoValidoAte: new Date("2030-01-01"),
        // a outra empresa tem um padrão diferente: não pode vazar
        ...(e === "e2" ? { ibscbsClassTribPadrao: "200001", ibscbsIndOpPadrao: "050102" } : {}),
      } });
      await prisma.usuario.create({ data: { id: u, empresaId: e, nome: u, email: `${u}@x.com`, senha: "x", role: "ADMIN" } });
      await prisma.cliente.create({ data: {
        id: `c-${e}`, empresaId: e, nome: "Indústria Exemplo", cpfCnpj: "11.222.333/0001-81", email: "fin@exemplo.com",
        endereco: "Rua das Flores", numero: "10", bairro: "Centro", cidade: "Senador Canedo", estado: "GO", cep: "75250-000",
      } });
    }
    await prisma.servico.createMany({ data: [
      { id: "sManu", empresaId: "e1", nome: "Manutenção", codigo: "MANU01", codigoLc116: "14.01", aliquotaISS: 5 },
      { id: "sLimp", empresaId: "e1", nome: "Limpeza", codigo: "LIMP01", codigoLc116: "14.01", aliquotaISS: 5 },
      // classificação própria, CST sem tributação a declarar (imunidade): vai sem cIndOp
      { id: "sImune", empresaId: "e1", nome: "Imune", codigo: "IMUN01", codigoLc116: "14.01", aliquotaISS: 5, ibscbsClassTrib: "410001", ibscbsIndOp: "050101" },
      { id: "sB", empresaId: "e2", nome: "Manutenção B", codigo: "MANU01", codigoLc116: "14.01", aliquotaISS: 5 },
    ] });
    let n = 0;
    (globalThis as any).__medicao = async (empresaId: string, servicos: string[]) => {
      const id = `MED-${++n}`;
      await prisma.medicao.create({ data: {
        id, empresaId, clienteId: `c-${empresaId}`, numero: id, tipo: "ADICIONAL", status: "PC_RECEBIDO",
        valorTotal: 300 * servicos.length, valorLiquido: 300 * servicos.length, tokenPublico: `tok-${id}`,
        itens: { create: servicos.map((servicoId, k) => ({ id: `${id}-${k}`, tipo: "SERVICO", servicoId, descricao: `Item ${k}`, quantidade: 1, valorUnitario: 300, valorTotal: 300, ordem: k })) },
      } });
      return id;
    };
  }, 240_000);
  const medicao = (empresaId: string, servicos: string[]): Promise<string> => (globalThis as any).__medicao(empresaId, servicos);
  const padrao = (data: Record<string, string | null>) => prisma.empresaFiscal.update({ where: { empresaId: "e1" }, data });

  beforeEach(() => { estado.enviados.length = 0; estado.nacional = true; });
  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  it("quem já usa (sem classificação): a nota sai como antes, sem RTC009 nem ibscbs", async () => {
    const m = await medicao("e1", ["sManu"]);
    expect((await emitir(m)).map((r: any) => r.status)).toEqual(["PROCESSANDO"]);
    expect("versaoEsquema" in corpos()[0]).toBe(false);
    expect("ibscbs" in corpos()[0].servico[0]).toBe(false);
    expect(await prisma.notaFiscal.findFirst({ where: { medicaoId: m }, select: { ibscbsClassTrib: true, ibscbsIndOp: true } })).toEqual({ ibscbsClassTrib: null, ibscbsIndOp: null });
  });

  it("falta o cIndOp no padrão: 409 com a pendência e nada é gravado nem enviado", async () => {
    await padrao({ ibscbsClassTribPadrao: "000001", ibscbsIndOpPadrao: null });
    const m = await medicao("e1", ["sManu"]);
    const erro: any = await emitir(m).catch((e) => e);
    expect(erro.status).toBe(409);
    expect(erro.pendencias.map((p: any) => [p.area, p.texto, p.rotuloLink])).toEqual([
      ["emitente", expect.stringMatching(/falta o indicador da operação do IBS\/CBS \(cIndOp\) na classificação padrão da empresa\.$/), "Abrir Dados fiscais"],
    ]);
    expect(estado.enviados).toEqual([]);
    expect(await prisma.notaFiscal.count({ where: { medicaoId: m } })).toBe(0);
    // fora do Padrão Nacional a classificação não vai: não é pendência
    estado.nacional = false;
    expect((await emitir(m)).map((r: any) => r.status)).toEqual(["PROCESSANDO"]);
    expect("versaoEsquema" in corpos()[0]).toBe(false);
  });

  it("Padrão Nacional com o padrão da empresa: RTC009, o grupo ibscbs e a classificação gravada na nota", async () => {
    await padrao({ ibscbsClassTribPadrao: "000001", ibscbsIndOpPadrao: "050101" });
    const m = await medicao("e1", ["sManu", "sLimp"]);
    expect((await emitir(m)).map((r: any) => r.status)).toEqual(["PROCESSANDO"]);
    const [corpo] = corpos();
    expect(corpo.versaoEsquema).toBe("RTC009");
    expect(corpo.servico).toHaveLength(1);
    expect(corpo.servico[0].ibscbs).toEqual({ finalidadeNFSe: 0, operacaoPessoal: 0, codigoOperacao: "050101", valores: { tributacao: { cst: "000", cct: "000001" } } });
    expect(corpo.servico[0].codigo).toBe("140101");
    expect(await prisma.notaFiscal.findFirst({ where: { medicaoId: m }, select: { ibscbsClassTrib: true, ibscbsIndOp: true } })).toEqual({ ibscbsClassTrib: "000001", ibscbsIndOp: "050101" });
  });

  it("serviço com classificação própria: nota separada; CST sem tributação vai sem cIndOp", async () => {
    const m = await medicao("e1", ["sManu", "sImune"]);
    expect(await emitir(m)).toHaveLength(2);
    expect(corpos().map((c) => c.servico[0].ibscbs)).toEqual([
      { finalidadeNFSe: 0, operacaoPessoal: 0, codigoOperacao: "050101", valores: { tributacao: { cst: "000", cct: "000001" } } },
      { finalidadeNFSe: 0, operacaoPessoal: 0, valores: { tributacao: { cst: "410", cct: "410001" } } },
    ]);
    const notas = await prisma.notaFiscal.findMany({ where: { medicaoId: m }, orderBy: { criadoEm: "asc" }, select: { ibscbsClassTrib: true, ibscbsIndOp: true } });
    expect(notas).toEqual([{ ibscbsClassTrib: "000001", ibscbsIndOp: "050101" }, { ibscbsClassTrib: "410001", ibscbsIndOp: null }]);
  });

  it("fora do Padrão Nacional: a nota sai como antes, e a nota não guarda classificação", async () => {
    estado.nacional = false;
    const m = await medicao("e1", ["sManu"]);
    await emitir(m);
    expect(["versaoEsquema" in corpos()[0], "ibscbs" in corpos()[0].servico[0], corpos()[0].servico[0].codigo]).toEqual([false, false, "14.01"]);
    expect(await prisma.notaFiscal.findFirst({ where: { medicaoId: m }, select: { ibscbsClassTrib: true } })).toEqual({ ibscbsClassTrib: null });
  });

  it("multiempresa: cada empresa usa o seu padrão", async () => {
    const m = await medicao("e2", ["sB"]);
    await emitir(m, "e2");
    expect(corpos()[0].servico[0].ibscbs.valores.tributacao).toEqual({ cst: "200", cct: "200001" });
    expect(corpos()[0].servico[0].ibscbs.codigoOperacao).toBe("050102");
  });

  it("regime regular: a nota guarda as alíquotas do envio; o corpo vai só com a classificação", async () => {
    await padrao({ ibscbsClassTribPadrao: "000001", ibscbsIndOpPadrao: "050101" });
    await prisma.empresaFiscal.update({ where: { empresaId: "e1" }, data: { regimeTributario: "LUCRO_PRESUMIDO", ibsAliquotaUf: 0.05, ibsAliquotaMun: 0.05, cbsAliquota: 0.9 } });
    const m = await medicao("e1", ["sManu"]);
    // a prévia leva o que o painel precisa: a classificação do grupo e a situação da empresa
    const previa = await srv.previaEmissao("e1", m);
    expect(previa.grupos.map((g: any) => g.ibscbs)).toEqual([{ classTrib: "000001" }]);
    expect(previa.ibscbsEmpresa).toEqual({ destaca: true, aliquotas: { ibsUf: 0.05, ibsMun: 0.05, cbs: 0.9 } });
    expect(JSON.stringify(previa)).not.toMatch(/prefeitura|certificadoId/);
    await emitir(m);
    expect(corpos()[0].servico[0].ibscbs).toEqual({ finalidadeNFSe: 0, operacaoPessoal: 0, codigoOperacao: "050101", valores: { tributacao: { cst: "000", cct: "000001" } } });
    const nota = await prisma.notaFiscal.findFirst({ where: { medicaoId: m }, select: { id: true, ibsAliquotaUf: true, ibsAliquotaMun: true, cbsAliquota: true } });
    expect([nota.ibsAliquotaUf, nota.ibsAliquotaMun, nota.cbsAliquota].map(Number)).toEqual([0.05, 0.05, 0.9]);
    // o IBS e a CBS são só destaque: a nota e a medição (de onde saem a fatura, o contas a receber e o boleto) seguem
    // com os valores do serviço, sem nada somado
    const valores = await prisma.notaFiscal.findUnique({ where: { id: nota.id }, select: { valorServicos: true, valorDesconto: true } });
    expect([valores!.valorServicos, valores!.valorDesconto].map(Number)).toEqual([300, 0]);
    const med = await prisma.medicao.findUnique({ where: { id: m }, select: { valorTotal: true, valorLiquido: true } });
    expect([med!.valorTotal, med!.valorLiquido].map(Number)).toEqual([300, 300]);
    // a empresa muda a alíquota depois: a nota emitida continua com a do envio
    await prisma.empresaFiscal.update({ where: { empresaId: "e1" }, data: { cbsAliquota: 8.8 } });
    const { detalheNota } = await import("@/lib/nfse/central-server");
    expect((await detalheNota("e1", nota.id))!.ibscbs).toEqual({ classTrib: "000001", destaca: true, aliquotas: { ibsUf: 0.05, ibsMun: 0.05, cbs: 0.9 } });
    // multiempresa: a nota de outra empresa não abre
    expect(await detalheNota("e2", nota.id)).toBeNull();
  });

  it("Simples sem o regime regular: a nota vai com a classificação e sem alíquotas (o painel não mostra valores)", async () => {
    await prisma.empresaFiscal.update({ where: { empresaId: "e1" }, data: { regimeTributario: "SIMPLES_NACIONAL", ibscbsRegimeRegular: false } });
    const m = await medicao("e1", ["sManu"]);
    expect((await srv.previaEmissao("e1", m)).ibscbsEmpresa).toMatchObject({ destaca: false });
    await emitir(m);
    const nota = await prisma.notaFiscal.findFirst({ where: { medicaoId: m }, select: { id: true, ibscbsClassTrib: true, ibsAliquotaUf: true, cbsAliquota: true } });
    expect(nota).toMatchObject({ ibscbsClassTrib: "000001", ibsAliquotaUf: null, cbsAliquota: null });
    const { detalheNota } = await import("@/lib/nfse/central-server");
    expect((await detalheNota("e1", nota.id))!.ibscbs).toEqual({ classTrib: "000001", destaca: false, aliquotas: { ibsUf: null, ibsMun: null, cbs: null } });
  });

  it("regime regular sem as três alíquotas: a nota não guarda alíquota pela metade", async () => {
    await prisma.empresaFiscal.update({ where: { empresaId: "e1" }, data: { regimeTributario: "LUCRO_REAL", ibsAliquotaUf: 0.05, ibsAliquotaMun: null, cbsAliquota: 0.9 } });
    const m = await medicao("e1", ["sManu"]);
    await emitir(m);
    expect(await prisma.notaFiscal.findFirst({ where: { medicaoId: m }, select: { ibsAliquotaUf: true, cbsAliquota: true } })).toEqual({ ibsAliquotaUf: null, cbsAliquota: null });
  });
});
