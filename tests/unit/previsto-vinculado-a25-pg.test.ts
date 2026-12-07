/**
 * A25 (segunda rodada, item 7): PREVISTO x VINCULADO no servidor de verdade (PostgreSQL real):
 *  - "Gerar OS" do orçamento preenche a quantidade prevista (cobertos; sem eles, a soma das quantidades inteiras),
 *    com a configuração ligada (padrão, também sem a linha de configuração); desligada, a OS nasce sem previsto;
 *  - o PUT da OS grava o campo (vazio = não informado), recusa o inválido no campo, deixa o histórico e segue a trava
 *    do registro fechado; a outra empresa não enxerga;
 *  - o relatório da OS carrega o previsto e avisa pela mesma conta da OS;
 *  - a OS que já existia continua sem previsto (nenhum aviso novo).
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/previsto-vinculado-a25-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais, type Permissoes } from "@/lib/permissoes";
import { TRAVA_ASSINADA } from "@/lib/edicao-contexto";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_previsto_a25_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const como = (permissoes: Permissoes = permissoesTotais(), empresaId = "e1") => {
  sessao.atual = { user: { id: empresaId === "e1" ? "u1" : "u2", name: "Ana", email: "ana@x.com", empresaId, role: "OPERADOR", permissoes, tecnicoId: null } };
};
const EXEC = { tecnicoIds: ["t1"], responsavelId: "t1" };

async function gerar(orcamentoId: string) {
  const mod = await import("@/app/api/orcamentos/[id]/gerar-os/route");
  const res = await mod.POST(new NextRequest(`http://localhost/api/orcamentos/${orcamentoId}/gerar-os`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ execucao: EXEC }),
  }), { params: Promise.resolve({ id: orcamentoId }) });
  return { status: res.status, json: await res.json() };
}
async function editar(id: string, corpo: unknown) {
  const mod = await import("@/app/api/ordens/[id]/route");
  const res = await mod.PUT(new NextRequest("http://localhost/api/x", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) }), { params: Promise.resolve({ id }) });
  return { status: res.status, json: await res.json().catch(() => null) };
}

describe.skipIf(!URL_PG)("A25 Previsto x vinculado (PostgreSQL real)", () => {
  let prisma: any;
  let n = 0;
  async function orcamento(servicos: { quantidade: number }[], equipamentosCobertos: string[] = []) {
    n++;
    const id = `orc${n}`;
    await prisma.orcamento.create({ data: {
      id, empresaId: "e1", codigo: `ORC-${n}`, nome: "Limpeza", clienteId: "c1", criadoPorId: "u1", status: "APROVADO", tokenPublico: `tk-${id}`, totalGeral: 100,
      equipamentosCobertos,
      servicos: { create: servicos.map((s, i) => ({ descricao: `Serviço ${i}`, quantidade: s.quantidade, valorUnitario: 10, valorTotal: 10 * s.quantidade, ordem: i })) },
    } });
    return id;
  }
  const previstoDe = async (osId: string) => (await prisma.ordemServico.findUnique({ where: { id: osId }, select: { quantidadePrevista: true } })).quantidadePrevista;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await Promise.all([import("@/app/api/orcamentos/[id]/gerar-os/route"), import("@/app/api/ordens/[id]/route")]);
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Fictícia", cnpj: "12.345.678/0001-90", email: "e@x.com" },
      { id: "e2", nome: "Outra", cnpj: "98.765.432/0001-10", email: "o@x.com" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "u1", empresaId: "e1", nome: "Ana", email: "a@x.com", senha: "x" },
      { id: "u2", empresaId: "e2", nome: "Beto", email: "b@x.com", senha: "x" },
    ] });
    await prisma.tecnico.create({ data: { id: "t1", empresaId: "e1", nome: "João Silva", cpf: "11122233344", telefone: "11999990000" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Hospital Fictício", cpfCnpj: "11222333000181" } });
    await prisma.unidade.create({ data: { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Matriz" } });
    await prisma.equipamento.createMany({ data: ["a", "b", "c"].map((id) => ({ id, empresaId: "e1", unidadeId: "un1", tipo: "AR_CONDICIONADO_SPLIT", marca: "M", modelo: "X", nome: `Split ${id}` })) });
  }, 180_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  beforeEach(() => como());

  it("Gerar OS sem a linha de configuração (padrão ligado): a soma das quantidades inteiras dos serviços", async () => {
    expect(await prisma.configuracao.count({ where: { empresaId: "e1" } })).toBe(0);
    const r = await gerar(await orcamento([{ quantidade: 16 }, { quantidade: 1 }, { quantidade: 2.5 }]));
    expect(r.status, JSON.stringify(r.json)).toBe(201);
    expect(await previstoDe(r.json.os.id)).toBe(17);
  });

  it("Gerar OS com equipamentos cobertos: o previsto é o número deles", async () => {
    const r = await gerar(await orcamento([{ quantidade: 40 }], ["a", "b", "c"]));
    expect(await previstoDe(r.json.os.id)).toBe(3);
  });

  it("configuração desligada: a OS nasce sem previsto; ligada de novo, volta a preencher", async () => {
    await prisma.configuracao.create({ data: { empresaId: "e1", osPrevistoDoOrcamento: false } });
    const r = await gerar(await orcamento([{ quantidade: 16 }]));
    expect(await previstoDe(r.json.os.id)).toBeNull();
    await prisma.configuracao.update({ where: { empresaId: "e1" }, data: { osPrevistoDoOrcamento: true } });
    expect(await previstoDe((await gerar(await orcamento([{ quantidade: 5 }]))).json.os.id)).toBe(5);
  });

  describe("PUT da OS", () => {
    let osId: string;
    beforeEach(async () => {
      osId = (await prisma.ordemServico.create({ data: { empresaId: "e1", numero: `OS-${++n}`, clienteId: "c1", criadoPorId: "u1", descricao: "Limpeza" } })).id;
    });
    const historico = async () => (await prisma.osHistorico.findMany({ where: { ordemServicoId: osId }, orderBy: { criadoEm: "asc" } })).map((h: any) => `${h.acao}: ${h.detalhes}`);

    it("a OS que já existia continua sem previsto; gravar, mudar e limpar deixam o histórico", async () => {
      expect(await previstoDe(osId)).toBeNull();
      expect((await editar(osId, { quantidadePrevista: "16" })).status).toBe(200);
      expect(await previstoDe(osId)).toBe(16);
      expect((await editar(osId, { quantidadePrevista: 15 })).status).toBe(200);
      expect((await editar(osId, { quantidadePrevista: 15 })).status).toBe(200); // igual: nada novo no histórico
      expect((await editar(osId, { quantidadePrevista: "" })).status).toBe(200);
      expect(await previstoDe(osId)).toBeNull();
      expect(await historico()).toEqual([
        "Equipamentos previstos alterados: não informado → 16",
        "Equipamentos previstos alterados: 16 → 15",
        "Equipamentos previstos alterados: 15 → não informado",
      ]);
    });

    it("valor inválido é recusado no campo, sem tocar no banco; sem o campo no corpo, nada muda", async () => {
      await editar(osId, { quantidadePrevista: 8 });
      for (const v of [0, -1, 1.5, "abc", 10000]) {
        const r = await editar(osId, { quantidadePrevista: v });
        expect(r.status, String(v)).toBe(400);
        expect(JSON.stringify(r.json)).toContain("quantidadePrevista");
      }
      expect((await editar(osId, { observacoes: "Ok" })).status).toBe(200);
      expect(await previstoDe(osId)).toBe(8);
    });

    it("registro fechado (cliente já assinou): o previsto também trava; outra empresa não enxerga", async () => {
      await prisma.osAceite.create({ data: { empresaId: "e1", ordemServicoId: osId, token: `tok-${osId}`, situacao: "CONFIRMADO" } });
      const r = await editar(osId, { quantidadePrevista: 3 });
      expect(r.status).toBe(409);
      expect(r.json.erro).toBe(TRAVA_ASSINADA);
      como(permissoesTotais(), "e2");
      expect((await editar(osId, { quantidadePrevista: 3 })).status).toBe(404);
      expect(await previstoDe(osId)).toBeNull();
    });
  });

  it("relatório da OS: carrega o previsto e avisa pela mesma conta da OS", async () => {
    const os = await prisma.ordemServico.create({ data: {
      empresaId: "e1", numero: `OS-${++n}`, clienteId: "c1", criadoPorId: "u1", descricao: "Limpeza", quantidadePrevista: 3,
      atividades: { create: { empresaId: "e1", titulo: "Limpeza", equipamentos: { create: [{ equipamentoId: "a", feito: true }, { equipamentoId: "b" }] } } },
    } });
    const { carregarOsParaRelatorio, montarRelatorioOs } = await import("@/lib/relatorio-os/dados");
    const carregada = await carregarOsParaRelatorio(os.id, "e1");
    expect(carregada!.quantidadePrevista).toBe(3);
    expect(montarRelatorioOs(carregada!, null).previstoVinculado).toEqual({ previsto: 3, vinculados: 2, aviso: "Previstos 3, vinculados 2" });
    await prisma.ordemServico.update({ where: { id: os.id }, data: { quantidadePrevista: 2 } });
    expect(montarRelatorioOs((await carregarOsParaRelatorio(os.id, "e1"))!, null).previstoVinculado).toBeNull();
  });
});
