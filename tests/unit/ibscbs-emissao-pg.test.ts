/**
 * Reforma tributária — a classificação do IBS/CBS na emissão da NFS-e (Prisma real, PostgreSQL real; o PlugNotas é
 * simulado: o teste guarda o JSON que seria enviado e responde o GET /empresa com ou sem o Padrão Nacional):
 *  - Padrão Nacional + padrão da empresa: `versaoEsquema` RTC009 e `servico[].ibscbs`; a nota guarda a classificação;
 *  - serviço com classificação própria: nota separada, com a dele (CST sem tributação: sem cIndOp);
 *  - falta o cIndOp: 409 com a pendência e NADA é gravado nem enviado;
 *  - emitente fora do Padrão Nacional, ou empresa sem classificação: a nota sai como antes (sem RTC009);
 *  - multiempresa: o padrão de outra empresa não vale;
 *  - Simples Nacional: regime de apuração e código da atividade só com NFSE_IBSCBS_SIMPLES=1; faltou o dado, 409 e nada sai.
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/ibscbs-emissao-pg
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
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

  describe("Simples Nacional: regime de apuração e código da atividade", () => {
    const simples = (ibscbsRegimeRegular: boolean | null, codigoAtividadeSn: string | null, regimeTributario = "SIMPLES_NACIONAL") =>
      prisma.empresaFiscal.update({ where: { empresaId: "e1" }, data: { regimeTributario, ibscbsRegimeRegular, codigoAtividadeSn, ibscbsClassTribPadrao: "000001", ibscbsIndOpPadrao: "050101" } });
    /** O corpo enviado, sem o id da nota (que muda a cada emissão) nem o nº da fatura da discriminação */
    const comparavel = (c: any) => ({ ...c, idIntegracao: "", servico: c.servico.map((x: any) => ({ ...x, discriminacao: "" })) });
    const enviar = async () => { await emitir(await medicao("e1", ["sManu"])); return corpos().at(-1); };
    afterEach(() => { delete process.env.NFSE_IBSCBS_SIMPLES; });

    it("chave desligada: preenchido ou não, a nota sai igual à de antes", async () => {
      await simples(null, null);
      const vazio = await enviar();
      await simples(false, "7");
      const cheio = await enviar();
      expect(comparavel(cheio)).toEqual(comparavel(vazio));
      expect(JSON.stringify(cheio)).not.toMatch(/regimeApuracaoIBSCBSSN|codigoAtividadeSN/);
      expect(cheio.versaoEsquema).toBe("RTC009");
    });
    it("chave ligada: os dois dados vão, e só eles mudam na nota", async () => {
      await simples(false, "7");
      const antes = await enviar();
      process.env.NFSE_IBSCBS_SIMPLES = "1";
      const corpo = await enviar();
      expect([corpo.prestador.regimeApuracaoIBSCBSSN, corpo.servico[0].codigoAtividadeSN]).toEqual([1, "7"]);
      delete corpo.prestador.regimeApuracaoIBSCBSSN;
      delete corpo.servico[0].codigoAtividadeSN;
      expect(comparavel(corpo)).toEqual(comparavel(antes));
      await simples(true, "9");
      const regular = await enviar();
      expect([regular.prestador.regimeApuracaoIBSCBSSN, regular.servico[0].codigoAtividadeSN]).toEqual([3, "9"]);
    });
    it("chave ligada e falta o dado: 409 com a mensagem, e nada é gravado nem enviado", async () => {
      process.env.NFSE_IBSCBS_SIMPLES = "1";
      await simples(null, null);
      const m = await medicao("e1", ["sManu"]);
      const erro: any = await emitir(m).catch((e) => e);
      expect(erro.status).toBe(409);
      expect(erro.pendencias.map((p: any) => [p.texto, p.rotuloLink])).toEqual([
        ["Falta em Dados fiscais, para a NFS-e com IBS e CBS: Regime regular do IBS/CBS; Código da atividade do Simples Nacional.", "Abrir Dados fiscais"],
      ]);
      expect(estado.enviados).toEqual([]);
      expect(await prisma.notaFiscal.count({ where: { medicaoId: m } })).toBe(0);
    });
    it("chave ligada: sem classificação, fora do Padrão Nacional, MEI e Lucro Presumido saem sem os dois dados", async () => {
      process.env.NFSE_IBSCBS_SIMPLES = "1";
      const semOsDois = async () => expect(JSON.stringify(await enviar())).not.toMatch(/regimeApuracaoIBSCBSSN|codigoAtividadeSN/);
      await simples(null, null, "MEI"); await semOsDois();
      await simples(null, null, "LUCRO_PRESUMIDO"); await semOsDois();
      await simples(null, null); estado.nacional = false; await semOsDois(); estado.nacional = true;
      await padrao({ ibscbsClassTribPadrao: null, ibscbsIndOpPadrao: null }); await semOsDois();
    });
  });
});
