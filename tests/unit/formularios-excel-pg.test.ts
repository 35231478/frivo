/**
 * Formulários, passo 5: Exportar para Excel pela rota real (Prisma real, PostgreSQL real; schema descartável).
 * Dados fictícios.
 *  - uma linha por preenchimento (OS + equipamento), uma coluna por pergunta, na ordem do formulário;
 *  - a pergunta trocada depois de respondida sai como "(versão anterior)"; a arquivada sem resposta não sai;
 *  - outra empresa recebe 404 e não vê nada.
 *   PG_TESTE_URL="postgresql://postgres@localhost:5432/postgres" npx vitest run tests/unit/formularios-excel-pg --maxWorkers=1
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";
import { lerXlsx } from "@/lib/folha/planilha";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_form_excel_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const como = (empresaId: string) => {
  sessao.atual = { user: { id: `u-${empresaId}`, name: "Ana", email: `u-${empresaId}@ficticio.test`, empresaId, role: "ADMIN", permissoes: permissoesTotais(), tecnicoId: null } };
};

async function baixar(id: string) {
  const { GET } = await import("@/app/api/formularios/[id]/excel/route");
  const res = await GET(new NextRequest("http://localhost/api/x"), { params: Promise.resolve({ id }) });
  return { status: res.status, tipo: res.headers.get("content-type") ?? "", nome: res.headers.get("content-disposition") ?? "", corpo: Buffer.from(await res.arrayBuffer()) };
}

describe.skipIf(!URL_PG)("Formulários: Exportar para Excel (PostgreSQL real)", () => {
  let prisma: any;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=5`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Fictícia", cnpj: "12.345.678/0001-90", email: "e1@ficticio.test" },
      { id: "e2", nome: "Outra Fictícia", cnpj: "98.765.432/0001-10", email: "e2@ficticio.test" },
    ] });
    await prisma.usuario.create({ data: { id: "u-e1", empresaId: "e1", nome: "Ana", email: "u-e1@ficticio.test", senha: "x" } });
    await prisma.tecnico.create({ data: { id: "t1", empresaId: "e1", nome: "João Técnico", cpf: "00000000191", telefone: "11999990000" } });
    const cli = await prisma.cliente.create({ data: { empresaId: "e1", nome: "Cliente Fictício", cpfCnpj: "11222333000181" } });
    const un = await prisma.unidade.create({ data: { empresaId: "e1", clienteId: cli.id, nome: "Sede" } });
    await prisma.equipamento.createMany({ data: [
      { id: "eq1", empresaId: "e1", unidadeId: un.id, tipo: "AR_CONDICIONADO_SPLIT", marca: "Marca", modelo: "M1", nome: "Split Recepção" },
      { id: "eq2", empresaId: "e1", unidadeId: un.id, tipo: "AR_CONDICIONADO_SPLIT", marca: "Marca", modelo: "M2", nome: "Split Sala 2" },
    ] });
    const os = await prisma.ordemServico.create({ data: { empresaId: "e1", numero: "OS-77", clienteId: cli.id, criadoPorId: "u-e1", descricao: "Visita" } });
    await prisma.atividadeOs.create({ data: { id: "a1", empresaId: "e1", ordemServicoId: os.id, titulo: "Visita" } });
    await prisma.formularioTemplate.create({ data: { id: "f1", empresaId: "e1", nome: "Preventiva Split", campos: { create: [
      { id: "c1", label: "Filtro limpo?", tipo: "SIM_NAO", ordem: 1 },
      { id: "c2", label: "Serviços", tipo: "MULTIPLA_ESCOLHA", ordem: 2, opcoes: ["Limpeza", "Carga de gás"] },
      { id: "c3", label: "Observação antiga", tipo: "TEXTO_CURTO", ordem: 3, ativo: false },
      { id: "c4", label: "Arquivada sem resposta", tipo: "TEXTO_CURTO", ordem: 4, ativo: false },
    ] } } });
    const r = (equipamentoId: string, campoId: string, resposta: string) =>
      ({ empresaId: "e1", atividadeId: "a1", equipamentoId, formularioId: "f1", campoId, resposta, respondidoPorId: "t1", respondidoEm: new Date("2026-12-22T13:30:00Z") });
    await prisma.respostaFormularioEquipamento.createMany({ data: [
      r("eq1", "c1", "Sim"), r("eq1", "c2", JSON.stringify(["Limpeza", "Carga de gás"])), r("eq1", "c3", "Sem ruído"),
      r("eq2", "c1", "Não"),
    ] });
  }, 240_000);
  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`).catch(() => {});
    await prisma?.$disconnect();
  });

  it("uma linha por equipamento respondido, uma coluna por pergunta; a versão anterior respondida no fim", async () => {
    como("e1");
    const r = await baixar("f1");
    expect(r.status).toBe(200);
    expect(r.tipo).toContain("spreadsheetml");
    expect(r.nome).toContain('filename="preventiva-split.xlsx"');
    const [cab, ...linhas] = lerXlsx(r.corpo).map((l) => l.map((c) => String(c ?? "")));
    expect(cab).toEqual(["OS", "Cliente", "Equipamento", "Técnico", "Respondido em", "Filtro limpo?", "Serviços", "Observação antiga (versão anterior)"]);
    const porEquip = Object.fromEntries(linhas.map((l) => [l[2], l]));
    expect(porEquip["Split Recepção"]).toEqual(["OS-77", "Cliente Fictício", "Split Recepção", "João Técnico", "22/12/2026 10:30", "Sim", "Limpeza, Carga de gás", "Sem ruído"]);
    expect(porEquip["Split Sala 2"].slice(5)).toEqual(["Não", "", ""]);
    expect(linhas).toHaveLength(2);
  });

  it("outra empresa: 404", async () => {
    como("e2");
    expect((await baixar("f1")).status).toBe(404);
  });
});
