/**
 * NBS na NFS-e — rotas, cadastro do serviço e emissão de verdade (Prisma real, PostgreSQL real; o PlugNotas é simulado e o
 * teste guarda o JSON que seria enviado):
 *  - NBS por item: só com Financeiro › Fiscal; só códigos da tabela oficial; guarda quem confirmou; cada empresa vê a sua;
 *  - nada é preenchido sozinho: item em uso sem escolha aparece sem código;
 *  - o cadastro do serviço grava a NBS própria, recusa a que não existe e não muda sem a permissão;
 *  - emissão desligada: a nota sai igual; ligada: leva a NBS e a guarda na nota; sem NBS, 409 e nada gravado nem enviado.
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/nbs-pg
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_nbs_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const COMERCIAL = "120016000", DOMESTICO = "120018100";

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const estado = vi.hoisted(() => ({ enviados: [] as any[], seq: 0, nacional: true }));
vi.mock("@/lib/nfse/plugnotas", async (orig) => ({
  ...(await orig<typeof import("@/lib/nfse/plugnotas")>()),
  ambienteDisponivel: () => true,
  consultarEmpresa: vi.fn(async () => ({ nfse: { config: { nfseNacional: estado.nacional } } })),
  emitirNfse: vi.fn(async (_ambiente: string, corpo: any) => { estado.enviados.push(corpo); estado.seq += 1; return { id: `plug-${estado.seq}`, protocolo: `prot-${estado.seq}` }; }),
}));
vi.mock("@/lib/nfse/municipio", async (orig) => ({ ...(await orig<typeof import("@/lib/nfse/municipio")>()), buscarMunicipio: vi.fn(async () => null) }));
vi.setConfig({ testTimeout: 60_000 });

const logar = (empresaId = "e1", permissoes: any = permissoesTotais(), role = "ADMIN") => {
  sessao.atual = { user: { id: empresaId === "e1" ? "uA" : "uB", name: "Ana", email: "ana@x.com", empresaId, role, permissoes, tecnicoId: null } };
};
async function chamar(rota: string, metodo: string, corpo?: unknown, params: Record<string, string> = {}, busca = "") {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest(`http://localhost/api/x${busca}`, { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json().catch(() => null) };
}
const itens = async () => (await chamar("fiscal/nbs/itens", "GET")).json;
const definir = (item: string, codigo: unknown) => chamar("fiscal/nbs/itens", "PUT", { item, codigo });
const editarServico = (id: string, corpo: Record<string, unknown>) => chamar("cadastros/[entidade]/[id]", "PATCH", corpo, { entidade: "servicos", id });

describe.skipIf(!URL_PG)("NBS por serviço e por item (PostgreSQL real)", () => {
  let prisma: any;
  let srv: typeof import("@/lib/nfse/emissao-server");
  let n = 0;
  const medicao = async (servicos: string[]) => {
    const id = `MED-${++n}`;
    await prisma.medicao.create({ data: {
      id, empresaId: "e1", clienteId: "c1", numero: id, tipo: "ADICIONAL", status: "PC_RECEBIDO", valorTotal: 300 * servicos.length, valorLiquido: 300 * servicos.length, tokenPublico: `tok-${id}`,
      itens: { create: servicos.map((servicoId, k) => ({ id: `${id}-${k}`, tipo: "SERVICO", servicoId, descricao: `Item ${k}`, quantidade: 1, valorUnitario: 300, valorTotal: 300, ordem: k })) },
    } });
    return id;
  };
  const emitir = (m: string) => srv.emitirNotas({ id: "uA", empresaId: "e1" }, m, { origem: "MEDICAO" });
  const nbsDasNotas = async (m: string) => (await prisma.notaFiscal.findMany({ where: { medicaoId: m }, orderBy: { criadoEm: "asc" }, select: { codigoNbs: true } })).map((x: any) => x.codigoNbs);

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    srv = await import("@/lib/nfse/emissao-server");
    for (const [e, cnpj, u, nome] of [["e1", "12345678000190", "uA", "Ana"], ["e2", "98765432000110", "uB", "Bia"]] as const) {
      await prisma.empresa.create({ data: { id: e, nome: `Empresa ${e}`, cnpj, email: `${e}@x.com`, cnaePrincipal: "4322302" } });
      await prisma.configuracao.create({ data: { empresaId: e, issAliquota: 5 } });
      await prisma.empresaFiscal.create({ data: {
        empresaId: e, status: "ATIVO", ambiente: "HOMOLOGACAO", emitenteAmbiente: "HOMOLOGACAO", emitenteCnpj: cnpj, codigoMunicipio: "5220454", municipioNome: "Senador Canedo", municipioUf: "GO",
        certificadoValidoAte: new Date("2030-01-01"), ibscbsClassTribPadrao: "000001", ibscbsIndOpPadrao: "050101",
      } });
      await prisma.usuario.create({ data: { id: u, empresaId: e, nome, email: `${u}@x.com`, senha: "x", role: "ADMIN" } });
    }
    await prisma.cliente.create({ data: {
      id: "c1", empresaId: "e1", nome: "Indústria Exemplo", cpfCnpj: "11.222.333/0001-81", email: "fin@exemplo.com", endereco: "Rua das Flores", numero: "10", bairro: "Centro", cidade: "Senador Canedo", estado: "GO", cep: "75250-000",
    } });
    await prisma.servico.createMany({ data: [
      { id: "sManu", empresaId: "e1", nome: "Manutenção", codigo: "MANU01", codigoLc116: "14.01", aliquotaISS: 5 },
      { id: "sLimp", empresaId: "e1", nome: "Limpeza", codigo: "LIMP01", codigoLc116: "14.01", aliquotaISS: 5 },
      { id: "sInst", empresaId: "e1", nome: "Instalação", codigo: "INST01", codigoLc116: "14.06", aliquotaISS: 5 },
      { id: "sVelho", empresaId: "e1", nome: "Inativo", codigo: "VELH01", codigoLc116: "07.02", ativo: false },
      { id: "sB", empresaId: "e2", nome: "Da outra", codigo: "OUTR01", codigoLc116: "14.01" },
    ] });
    // a outra empresa já tem a dela: não pode vazar
    await prisma.nbsItem.create({ data: { empresaId: "e2", codigoLc116: "14.06", codigoNbs: DOMESTICO } });
  }, 240_000);
  beforeEach(() => { logar(); estado.enviados.length = 0; estado.nacional = true; });
  afterEach(() => vi.unstubAllEnvs());
  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  it("quem já usa: os itens em uso aparecem sem NBS (nada preenchido), o envio está desligado e a nota sai sem ela", async () => {
    const r = await itens();
    expect(r.envioLigado).toBe(false);
    expect(r.itens.map((i: any) => [i.item, i.servicos, i.proprios, i.codigo])).toEqual([["14.01", 2, 0, null], ["14.06", 1, 0, null]]);
    expect((await chamar("fiscal/apoio-servico", "GET")).json.nbsPorItem).toEqual({});
    const m = await medicao(["sManu"]);
    await emitir(m);
    expect(estado.enviados[0].servico[0].ibscbs).toBeTruthy();
    expect("codigoNbs" in estado.enviados[0].servico[0]).toBe(false);
    expect(await nbsDasNotas(m)).toEqual([null]);
    expect(await prisma.nbsItem.count({ where: { empresaId: "e1" } })).toBe(0);
  });

  it("ligado e sem NBS: a prévia avisa, a emissão para com 409 e nada é gravado nem enviado", async () => {
    vi.stubEnv("NFSE_NBS", "1");
    const m = await medicao(["sManu"]);
    expect((await srv.previaEmissao("e1", m)).grupos[0].nbs).toMatchObject({ codigos: [], envio: "LIGADO", falta: true });
    const erro: any = await emitir(m).catch((e) => e);
    expect([erro.status, erro.pendencias.map((p: any) => [p.area, p.texto, p.rotuloLink])]).toEqual([409, [
      ["servico", "Código 14.01: falta a NBS do serviço, obrigatória na nota com IBS e CBS.", "Definir NBS do item"],
    ]]);
    expect(estado.enviados).toEqual([]);
    expect(await prisma.notaFiscal.count({ where: { medicaoId: m } })).toBe(0);
    // fora do Padrão Nacional a nota não leva IBS/CBS nem NBS: não é pendência
    estado.nacional = false;
    await emitir(m);
    expect("codigoNbs" in estado.enviados[0].servico[0]).toBe(false);
  });

  it("definir a NBS do item: só código da tabela oficial; guarda quem confirmou e a trilha; é da empresa da sessão", async () => {
    for (const [item, codigo, erro] of [["14.01", "", /Escolha a NBS/], ["14.01", "1.2001", /9 dígitos/], ["14.01", "999999999", /fora da tabela oficial/], ["99", COMERCIAL, /LC 116 inválido/], ["14.01", null, /Escolha a NBS/]] as const) {
      const r = await definir(item, codigo);
      expect([r.status, r.json.erro]).toEqual([400, expect.stringMatching(erro)]);
    }
    expect((await definir("1401", "1.2001.60.00")).status).toBe(200);
    expect((await itens()).itens[0]).toMatchObject({ item: "14.01", codigo: COMERCIAL, confirmadoPor: "Ana", descricaoNbs: expect.stringMatching(/maquinários/i) });
    const trilha = await prisma.empresaEvento.findFirst({ where: { empresaId: "e1" }, orderBy: { criadoEm: "desc" } });
    expect(trilha.detalhe).toMatch(/Definiu a NBS do item.*14\.01[\s\S]*1\.2001\.60\.00/);
    expect((await chamar("fiscal/apoio-servico", "GET")).json.nbsPorItem).toEqual({ "14.01": COMERCIAL });
    logar("e2");
    expect((await itens()).itens.map((i: any) => [i.item, i.codigo])).toEqual([["14.01", null], ["14.06", DOMESTICO]]);
    expect((await chamar("fiscal/nbs/itens", "DELETE", undefined, {}, "?item=14.01")).status).toBe(404);
  });

  it("sem Financeiro › Fiscal: a NBS por item é 403 e a do serviço não muda; a tabela abre para quem vê o cadastro", async () => {
    logar("e1", montarPermissoes({ configuracoes: ["visualizar", "gerenciar"] }), "OPERADOR");
    expect((await chamar("fiscal/nbs/itens", "GET")).status).toBe(403);
    expect((await definir("14.01", COMERCIAL)).status).toBe(403);
    expect((await chamar("fiscal/nbs/itens", "DELETE", undefined, {}, "?item=14.01")).status).toBe(403);
    await editarServico("sManu", { codigoNbs: DOMESTICO });
    expect((await prisma.servico.findUnique({ where: { id: "sManu" } })).codigoNbs).toBeNull();
    expect((await chamar("fiscal/nbs", "GET")).json.tabela).toHaveLength(917);
    logar("e1", montarPermissoes({ financeiro: ["visualizar"] }), "OPERADOR");
    expect((await chamar("fiscal/nbs", "GET")).status).toBe(403);
  });

  it("cadastro do serviço: grava a própria, recusa a que não está na tabela e volta ao item com vazio", async () => {
    const r = await editarServico("sLimp", { codigoNbs: "9.9999.99.99" });
    expect([r.status, r.json.erro]).toEqual([400, expect.stringMatching(/fora da tabela oficial/)]);
    expect((await editarServico("sLimp", { codigoNbs: "1.2001.81.00" })).status).toBe(200);
    expect((await prisma.servico.findUnique({ where: { id: "sLimp" } })).codigoNbs).toBe(DOMESTICO);
    expect((await itens()).itens[0]).toMatchObject({ servicos: 2, proprios: 1 });
  });

  it("ligado e definido: cada nota leva a sua NBS, a nota guarda o código e a fatura separa o ISS do mesmo jeito", async () => {
    vi.stubEnv("NFSE_NBS", "1");
    const m = await medicao(["sManu", "sLimp"]);
    expect((await srv.previaEmissao("e1", m)).grupos.map((g: any) => g.nbs.codigos.map((c: any) => c.codigo))).toEqual([["1.2001.60.00"], ["1.2001.81.00"]]);
    expect(await emitir(m)).toHaveLength(2);
    expect(estado.enviados.map((c) => c.servico[0].codigoNbs)).toEqual([COMERCIAL, DOMESTICO]);
    expect(estado.enviados.every((c) => c.versaoEsquema === "RTC009" && c.servico[0].ibscbs)).toBe(true);
    expect((await nbsDasNotas(m)).sort()).toEqual([COMERCIAL, DOMESTICO]);
  });

  it("a divisão do ISS da fatura acompanha a das notas: separa por NBS só com o envio ligado", async () => {
    const { retencoesHerdadas } = await import("@/lib/financeiro/retencoes-server");
    await prisma.servico.updateMany({ where: { id: { in: ["sManu", "sLimp"] } }, data: { issRetido: true, aliquotaISS: 5 } });
    const linhas = ["sManu", "sLimp"].map((servicoId) => ({ tipo: "SERVICO", valorTotal: 10.1, servicoId }));
    const iss = async () => (await retencoesHerdadas("e1", { valorTotal: 20.2, valorLiquido: 20.2, linhas }, { clienteId: "c1" })).detalhe.linhas.find((l) => l.chave === "iss")?.valor;
    expect(await iss()).toBe(1.01); // uma nota de 20,20
    vi.stubEnv("NFSE_NBS", "1");
    expect(await iss()).toBe(1.02); // duas notas de 10,10: 0,51 + 0,51
  });

  it("tirar a NBS do item: os serviços do item voltam a ficar sem código", async () => {
    expect((await chamar("fiscal/nbs/itens", "DELETE", undefined, {}, "?item=14.01")).status).toBe(200);
    expect((await itens()).itens[0]).toMatchObject({ item: "14.01", codigo: null, confirmadoPor: null });
    expect(await prisma.nbsItem.count({ where: { empresaId: "e2" } })).toBe(1);
  });
});
