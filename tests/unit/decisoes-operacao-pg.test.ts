/**
 * Decisões D16 e D17 (auditoria 05/12, O9 e O10), pelas rotas reais com o Prisma real num PostgreSQL real
 * (schema descartável via `prisma db push`):
 *  - D16: GET /api/clientes para quem cria OS sem "Clientes, visualizar": a lista mínima (id, nome, nome fantasia
 *    e documento), sem telefone e sem cidade, só da própria empresa; quem vê clientes continua com a lista de
 *    antes; quem não cria OS e não vê clientes continua barrado (403); sem sessão, 401;
 *  - D17: a OS aberta do equipamento manda `equipamentoIds` e o POST /api/ordens grava o vínculo de equipamento
 *    atendido (AtividadeEquipamento na 1ª atividade), o mesmo da tela da OS; equipamento de outra empresa (ou de
 *    outro cliente) é recusado e nada é criado.
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/decisoes-operacao-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais, permissoesVazias, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_decisoes_operacao_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));

const logar = (permissoes: Permissoes = permissoesTotais(), id = "u1", empresaId = "e1") => {
  sessao.atual = { user: { id, name: "Ana", email: `${id}@x.com`, empresaId, role: "OPERADOR", permissoes, tecnicoId: null } };
};
/** Monta as permissões a partir do vazio: ["ordens", "criar"], ... */
const so = (...acoes: [string, string][]) => {
  const p = permissoesVazias() as any;
  for (const [m, a] of acoes) p[m] = { ...p[m], [a]: true };
  return p as Permissoes;
};
/** O perfil do achado O9: abre OS, sem "Clientes, visualizar" */
const criaOs = () => so(["ordens", "visualizar"], ["ordens", "criar"]);

async function listarClientes(query = "") {
  const mod = await import("@/app/api/clientes/route");
  const res = await mod.GET(new NextRequest(`http://localhost/api/clientes${query}`));
  return { status: res.status, json: await res.json() };
}
async function criarOs(corpo: unknown) {
  const mod = await import("@/app/api/ordens/route");
  const res = await mod.POST(new NextRequest("http://localhost/api/ordens", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo),
  }));
  return { status: res.status, json: await res.json() };
}

describe.skipIf(!URL_PG)("Decisões D16 e D17 (PostgreSQL real)", () => {
  let prisma: any;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await Promise.all([import("@/app/api/clientes/route"), import("@/app/api/ordens/route")]);
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Fictícia", cnpj: "12.345.678/0001-90", email: "e@x.com" },
      { id: "e2", nome: "Outra Fictícia", cnpj: "98.765.432/0001-10", email: "o@x.com" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "u1", empresaId: "e1", nome: "Ana", email: "a@x.com", senha: "x" },
      { id: "u2", empresaId: "e2", nome: "Beto", email: "b@x.com", senha: "x" },
    ] });
    await prisma.tecnico.create({ data: { id: "t1", empresaId: "e1", nome: "João Fictício", cpf: "11122233344", telefone: "11999990000" } });
    await prisma.tipoOs.create({ data: { id: "tp1", empresaId: "e1", nome: "Corretiva", colaboradoresCompetentes: { connect: { id: "t1" } } } });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Hospital Fictício", nomeFantasia: "HF", cpfCnpj: "11222333000181", telefone: "1133334444", email: "contato@hf.exemplo", cidade: "Recife", endereco: "Rua A" },
      { id: "c2", empresaId: "e1", nome: "Padaria Fictícia", cpfCnpj: "11222333000262", telefone: "1155556666", cidade: "Olinda" },
      { id: "cInativo", empresaId: "e1", nome: "Antigo Fictício", cpfCnpj: "11222333000505", ativo: false },
      { id: "cX", empresaId: "e2", nome: "Cliente da Outra", cpfCnpj: "11222333000343", telefone: "1177778888", cidade: "Natal" },
    ] });
    await prisma.unidade.createMany({ data: [
      { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Matriz" },
      { id: "un3", empresaId: "e1", clienteId: "c2", nome: "Loja" },
      { id: "unX", empresaId: "e2", clienteId: "cX", nome: "Sede" },
    ] });
    const base = { tipo: "AR_CONDICIONADO_SPLIT", marca: "Daikin", modelo: "FTXS" };
    await prisma.equipamento.createMany({ data: [
      { ...base, id: "eqA", empresaId: "e1", unidadeId: "un1", nome: "Split Recepção" },
      { ...base, id: "eqOutroCliente", empresaId: "e1", unidadeId: "un3" },
      { ...base, id: "eqOutraEmpresa", empresaId: "e2", unidadeId: "unX" },
    ] });
    logar();
  }, 120_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  // ═════════════════════════ D16 ═════════════════════════
  describe("D16: lista de clientes para quem cria OS", () => {
    it("cria OS sem ver clientes: 200, só nome, nome fantasia e documento, só os ativos da própria empresa", async () => {
      logar(criaOs());
      try {
        const r = await listarClientes();
        expect(r.status).toBe(200);
        expect(r.json).toEqual([
          { id: "c1", nome: "Hospital Fictício", nomeFantasia: "HF", cpfCnpj: "11222333000181" },
          { id: "c2", nome: "Padaria Fictícia", nomeFantasia: null, cpfCnpj: "11222333000262" },
        ]);
        // nada de contato nem endereço
        for (const c of r.json) for (const k of ["telefone", "cidade", "email", "endereco"]) expect(k in c, k).toBe(false);
        // a busca do seletor continua valendo (nome, fantasia e documento)
        expect((await listarClientes("?busca=padaria")).json.map((c: any) => c.id)).toEqual(["c2"]);
        expect((await listarClientes("?busca=HF")).json.map((c: any) => c.id)).toEqual(["c1"]);
      } finally { logar(); }
    });

    it("multiempresa: o mesmo perfil na outra empresa vê só os clientes dela", async () => {
      logar(criaOs(), "u2", "e2");
      try {
        const r = await listarClientes();
        expect(r.status).toBe(200);
        expect(r.json).toEqual([{ id: "cX", nome: "Cliente da Outra", nomeFantasia: null, cpfCnpj: "11222333000343" }]);
        expect((await listarClientes("?busca=Hospital")).json).toEqual([]);
      } finally { logar(); }
    });

    it("quem vê clientes continua com a lista de antes (telefone, celular e cidade); criar OS junto não corta nada", async () => {
      for (const p of [so(["clientes", "visualizar"]), so(["clientes", "visualizar"], ["ordens", "criar"]), so(["pmoc", "criar"])]) {
        logar(p);
        const r = await listarClientes();
        expect(r.status).toBe(200);
        expect(r.json.find((c: any) => c.id === "c1")).toEqual({
          // Lote 7 (auditoria Field): o celular, para a Nova OS achar o cliente pelo número (mesma permissão do telefone)
          id: "c1", nome: "Hospital Fictício", nomeFantasia: "HF", cpfCnpj: "11222333000181", telefone: "1133334444", celular: null, cidade: "Recife",
        });
      }
      logar();
    });

    it("quem não cria OS e não vê clientes continua sem acesso (403); sem sessão, 401", async () => {
      try {
        for (const p of [permissoesVazias(), so(["ordens", "visualizar"]), so(["ordens", "editar"])]) {
          logar(p);
          expect((await listarClientes()).status).toBe(403);
        }
        sessao.atual = null;
        expect((await listarClientes()).status).toBe(401);
      } finally { logar(); }
    });
  });

  // ═════════════════════════ D17 ═════════════════════════
  describe("D17: OS aberta do equipamento grava o equipamento como atendido", () => {
    it("o perfil que só cria OS abre do equipamento: OS criada com o vínculo na 1ª atividade", async () => {
      logar(criaOs());
      try {
        const r = await criarOs({
          clienteId: "c1", unidadeId: "un1", descricao: "Atendimento ao equipamento Split Recepção.", prioridade: "NORMAL",
          equipamentoIds: ["eqA"], execucao: { tipoOsId: "tp1", tecnicoIds: ["t1"], responsavelId: "t1" },
        });
        expect(r.status).toBe(201);
        const os = await prisma.ordemServico.findUnique({ where: { id: r.json.id }, include: { atividades: { include: { equipamentos: true } } } });
        expect(os.empresaId).toBe("e1");
        expect(os.unidadeId).toBe("un1");
        expect(os.atividades).toHaveLength(1);
        expect(os.atividades[0].equipamentos.map((v: any) => v.equipamentoId)).toEqual(["eqA"]);
      } finally { logar(); }
    });

    it("equipamento de outra empresa (ou de outro cliente) é recusado e nada é criado", async () => {
      const antes = { os: await prisma.ordemServico.count(), vinculos: await prisma.atividadeEquipamento.count() };
      for (const id of ["eqOutraEmpresa", "eqOutroCliente", "naoExiste"]) {
        const r = await criarOs({
          clienteId: "c1", unidadeId: "un1", descricao: "Atendimento ao equipamento.", prioridade: "NORMAL",
          equipamentoIds: [id], execucao: { tipoOsId: "tp1", tecnicoIds: ["t1"], responsavelId: "t1" },
        });
        expect(r.status, id).toBe(400);
        expect(r.json.erro).toContain("outro cliente");
      }
      expect(await prisma.ordemServico.count()).toBe(antes.os);
      expect(await prisma.atividadeEquipamento.count()).toBe(antes.vinculos);
    });
  });
});
