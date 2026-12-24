/**
 * JUNTAR DOIS CADASTROS pelas rotas reais, num PostgreSQL real: a prévia não grava, tudo passa, nada se apaga, o rastro
 * fica nos dois, e as recusas (documento diferente, outra empresa, permissão).
 *   PG_TESTE_URL="postgresql://..." npx vitest run tests/unit/juntar-cadastros-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_juntar_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));

const logar = (sem: [string, string][] = [], empresaId = "e1") => {
  const p = permissoesTotais() as any;
  for (const [m, a] of sem) p[m] = { ...p[m], [a]: false };
  sessao.atual = { user: { id: "u1", name: "Ana Teste", email: "u1@x.test", empresaId, role: "OPERADOR", permissoes: p as Permissoes } };
};
async function chamar(rota: string, metodo: string, corpo?: unknown, params: Record<string, string> = {}) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest("http://localhost/api/x", { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json().catch(() => null) };
}
const juntar = (fica: string, sai: string, confirmar = false) => chamar("cadastros-perfis/juntar", "POST", { fica, sai, confirmar });

describe.skipIf(!URL_PG)("juntar cadastros (PostgreSQL real)", () => {
  let prisma: any;
  const base = { empresaId: "e1" };

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=5`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.createMany({ data: [{ id: "e1", nome: "Clima Teste (fictícia)", cnpj: "12.345.678/0001-90", email: "e@ficticio.test" }, { id: "e2", nome: "Outra (fictícia)", cnpj: "98.765.432/0001-10", email: "o@ficticio.test" }] });
    await prisma.usuario.create({ data: { id: "u1", empresaId: "e1", nome: "Ana Teste", email: "a@ficticio.test", senha: "x" } });
    await prisma.cliente.createMany({ data: [
      { id: "a", ...base, nome: "Rede Teste Ltda", nomeFantasia: "Rede Teste", telefone: "(62) 3201-1000" },
      { id: "b", ...base, nome: "Rede Teste", cpfCnpj: "11222333000181", telefone: "(62) 3201-1000", celular: "(62) 99999-0001", email: "rede@ficticio.test", cep: "74000-000", endereco: "Rua 1", numero: "10", cidade: "Goiânia", estado: "GO", observacoes: "Ligar antes", portalAtivo: true },
      { id: "filial", ...base, nome: "Rede Teste Filial", cpfCnpj: "11222333000262" },
      { id: "x", empresaId: "e2", nome: "De outra empresa" },
    ] });
    await prisma.fornecedor.createMany({ data: [
      { id: "fb", ...base, nome: "Rede Teste", documento: "11222333000181", clienteId: "b" },
      { id: "f1", ...base, nome: "Peças Teste", telefone: "(62) 3555-2000" },
      { id: "f2", ...base, nome: "Pecas Teste", documento: "45997418000153", telefone: "(62) 3555-2000" },
    ] });
    await prisma.unidade.createMany({ data: [
      { id: "la", ...base, clienteId: "a", nome: "Matriz", principal: true }, { id: "lb", ...base, clienteId: "b", nome: "Matriz", principal: true }, { id: "lb2", ...base, clienteId: "b", nome: "Loja 2" },
    ] });
    await prisma.equipamento.createMany({ data: [1, 2, 3].map((i) => ({ id: `q${i}`, ...base, unidadeId: i < 3 ? "lb" : "lb2", tipo: "OUTRO", marca: "M", modelo: "X" })) });
    await prisma.contatoCliente.createMany({ data: [
      { id: "ka", ...base, clienteId: "a", nome: "Rui", principal: true },
      { id: "kb", ...base, clienteId: "b", nome: "Rui", principal: true, email: "rui@ficticio.test", senha: "hash" }, { id: "kb2", ...base, clienteId: "b", nome: "Bia" },
    ] });
    await prisma.contatoClienteLocal.create({ data: { ...base, contatoId: "kb", unidadeId: "lb" } });
    await prisma.ordemServico.createMany({ data: [1, 2].map((i) => ({ id: `o${i}`, ...base, numero: `OS-${i}`, clienteId: "b", unidadeId: "lb", criadoPorId: "u1", descricao: "Limpeza" })) });
    await prisma.orcamento.create({ data: { id: "p1", ...base, codigo: "ORC-1", nome: "Troca", clienteId: "b", contratanteId: "b", criadoPorId: "u1", tokenPublico: "t1" } });
    await prisma.contrato.create({ data: { id: "ct", ...base, clienteId: "b", numero: "CT-1", tipo: "MANUTENCAO_PREVENTIVA", dataInicio: new Date("2026-01-01") } });
    await prisma.contaReceber.createMany({ data: [1, 2, 3].map((i) => ({ id: `r${i}`, ...base, numero: `R${i}`, descricao: "Parcela", clienteId: "b", valor: 100.55, dataVencimento: new Date("2026-02-10") })) });
    await prisma.contaPagar.create({ data: { id: "g1", ...base, numero: "P1", fornecedor: "Rede Teste", fornecedorId: "fb", descricao: "Compra", valorTotal: 50, saldoRestante: 50, dataVencimento: new Date("2026-02-10") } });
    await prisma.osMarcador.createMany({ data: [{ id: "m1", ...base, nome: "Vip", cor: "#0E7490" }, { id: "m2", ...base, nome: "Rede", cor: "#0E7490" }] });
    await prisma.clienteMarcadorVinculo.createMany({ data: [{ clienteId: "a", marcadorId: "m1", ...base }, { clienteId: "b", marcadorId: "m1", ...base }, { clienteId: "b", marcadorId: "m2", ...base }] });
    logar();
  }, 90_000);
  afterAll(async () => { if (prisma) { await prisma.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`); await prisma.$disconnect(); } });

  it("a lista acha o repetido, e a filial fica à parte", async () => {
    const r = await chamar("cadastros-perfis/repetidos", "GET");
    expect(r.json.repetidos.map((g: any) => [g.motivos, g.cadastros.map((c: any) => c.chave)])).toEqual([[["nome", "telefone"], ["a", "b"]], [["nome", "telefone"], ["f:f1", "f:f2"]]]);
    expect(r.json.filiais.map((g: any) => g.cadastros.map((c: any) => c.chave))).toEqual([["b", "filial"]]);
    expect(r.json.podeJuntar).toBe(true);
  });

  it("o aviso ao digitar: telefone igual e o inativo dito; outra empresa nunca aparece", async () => {
    const r = await chamar("cadastros-perfis/parecidos", "POST", { nome: "De outra empresa", telefone: "62 3201 1000" });
    expect(r.json.parecidos.map((p: any) => [p.chave, p.motivos])).toEqual([["a", ["telefone"]], ["b", ["telefone"]]]);
  });

  it("recusas: documento diferente, o mesmo cadastro, outra empresa, fornecedor no lugar do cliente e sem permissão", async () => {
    expect(await juntar("b", "filial")).toMatchObject({ status: 409, json: { erro: expect.stringContaining("CPF/CNPJ diferentes") } });
    expect((await juntar("a", "a")).status).toBe(400);
    expect((await juntar("a", "x", true)).status).toBe(404);
    expect((await juntar("f:f1", "a", true)).status).toBe(400);
    logar([["clientes", "excluir"]]); expect((await juntar("a", "b", true)).status).toBe(403);
    logar([["clientes", "editar"]]); expect((await juntar("a", "b", true)).status).toBe(403);
    logar([["financeiro", "fluxoCaixa"], ["configuracoes", "gerenciar"]]); expect((await juntar("f:f1", "f:f2", true)).status).toBe(403);
    logar();
  });

  it("a prévia conta tudo e não grava nada", async () => {
    const antes = JSON.stringify(await prisma.cliente.findMany({ orderBy: { id: "asc" } }));
    const { json } = await juntar("a", "b");
    expect(Object.fromEntries(json.previa.movimentos.map((m: any) => [m.rotulo, m.n]))).toEqual({
      "ordens de serviço": 2, "orçamentos": 2, contratos: 1, "contas a receber": 3, "contas a pagar": 1, locais: 2, equipamentos: 3, contatos: 2, marcadores: 1,
    });
    expect(json.previa.completados.map((c: any) => c.campo)).toEqual(["cpfCnpj", "email", "celular", "endereco", "observacoes"]);
    expect(json.previa.avisos.join(" ")).toMatch(/1 acesso ao portal passa.*1 local tem o mesmo nome.*1 contato tem o mesmo nome/);
    expect(JSON.stringify(await prisma.cliente.findMany({ orderBy: { id: "asc" } }))).toBe(antes);
  });

  it("juntar: tudo passa, com valor e número iguais; nada é apagado; o outro fica inativo e vazio", async () => {
    const quantos = async () => Promise.all(["ordemServico", "orcamento", "contrato", "contaReceber", "contaPagar", "unidade", "equipamento", "contatoCliente", "contatoClienteLocal", "cliente", "fornecedor", "clienteMarcadorVinculo"].map((m) => prisma[m].count()));
    const antes = await quantos();
    expect((await juntar("a", "b", true)).json.juntado).toBe(true);
    expect(await quantos()).toEqual(antes);
    const a = await prisma.cliente.findUnique({ where: { id: "a" }, include: { unidades: { orderBy: { id: "asc" } }, contatosCliente: true, fornecedor: true, _count: { select: { ordensServico: true, contratos: true } } } });
    expect(a).toMatchObject({ ativo: true, cpfCnpj: "11222333000181", email: "rede@ficticio.test", endereco: "Rua 1", observacoes: "Ligar antes", portalAtivo: true, nome: "Rede Teste Ltda", fornecedor: { id: "fb" }, _count: { ordensServico: 2, contratos: 1 } });
    expect(a.unidades.map((u: any) => [u.nome, u.principal])).toEqual([["Matriz", true], ["Matriz (Rede Teste)", false], ["Loja 2", false]]);
    expect(a.contatosCliente.filter((c: any) => c.principal).map((c: any) => c.id)).toEqual(["ka"]);
    expect(a.contatosCliente.find((c: any) => c.id === "kb").senha).toBe("hash");
    expect(await prisma.orcamento.findUnique({ where: { id: "p1" } })).toMatchObject({ clienteId: "a", contratanteId: "a", codigo: "ORC-1" });
    expect((await prisma.contaReceber.findMany({ where: { clienteId: "a" } })).map((r: any) => Number(r.valor))).toEqual([100.55, 100.55, 100.55]);
    expect(await prisma.cliente.findUnique({ where: { id: "b" } })).toMatchObject({ ativo: false, cpfCnpj: null, portalAtivo: false, nome: "Rede Teste", endereco: "Rua 1" });
    // Só o marcador que os dois tinham continua no outro
    const { ligacoesDe } = await import("@/lib/clientes/juntar-server");
    for (const l of ligacoesDe("Cliente")) {
      const [{ n }] = await prisma.$queryRawUnsafe(`SELECT count(*)::int AS n FROM "${l.tabela}" WHERE "${l.coluna}" = 'b'`);
      expect([l.modelo, n]).toEqual([l.modelo, l.modelo === "ClienteMarcadorVinculo" ? 1 : 0]);
    }
  });

  it("o rastro nos dois históricos; o que saiu não volta à lista de repetidos; juntar de novo não faz nada de errado", async () => {
    const h = (await chamar("clientes/[id]/alteracoes", "GET", undefined, { id: "a" })).json.registros[0];
    expect(h).toMatchObject({ acao: "JUNTADO", quem: "Ana Teste" });
    expect(h.alteracoes).toContainEqual({ campo: "trazido-OrdemServico", rotulo: "Trazido: ordens de serviço", de: null, para: "2" });
    expect(h.alteracoes.some((x: any) => x.campo === "ids")).toBe(false);
    const guardado = await prisma.clienteAlteracao.findFirst({ where: { clienteId: "a", acao: "JUNTADO" } });
    expect(guardado.alteracoes.find((x: any) => x.campo === "ids").ids.OrdemServico.sort()).toEqual(["o1", "o2"]);
    expect((await chamar("clientes/[id]/alteracoes", "GET", undefined, { id: "b" })).json.registros[0]).toMatchObject({ acao: "JUNTADO_A_OUTRO", alteracoes: [{ para: "Rede Teste (11.222.333/0001-81)" }] });
    expect((await chamar("cadastros-perfis/repetidos", "GET")).json.repetidos.map((g: any) => g.cadastros.map((c: any) => c.chave))).toEqual([["f:f1", "f:f2"]]);
    const de = await juntar("a", "b");
    expect(de.json.previa.movimentos).toEqual([]);
  });

  it("a sessão do portal aberta segue o contato para o cadastro que ficou", async () => {
    const { conferirTokenPortal } = await import("@/lib/sessao-portal");
    const { impressaoDaSenha } = await import("@/lib/acesso/impressao-senha");
    expect(await conferirTokenPortal({ id: "kb", clienteId: "b", clienteNome: "Rede", fs: impressaoDaSenha("hash") } as any, false)).toMatchObject({ clienteId: "a", clienteNome: "Rede Teste" });
  });

  it("dois só de fornecedor: as contas e o documento passam, e o rastro vai nas observações", async () => {
    await prisma.contaPagar.create({ data: { id: "g2", ...base, numero: "P2", fornecedor: "Pecas Teste", fornecedorId: "f2", descricao: "Compra", valorTotal: 70, saldoRestante: 70, dataVencimento: new Date("2026-02-10") } });
    expect((await juntar("f:f1", "f:f2", true)).status).toBe(200);
    expect(await prisma.contaPagar.findUnique({ where: { id: "g2" } })).toMatchObject({ fornecedorId: "f1" });
    expect(await prisma.fornecedor.findUnique({ where: { id: "f1" } })).toMatchObject({ documento: "45997418000153", ativo: true, observacoes: expect.stringMatching(/Recebeu o cadastro Pecas Teste/) });
    expect(await prisma.fornecedor.findUnique({ where: { id: "f2" } })).toMatchObject({ documento: null, ativo: false, observacoes: expect.stringMatching(/^Juntado ao cadastro Peças Teste em \d\d\/\d\d\/\d{4} por Ana Teste\.$/) });
    expect((await chamar("cadastros-perfis/repetidos", "GET")).json.repetidos).toEqual([]);
  });

  it("cliente e um só de fornecedor: o fornecedor passa a ser o do cliente", async () => {
    await prisma.cliente.create({ data: { id: "d", ...base, nome: "Peças Teste Comércio" } });
    expect((await juntar("d", "f:f1", true)).status).toBe(200);
    expect(await prisma.fornecedor.findUnique({ where: { id: "f1" } })).toMatchObject({ clienteId: "d", ativo: true });
    expect(await prisma.cliente.findUnique({ where: { id: "d" } })).toMatchObject({ cpfCnpj: "45997418000153", tipoPessoa: "JURIDICA" });
  });

  it("os dois com fornecedor ligado: as contas a pagar vão para o fornecedor de quem fica", async () => {
    await prisma.cliente.createMany({ data: [{ id: "h1", ...base, nome: "Dois Lados" }, { id: "h2", ...base, nome: "Dois Lados" }] });
    await prisma.fornecedor.createMany({ data: [{ id: "fh1", ...base, nome: "Dois Lados", clienteId: "h1" }, { id: "fh2", ...base, nome: "Dois Lados", clienteId: "h2" }] });
    await prisma.contaPagar.create({ data: { id: "g3", ...base, numero: "P3", fornecedor: "Dois Lados", fornecedorId: "fh2", descricao: "Compra", valorTotal: 1, saldoRestante: 1, dataVencimento: new Date("2026-02-10") } });
    // Dois cliques ao mesmo tempo: uma junção só
    const r = await Promise.all([juntar("h1", "h2", true), juntar("h1", "h2", true)]);
    expect(r.map((x) => x.status)).toEqual([200, 200]);
    expect(await prisma.contaPagar.findUnique({ where: { id: "g3" } })).toMatchObject({ fornecedorId: "fh1" });
    expect(await prisma.fornecedor.findUnique({ where: { id: "fh2" } })).toMatchObject({ clienteId: "h2", ativo: false });
  });
});
