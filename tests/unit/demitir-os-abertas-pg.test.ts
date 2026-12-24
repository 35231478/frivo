// @vitest-environment node
/**
 * Mês dos enganos (rodada 11): demitir o técnico com OS em aberto (PostgreSQL real).
 *  - o "Demitir" mostra o mesmo que o "Inativar" e pode inativar o login junto, com a mesma permissão;
 *  - a OS que ficou com quem saiu entra em "OS sem técnico" (painel, sino e o filtro da lista) até trocar o técnico.
 *   PG_TESTE_URL="postgresql://..." npx vitest run tests/unit/demitir-os-abertas-pg
 */
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais } from "@/lib/permissoes";
import { prepararBanco } from "./helpers/ao-mesmo-tempo";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_demitir_os_${process.pid}`;
vi.setConfig({ testTimeout: 60_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));

describe.skipIf(!URL_PG)("demitir o técnico com OS em aberto (PostgreSQL real)", () => {
  let prisma: any;
  const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
  const demitir = async (id: string, corpo: Record<string, unknown>) => {
    const r = await (await import("@/app/api/tecnicos/[id]/demitir/route")).POST(new NextRequest("http://localhost/api/x", { method: "POST", body: JSON.stringify(corpo) }), ctx(id));
    return { status: r.status, json: await r.json() };
  };
  const semTecnico = async () => {
    const { whereOsSemTecnico } = await import("@/lib/os/sem-tecnico");
    return (await prisma.ordemServico.findMany({ where: { empresaId: "e1", ...whereOsSemTecnico() }, select: { id: true } })).map((o: any) => o.id);
  };

  beforeAll(async () => {
    prisma = await prepararBanco(URL_PG!, SCHEMA);
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Exemplo", cnpj: "12345678000190", email: "e@x.com" } });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana", email: "ana@x.com", senha: "x", role: "ADMIN" },
      { id: "uT", empresaId: "e1", nome: "Rui", email: "rui@x.com", senha: "x", role: "TECNICO" },
    ] });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Cliente Exemplo", cpfCnpj: "1", telefone: "1", email: "c@x.com", endereco: "r", numero: "1", bairro: "b", cidade: "c", estado: "SC", cep: "1" } });
    await prisma.unidade.create({ data: { id: "l1", empresaId: "e1", clienteId: "c1", nome: "Principal" } });
    await prisma.tecnico.create({ data: { id: "t1", empresaId: "e1", nome: "Rui", cpf: "1", telefone: "1", email: "rui@x.com" } });
    for (const [id, status, st] of [["o1", "AGENDADA", "AGENDADA"], ["o2", "CONCLUIDA", "CONCLUIDA"]] as const) {
      await prisma.ordemServico.create({ data: { id, empresaId: "e1", numero: `OS-${id}`, clienteId: "c1", unidadeId: "l1", descricao: "x", status, criadoPorId: "uA", atividades: { create: { empresaId: "e1", titulo: "Visita", status: st, tecnicoId: "t1" } } } });
    }
  }, 180_000);
  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });
  beforeEach(async () => {
    await prisma.tecnico.update({ where: { id: "t1" }, data: { ativo: true, statusColaborador: "ATIVO", dataDemissao: null, motivoDemissao: null } });
    await prisma.usuario.update({ where: { id: "uT" }, data: { ativo: true } });
    sessao.atual = { user: { id: "uA", name: "Ana", email: "ana@x.com", empresaId: "e1", role: "ADMIN", permissoes: permissoesTotais(), tecnicoId: null } };
  });

  it("a OS aberta de quem saiu entra em OS sem técnico; a concluída, não; readmitido ou trocado o técnico, sai", async () => {
    expect(await semTecnico()).toEqual([]);
    expect((await demitir("t1", { data: "2026-12-09" })).status).toBe(200);
    expect(await semTecnico()).toEqual(["o1"]);
    await prisma.tecnico.update({ where: { id: "t1" }, data: { ativo: true } });
    expect(await semTecnico()).toEqual([]);
  });

  it("Inativar pela ficha (PUT com a situação) e pelo botão (DELETE) seguem valendo", async () => {
    const rota = await import("@/app/api/tecnicos/[id]/route");
    const ativo = async () => (await prisma.tecnico.findUnique({ where: { id: "t1" } })).ativo;
    const put = await rota.PUT(new NextRequest("http://localhost/api/x", { method: "PUT", body: JSON.stringify({ nome: "Rui Exemplo", cpf: "52998224725", telefone: "47999990000", email: "rui@x.com", statusColaborador: "INATIVO" }) }), ctx("t1"));
    expect(put.status, JSON.stringify(await put.clone().json())).toBe(200);
    expect(await ativo()).toBe(false);
    await prisma.tecnico.update({ where: { id: "t1" }, data: { ativo: true, statusColaborador: "ATIVO" } });
    const del = await rota.DELETE(new NextRequest("http://localhost/api/x", { method: "DELETE", body: JSON.stringify({ inativarUsuario: true }) }), ctx("t1"));
    expect([del.status, (await del.json()).usuarioInativado, await ativo()]).toEqual([200, true, false]);
  });

  it("inativar o login junto: opcional, e só com Configurações › gerenciar (sem ela, nada muda)", async () => {
    const usuario = async () => (await prisma.usuario.findUnique({ where: { id: "uT" } })).ativo;
    const tecnico = async () => (await prisma.tecnico.findUnique({ where: { id: "t1" } })).ativo;
    sessao.atual.user = { ...sessao.atual.user, role: "OPERADOR", permissoes: montarPermissoes({ equipes: ["visualizar", "gerenciar", "excluir"] }) };
    expect((await demitir("t1", { data: "2026-12-09", inativarUsuario: true })).status).toBe(403);
    expect([await tecnico(), await usuario()]).toEqual([true, true]);
    sessao.atual.user = { ...sessao.atual.user, role: "ADMIN", permissoes: permissoesTotais() };
    expect((await demitir("t1", { data: "2026-12-09" })).status).toBe(200);
    expect([await tecnico(), await usuario()]).toEqual([false, true]);
    // Já demitido (ou inativo): o login ainda pode sair pela mesma janela
    expect((await demitir("t1", { data: "2026-12-09", inativarUsuario: true })).status).toBe(200);
    expect([await tecnico(), await usuario()]).toEqual([false, false]);
  });
});

it("a janela de demitir consulta o impacto e mostra os avisos do Inativar", () => {
  const f = readFileSync("components/colaborador/cabecalho-colaborador.tsx", "utf8");
  expect(f).toContain("/impacto`");
  expect(f).toContain("<AvisosImpacto avisos={impacto?.avisos} />");
  expect(f).toContain("data-inativar-usuario");
});
