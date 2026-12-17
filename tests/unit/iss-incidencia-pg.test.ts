/**
 * 17/12, item 2 (correção do Edione): a Termofrio (Senador Canedo, ISS 5%) presta em Goiânia e região, e o ISS é devido
 * em Senador Canedo (município do prestador, LC 116, art. 3º). Prisma real, PostgreSQL real, emissão pela rotina de
 * verdade com o PlugNotas simulado em HOMOLOGAÇÃO (o teste guarda o JSON que seria enviado).
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/iss-incidencia-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_iss_incid_${process.pid}`;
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
// o código IBGE do tomador (Goiânia) sem sair para a internet
vi.mock("@/lib/nfse/municipio", async (orig) => ({
  ...(await orig<typeof import("@/lib/nfse/municipio")>()),
  buscarMunicipio: vi.fn(async () => ({ codigo: "5208707", nome: "Goiânia", uf: "GO" })),
}));
vi.setConfig({ testTimeout: 60_000 });

describe.skipIf(!URL_PG)("Município de incidência do ISS na NFS-e (PostgreSQL real)", () => {
  let prisma: any;
  let srv: typeof import("@/lib/nfse/emissao-server");

  const medicao = (id: string, servicoId: string, osId: string) => prisma.medicao.create({ data: {
    id, empresaId: "e1", clienteId: "c1", numero: id, tipo: "ADICIONAL", status: "PC_RECEBIDO", valorTotal: 1000, valorLiquido: 1000, tokenPublico: `tok-${id}`,
    itens: { create: [{ id: `${id}-a`, tipo: "SERVICO", servicoId, ordemServicoId: osId, descricao: "Manutenção preventiva", quantidade: 1, valorUnitario: 1000, valorTotal: 1000, ordem: 0 }] },
  } });
  const emitir = async (id: string) => {
    enviados.length = 0;
    const r = await srv.emitirNotas({ id: "uA", empresaId: "e1" }, id, { origem: "MEDICAO" });
    expect(r.map((x: any) => x.status)).toEqual(["PROCESSANDO"]);
    expect(enviados.map((e) => e.ambiente)).toEqual(["HOMOLOGACAO"]);
    return enviados[0].corpo.servico[0];
  };

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    srv = await import("@/lib/nfse/emissao-server");

    await prisma.empresa.create({ data: { id: "e1", nome: "Termo Exemplo", cnpj: "12.345.678/0001-90", email: "e@x.com", cnaePrincipal: "4322302", cidade: "Senador Canedo", estado: "GO" } });
    await prisma.configuracao.create({ data: { empresaId: "e1", issAliquota: 5 } });
    await prisma.empresaFiscal.create({ data: {
      empresaId: "e1", status: "ATIVO", ambiente: "HOMOLOGACAO", emitenteAmbiente: "HOMOLOGACAO", emitenteCnpj: "12345678000190",
      codigoMunicipio: "5220454", municipioNome: "Senador Canedo", municipioUf: "GO", certificadoValidoAte: new Date("2030-01-01"),
    } });
    await prisma.usuario.create({ data: { id: "uA", empresaId: "e1", nome: "Ana", email: "ana@x.com", senha: "x", role: "ADMIN" } });
    // o cliente (tomador) fica em Goiânia, e o serviço é feito na unidade dele em Goiânia
    await prisma.cliente.create({ data: {
      id: "c1", empresaId: "e1", nome: "Shopping Exemplo", cpfCnpj: "11.222.333/0001-81", email: "fin@exemplo.com",
      endereco: "Av. T-63", numero: "1200", bairro: "Setor Bueno", cidade: "Goiânia", estado: "GO", cep: "74230-100",
    } });
    await prisma.unidade.create({ data: { id: "uGyn", empresaId: "e1", clienteId: "c1", nome: "Loja Goiânia", cidade: "Goiânia", estado: "GO" } });
    await prisma.servico.createMany({ data: [
      { id: "sManu", empresaId: "e1", nome: "Manutenção", codigo: "MANU01", codigoLc116: "14.01", aliquotaISS: 5 },
      { id: "sObra", empresaId: "e1", nome: "Obra", codigo: "OBRA01", codigoLc116: "07.02", aliquotaISS: 5, issDevidoNoLocal: true },
    ] });
    for (const id of ["os1", "os2", "os3", "os4"]) {
      await prisma.ordemServico.create({ data: { id, empresaId: "e1", numero: id.toUpperCase(), clienteId: "c1", criadoPorId: "uA", descricao: "Preventiva", unidadeId: "uGyn" } });
    }
    await medicao("MED-1", "sManu", "os1");
    await medicao("MED-2", "sManu", "os2");
    await medicao("MED-3", "sManu", "os3");
    await medicao("MED-4", "sObra", "os4");
  }, 240_000);

  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  it("OS feita em Goiânia: ISS devido em Senador Canedo, 5%, informado na nota; Goiânia vai como local da prestação", async () => {
    const p = await srv.previaEmissao("e1", "MED-1");
    expect(p.pendencias).toEqual([]);
    expect(p.grupos[0]).toMatchObject({ aliquota: 5, retido: false, locais: ["Goiânia/GO"], incidencia: { tipo: "PRESTADOR", cidade: "Senador Canedo", uf: "GO" } });
    const s = await emitir("MED-1");
    expect(s.codigoCidadeIncidencia).toBe("5220454");
    expect(s.descricaoCidadeIncidencia).toBe("Senador Canedo");
    expect(s.iss).toMatchObject({ aliquota: 5, retido: false });
    expect(s.discriminacao).toContain("Local da prestação: Goiânia/GO");
    // o tomador continua o cliente, com a cidade dele
    expect(enviados[0].corpo.tomador.endereco).toMatchObject({ codigoCidade: "5208707", descricaoCidade: "Goiânia" });
  });

  it("mesmo com Goiânia cadastrada em ISS por município (2,5% retido), sem a exceção: Senador Canedo e 5%", async () => {
    await prisma.issMunicipio.create({ data: { id: "rGyn", empresaId: "e1", uf: "GO", cidade: "Goiânia", chave: "GO|goiania", codigoIbge: "5208707", aliquotaISS: 2.5, issRetido: true } });
    const s = await emitir("MED-2");
    expect([s.codigoCidadeIncidencia, s.iss.aliquota, s.iss.retido]).toEqual(["5220454", 5, false]);
    expect("responsavelRetencao" in s).toBe(false);
  });

  it("Goiânia marcada \"ISS devido no local\": aí o ISS é devido em Goiânia, com a regra de lá", async () => {
    await prisma.issMunicipio.update({ where: { id: "rGyn" }, data: { issDevidoNoLocal: true } });
    const p = await srv.previaEmissao("e1", "MED-3");
    expect(p.grupos[0].incidencia).toMatchObject({ tipo: "LOCAL", cidade: "Goiânia", motivo: "cidade" });
    const s = await emitir("MED-3");
    expect([s.codigoCidadeIncidencia, s.descricaoCidadeIncidencia, s.iss.aliquota, s.iss.retido]).toEqual(["5208707", "Goiânia", 2.5, true]);
    await prisma.issMunicipio.delete({ where: { id: "rGyn" } });
  });

  it("serviço marcado (7.02, exceção do art. 3º), sem cidade na tabela: devido no local, código IBGE pela lista nacional", async () => {
    const s = await emitir("MED-4");
    expect([s.codigoCidadeIncidencia, s.descricaoCidadeIncidencia, s.iss.aliquota]).toEqual(["5208707", "Goiânia", 5]);
  });
});
