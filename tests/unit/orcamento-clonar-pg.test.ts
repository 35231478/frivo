/**
 * Frente F, item 1: clonar orçamento, com o Prisma real num PostgreSQL real (schema descartável via `prisma db push`) e as
 * rotas de verdade. Prova:
 *  - a carga do formulário (lib/orcamentos/inicial-server) só lê o orçamento da empresa da sessão;
 *  - a cópia (lib/orcamentos/copia) sai sem código, sem OS, sem validade e sem ART, com as linhas sem id;
 *  - o POST com `copiaDeId` cria o orçamento novo para OUTRO cliente, com as linhas; a trilha do novo diz "Cópia do ORC-…"
 *    e a do original "Copiado para o ORC-…"; o original não muda em mais nada (cliente, situação, linhas);
 *  - `copiaDeId` de outra empresa → 400 e nada é criado (multiempresa);
 *  - sem "Orçamentos › Criar" → 403. Dados fictícios.
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/orcamento-clonar-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_orcamento_clonar_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const logar = (permissoes: Permissoes = permissoesTotais(), empresaId = "e1", role = "ADMIN") => {
  sessao.atual = { user: { id: empresaId === "e1" ? "u1" : "u2", name: "Ana", email: "a@x.com", empresaId, role, permissoes, tecnicoId: null } };
};
vi.setConfig({ testTimeout: 60_000 });

async function novoOrcamento(corpo: unknown) {
  const mod = await import("@/app/api/orcamentos/route");
  const req = new NextRequest("http://localhost/api/orcamentos", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
  const res: Response = await mod.POST(req);
  return { status: res.status, json: await res.json().catch(() => null) };
}

describe.skipIf(!URL_PG)("Clonar orçamento (PostgreSQL real)", () => {
  let prisma: any;
  let original: { id: string; codigo: string };
  let daOutra: { id: string };
  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await import("@/app/api/orcamentos/route");
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Fictício", cnpj: "12345678000190", email: "e1@x.com" },
      { id: "e2", nome: "Frio Fictício", cnpj: "98765432000110", email: "e2@x.com" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "u1", empresaId: "e1", nome: "Ana", email: "a@x.com", senha: "x" },
      { id: "u2", empresaId: "e2", nome: "Bia", email: "b@x.com", senha: "x" },
    ] });
    await prisma.cliente.createMany({ data: [
      { id: "cA", empresaId: "e1", nome: "Cliente A (fictício)", cpfCnpj: "11111111000111" },
      { id: "cB", empresaId: "e1", nome: "Cliente B (fictício)", cpfCnpj: "22222222000122" },
      { id: "cZ", empresaId: "e2", nome: "Cliente da outra empresa", cpfCnpj: "33333333000133" },
    ] });
    await prisma.servico.createMany({ data: [
      { id: "s1", empresaId: "e1", codigo: "INST01", nome: "Instalação de split", valorPadrao: 850 },
      { id: "sZ", empresaId: "e2", codigo: "INST01", nome: "Instalação (outra empresa)", valorPadrao: 700 },
    ] });
    await prisma.produto.create({ data: { id: "p1", empresaId: "e1", codigo: 1, nome: "Tubo de cobre", valorPadrao: 728 } });
    logar();
    const r = await novoOrcamento({
      clienteId: "cA", nome: "Instalação bloco novo", descricao: "4 splits", garantiaServico: "90 dias",
      servicos: [{ catalogoId: "s1", descricao: "Instalação de split", quantidade: 4, valorUnitario: 850 }],
      produtos: [{ catalogoId: "p1", descricao: "Tubo de cobre", quantidade: 2, valorUnitario: 728 }],
    });
    expect(r.status).toBe(201);
    original = { id: r.json.id, codigo: r.json.codigo };
    logar(permissoesTotais(), "e2");
    const z = await novoOrcamento({ clienteId: "cZ", servicos: [{ catalogoId: "sZ", descricao: "Instalação", quantidade: 1, valorUnitario: 700 }] });
    expect(z.status).toBe(201);
    daOutra = { id: z.json.id };
    logar();
  }, 180_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("a carga do formulário só lê o orçamento da empresa; a cópia sai sem código, OS, validade, ART nem ids", async () => {
    const { orcamentoParaOFormulario } = await import("@/lib/orcamentos/inicial-server");
    const { copiaDoOrcamento } = await import("@/lib/orcamentos/copia");
    expect(await orcamentoParaOFormulario("e1", daOutra.id, { verCusto: true })).toBeNull();
    const gravado = await orcamentoParaOFormulario("e1", original.id, { verCusto: true });
    expect(gravado?.inicial.codigo).toBe(original.codigo);
    const copia = copiaDoOrcamento(gravado!.inicial, { cobrancaMateriais: "PECAS_A_PARTE", responsaveisTecnicos: [], responsavelPadrao: null });
    expect(copia).not.toHaveProperty("id");
    expect(copia).not.toHaveProperty("codigo");
    expect(copia.validadeEm).toBeNull();
    expect(copia.ordensServicoIds).toEqual([]);
    expect(copia.servicos.map((s) => s.id)).toEqual([""]);
    expect(copia.produtos.map((p) => [p.id, p.descricao])).toEqual([["", "Tubo de cobre"]]);
    expect(copia.nome).toBe("Instalação bloco novo");
    expect(copia.garantiaServico).toBe("90 dias");
    expect(copia.cobrancaMateriais).toBe("PECAS_A_PARTE");
  });

  it("POST com copiaDeId: o novo vai para outro cliente com as linhas; a trilha dos dois registra; o original não muda", async () => {
    const antes = await prisma.orcamento.findUnique({ where: { id: original.id }, include: { servicos: true, produtos: true } });
    const r = await novoOrcamento({
      clienteId: "cB", nome: "Instalação bloco novo", copiaDeId: original.id,
      servicos: [{ catalogoId: "s1", descricao: "Instalação de split", quantidade: 4, valorUnitario: 850 }],
      produtos: [{ catalogoId: "p1", descricao: "Tubo de cobre", quantidade: 2, valorUnitario: 728 }],
    });
    expect(r.status).toBe(201);
    expect(r.json.codigo).not.toBe(original.codigo);
    const novo = await prisma.orcamento.findUnique({ where: { id: r.json.id }, include: { servicos: true, produtos: true, eventos: true } });
    expect(novo.clienteId).toBe("cB");
    expect(novo.empresaId).toBe("e1");
    expect(novo.status).toBe("RASCUNHO");
    expect(novo.servicos).toHaveLength(1);
    expect(novo.produtos).toHaveLength(1);
    expect(novo.eventos.map((e: any) => [e.tipo, e.detalhe])).toContainEqual(["COPIA", `Cópia do ${original.codigo}`]);
    const depois = await prisma.orcamento.findUnique({ where: { id: original.id }, include: { servicos: true, produtos: true, eventos: true } });
    expect(depois.eventos.map((e: any) => [e.tipo, e.detalhe])).toContainEqual(["COPIADO", `Copiado para o ${r.json.codigo}`]);
    expect([depois.clienteId, depois.status, depois.servicos.length, depois.produtos.length, Number(depois.valorTotal)])
      .toEqual([antes.clienteId, antes.status, antes.servicos.length, antes.produtos.length, Number(antes.valorTotal)]);
  });

  it("copiaDeId de outra empresa → 400, nada criado; sem Orçamentos › Criar → 403", async () => {
    const total = await prisma.orcamento.count({ where: { empresaId: "e1" } });
    const r = await novoOrcamento({ clienteId: "cA", copiaDeId: daOutra.id, servicos: [{ catalogoId: "s1", descricao: "Instalação de split", quantidade: 1, valorUnitario: 850 }] });
    expect(r.status).toBe(400);
    expect(await prisma.orcamento.count({ where: { empresaId: "e1" } })).toBe(total);
    expect(await prisma.orcamentoEvento.count({ where: { orcamentoId: daOutra.id, tipo: "COPIADO" } })).toBe(0);
    logar({} as Permissoes, "e1", "OPERADOR");
    expect((await novoOrcamento({ clienteId: "cA", copiaDeId: original.id, servicos: [] })).status).toBe(403);
    logar();
  });
});
