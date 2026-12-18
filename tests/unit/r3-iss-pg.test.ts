/**
 * Teste de campo 05/12, R3 (4): ISS/NFS-e pela cidade do LOCAL atendido. Prisma real, PostgreSQL real.
 * Ordem do local de prestação: local da OS → local dos equipamentos da OS (todos na mesma cidade) → orçamento (da linha
 * ou o que gerou a OS) → contrato → cliente. O tomador continua o cliente. A prévia da NFS-e mostra o local.
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/r3-iss-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_r3_iss_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

// O código IBGE do tomador não sai para a internet no teste
vi.mock("@/lib/nfse/municipio", async (orig) => ({ ...(await orig<typeof import("@/lib/nfse/municipio")>()), buscarMunicipio: vi.fn(async () => null) }));
vi.setConfig({ testTimeout: 60_000 });

describe.skipIf(!URL_PG)("ISS pelo local atendido (PostgreSQL real)", () => {
  let prisma: any;
  let srv: typeof import("@/lib/fiscal/iss-municipio-server");
  const cidades = async (osId: string, empresaId = "e1", clienteId = "c1") =>
    (await srv.locaisDasLinhas(empresaId, [{ ordemServicoId: osId }], { clienteId }))[0]?.cidade ?? null;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    srv = await import("@/lib/fiscal/iss-municipio-server");

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Exemplo", cnpj: "12.345.678/0001-90", email: "e@x.com" },
      { id: "e2", nome: "Outra", cnpj: "98.765.432/0001-10", email: "o@x.com" },
    ] });
    await prisma.configuracao.create({ data: { empresaId: "e1", issAliquota: 3 } });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana", email: "ana@x.com", senha: "x", role: "ADMIN" },
      { id: "uB", empresaId: "e2", nome: "Bia", email: "bia@x.com", senha: "x", role: "ADMIN" },
    ] });
    // sede do cliente em Goiânia (fora da tabela); locais em Senador Canedo e Aparecida de Goiânia
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Rede Exemplo", cpfCnpj: "11.111.111/0001-11", cidade: "Goiânia", estado: "GO" },
      { id: "cX", empresaId: "e2", nome: "Outro", cpfCnpj: "55.555.555/0001-55", cidade: "Goiânia", estado: "GO" },
    ] });
    await prisma.unidade.createMany({ data: [
      { id: "uCan", empresaId: "e1", clienteId: "c1", nome: "Loja Canedo", cidade: "Senador Canedo", estado: "GO" },
      { id: "uApa", empresaId: "e1", clienteId: "c1", nome: "Loja Aparecida", cidade: "Aparecida de Goiânia", estado: "GO" },
      { id: "uGyn", empresaId: "e1", clienteId: "c1", nome: "Matriz", cidade: "Goiânia", estado: "GO" },
      { id: "uX", empresaId: "e2", clienteId: "cX", nome: "Sede", cidade: "Senador Canedo", estado: "GO" },
    ] });
    const eq = { tipo: "AR_CONDICIONADO_SPLIT", marca: "Daikin", modelo: "FTXS" };
    await prisma.equipamento.createMany({ data: [
      { ...eq, id: "eqCan1", empresaId: "e1", unidadeId: "uCan", nome: "Split 1" },
      { ...eq, id: "eqCan2", empresaId: "e1", unidadeId: "uCan", nome: "Split 2" },
      { ...eq, id: "eqApa", empresaId: "e1", unidadeId: "uApa", nome: "Split 3" },
      { ...eq, id: "eqX", empresaId: "e2", unidadeId: "uX", nome: "Split X" },
    ] });
    await prisma.servico.create({ data: { id: "sManu", empresaId: "e1", nome: "Manutenção", codigo: "MANU01", codigoLc116: "14.01", aliquotaISS: 5 } });
    await prisma.orcamento.create({ data: { id: "orcCan", empresaId: "e1", clienteId: "c1", codigo: "ORC-1", nome: "Orçamento", criadoPorId: "uA", tokenPublico: "tok-orc1", unidadeId: "uCan" } });
    const os = (id: string, extra: Record<string, unknown> = {}) => ({ id, empresaId: "e1", numero: id, clienteId: "c1", criadoPorId: "uA", descricao: "Preventiva", ...extra });
    await prisma.ordemServico.createMany({ data: [
      os("osEquip"), os("osPrincipal", { equipamentoId: "eqCan1" }), os("osMisto"), os("osCancelada"),
      os("osComLocal", { unidadeId: "uGyn" }), os("osOrc", { orcamentoOrigemId: "orcCan" }), os("osNada"),
      { id: "osX", empresaId: "e2", numero: "OS-X", clienteId: "cX", criadoPorId: "uB", descricao: "x" },
    ] });
    const visita = async (osId: string, equips: string[], status = "AGENDADA", empresaId = "e1") =>
      prisma.atividadeOs.create({ data: { empresaId, ordemServicoId: osId, titulo: "Visita", status, equipamentos: { create: equips.map((equipamentoId) => ({ equipamentoId })) } } });
    await visita("osEquip", ["eqCan1", "eqCan2"]);
    await visita("osMisto", ["eqCan1", "eqApa"]);
    await visita("osCancelada", ["eqCan1"]);
    await visita("osCancelada", ["eqApa"], "CANCELADA");
    await visita("osComLocal", ["eqCan1"]);
    await visita("osX", ["eqX"], "AGENDADA", "e2");
  }, 240_000);

  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  it("OS sem local: vale a cidade dos equipamentos atendidos (e não mais a do cliente)", async () => {
    expect(await cidades("osEquip")).toBe("Senador Canedo");
    expect(await cidades("osPrincipal")).toBe("Senador Canedo");
  });

  it("equipamentos em cidades diferentes: cai no próximo degrau (cliente); visita cancelada não conta", async () => {
    expect(await cidades("osMisto")).toBe("Goiânia");
    expect(await cidades("osCancelada")).toBe("Senador Canedo");
  });

  it("o local escolhido na OS continua mandando; sem equipamento, o orçamento que gerou a OS; sem nada, o cliente", async () => {
    expect(await cidades("osComLocal")).toBe("Goiânia");
    expect(await cidades("osOrc")).toBe("Senador Canedo");
    expect(await cidades("osNada")).toBe("Goiânia");
  });

  it("multiempresa: a OS de outra empresa não empresta o local", async () => {
    expect(await cidades("osX", "e1", "c1")).toBe("Goiânia");
  });

  it("regra da cidade: só com a cidade na tabela; sem tabela, tudo null (o serviço)", async () => {
    const [vazio] = await srv.municipiosDasLinhas("e1", [{ ordemServicoId: "osEquip" }], { clienteId: "c1" });
    expect([vazio.regraLocal, vazio.regraPrestador]).toEqual([null, null]);
    // 17/12, item 2: marcada "ISS devido no local" para valer como local (o padrão seria o município do prestador)
    await prisma.issMunicipio.create({ data: { empresaId: "e1", uf: "GO", cidade: "Senador Canedo", chave: "GO|senador canedo", aliquotaISS: 2, issRetido: true, issDevidoNoLocal: true } });
    const [r1, r2] = await srv.municipiosDasLinhas("e1", [{ ordemServicoId: "osEquip" }, { ordemServicoId: "osMisto" }], { clienteId: "c1" });
    expect(r1.regraLocal).toMatchObject({ cidade: "Senador Canedo", aliquotaISS: 2, issRetido: true });
    expect(r1.local?.cidade).toBe("Senador Canedo");
    expect(r2.regraLocal).toBeNull();
  });

  it("prévia da NFS-e: cada nota mostra o local da prestação; o tomador continua o cliente", async () => {
    await prisma.medicao.create({ data: {
      id: "m1", empresaId: "e1", clienteId: "c1", numero: "MED-1", tipo: "ADICIONAL", status: "PC_RECEBIDO", valorTotal: 300, valorLiquido: 300, tokenPublico: "tok-m1",
      itens: { create: [
        { id: "i1", tipo: "SERVICO", servicoId: "sManu", ordemServicoId: "osEquip", descricao: "Canedo", quantidade: 1, valorUnitario: 100, valorTotal: 100, ordem: 0 },
        { id: "i2", tipo: "SERVICO", servicoId: "sManu", ordemServicoId: "osNada", descricao: "Goiânia", quantidade: 1, valorUnitario: 200, valorTotal: 200, ordem: 1 },
      ] },
    } });
    const { previaEmissao } = await import("@/lib/nfse/emissao-server");
    const p = await previaEmissao("e1", "m1");
    const canedo = p.grupos.find((g: any) => g.municipio === "Senador Canedo/GO")!;
    expect(canedo).toMatchObject({ aliquota: 2, retido: true, valorServicos: 100, locais: ["Senador Canedo/GO"], incidencia: { tipo: "LOCAL", cidade: "Senador Canedo" } });
    // empresa sem município (sem Dados fiscais nem cidade): não há incidência a informar, vale o serviço
    expect(p.grupos.find((g: any) => g.municipio === null)).toMatchObject({ aliquota: 5, retido: false, locais: ["Goiânia/GO"], incidencia: null });
    expect(p.tomador).toMatchObject({ nome: "Rede Exemplo", cpfCnpj: "11.111.111/0001-11" });
    // o bloco "Informações do cliente" mostra o endereço do cadastro do cliente (o mesmo que vai na nota)
    expect(p.tomador).toMatchObject({ cidade: "Goiânia", estado: "GO" });
    // o endereço do tomador segue o do cliente: nenhuma pendência fala do local da OS
    expect(JSON.stringify(p.pendencias)).not.toContain("Senador Canedo");
  });
});
