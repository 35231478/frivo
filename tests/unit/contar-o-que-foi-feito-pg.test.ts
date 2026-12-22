/**
 * Frivo IA no app, "Contar o que foi feito": a rota e o retrato no PostgreSQL REAL (dados fictícios):
 *  - a rota devolve a PROPOSTA e não grava nada no checklist;
 *  - cada pedido fica em ia_uso com origem app_contar (só a regra: modelo "regra", custo zero);
 *  - Frivo IA desligado: o retrato não traz `contar` (o botão some) e a rota responde 403, sem registro;
 *  - atividade de outro técnico: 403; de outra empresa: 404.
 *   PG_TESTE_URL="postgresql://frivo:frivo@localhost:5432/postgres" npx vitest run tests/unit/contar-o-que-foi-feito-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { PRESETS } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_contar_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));

const comoTec = (quem: "beto" | "ana" = "beto") => {
  const [id, tecnicoId] = quem === "beto" ? ["uBeto", "tBeto"] : ["uAna", "tAna"];
  sessao.atual = { user: { id, name: id, email: `${id.toLowerCase()}@exemplo.test`, empresaId: "e1", role: "TECNICO", permissoes: PRESETS.TECNICO, tecnicoId } };
};
async function contar(atividadeId: string, corpo: Record<string, unknown>) {
  const mod = await import("@/app/api/tecnico/atividades/[atividadeId]/contar/route");
  const res: Response = await mod.POST(new NextRequest("http://localhost/api/x", { method: "POST", body: JSON.stringify(corpo), headers: { "Content-Type": "application/json" } }), { params: Promise.resolve({ atividadeId }) });
  return { status: res.status, json: await res.json().catch(() => null) };
}
async function retrato(atividadeId: string) {
  const mod = await import("@/app/api/tecnico/atividades/[atividadeId]/route");
  const res: Response = await mod.GET(new NextRequest("http://localhost/api/x"), { params: Promise.resolve({ atividadeId }) });
  return { status: res.status, json: await res.json().catch(() => null) };
}

describe.skipIf(!URL_PG)("Contar o que foi feito: rota e retrato (PostgreSQL real)", () => {
  let prisma: any;
  let n = 0;
  const chaveAntes = process.env.ANTHROPIC_API_KEY;

  async function atividadeDe(tecnicoId: string) {
    const o = `os${++n}`;
    await prisma.ordemServico.create({ data: { id: o, empresaId: "e1", numero: `OS-${7000 + n}`, clienteId: "c1", unidadeId: "un1", criadoPorId: "uAna", descricao: "Preventiva", status: "EM_ANDAMENTO" } });
    const a = `a${++n}`;
    await prisma.atividadeOs.create({ data: { id: a, empresaId: "e1", ordemServicoId: o, titulo: "Preventiva", status: "EM_ANDAMENTO", dataAgendada: new Date(), tecnicoId, tecnicosEquipe: { create: [{ tecnicoId }] } } });
    await prisma.atividadeEquipamento.createMany({ data: [{ atividadeId: a, equipamentoId: "eq2" }, { atividadeId: a, equipamentoId: "eq3" }] });
    return a;
  }
  const usos = () => prisma.iaUso.findMany({ where: { usuarioId: "uBeto" }, orderBy: { criadoEm: "asc" } });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await import("@/app/api/tecnico/atividades/[atividadeId]/contar/route");
    await import("@/app/api/tecnico/atividades/[atividadeId]/route");

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Empresa Exemplo", cnpj: "12.345.678/0001-90", email: "contato@exemplo.test" },
      { id: "e2", nome: "Outra Empresa", cnpj: "98.765.432/0001-10", email: "outra@exemplo.test" },
    ] });
    const usuario = (id: string, nome: string, empresaId = "e1") => ({ id, empresaId, nome, email: `${id.toLowerCase()}@exemplo.test`, senha: "x", role: "TECNICO" });
    await prisma.usuario.createMany({ data: [usuario("uAna", "Ana Lima"), usuario("uBeto", "Beto Souza"), usuario("uOutra", "Outra Pessoa", "e2")] });
    await prisma.configuracao.createMany({ data: [{ empresaId: "e1", appOsSimultaneas: "LIVRE" }, { empresaId: "e2" }] });
    await prisma.empresaModulo.create({ data: { empresaId: "e1", modulo: "frivoIa", ativo: true } });
    for (const [id, nome, cpf, email] of [["tAna", "Ana Lima", "1", "uana"], ["tBeto", "Beto Souza", "2", "ubeto"]]) {
      await prisma.tecnico.create({ data: { id, empresaId: "e1", nome, cpf, telefone: "1", email: `${email}@exemplo.test` } });
    }
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Mercado Exemplo", cpfCnpj: "1" } });
    await prisma.unidade.create({ data: { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Loja Centro" } });
    await prisma.equipamento.createMany({ data: [
      { id: "eq2", empresaId: "e1", unidadeId: "un1", tipo: "AR_CONDICIONADO_SPLIT", marca: "Marca", modelo: "M1", nome: "Split", localizacao: "Sala 2" },
      { id: "eq3", empresaId: "e1", unidadeId: "un1", tipo: "AR_CONDICIONADO_SPLIT", marca: "Marca", modelo: "M1", nome: "Split", localizacao: "Sala 3" },
    ] });
  }, 180_000);

  afterAll(async () => {
    if (chaveAntes === undefined) delete process.env.ANTHROPIC_API_KEY; else process.env.ANTHROPIC_API_KEY = chaveAntes;
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  beforeEach(async () => {
    await prisma.iaUso.deleteMany({});
    delete process.env.ANTHROPIC_API_KEY; // só a regra: nada vai ao modelo
    comoTec();
  });

  it("devolve a proposta separada por equipamento, não grava o checklist e registra ia_uso (origem app_contar, só a regra)", async () => {
    const a = await atividadeDe("tBeto");
    const r = await contar(a, { fala: "a máquina da sala 3 ficou parada", equipamentoId: "eq2" });
    expect(r.status).toBe(200);
    const sala3 = r.json.resultado.equipamentos.find((e: { equipamentoId: string }) => e.equipamentoId === "eq3");
    expect(sala3).toMatchObject({ parado: expect.stringContaining("parada") });
    expect(await prisma.checklistResposta.count()).toBe(0);
    expect(await prisma.atividadeEquipamento.count({ where: { atividadeId: a, situacao: "PARADO" } })).toBe(0);
    const [u] = await usos();
    expect(u).toMatchObject({ empresaId: "e1", origem: "app_contar", modelo: "regra", sucesso: true, tokensEntrada: 0 });
    expect(Number(u.custoUsd)).toBe(0);
    expect(u.pergunta).not.toMatch(/parada/); // a fala não vai para o registro, só o tamanho
  });

  it("o retrato traz `contar` com o módulo ligado; desligado: sem `contar` e a rota responde 403, sem registro", async () => {
    const a = await atividadeDe("tBeto");
    expect((await retrato(a)).json.contar).toEqual({ pmoc: false });
    const { esquecerModulos } = await import("@/lib/modulos/servidor");
    await prisma.empresaModulo.updateMany({ where: { empresaId: "e1", modulo: "frivoIa" }, data: { ativo: false } });
    esquecerModulos();
    try {
      expect((await retrato(a)).json.contar).toBeNull();
      const r = await contar(a, { fala: "limpei os filtros" });
      expect(r.status).toBe(403);
      expect(await usos()).toHaveLength(0);
    } finally {
      await prisma.empresaModulo.updateMany({ where: { empresaId: "e1", modulo: "frivoIa" }, data: { ativo: true } });
      esquecerModulos();
    }
  });

  it("isolamento: atividade de outro técnico 403; de outra empresa 404; equipamento de fora da atividade não passa", async () => {
    const daAna = await atividadeDe("tAna");
    expect((await contar(daAna, { fala: "limpei os filtros" })).status).toBe(403);
    const a = await atividadeDe("tBeto");
    expect((await contar(a, { fala: "limpei os filtros", equipamentoId: "eqX" })).status).toBeGreaterThanOrEqual(400);
    sessao.atual = { user: { id: "uOutra", name: "x", email: "x@x.test", empresaId: "e2", role: "TECNICO", permissoes: PRESETS.TECNICO, tecnicoId: null } };
    const { esquecerModulos } = await import("@/lib/modulos/servidor");
    await prisma.empresaModulo.create({ data: { empresaId: "e2", modulo: "frivoIa", ativo: true } });
    esquecerModulos();
    try {
      expect((await contar(a, { fala: "limpei os filtros" })).status).toBe(404);
    } finally {
      await prisma.empresaModulo.deleteMany({ where: { empresaId: "e2" } });
      esquecerModulos();
    }
  });

  it("relato curto ou longo demais: 400", async () => {
    const a = await atividadeDe("tBeto");
    expect((await contar(a, { fala: "ok" })).status).toBe(400);
    expect((await contar(a, { fala: "x".repeat(4001) })).status).toBe(400);
    expect((await contar(a, { fala: "limpei os filtros", extra: 1 })).status).toBe(400);
  });
});
