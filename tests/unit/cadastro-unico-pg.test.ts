/**
 * CADASTRO ÚNICO COM PERFIS e EXCLUIR (Frente F, item 5) — rotas reais, Prisma real, PostgreSQL real. Prova:
 *  - perfil Fornecedor no cliente novo cria o fornecedor ligado; com fornecedor de MESMO CNPJ na empresa (gravado com
 *    outra pontuação), liga ao existente e avisa, sem criar repetido; o de outra empresa não conta;
 *  - desmarcar só desliga (o fornecedor fica); sem Financeiro › Fluxo de caixa / Configurações, o perfil não muda (403);
 *  - Transportadora e o tipo Estrangeira (documento livre, país) gravam; a lista filtra por perfil;
 *  - Excluir: só o cliente sem histórico (com OS = 409, só Inativar); some com os locais e os contatos; o fornecedor
 *    ligado só se desliga; outra empresa = 404; sem Clientes › Excluir = 403.
 *
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/cadastro-unico-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_cadunico_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));

const logar = (empresaId = "e1", permissoes: any = permissoesTotais(), role = "ADMIN") => {
  sessao.atual = { user: { id: empresaId === "e1" ? "uA" : "uB", name: "Ana", email: "ana@x.com", empresaId, role, permissoes, tecnicoId: null } };
};

async function chamar(rota: string, metodo: string, params: Record<string, string> = {}, corpo?: unknown) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest("http://localhost/api/x", {
    method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo),
  });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: (res.headers.get("content-type") ?? "").includes("json") ? await res.json().catch(() => null) : null };
}

vi.setConfig({ testTimeout: 60_000 });
const novo = (cpfCnpj: string, extra: Record<string, unknown> = {}) => ({ tipoPessoa: "JURIDICA", nome: "Cliente Teste", cpfCnpj, ...extra });

describe.skipIf(!URL_PG)("Cadastro único com perfis e Excluir (PostgreSQL real)", () => {
  let prisma: any;
  let whereClientes: typeof import("@/lib/listas/filtros").whereClientes;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    ({ whereClientes } = await import("@/lib/listas/filtros"));
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Exemplo", cnpj: "12.345.678/0001-90", email: "e@x.com" },
      { id: "e2", nome: "Outra", cnpj: "98.765.432/0001-10", email: "o@x.com" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana", email: "ana@x.com", senha: "x", role: "ADMIN" },
      { id: "uB", empresaId: "e2", nome: "Bia", email: "bia@x.com", senha: "x", role: "ADMIN" },
    ] });
    // Fornecedores que já existem: o da e1 gravado só com dígitos; o da e2 com o mesmo CNPJ do outro teste
    await prisma.fornecedor.createMany({ data: [
      { id: "fExist", empresaId: "e1", nome: "Peças Exemplo Ltda", documento: "11222333000181" },
      { id: "fOutra", empresaId: "e2", nome: "Da outra", documento: "45723174000110" },
    ] });
    logar();
  }, 240_000);

  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  it("perfil Fornecedor com fornecedor de mesmo CNPJ na empresa: liga ao existente e avisa, sem criar outro", async () => {
    const r = await chamar("clientes", "POST", {}, { ...novo("11.222.333/0001-81"), perfilFornecedor: true });
    expect(r.status).toBe(201);
    expect(r.json.perfilFornecedor).toEqual({ acao: "ligado-existente", fornecedorId: "fExist", nome: "Peças Exemplo Ltda" });
    expect(r.json.avisoPerfil).toContain("Já havia o fornecedor Peças Exemplo Ltda");
    expect(await prisma.fornecedor.count({ where: { empresaId: "e1" } })).toBe(1);
    expect((await prisma.fornecedor.findUnique({ where: { id: "fExist" } })).clienteId).toBe(r.json.id);
  });

  it("sem fornecedor de mesmo CNPJ na empresa (o da outra empresa não conta): cria o fornecedor ligado", async () => {
    const r = await chamar("clientes", "POST", {}, { ...novo("45.723.174/0001-10", { telefone: "6233334444", email: "a@b.com" }), perfilFornecedor: true });
    expect(r.status).toBe(201);
    expect(r.json.perfilFornecedor.acao).toBe("criado");
    const f = await prisma.fornecedor.findUnique({ where: { id: r.json.perfilFornecedor.fornecedorId } });
    expect(f).toMatchObject({ empresaId: "e1", clienteId: r.json.id, documento: "45723174000110", nome: "Cliente Teste", email: "a@b.com" });
    expect((await prisma.fornecedor.findUnique({ where: { id: "fOutra" } })).clienteId).toBeNull();
  });

  it("desmarcar só desliga; sem a permissão de fornecedores o perfil não muda (403); Transportadora e Estrangeira gravam", async () => {
    const c = await prisma.fornecedor.findUnique({ where: { id: "fExist" } });
    const atual = await chamar("clientes/[id]", "GET", { id: c.clienteId });
    expect(atual.json.fornecedor).toEqual({ id: "fExist", nome: "Peças Exemplo Ltda" });
    const base = { tipoPessoa: "JURIDICA", nome: atual.json.nome, cpfCnpj: atual.json.cpfCnpj };

    logar("e1", montarPermissoes({ clientes: ["visualizar", "editar"] }), "OPERADOR");
    expect((await chamar("clientes/[id]", "PUT", { id: c.clienteId }, { ...base, perfilFornecedor: false })).status).toBe(403);
    // sem mudar o perfil, a edição passa
    expect((await chamar("clientes/[id]", "PUT", { id: c.clienteId }, { ...base, perfilFornecedor: true, perfilTransportadora: true })).status).toBe(200);
    logar();
    const r = await chamar("clientes/[id]", "PUT", { id: c.clienteId }, { ...base, perfilFornecedor: false, perfilTransportadora: true });
    expect(r.status).toBe(200);
    expect(r.json.perfilFornecedor).toEqual({ acao: "desligado", fornecedorId: "fExist" });
    expect(await prisma.fornecedor.findUnique({ where: { id: "fExist" } })).toMatchObject({ clienteId: null, ativo: true });
    expect((await prisma.cliente.findUnique({ where: { id: c.clienteId } })).perfilTransportadora).toBe(true);

    const est = await chamar("clientes", "POST", {}, { tipoPessoa: "ESTRANGEIRA", nome: "Importadora Sur", cpfCnpj: "PY-80012345", pais: "Paraguai" });
    expect(est.status).toBe(201);
    expect(est.json).toMatchObject({ tipoPessoa: "ESTRANGEIRA", cpfCnpj: "PY-80012345", pais: "Paraguai" });
    expect((await chamar("clientes", "POST", {}, { tipoPessoa: "ESTRANGEIRA", nome: "Sem doc", cpfCnpj: "  " })).status).toBe(400);
    // CNPJ continua conferido de verdade
    expect((await chamar("clientes", "POST", {}, novo("11.111.111/1111-11"))).status).toBe(400);
  });

  it("lista: abre com todos menos quem é só fornecedor; Perfil e busca; quem ganha movimento volta sozinho; seletor com eles no fim", async () => {
    // Empresa própria do cenário (as outras ficam como estão)
    await prisma.empresa.create({ data: { id: "e3", nome: "Base importada", cnpj: "11.444.777/0001-61", email: "b@x.com" } });
    await prisma.cliente.createMany({ data: [
      { id: "kNovo", empresaId: "e3", tipoPessoa: "JURIDICA", nome: "Atacado Novo", cpfCnpj: "11.111.111/0001-91" },
      { id: "kSo", empresaId: "e3", tipoPessoa: "JURIDICA", nome: "Aços Fornecedora", cpfCnpj: "22.222.222/0001-91" },
      { id: "kMov", empresaId: "e3", tipoPessoa: "JURIDICA", nome: "Ar Frio Peças", cpfCnpj: "33.333.333/0001-91" },
    ] });
    // os dois últimos ligados a um fornecedor (como os 103 da importação)
    await prisma.fornecedor.createMany({ data: [
      { id: "gSo", empresaId: "e3", nome: "Aços Fornecedora", documento: "22222222000191", clienteId: "kSo" },
      { id: "gMov", empresaId: "e3", nome: "Ar Frio Peças", documento: "33333333000191", clienteId: "kMov" },
    ] });
    const nomes = async (sp: Record<string, string>) =>
      (await prisma.cliente.findMany({ where: whereClientes("e3", sp).where, select: { id: true } })).map((c: any) => c.id).sort();
    // Sem movimento nenhum: Ar Frio também é só fornecedor; o cliente novo aparece sempre
    expect(await nomes({})).toEqual(["kNovo"]);
    expect(await nomes({ perfil: "so-fornecedor" })).toEqual(["kMov", "kSo"]);
    expect(await nomes({ perfil: "todos" })).toEqual(["kMov", "kNovo", "kSo"]);
    // a busca encontra qualquer um
    expect(await nomes({ busca: "aços" })).toEqual(["kSo"]);
    expect(await nomes({ busca: "22.222.222" })).toEqual(["kSo"]);
    // ganhou movimento (uma conta a receber): volta para Clientes sozinho, sem gravar nada no cadastro
    await prisma.contaReceber.create({ data: { empresaId: "e3", clienteId: "kMov", numero: "CR-1", descricao: "Venda", valor: 100 } });
    expect(await nomes({})).toEqual(["kMov", "kNovo"]);
    expect(await nomes({ perfil: "so-fornecedor" })).toEqual(["kSo"]);
    // outra empresa: nada daqui
    const doE1 = (await prisma.cliente.findMany({ where: whereClientes("e1", { perfil: "todos" }).where, select: { id: true, empresaId: true } }));
    expect(doE1.length).toBeGreaterThan(0);
    expect(doE1.every((c: any) => c.empresaId === "e1")).toBe(true);
    // campos de escolher cliente: só fornecedor no fim, com a marca
    logar("e3");
    const r = await chamar("clientes", "GET");
    expect(r.status).toBe(200);
    expect(r.json.at(-1)).toMatchObject({ id: "kSo", soFornecedor: true });
    expect(r.json.slice(0, 2).map((c: any) => [c.id, !!c.soFornecedor]).sort()).toEqual([["kMov", false], ["kNovo", false]]);
    logar();
  });

  it("Excluir: sem histórico sai de vez (com locais e contatos; o fornecedor só desliga); com OS = 409; outra empresa = 404; RBAC", async () => {
    const r = await chamar("clientes", "POST", {}, {
      ...novo("06.990.590/0001-23", { endereco: "Rua A", numero: "1", cidade: "Goiânia", estado: "GO", cep: "74000-000" }),
      perfilFornecedor: true, contatos: [{ nome: "Rui", email: "rui@x.com", principal: true }],
    });
    expect(r.status).toBe(201);
    const id = r.json.id;
    expect(await prisma.unidade.count({ where: { clienteId: id } })).toBe(1);
    expect((await chamar("clientes/[id]/excluir", "GET", { id })).json).toEqual({ excluivel: true, historico: [] });

    // outra empresa e sem a permissão
    logar("e2");
    expect((await chamar("clientes/[id]/excluir", "DELETE", { id })).status).toBe(404);
    logar("e1", montarPermissoes({ clientes: ["visualizar", "editar"] }), "OPERADOR");
    expect((await chamar("clientes/[id]/excluir", "DELETE", { id })).status).toBe(403);
    logar();

    // com uma OS (no local dele): histórico, só Inativar
    const local = await prisma.unidade.findFirst({ where: { clienteId: id } });
    await prisma.ordemServico.create({ data: { id: "os1", empresaId: "e1", numero: "OS-1", clienteId: id, unidadeId: local.id, criadoPorId: "uA", descricao: "x" } });
    const recusa = await chamar("clientes/[id]/excluir", "DELETE", { id });
    expect(recusa.status).toBe(409);
    expect(recusa.json.historico).toContain("ordens de serviço");
    expect((await chamar("clientes/[id]/excluir", "GET", { id })).json.excluivel).toBe(false);
    await prisma.ordemServico.delete({ where: { id: "os1" } });

    // um equipamento no local também é histórico
    await prisma.equipamento.create({ data: { id: "eq1", empresaId: "e1", unidadeId: local.id, nome: "Split", tipo: "AR_CONDICIONADO_SPLIT", marca: "Exemplo", modelo: "X1" } });
    expect((await chamar("clientes/[id]/excluir", "GET", { id })).json.historico).toContain("equipamentos");
    await prisma.equipamento.delete({ where: { id: "eq1" } });

    const fornecedorId = r.json.perfilFornecedor.fornecedorId;
    const ok = await chamar("clientes/[id]/excluir", "DELETE", { id });
    expect(ok.status).toBe(200);
    expect(await prisma.cliente.count({ where: { id } })).toBe(0);
    expect(await prisma.unidade.count({ where: { clienteId: id } })).toBe(0);
    expect(await prisma.contatoCliente.count({ where: { clienteId: id } })).toBe(0);
    expect(await prisma.fornecedor.findUnique({ where: { id: fornecedorId } })).toMatchObject({ clienteId: null });
  });
});
