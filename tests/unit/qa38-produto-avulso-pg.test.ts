/**
 * QA-38: o produto avulso e o estoque. Rotas reais, PostgreSQL real.
 *  - na OS (gerada do orçamento ou lançado nela): entra na separação e baixa no consumo;
 *  - na venda sem OS: baixa ao faturar, e cancelar a fatura devolve;
 *  - nunca as duas: gerar a OS depois de faturar devolve a baixa da venda, e cancelar a OS volta a baixar;
 *  - produto sem controle de estoque não muda, nem a empresa sem o módulo Estoque.
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/qa38-produto-avulso-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_qa38_pg_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const psql = (arquivo: string) => execFileSync("psql", [URL_PG!, "-v", "ON_ERROR_STOP=1", "-q", "-f", path.join(RAIZ, "prisma/sql", arquivo)], {
  env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA} --client_min_messages=warning` }, stdio: "pipe",
});

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));

async function chamar(rota: string, metodo: string, params: Record<string, string> = {}, corpo?: unknown) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest("http://localhost/api/x", {
    method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo),
  });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json().catch(() => null) };
}

vi.setConfig({ testTimeout: 60_000 });

describe.skipIf(!URL_PG)("QA-38 produto avulso (PostgreSQL real)", () => {
  let prisma: any;
  let n = 0;
  const seq = () => String(++n).padStart(4, "0");
  const VALVULA = { produtoId: "pV", descricao: "Válvula de serviço", quantidade: 4, valorUnitario: 50, valorTotal: 200, ordem: 0 };
  const FITA = { produtoId: "pF", descricao: "Fita isolante", quantidade: 2, valorUnitario: 10, valorTotal: 20, ordem: 1 };

  /** Produto novo por cenário não é preciso: cada teste compara com o saldo de antes */
  const saldo = async (id = "pV") => Number((await prisma.produto.findUnique({ where: { id } })).saldo);
  /** O saldo é sempre a soma do razão */
  const razaoBate = async (id = "pV") => expect(Number((await prisma.movimentacaoEstoque.aggregate({ where: { produtoId: id }, _sum: { quantidade: true } }))._sum.quantidade ?? 0)).toBe(await saldo(id));
  const orcamento = (produtos: unknown[] = [VALVULA, FITA]) => prisma.orcamento.create({ data: {
    empresaId: "e1", codigo: `ORC-2026-${seq()}`, nome: "Venda de válvula", clienteId: "c1", criadoPorId: "uA", status: "APROVADO", tipo: "COMUM",
    totalGeral: 220, totalProdutos: 220, tokenPublico: `tok-${n}`, produtos: { create: produtos },
  } });
  const gerarOs = async (orcamentoId: string) => {
    const { gerarOsDoOrcamento } = await import("@/lib/orcamentos/gerar-os-server");
    const { prepararExecucao } = await import("@/lib/os/abertura");
    const prep: any = await prepararExecucao("e1", { titulo: "Atendimento", tecnicoIds: ["t1"] });
    const r: any = await gerarOsDoOrcamento({ empresaId: "e1", usuarioId: "uA", orcamentoId, execucao: prep.execucao });
    expect(r.tipo).toBe("criada");
    return r.os.id as string;
  };
  const faturar = (id: string, corpo: unknown = {}) => chamar("orcamentos/[id]/faturar", "POST", { id }, corpo);
  const cancelarFatura = (id: string) => chamar("medicoes/[id]/acao", "POST", { id }, { acao: "CANCELAR" });
  const materiais = (osId: string) => prisma.osMaterial.findMany({ where: { ordemServicoId: osId }, orderBy: { id: "asc" } });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=12`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    psql("2026-11-14_faturamento_travas_retencoes.sql");
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Total", cnpj: "12345678000190", email: "e@x.com" } });
    await prisma.usuario.create({ data: { id: "uA", empresaId: "e1", nome: "Ana", email: "ana@x.com", senha: "x" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Hospital", cpfCnpj: "11222333000181" } });
    await prisma.tecnico.create({ data: { id: "t1", empresaId: "e1", nome: "Rafael", cpf: "12345678909", telefone: "11999990000" } });
    await prisma.produto.createMany({ data: [
      { id: "pV", empresaId: "e1", nome: "Válvula de serviço", unidade: "un", controlaEstoque: true },
      { id: "pF", empresaId: "e1", nome: "Fita isolante", unidade: "un", controlaEstoque: false },
    ] });
    const { movimentar } = await import("@/lib/estoque/servidor");
    await movimentar({ empresaId: "e1", produtoId: "pV", operacao: "ENTRADA", valor: 100, custoUnitario: 30 });
    sessao.atual = { user: { id: "uA", name: "Ana", email: "ana@x.com", empresaId: "e1", role: "OPERADOR", permissoes: permissoesTotais(), tecnicoId: null } };
  }, 240_000);

  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  it("OS do orçamento: só o produto com estoque entra na separação, e o consumo baixa", async () => {
    const antes = await saldo();
    const osId = await gerarOs((await orcamento()).id);
    const ms = await materiais(osId);
    expect(ms.map((m: any) => [m.produtoId, Number(m.quantidade), m.comportamento, Number(m.custoUnit)])).toEqual([["pV", 4, "VENDA_A_PARTE", 30]]);
    const sep = await chamar("ordens/[id]/separacao", "GET", { id: osId });
    expect(sep.json.materiais).toHaveLength(1);
    expect(sep.json.produtosFora).toEqual([]);
    expect(await saldo()).toBe(antes);

    expect((await chamar("ordens/[id]/separacao", "POST", { id: osId }, { materiais: [{ id: ms[0].id, quantidade: 4 }] })).status).toBe(200);
    expect(await saldo()).toBe(antes - 4);
    expect((await chamar("ordens/[id]/consumo", "POST", { id: osId }, { materiais: [{ id: ms[0].id, quantidade: 3 }] })).status).toBe(200);
    expect(await saldo()).toBe(antes - 4);
    expect((await chamar("ordens/[id]/devolucao", "POST", { id: osId }, { materiais: [ms[0].id] })).status).toBe(200);
    expect(await saldo()).toBe(antes - 3);
    await razaoBate();
    // O valor da OS não muda por causa do material
    const itens = await prisma.osItemOrcamento.findMany({ where: { ordemServicoId: osId } });
    expect(itens.reduce((s: number, i: any) => s + Number(i.valorTotal), 0)).toBe(220);
  });

  it("produto lançado na OS: o material acompanha a quantidade; separado, trava; excluir leva o material junto", async () => {
    const os = await prisma.ordemServico.create({ data: { empresaId: "e1", numero: `OS-${seq()}`, clienteId: "c1", responsavelId: "uA", criadoPorId: "uA", status: "ABERTA", descricao: "Troca" } });
    const r = await chamar("ordens/[id]/orcamento", "POST", { id: os.id }, { tipo: "PRODUTO", produtoId: "pV", descricao: "Válvula", quantidade: 2, valorUnitario: 50 });
    expect(r.status).toBe(201);
    const p = { id: os.id, itemId: r.json.id };
    expect((await chamar("ordens/[id]/orcamento/[itemId]", "PATCH", p, { quantidade: 5 })).status).toBe(200);
    let [m] = await materiais(os.id);
    expect(Number(m.quantidade)).toBe(5);
    await chamar("ordens/[id]/separacao", "POST", { id: os.id }, { materiais: [{ id: m.id, quantidade: 5 }] });
    expect((await chamar("ordens/[id]/orcamento/[itemId]", "PATCH", p, { quantidade: 6 })).status).toBe(400);
    expect((await chamar("ordens/[id]/orcamento/[itemId]", "PATCH", p, { descricao: "Válvula 1/4" })).status).toBe(200);
    expect((await chamar("ordens/[id]/orcamento/[itemId]", "DELETE", p)).status).toBe(400);
    await chamar("ordens/[id]/separacao", "POST", { id: os.id }, { materiais: [{ id: m.id, quantidade: 0 }] });
    expect((await chamar("ordens/[id]/orcamento/[itemId]", "PUT", p, { quantidade: 3 })).status).toBe(200);
    [m] = await materiais(os.id);
    expect(Number(m.quantidade)).toBe(3);
    expect((await chamar("ordens/[id]/orcamento/[itemId]", "DELETE", p)).status).toBe(200);
    expect(await materiais(os.id)).toEqual([]);
    await razaoBate();
  });

  it("venda sem OS: baixa ao faturar, uma vez só, e cancelar devolve", async () => {
    const antes = await saldo();
    const o = await orcamento();
    const f = await faturar(o.id);
    expect(f.status).toBe(201);
    expect(await saldo()).toBe(antes - 4);
    expect((await faturar(o.id)).json.jaExistia).toBe(true);
    expect(await saldo()).toBe(antes - 4);
    expect(await prisma.movimentacaoEstoque.count({ where: { produtoId: "pF" } })).toBe(0);
    const { extratoProduto } = await import("@/lib/estoque/servidor");
    const venda = await extratoProduto("e1", "pV", { origem: "VENDA" });
    expect(venda!.movimentacoes[0]).toMatchObject({ origem: "VENDA", tipo: "SAIDA", quantidade: -4, usuario: "Ana" });
    expect((await extratoProduto("e1", "pV", { origem: "OS" }))!.movimentacoes.some((m) => m.origem === "VENDA")).toBe(false);
    expect((await cancelarFatura(f.json.id)).status).toBe(200);
    expect(await saldo()).toBe(antes);
    // Faturar de novo volta a baixar
    expect((await faturar(o.id)).status).toBe(201);
    expect(await saldo()).toBe(antes - 4);
    await razaoBate();
  });

  it("faturada em partes: o produto sai inteiro na primeira e só volta quando todas são canceladas", async () => {
    const antes = await saldo();
    const o = await orcamento();
    const a = await faturar(o.id, { parcial: { percentual: 40 } });
    expect(await saldo()).toBe(antes - 4);
    const b = await faturar(o.id);
    expect(await saldo()).toBe(antes - 4);
    await cancelarFatura(a.json.id);
    expect(await saldo()).toBe(antes - 4);
    await cancelarFatura(b.json.id);
    expect(await saldo()).toBe(antes);
    await razaoBate();
  });

  it("com OS: faturar não baixa; gerar a OS depois devolve a baixa da venda; cancelar a OS volta a baixar", async () => {
    const antes = await saldo();
    const comOs = await orcamento();
    await gerarOs(comOs.id);
    expect((await faturar(comOs.id)).status).toBe(201);
    expect(await saldo()).toBe(antes);

    const o = await orcamento();
    await faturar(o.id);
    expect(await saldo()).toBe(antes - 4);
    const osId = await gerarOs(o.id);
    expect(await saldo()).toBe(antes);
    const { acertarVendaDaOs } = await import("@/lib/estoque/venda-server");
    const mudar = (status: string) => prisma.$transaction(async (tx: any) => { await tx.ordemServico.update({ where: { id: osId }, data: { status } }); await acertarVendaDaOs(tx, { empresaId: "e1", usuarioId: "uA" }, osId); });
    await mudar("CANCELADA");
    expect(await saldo()).toBe(antes - 4);
    await mudar("ABERTA");
    expect(await saldo()).toBe(antes);
    await razaoBate();
  });

  it("fatura avulsa com produto: rascunho não baixa, aprovada baixa, cancelada devolve", async () => {
    const antes = await saldo();
    const r = await chamar("medicoes", "POST", {}, { clienteId: "c1", tipo: "ADICIONAL", itens: [{ tipo: "PRODUTO", produtoId: "pV", descricao: "Válvula", quantidade: 6, valorUnitario: 50 }] });
    expect(r.status).toBe(201);
    expect(await saldo()).toBe(antes);
    const { aprovarMedicao, marcarEnviada } = await import("@/lib/faturamento/aprovar-medicao-server");
    await marcarEnviada(r.json.id);
    expect(await saldo()).toBe(antes);
    const [x, y] = await Promise.all([aprovarMedicao(r.json.id), aprovarMedicao(r.json.id)]);
    expect([x, y].filter(Boolean)).toHaveLength(1);
    expect(await saldo()).toBe(antes - 6);
    expect((await cancelarFatura(r.json.id)).status).toBe(200);
    expect(await saldo()).toBe(antes);
    await razaoBate();
  });

  it("vários cliques em Faturar ao mesmo tempo baixam uma vez", async () => {
    const antes = await saldo();
    const o = await orcamento();
    const rs = await Promise.all([1, 2, 3, 4].map(() => faturar(o.id)));
    expect(rs.filter((r) => r.status === 201)).toHaveLength(1);
    expect(await saldo()).toBe(antes - 4);
    await razaoBate();
  });

  it("sem o módulo Estoque, nada nasce e nada baixa", async () => {
    const { esquecerModulos } = await import("@/lib/modulos/servidor");
    await prisma.empresaModulo.create({ data: { empresaId: "e1", modulo: "estoque", ativo: false } });
    esquecerModulos();
    try {
      const antes = await saldo();
      const o = await orcamento();
      expect((await faturar(o.id)).status).toBe(201);
      expect(await materiais(await gerarOs(o.id))).toEqual([]);
      expect(await saldo()).toBe(antes);
    } finally {
      await prisma.empresaModulo.deleteMany({}); esquecerModulos();
    }
  });

  it("OS de antes, sem material e sem SQL nenhum: a tela lista o produto fora, alterar o item o põe na separação, e o saldo não muda", async () => {
    const os = await prisma.ordemServico.create({ data: {
      empresaId: "e1", numero: `OS-${seq()}`, clienteId: "c1", responsavelId: "uA", criadoPorId: "uA", status: "ABERTA", descricao: "Antiga",
      itensOrcamento: { create: [{ tipo: "PRODUTO", ...VALVULA }, { tipo: "PRODUTO", ...FITA }] },
    }, include: { itensOrcamento: true } });
    const antes = await saldo();
    const sep = await chamar("ordens/[id]/separacao", "GET", { id: os.id });
    expect([sep.status, sep.json.materiais.length, sep.json.produtosFora.length]).toEqual([200, 0, 1]);
    const item = os.itensOrcamento.find((i: any) => i.produtoId === "pV");
    expect((await chamar("ordens/[id]/orcamento/[itemId]", "PATCH", { id: os.id, itemId: item.id }, { quantidade: 5 })).status).toBe(200);
    expect((await materiais(os.id)).map((m: any) => [m.produtoId, Number(m.quantidade)])).toEqual([["pV", 5]]);
    expect((await chamar("ordens/[id]/separacao", "GET", { id: os.id })).json.produtosFora).toEqual([]);
    expect(await saldo()).toBe(antes);
    await razaoBate();
  });
});
