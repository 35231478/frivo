/**
 * 24/12: quais equipamentos a OS de desinstalação oferece para inativar (PostgreSQL real, dados fictícios): só o atendido
 * em visita concluída, ainda ativo; o reinstalado depois ou reativado à mão não volta. Ler não muda nada.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_desinstalados_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

describe.skipIf(!URL_PG)("equipamentos desinstalados (PostgreSQL real)", () => {
  let prisma: any, ler: typeof import("@/lib/equipamento/desinstalados-server")["equipamentosDesinstalados"];
  const T = (h: number) => new Date(Date.UTC(2027, 0, 5, h));
  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=5`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url; (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    ({ equipamentosDesinstalados: ler } = await import("@/lib/equipamento/desinstalados-server"));
    await prisma.empresa.createMany({ data: [{ id: "e1", nome: "Clima", cnpj: "1", email: "e@x.com" }, { id: "e2", nome: "Outra", cnpj: "2", email: "o@x.com" }] });
    await prisma.usuario.create({ data: { id: "uA", empresaId: "e1", nome: "Ana", email: "a@x.com", senha: "x" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Hospital Exemplo", cpfCnpj: "1" } });
    await prisma.unidade.create({ data: { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Matriz" } });
    await prisma.tipoOs.createMany({ data: [{ id: "td", empresaId: "e1", nome: "Desinstalação" }, { id: "ti", empresaId: "e1", nome: "Instalação" }] });
    const eq = (id: string, x: object = {}) => ({ id, empresaId: "e1", unidadeId: "un1", nome: `Split ${id}`, tipo: "AR_CONDICIONADO_SPLIT", marca: "Marca", modelo: "M1", ...x });
    await prisma.equipamento.createMany({ data: [eq("retirado"), eq("naoFeito"), eq("jaInativo", { ativo: false }), eq("reinstalado"), eq("reativado")] });
    const os = (id: string, x: object = {}) => ({ id, empresaId: "e1", numero: id, clienteId: "c1", unidadeId: "un1", criadoPorId: "uA", descricao: "x", ...x });
    await prisma.ordemServico.createMany({ data: [os("OS-1", { tipoOsId: "td" }), os("OS-2", { tipoOsId: "ti" }), os("OS-3", { tipoOsId: "td" })] });
    const at = (id: string, ordemServicoId: string, h: number, x: object = {}) => ({ id, empresaId: "e1", ordemServicoId, titulo: "Visita", status: "CONCLUIDA", concluidaEm: T(h), ...x });
    await prisma.atividadeOs.createMany({ data: [at("a1", "OS-1", 10), at("a2", "OS-2", 14), at("a3", "OS-3", 10, { status: "EM_ANDAMENTO", concluidaEm: null })] });
    const v = (atividadeId: string, equipamentoId: string, feito = true) => ({ atividadeId, equipamentoId, feito });
    await prisma.atividadeEquipamento.createMany({ data: [v("a1", "retirado"), v("a1", "naoFeito", false), v("a1", "jaInativo"), v("a1", "reinstalado"), v("a1", "reativado"), v("a2", "reinstalado"), v("a3", "retirado")] });
    await prisma.equipamentoAlteracao.create({ data: { empresaId: "e1", equipamentoId: "reativado", acao: "REATIVADO", criadoEm: T(16) } });
  }, 180_000);
  afterAll(async () => { await prisma?.$disconnect(); execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" }); });

  it("só o atendido, ainda ativo e que não voltou a trabalhar; e continua ativo até o escritório tocar", async () => {
    expect(await ler("e1", "OS-1")).toEqual([{ equipamentoId: "retirado", equipamento: "Split retirado", futuras: null }]);
    expect((await prisma.equipamento.findUnique({ where: { id: "retirado" } })).ativo).toBe(true);
  });
  it("visita ainda aberta, OS de outro serviço ou de outra empresa: nada", async () => {
    expect([await ler("e1", "OS-3"), await ler("e1", "OS-2"), await ler("e2", "OS-1")]).toEqual([[], [], []]);
  });
});
