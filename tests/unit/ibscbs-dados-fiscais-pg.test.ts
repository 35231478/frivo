/**
 * Reforma tributária (IBS/CBS), parte 1: os dois dados da empresa em Configurações › Dados fiscais,
 * pela rota real com o Prisma num PostgreSQL real e o PlugNotas FALSO:
 *  - Simples Nacional: "Regime regular do IBS/CBS" (Sim/Não) e "Código da atividade do Simples Nacional" (cAtvSN da
 *    NT 009) ficam gravados e voltam no GET; o cadastro do emitente no PlugNotas NÃO leva nenhum dos dois (o ambiente
 *    nacional ainda recusa, Release 4 da Sefin) e segue igual ao de hoje;
 *  - código fora da lista da NT 009 = 400 e nada gravado; formulário sem os campos (outra tela, versão antiga) mantém
 *    o que está guardado; Lucro Presumido não apaga nem grava os dados do Simples;
 *  - o aviso fino do topo: só com NFS-e configurada (empresa cadastrada no emissor) e faltando algum dado; some
 *    quando os dois ficam salvos; cada empresa vê só o seu.
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/ibscbs-dados-fiscais-pg
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes } from "@/lib/permissoes";
import { gerarPfx } from "./helpers/pfx";
import { criarPlugNotasFalso } from "./helpers/plugnotas-falso";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_ibscbs_dados_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const SENHA = "Senha-Do-Certificado-123";

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));

const FISCAL = montarPermissoes({ financeiro: ["visualizar", "fiscal"] });
const logar = (empresaId = "e1") => {
  sessao.atual = { user: { id: `u-${empresaId}`, name: "Fátima", email: "f@x.com", empresaId, empresaNome: "Clima Total", role: "OPERADOR", permissoes: FISCAL } };
};
const plug = criarPlugNotasFalso();

async function chamar(metodo: "GET" | "POST", corpo?: FormData) {
  const mod = await import("@/app/api/fiscal/emitente/route");
  const res: Response = await mod[metodo](new NextRequest("http://localhost/api/fiscal/emitente", { method: metodo, body: corpo }));
  return { status: res.status, json: await res.json() };
}
const CAMPOS = {
  inscricaoMunicipal: "1234567-8", regimeTributario: "SIMPLES_NACIONAL", regimeEspecial: "", incentivoFiscal: "false", incentivadorCultural: "false",
  ambiente: "HOMOLOGACAO", codigoMunicipio: "3550308", municipioNome: "São Paulo", municipioUf: "SP",
};
function formulario(campos: Record<string, string | undefined> = {}, comCertificado = false) {
  const f = new FormData();
  for (const [k, v] of Object.entries({ ...CAMPOS, ...campos })) if (v !== undefined) f.append(k, v);
  if (comCertificado) { f.append("certificado", new Blob([new Uint8Array(gerarPfx({ senha: SENHA }))]), "clima.pfx"); f.append("senha", SENHA); }
  return f;
}

describe.skipIf(!URL_PG)("IBS/CBS: dados da empresa em Dados fiscais (PostgreSQL real + PlugNotas falso)", () => {
  let prisma: any;
  let avisoIbsCbsDaEmpresa: (empresaId: string) => Promise<boolean>;
  const fiscal = (empresaId = "e1") => prisma.empresaFiscal.findUnique({ where: { empresaId } });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    ({ avisoIbsCbsDaEmpresa } = await import("@/lib/nfse/ibscbs-server"));
    await import("@/app/api/fiscal/emitente/route");
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total Refrigeração Ltda", cnpj: "12345678000190", email: "fiscal@ct.com.br", endereco: "Rua das Flores", numero: "100", bairro: "Centro", cidade: "São Paulo", estado: "SP", cep: "01001-000" },
      { id: "e2", nome: "Outra Empresa Ltda", cnpj: "98765432000110", email: "o@x.com", endereco: "Av. B", numero: "5", bairro: "Bela Vista", cidade: "Campinas", estado: "SP", cep: "13010-000" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "u-e1", empresaId: "e1", nome: "Fátima", email: "f@x.com", senha: "x" },
      { id: "u-e2", empresaId: "e2", nome: "Bia", email: "b@x.com", senha: "x" },
    ] });
  }, 120_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });
  beforeEach(() => { plug.estado.chamadas = []; plug.estado.falhas = {}; plug.instalar(); logar(); });
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

  it("antes de configurar a NFS-e não há aviso (nada a avisar sem emissão)", async () => {
    expect(await avisoIbsCbsDaEmpresa("e1")).toBe(false);
    expect(await avisoIbsCbsDaEmpresa("e2")).toBe(false);
  });

  it("empresa cadastrada no emissor sem os dados do IBS/CBS: o aviso aparece, só para ela", async () => {
    const r = await chamar("POST", formulario({}, true));
    expect([r.status, r.json.sincronizado]).toEqual([200, true]);
    expect(await fiscal()).toMatchObject({ status: "ATIVO", emitenteCnpj: "12345678000190", ibscbsRegimeRegular: null, codigoAtividadeSn: null });
    expect(await avisoIbsCbsDaEmpresa("e1")).toBe(true);
    expect(await avisoIbsCbsDaEmpresa("e2")).toBe(false);
  });

  it("Simples Nacional: grava Sim/Não e o código da atividade, volta no GET e o cadastro no PlugNotas não leva nenhum dos dois", async () => {
    const r = await chamar("POST", formulario({ ibscbsRegimeRegular: "false", codigoAtividadeSn: "7" }));
    expect(r.status).toBe(200);
    expect(r.json.emitente.dados).toMatchObject({ ibscbsRegimeRegular: false, codigoAtividadeSn: "7" });
    expect(await fiscal()).toMatchObject({ ibscbsRegimeRegular: false, codigoAtividadeSn: "7", status: "ATIVO" });
    const envio = plug.estado.chamadas.find((c) => /^(POST|PATCH)$/.test(c.metodo) && c.caminho.startsWith("/empresa"));
    expect(envio).toBeTruthy();
    expect(JSON.stringify(envio!.json)).not.toMatch(/regimeApuracaoIBSCBSSN|codigoAtividadeSN|ibscbs/i);
    expect((await chamar("GET")).json.dados).toMatchObject({ ibscbsRegimeRegular: false, codigoAtividadeSn: "7" });
    // os dois dados salvos: o aviso some
    expect(await avisoIbsCbsDaEmpresa("e1")).toBe(false);
    // "Sim" também é um valor (false não é "vazio")
    await chamar("POST", formulario({ ibscbsRegimeRegular: "true", codigoAtividadeSn: "14" }));
    expect(await fiscal()).toMatchObject({ ibscbsRegimeRegular: true, codigoAtividadeSn: "14" });
  });

  it("código fora da lista da NT 009 = 400 e nada muda; vazio volta a 'não informado' e o aviso reaparece", async () => {
    for (const ruim of ["15", "07", "abc", "1"]) {
      const r = await chamar("POST", formulario({ ibscbsRegimeRegular: "true", codigoAtividadeSn: ruim }));
      expect(r.status).toBe(400);
    }
    expect((await chamar("POST", formulario({ ibscbsRegimeRegular: "talvez", codigoAtividadeSn: "14" }))).status).toBe(400);
    expect(await fiscal()).toMatchObject({ ibscbsRegimeRegular: true, codigoAtividadeSn: "14" });
    await chamar("POST", formulario({ ibscbsRegimeRegular: "", codigoAtividadeSn: "14" }));
    expect(await fiscal()).toMatchObject({ ibscbsRegimeRegular: null, codigoAtividadeSn: "14" });
    expect(await avisoIbsCbsDaEmpresa("e1")).toBe(true);
    await chamar("POST", formulario({ ibscbsRegimeRegular: "true", codigoAtividadeSn: "14" }));
  });

  it("formulário sem os campos (versão antiga da tela) mantém o que está guardado", async () => {
    const r = await chamar("POST", formulario());
    expect(r.status).toBe(200);
    expect(await fiscal()).toMatchObject({ ibscbsRegimeRegular: true, codigoAtividadeSn: "14" });
  });

  it("Lucro Presumido: os dados do Simples não são gravados nem apagados, e não há aviso", async () => {
    await chamar("POST", formulario({ regimeTributario: "LUCRO_PRESUMIDO", ibscbsRegimeRegular: "false", codigoAtividadeSn: "9" }));
    expect(await fiscal()).toMatchObject({ regimeTributario: "LUCRO_PRESUMIDO", ibscbsRegimeRegular: true, codigoAtividadeSn: "14" });
    await prisma.empresaFiscal.update({ where: { empresaId: "e1" }, data: { ibscbsRegimeRegular: null, codigoAtividadeSn: null } });
    expect(await avisoIbsCbsDaEmpresa("e1")).toBe(false);
    // MEI também não informa (NT 009: só opSimpNac 3 ou 4)
    await chamar("POST", formulario({ regimeTributario: "MEI" }));
    expect(await avisoIbsCbsDaEmpresa("e1")).toBe(false);
  });

  it("multiempresa: o que a empresa 2 salva não toca a empresa 1", async () => {
    logar("e2");
    await chamar("POST", formulario({ inscricaoMunicipal: "999", ibscbsRegimeRegular: "false", codigoAtividadeSn: "90" }));
    expect(await fiscal("e2")).toMatchObject({ ibscbsRegimeRegular: false, codigoAtividadeSn: "90" });
    expect(await fiscal("e1")).toMatchObject({ ibscbsRegimeRegular: null, codigoAtividadeSn: null });
  });
});
