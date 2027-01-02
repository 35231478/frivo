/**
 * O equipamento de cada linha, com o Prisma e as rotas de verdade, num PostgreSQL descartável. Dados fictícios.
 *  - o SQL de produção, duas vezes, numa tabela com linha: a coluna nasce vazia e nada muda;
 *  - gravar fica só com os equipamentos da empresa e do cliente; o formulário, a cópia e a versão trazem de volta;
 *  - a OS gerada leva os equipamentos na linha e na atividade, e o histórico do equipamento mostra o serviço feito;
 *  - o equipamento excluído some da linha sem quebrar o orçamento; outra empresa não lê.
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/orcamento-equipamento-do-item-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_orc_equip_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-07-30_equipamento_do_item.sql");
const QUEM = { id: "u1", role: "ADMIN", permissoes: permissoesTotais() };
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => ({ user: { id: "u1", name: "Ana", email: "a@x.com", empresaId: "e1", role: "ADMIN", permissoes: permissoesTotais(), tecnicoId: null } })) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
vi.setConfig({ testTimeout: 60_000 });

describe.skipIf(!URL_PG)("SQL de produção: equipamento do item (PostgreSQL real)", () => {
  it("duas vezes sobre tabelas com linha: a coluna nasce com a lista vazia, uma vez só, e a linha não muda", () => {
    const esq = `${SCHEMA}_sql`, tabelas = ["orcamento_servicos", "orcamento_produtos", "os_itens_orcamento"];
    const psql = (...a: string[]) => execFileSync("psql", [URL_PG!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...a], { env: { ...process.env, PGOPTIONS: `--search_path=${esq} --client_min_messages=warning` }, encoding: "utf8" }).trim();
    execFileSync("psql", [URL_PG!, "-q", "-c", `CREATE SCHEMA ${esq};`]);
    try {
      for (const t of tabelas) psql("-c", `CREATE TABLE "${t}" ("id" TEXT PRIMARY KEY, "descricao" TEXT NOT NULL); INSERT INTO "${t}" VALUES ('l1', 'Linha');`);
      psql("-f", ARQUIVO); psql("-f", ARQUIVO);
      for (const t of tabelas) {
        expect(psql("-c", `SELECT "id" || '|' || "descricao" || '|' || "equipamento_ids"::text FROM "${t}"`)).toBe("l1|Linha|{}");
        expect(psql("-c", `SELECT count(*) FROM information_schema.columns WHERE table_schema = '${esq}' AND table_name = '${t}'`)).toBe("3");
      }
    } finally { execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${esq} CASCADE;`], { stdio: "pipe" }); }
  });
});

describe.skipIf(!URL_PG)("O equipamento de cada linha (PostgreSQL real)", () => {
  let prisma: any;
  const pedido = (metodo: string, corpo: unknown) => new NextRequest("http://localhost/api/orcamentos", { method: metodo, headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
  const corpo = (servicos: object[], produtos: object[] = [], extra: object = {}) => ({ clienteId: "cA", nome: "Manutenção", servicos, produtos, ...extra });
  const linha = (descricao: string, valorUnitario: number, equipamentoIds?: string[], extra: object = {}) => ({ descricao, quantidade: 1, valorUnitario, equipamentoIds, ...extra });
  const criar = async (c: object) => {
    const { POST } = await import("@/app/api/orcamentos/route");
    const res = await POST(pedido("POST", c)), json = await res.json();
    if (res.status !== 201) throw new Error(JSON.stringify(json));
    return json.id as string;
  };
  const ler = (id: string) => prisma.orcamento.findUnique({ where: { id }, include: { servicos: { orderBy: { ordem: "asc" }, include: { materiais: true } }, produtos: { orderBy: { ordem: "asc" } }, despesas: true } });
  const ids = (ls: any[]) => ls.map((l) => l.equipamentoIds);
  const gerarOs = async (orcamentoId: string) => {
    await prisma.orcamento.update({ where: { id: orcamentoId }, data: { status: "APROVADO" } });
    const [{ gerarOsDoOrcamento }, { prepararExecucao }] = await Promise.all([import("@/lib/orcamentos/gerar-os-server"), import("@/lib/os/abertura")]);
    const prep = await prepararExecucao("e1", { tecnicoIds: ["t1"], responsavelId: "t1" });
    if ("erro" in prep) throw new Error(prep.erro);
    const r: any = await gerarOsDoOrcamento({ empresaId: "e1", usuarioId: "u1", orcamentoId, execucao: prep.execucao });
    expect(r.tipo).toBe("criada");
    return prisma.ordemServico.findUnique({ where: { id: r.os.id }, include: { itensOrcamento: { orderBy: { ordem: "asc" } }, atividades: { include: { equipamentos: true } } } });
  };

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.createMany({ data: [{ id: "e1", nome: "Clima Fictício", cnpj: "12345678000190", email: "e1@x.com" }, { id: "e2", nome: "Outra Fictícia", cnpj: "22345678000190", email: "e2@x.com" }] });
    await prisma.usuario.create({ data: { id: "u1", empresaId: "e1", nome: "Ana", email: "a@x.com", senha: "x" } });
    await prisma.cliente.createMany({ data: [{ id: "cA", empresaId: "e1", nome: "Cliente A" }, { id: "cB", empresaId: "e1", nome: "Cliente B" }, { id: "cX", empresaId: "e2", nome: "Cliente X" }] });
    await prisma.unidade.createMany({ data: [["matriz", "e1", "cA"], ["filial", "e1", "cA"], ["sedeB", "e1", "cB"], ["sedeX", "e2", "cX"]].map(([id, empresaId, clienteId]) => ({ id, empresaId, clienteId, nome: id })) });
    const eq = (id: string, unidadeId: string, empresaId = "e1") => ({ id, empresaId, unidadeId, tipo: "AR_CONDICIONADO_SPLIT" as const, marca: "Gélida", modelo: "G1", nome: id });
    await prisma.equipamento.createMany({ data: [eq("Recepção", "matriz"), eq("Copa", "matriz"), eq("Loja", "filial"), eq("Do cliente B", "sedeB"), eq("De outra empresa", "sedeX", "e2")] });
    await prisma.tecnico.create({ data: { id: "t1", empresaId: "e1", nome: "Téo Fictício", cpf: "11122233344", telefone: "11999990000" } });
  }, 240_000);
  afterAll(async () => { await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`); await prisma?.$disconnect(); });

  it("grava só os do cliente do orçamento: o de outro cliente, o de outra empresa e o que não existe ficam de fora", async () => {
    const o = await ler(await criar(corpo([linha("Limpeza", 200, ["Recepção", "Do cliente B", "De outra empresa", "não existe", "Copa"])], [linha("Filtro", 50, ["De outra empresa"]), linha("Fita", 10)])));
    expect(ids(o.servicos)).toEqual([["Recepção", "Copa"]]);
    expect(ids(o.produtos)).toEqual([[], []]);
  });

  it("o total é o mesmo com e sem equipamento", async () => {
    const extra = { descontoServicos: 7.5, tipoDescontoServicos: "PERCENTUAL" };
    const itens = (e?: string[]) => [linha("Limpeza", 133.33, e, { quantidade: 3 }), linha("Carga", 99.99, e)];
    const [sem, com] = await Promise.all([ler(await criar(corpo(itens(), [], extra))), ler(await criar(corpo(itens(["Recepção"]), [], extra)))]);
    for (const c of ["totalGeral", "desconto", "valorIss", "totalServicos", "totalProdutos"]) expect(Number(com[c])).toBe(Number(sem[c]));
  });

  it("o formulário e a cópia trazem de volta; editar uma linha não perde; a edição completa grava a troca e o histórico diz qual", async () => {
    const id = await criar(corpo([linha("Limpeza", 200, ["Recepção", "Copa"])], [linha("Filtro", 50, ["Copa"])]));
    const [{ orcamentoParaOFormulario }, { copiaDoOrcamento }, { editarLinhaDoOrcamento }, { PUT }] = await Promise.all([
      import("@/lib/orcamentos/inicial-server"), import("@/lib/orcamentos/copia"), import("@/lib/orcamentos/editar-linha-server"), import("@/app/api/orcamentos/[id]/route")]);
    const { inicial } = (await orcamentoParaOFormulario("e1", id, { verCusto: true }))!;
    for (const o of [inicial, copiaDoOrcamento(inicial as any, { responsaveisTecnicos: [] })]) expect([ids(o.servicos), ids(o.produtos)]).toEqual([[["Recepção", "Copa"]], [["Copa"]]]);

    const antes = await ler(id);
    expect(await editarLinhaDoOrcamento("e1", id, antes.servicos[0].id, { valorUnitario: 250 }, QUEM)).toMatchObject({ ok: true });
    expect(ids((await ler(id)).servicos)).toEqual([["Recepção", "Copa"]]);

    const res = await PUT(pedido("PUT", corpo([linha("Limpeza", 250, ["Recepção"])], [linha("Filtro", 50, ["Copa"])])), { params: Promise.resolve({ id }) });
    expect(res.status).toBe(200);
    expect(ids((await ler(id)).servicos)).toEqual([["Recepção"]]);
    const evento = await prisma.orcamentoEvento.findFirst({ where: { orcamentoId: id, tipo: "CAMPOS", detalhe: { contains: "Equipamentos" } } });
    expect(evento.detalhe).toContain("Equipamentos: Limpeza\tCopa, Recepção\tRecepção");
    // Trocou de cliente: os equipamentos do anterior não ficam na linha, venha o que vier da tela
    await PUT(pedido("PUT", { ...corpo([linha("Limpeza", 250, ["Recepção", "Do cliente B"])]), clienteId: "cB" }), { params: Promise.resolve({ id }) });
    expect(ids((await ler(id)).servicos)).toEqual([["Do cliente B"]]);
  });

  it("a versão guarda, a comparação mostra a troca e o restaurar devolve", async () => {
    const id = await criar(corpo([linha("Limpeza", 200, ["Recepção"])]));
    const [{ guardarVersao, restaurarVersao }, { compararDoOrcamento }] = await Promise.all([import("@/lib/ia/orcamento/ajuste-server"), import("@/lib/orcamentos/versoes-server")]);
    await guardarVersao("e1", id, "Primeira", "u1");
    const versao = await prisma.orcamentoVersao.findFirst({ where: { orcamentoId: id } });
    await prisma.orcamentoServico.updateMany({ where: { orcamentoId: id }, data: { equipamentoIds: ["Copa"] } });
    const c = await compararDoOrcamento("e1", id, versao.id, "atual");
    expect(c.pares.map((p) => [p.situacao, p.mudou, p.de?.equipamentos, p.para?.equipamentos])).toEqual([["MUDOU", ["equipamentos"], "Recepção", "Copa"]]);
    expect(c.totalDe).toBe(c.totalPara);
    await restaurarVersao("e1", id, versao.id, QUEM);
    expect(ids((await ler(id)).servicos)).toEqual([["Recepção"]]);
  });

  it("a OS gerada leva os equipamentos na linha e na atividade, no local deles; feito, aparece no histórico de cada um", async () => {
    const id = await criar(corpo([linha("Limpeza", 200, ["Recepção", "Copa"]), linha("Visita", 80)], [linha("Filtro", 50, ["Copa"])]));
    const os = await gerarOs(id);
    expect(ids(os.itensOrcamento)).toEqual([["Recepção", "Copa"], [], ["Copa"]]);
    // O cliente tem dois locais e o orçamento não diz qual: vale o dos equipamentos
    expect(os.unidadeId).toBe("matriz");
    expect(os.atividades[0].equipamentos.map((e: any) => e.equipamentoId).sort()).toEqual(["Copa", "Recepção"]);

    const { carregarHistoricoEquipamento } = await import("@/lib/equipamento-historico");
    const doHistorico = async (empresa: string, e: string) => (await carregarHistoricoEquipamento(empresa, e)).filter((x) => x.os.id === os.id).map((x) => x.itens);
    expect(await doHistorico("e1", "Copa")).toEqual([[]]);
    await prisma.osItemOrcamento.updateMany({ where: { ordemServicoId: os.id }, data: { executado: true } });
    expect(await doHistorico("e1", "Copa")).toEqual([["Limpeza", "Filtro"]]);
    expect(await doHistorico("e1", "Recepção")).toEqual([["Limpeza"]]);
    expect(await doHistorico("e2", "Copa")).toEqual([]);
    // Fora da atividade (o escritório tirou), a OS continua no histórico pelo serviço da linha, uma vez
    await prisma.atividadeEquipamento.deleteMany({ where: { equipamentoId: "Recepção", atividade: { ordemServicoId: os.id } } });
    expect(await doHistorico("e1", "Recepção")).toEqual([["Limpeza"]]);
  });

  it("venda editada antes de a OS começar: a OS recebe o equipamento novo na linha e na atividade, e nenhum sai", async () => {
    const id = await criar(corpo([linha("Limpeza", 200, ["Recepção"])], [], { unidadeId: "matriz" }));
    const os = await gerarOs(id);
    const { PUT } = await import("@/app/api/orcamentos/[id]/route");
    const res = await PUT(pedido("PUT", corpo([linha("Limpeza", 200, ["Copa", "Loja"])], [], { unidadeId: "matriz", dataVenda: "2027-01-02" })), { params: Promise.resolve({ id }) });
    expect({ status: res.status, erro: (await res.json()).erro ?? null }).toEqual({ status: 200, erro: null });
    const depois = await prisma.ordemServico.findUnique({ where: { id: os.id }, include: { itensOrcamento: true, atividades: { include: { equipamentos: true } } } });
    expect(ids(depois.itensOrcamento)).toEqual([["Copa", "Loja"]]);
    // A Loja é de outro local: fica na linha, sem entrar na atividade da matriz
    expect(depois.atividades[0].equipamentos.map((e: any) => e.equipamentoId).sort()).toEqual(["Copa", "Recepção"]);
    expect(Number(depois.itensOrcamento[0].valorTotal)).toBe(200);
  });

  it("equipamentos em dois locais: a OS não escolhe o local sozinha", async () => {
    const os = await gerarOs(await criar(corpo([linha("Limpeza", 200, ["Recepção", "Loja"])])));
    expect(os.unidadeId).toBeNull();
    expect(os.atividades[0].equipamentos).toHaveLength(2);
  });

  it("o equipamento excluído some da linha e o orçamento antigo continua abrindo, gerando OS e salvando", async () => {
    await prisma.equipamento.create({ data: { id: "Antigo", empresaId: "e1", unidadeId: "matriz", tipo: "AR_CONDICIONADO_SPLIT", marca: "Gélida", modelo: "G0", nome: "Antigo" } });
    const id = await criar(corpo([linha("Limpeza", 200, ["Antigo", "Copa"])]));
    await prisma.equipamento.delete({ where: { id: "Antigo" } });
    const [{ nomesDosEquipamentos }, { PUT }] = await Promise.all([import("@/lib/orcamentos/equipamentos-do-item-server"), import("@/app/api/orcamentos/[id]/route")]);
    expect([...(await nomesDosEquipamentos(prisma, "e1", ["Antigo", "Copa"])).values()]).toEqual(["Copa"]);
    expect((await nomesDosEquipamentos(prisma, "e2", ["Copa"])).size).toBe(0);
    const res = await PUT(pedido("PUT", corpo([linha("Limpeza", 200, ["Antigo", "Copa"])])), { params: Promise.resolve({ id }) });
    expect(res.status).toBe(200);
    expect(ids((await ler(id)).servicos)).toEqual([["Copa"]]);
    const os = await gerarOs(id);
    expect(os.atividades[0].equipamentos.map((e: any) => e.equipamentoId)).toEqual(["Copa"]);
  });
});
