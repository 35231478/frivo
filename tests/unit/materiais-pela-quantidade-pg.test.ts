/**
 * MATERIAIS × QUANTIDADE DO SERVIÇO: quem vende 5 m usa 5 m. Rotas reais, Prisma real, PostgreSQL real. A conta à mão, com
 * o serviço "Metro adicional" (95,50 o metro), que usa em cada metro: 1 m de tubo (venda 20,00, custo 12,00), 0,2 un de fita
 * (custo 10,00) e 0,5 un de presilha, peça à parte de 8,00 (custo 4,00):
 *  - 5 m: tubo 5, fita 1, presilha 2,5; serviço 477,50 + presilha 20,00; custo 60 + 10 + 10 = 80,00;
 *  - previsto do app antes de lançar, reserva, baixa e compra sugerida pelas mesmas quantidades;
 *  - a quantidade ajustada à mão fica; o avulso não multiplica; o que já estava gravado não muda.
 *   PG_TESTE_URL="postgresql://postgres@localhost:5432/postgres" npx vitest run tests/unit/materiais-pela-quantidade-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { bancoDeTeste, chamarRota, logarComo } from "../util/modulos-pg";

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (o) => ({ ...(await o<typeof import("next/server")>()), after: () => {} }));
vi.setConfig({ testTimeout: 90_000 });

describe.skipIf(!process.env.PG_TESTE_URL)("Materiais pela quantidade do serviço (PostgreSQL real)", () => {
  const banco = bancoDeTeste("materiais_quantidade");
  let prisma: any;
  let seq = 0;
  const novaOs = () => prisma.ordemServico.create({ data: { empresaId: "e1", numero: `T-${++seq}`, clienteId: "c1", criadoPorId: "uAdmin", status: "ABERTA", origem: "MANUAL", descricao: "OS" } });
  const catalogo = async (os: string, servicoId: string) => (await chamarRota("ordens/[id]/orcamento/catalogo", "GET", undefined, { id: os }, `?servicoId=${servicoId}`)).json;
  const lancar = (os: string, quantidade: number, materiais: unknown[], extra: Record<string, unknown> = {}) =>
    chamarRota("ordens/[id]/orcamento", "POST", { tipo: "SERVICO", servicoId: "sMetro", descricao: "Metro adicional", quantidade, valorUnitario: 95.5, materiais, ...extra }, { id: os });
  const usar = (os: string, itemId: string, corpo: unknown) => chamarRota("ordens/[id]/orcamento/[itemId]", "PATCH", corpo, { id: os, itemId });
  const daOs = async (os: string) => (await prisma.osMaterial.findMany({ where: { ordemServicoId: os }, orderBy: [{ osItemId: "asc" }, { ordem: "asc" }] })).map((m: any) => [m.produtoId, Number(m.quantidade), Number(m.quantidadePadrao)]);
  const valores = async (os: string) => (await prisma.osItemOrcamento.findMany({ where: { ordemServicoId: os }, orderBy: { ordem: "asc" } })).map((i: any) => [i.tipo, Number(i.quantidade), Number(i.valorTotal)]);
  const doOrcamento = async (id: string) => (await prisma.orcamentoMaterial.findMany({ where: { orcamentoId: id }, orderBy: { ordem: "asc" } })).map((m: any) => [m.produtoId, Number(m.quantidade), Number(m.quantidadePadrao)]);
  const saldo = async (id: string) => Number((await prisma.produto.findUnique({ where: { id } })).saldo);

  beforeAll(async () => {
    prisma = await banco.subir();
    logarComo(sessao, { empresaId: "e1" });
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Fictícia", cnpj: "04252011000110", email: "e@clima.ficticio" } });
    await prisma.configuracao.create({ data: { empresaId: "e1" } });
    await prisma.usuario.create({ data: { id: "uAdmin", empresaId: "e1", nome: "Admin", email: "uAdmin@ficticio.test", senha: "x", role: "ADMIN" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Cliente fictício", cpfCnpj: "11222333000181" } });
    await prisma.tecnico.create({ data: { id: "t1", empresaId: "e1", nome: "Rita (fictícia)", cpf: "1", telefone: "62900000000" } });
    await prisma.unidade.create({ data: { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Matriz" } });
    const { movimentar } = await import("@/lib/estoque/servidor");
    for (const [id, nome, unidade, uso, venda, custo] of [["tubo", "Tubo", "m", "MATERIAL", 20, 12], ["fita", "Fita", "un", "MATERIAL", 15, 10], ["presilha", "Presilha", "un", "PECA", 8, 4]] as const) {
      await prisma.produto.create({ data: { id, empresaId: "e1", nome, unidade, uso, valorPadrao: venda } });
      await movimentar({ empresaId: "e1", produtoId: id, operacao: "ENTRADA", valor: 100, custoUnitario: custo, usuarioId: "uAdmin" } as any);
    }
    await prisma.servico.create({ data: { id: "sMetro", empresaId: "e1", codigo: "MET", nome: "Metro adicional", valorPadrao: 95.5, materiais: { create: [{ produtoId: "tubo", quantidade: 1, ordem: 0 }, { produtoId: "fita", quantidade: 0.2, ordem: 1 }, { produtoId: "presilha", quantidade: 0.5, ordem: 2 }] } } });
    const kit = await prisma.kitMaterial.create({ data: { empresaId: "e1", nome: "Linha", comprimentoPadrao: 3, valorMetroAdicional: 150, itens: { create: [{ produtoId: "tubo", quantidade: 1, escalaComprimento: true, ordem: 0 }, { produtoId: "fita", quantidade: 1, ordem: 1 }] } } });
    await prisma.servico.create({ data: { id: "sInst", empresaId: "e1", codigo: "INST", nome: "Instalação", valorPadrao: 800, materiais: { create: [{ kitId: kit.id, quantidade: 1, ordem: 0 }] } } });
  }, 180_000);
  afterAll(async () => { await banco.descer(); });

  it("5 m na OS: material, reserva, baixa e custo de 5 m", async () => {
    const os = await novaOs();
    const r = await lancar(os.id, 5, (await catalogo(os.id, "sMetro")).materiais);
    expect(r.status, JSON.stringify(r.json)).toBe(201);
    expect(await daOs(os.id)).toEqual([["tubo", 5, 5], ["fita", 1, 1], ["presilha", 2.5, 2.5]]);
    expect(await valores(os.id)).toEqual([["SERVICO", 5, 477.5], ["PRODUTO", 2.5, 20]]);
    const ms = await prisma.osMaterial.findMany({ where: { ordemServicoId: os.id }, orderBy: { ordem: "asc" } });
    const corpo = { materiais: ms.map((m: any) => ({ id: m.id, quantidade: Number(m.quantidade) })) };
    expect((await chamarRota("ordens/[id]/separacao", "POST", corpo, { id: os.id })).status).toBe(200);
    expect([await saldo("tubo"), await saldo("fita"), await saldo("presilha")]).toEqual([95, 99, 97.5]);
    // Já separado: a quantidade não muda sem desfazer a separação
    expect((await usar(os.id, r.json.id, { quantidade: 8 })).status).toBe(400);
    expect((await chamarRota("ordens/[id]/consumo", "POST", corpo, { id: os.id })).status).toBe(200);
    expect([await saldo("tubo"), await saldo("fita"), await saldo("presilha")]).toEqual([95, 99, 97.5]);
    const saidas = await prisma.movimentacaoEstoque.findMany({ where: { refId: os.id, tipo: "SAIDA" } });
    expect(saidas.reduce((s: number, m: any) => s + Math.abs(Number(m.quantidade)) * Number(m.custoUnitario ?? { tubo: 12, fita: 10, presilha: 4 }[m.produtoId as string]), 0)).toBe(80);
  });

  it("o previsto do app, na linha sem material lançado, também é o de 5 m", async () => {
    const os = await novaOs();
    await prisma.osItemOrcamento.create({ data: { ordemServicoId: os.id, tipo: "SERVICO", servicoId: "sMetro", descricao: "Metro adicional", quantidade: 5, valorUnitario: 95.5, valorTotal: 477.5 } });
    const { materiaisPorOs } = await import("@/lib/tecnico/o-que-levar-server");
    expect((await materiaisPorOs("e1", [os.id])).get(os.id)!.map((m) => [m.produtoId, m.quantidade])).toEqual([["fita", 1], ["presilha", 2.5], ["tubo", 5]]);
    // Ao concluir: 5 m também com um equipamento na OS; com dez atendidos, uma unidade em cada um, como antes
    const { previstoDaOs } = await import("@/lib/execucao/material-padrao");
    const previsto = async () => { const p = await previstoDaOs("e1", os.id); return [p.regras.map((x) => x.quantidade), p.semEquipamento.map((x) => x.quantidade)]; };
    expect(await previsto()).toEqual([[1, 0.2, 0.5], [5, 1, 2.5]]);
    await prisma.equipamento.createMany({ data: Array.from({ length: 10 }, (_, i) => ({ id: `eq${i}`, empresaId: "e1", unidadeId: "un1", tipo: "AR_CONDICIONADO_SPLIT" as const, marca: "Fictícia", modelo: "X" })) });
    const a = await prisma.atividadeOs.create({ data: { empresaId: "e1", ordemServicoId: os.id, titulo: "Visita", status: "AGENDADA", dataAgendada: new Date() } });
    await prisma.atividadeEquipamento.create({ data: { atividadeId: a.id, equipamentoId: "eq0" } });
    expect((await previsto())[0]).toEqual([5, 1, 2.5]);
    await prisma.atividadeEquipamento.createMany({ data: Array.from({ length: 9 }, (_, i) => ({ atividadeId: a.id, equipamentoId: `eq${i + 1}` })) });
    expect((await previsto())[0]).toEqual([1, 0.2, 0.5]);
  });

  it("a quantidade ajustada à mão fica; o avulso não multiplica; mudar a quantidade do serviço leva o resto junto", async () => {
    const os = await novaOs();
    const [tubo, fita, presilha] = (await catalogo(os.id, "sMetro")).materiais;
    const avulso = { produtoId: "fita", descricao: "Fita extra", unidade: "un", comportamento: "INCLUSO_NO_SERVICO", quantidade: 1, quantidadePadrao: 0, valorVendaUnit: 15, custoUnit: null, origem: "AVULSO" };
    // Tubo conferido em 7 m; fita marcada como não usada; presilha no padrão
    const r = await lancar(os.id, 5, [{ ...tubo, quantidade: 7, quantidadePadrao: 5 }, { ...fita, quantidade: 0, quantidadePadrao: 1 }, presilha, avulso]);
    expect(r.status, JSON.stringify(r.json)).toBe(201);
    expect(await daOs(os.id)).toEqual([["tubo", 7, 5], ["fita", 0, 1], ["presilha", 2.5, 2.5], ["fita", 1, 0]]);
    // 477,50 + 2 m × 20,00 − 1 × 15,00 + avulso 15,00 = 517,50
    expect(await valores(os.id)).toEqual([["SERVICO", 5, 517.5], ["PRODUTO", 2.5, 20]]);
    const e = await usar(os.id, r.json.id, { quantidade: 6 });
    expect(e.status, JSON.stringify(e.json)).toBe(200);
    expect(e.json.pecas.map((p: any) => [Number(p.quantidade), Number(p.valorTotal)])).toEqual([[3, 24]]);
    expect(await daOs(os.id)).toEqual([["tubo", 7, 6], ["fita", 0, 1.2], ["presilha", 3, 3], ["fita", 1, 0]]);
    // 573,00 + 1 × 20,00 − 1,2 × 15,00 + 15,00 = 590,00
    expect(await valores(os.id)).toEqual([["SERVICO", 6, 590], ["PRODUTO", 3, 24]]);
  });

  it("orçamento: compra sugerida, edição da linha e OS gerada pelas quantidades vendidas", async () => {
    await prisma.produto.update({ where: { id: "tubo" }, data: { saldo: 2 } });
    const { materiais } = (await chamarRota("orcamentos/materiais-padrao", "GET", undefined, {}, "?servicoId=sMetro&clienteId=c1")).json;
    const o = await chamarRota("orcamentos", "POST", { clienteId: "c1", servicos: [{ catalogoId: "sMetro", descricao: "Metro adicional", quantidade: 5, valorUnitario: 95.5, materiais }], produtos: [] });
    expect(o.status, JSON.stringify(o.json)).toBe(201);
    const id = o.json.id;
    const total = async () => Number((await prisma.orcamento.findUnique({ where: { id } })).totalGeral);
    expect(await doOrcamento(id)).toEqual([["tubo", 5, 5], ["fita", 1, 1], ["presilha", 2.5, 2.5]]);
    expect(await total()).toBe(497.5);
    const linha = await prisma.orcamentoServico.findFirst({ where: { orcamentoId: id } });
    const e = await chamarRota("orcamentos/[id]/linhas/[linhaId]", "PATCH", { quantidade: 6 }, { id, linhaId: linha.id });
    expect(e.status, JSON.stringify(e.json)).toBe(200);
    expect(await doOrcamento(id)).toEqual([["tubo", 6, 6], ["fita", 1.2, 1.2], ["presilha", 3, 3]]);
    expect((await prisma.orcamentoProduto.findMany({ where: { orcamentoId: id } })).map((p: any) => [Number(p.quantidade), Number(p.valorTotal)])).toEqual([[3, 24]]);
    expect(await total()).toBe(597); // 573,00 + 24,00
    await prisma.orcamento.update({ where: { id }, data: { status: "APROVADO" } });
    const falta = (await chamarRota("orcamentos/[id]/compra-faltantes", "GET", undefined, { id })).json;
    expect(falta.faltantes.map((f: any) => [f.produtoId, f.necessario, f.falta])).toEqual([["tubo", 6, 4]]);
    const g = await chamarRota("orcamentos/[id]/gerar-os", "POST", { execucao: { tecnicoIds: ["t1"], responsavelId: "t1" } }, { id });
    expect(g.status, JSON.stringify(g.json)).toBeLessThan(300);
    const os = await prisma.ordemServico.findFirst({ where: { orcamentoOrigemId: id } });
    expect(await daOs(os.id)).toEqual([["tubo", 6, 6], ["fita", 1.2, 1.2], ["presilha", 3, 3]]);
    // A OS leva também o de uma unidade, para acompanhar a quantidade se a linha mudar lá
    expect((await prisma.osMaterial.findMany({ where: { ordemServicoId: os.id }, orderBy: { ordem: "asc" } })).map((m: any) => Number(m.quantidadePorUnidade))).toEqual([1, 0.2, 0.5]);
  });

  it("serviço importado da biblioteca de climatização: a linha adicional por metro leva o material de cada metro", async () => {
    const { importarDaBiblioteca } = await import("@/lib/climatizacao/importar-server");
    const { SERVICOS } = await import("@/lib/climatizacao/biblioteca");
    const porMetro = SERVICOS.find((s) => s.id.startsWith("linha-adicional-"))!;
    await importarDaBiblioteca({ empresaId: "e1", usuarioId: "uAdmin" }, { servicos: [porMetro.id], produtos: [] });
    const servico = await prisma.servico.findFirst({ where: { empresaId: "e1", nome: porMetro.nome }, include: { materiais: { orderBy: { ordem: "asc" } } } });
    expect([servico.unidade, servico.materiais.length]).toEqual(["m", porMetro.materiais.length]);
    const { materiais } = (await chamarRota("orcamentos/materiais-padrao", "GET", undefined, {}, `?servicoId=${servico.id}&clienteId=c1`)).json;
    const o = await chamarRota("orcamentos", "POST", { clienteId: "c1", servicos: [{ catalogoId: servico.id, descricao: servico.nome, quantidade: 5, valorUnitario: 60, materiais }], produtos: [] });
    expect(o.status, JSON.stringify(o.json)).toBe(201);
    expect(await doOrcamento(o.json.id)).toEqual(servico.materiais.map((m: any) => [m.produtoId, Number(m.quantidade) * 5, Number(m.quantidade) * 5]));
  });

  it("kit com metros: 2 instalações de 5 m usam 10 m; editar a descrição da linha não perde os metros a mais", async () => {
    const d = (await chamarRota("orcamentos/materiais-padrao", "GET", undefined, {}, "?servicoId=sInst&clienteId=c1")).json;
    const o = await chamarRota("orcamentos", "POST", { clienteId: "c1", servicos: [{ catalogoId: "sInst", descricao: "Instalação", quantidade: 2, valorUnitario: 800, metrosLinha: 5, ...d.metros, materiais: d.materiais }], produtos: [] });
    expect(o.status, JSON.stringify(o.json)).toBe(201);
    expect(await doOrcamento(o.json.id)).toEqual([["tubo", 10, 10], ["fita", 2, 2]]);
    const linha = await prisma.orcamentoServico.findFirst({ where: { orcamentoId: o.json.id } });
    expect(Number(linha.valorTotal)).toBe(1900); // 1.600,00 + 2 m a mais × 150,00: o preço do metro a mais segue por linha
    expect((await chamarRota("orcamentos/[id]/linhas/[linhaId]", "PATCH", { descricao: "Instalação split" }, { id: o.json.id, linhaId: linha.id })).status).toBe(200);
    expect(Number((await prisma.orcamentoServico.findUnique({ where: { id: linha.id } })).valorTotal)).toBe(1900);
  });

  it("o que já estava gravado não muda, nem ao editar a quantidade da linha", async () => {
    const antigos = (await catalogo((await novaOs()).id, "sMetro")).materiais.map(({ quantidadePorUnidade: _q, ...m }: any) => m);
    const os = await novaOs();
    const r = await lancar(os.id, 5, antigos);
    expect(await daOs(os.id)).toEqual([["tubo", 1, 1], ["fita", 0.2, 0.2], ["presilha", 0.5, 0.5]]);
    expect((await usar(os.id, r.json.id, { quantidade: 6 })).status).toBe(200);
    expect(await daOs(os.id)).toEqual([["tubo", 1, 1], ["fita", 0.2, 0.2], ["presilha", 0.5, 0.5]]);
    const o = await chamarRota("orcamentos", "POST", { clienteId: "c1", servicos: [{ catalogoId: "sMetro", descricao: "Metro adicional", quantidade: 5, valorUnitario: 95.5, materiais: antigos }], produtos: [] });
    await prisma.orcamento.update({ where: { id: o.json.id }, data: { status: "APROVADO" } });
    expect((await chamarRota("orcamentos/[id]/gerar-os", "POST", { execucao: { tecnicoIds: ["t1"], responsavelId: "t1" } }, { id: o.json.id })).status).toBeLessThan(300);
    const gerada = await prisma.ordemServico.findFirst({ where: { orcamentoOrigemId: o.json.id } });
    expect(await daOs(gerada.id)).toEqual([["tubo", 1, 1], ["fita", 0.2, 0.2], ["presilha", 0.5, 0.5]]);
  });

  it("o SQL de produção cria as duas colunas como o Prisma espera, vazias, e pode rodar de novo", async () => {
    const { execFileSync } = await import("node:child_process");
    const psql = (...a: string[]) => execFileSync("psql", [process.env.PG_TESTE_URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...a], { env: { ...process.env, PGOPTIONS: `--search_path=${banco.schema} --client_min_messages=warning` }, encoding: "utf8" }).trim();
    const colunas = () => psql("-c", `SELECT table_name, data_type, numeric_precision, numeric_scale, is_nullable FROM information_schema.columns WHERE table_schema = '${banco.schema}' AND column_name = 'quantidade_por_unidade' ORDER BY 1`);
    const esperado = colunas();
    psql("-c", `ALTER TABLE "orcamento_materiais" DROP COLUMN "quantidade_por_unidade"; ALTER TABLE "os_materiais" DROP COLUMN "quantidade_por_unidade";`);
    for (let i = 0; i < 2; i++) psql("-f", "prisma/sql/2027-07-25_material_por_unidade.sql");
    expect(colunas()).toBe(esperado);
    expect(esperado.split("\n")).toHaveLength(2);
    expect(psql("-c", `SELECT count("quantidade_por_unidade") FROM "os_materiais"`)).toBe("0");
  });
});
