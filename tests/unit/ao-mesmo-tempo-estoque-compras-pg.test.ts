/**
 * Ao mesmo tempo, Estoque e Compras (PostgreSQL real e rotas reais): 2, 5 e 20 pedidos
 * juntos. O resultado é um só; quem chega depois recebe a frase, nunca erro interno.
 *   PG_TESTE_URL="postgresql://postgres@localhost:5432/postgres" npx vitest run tests/unit/ao-mesmo-tempo-estoque-compras-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { permissoesTotais } from "@/lib/permissoes";
import { chamar, juntos, JUNTOS, prepararBanco, soUmValeu, type Resposta } from "./helpers/ao-mesmo-tempo";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_amt_estoque_compras_${process.pid}`;
vi.setConfig({ testTimeout: 90_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));

describe.skipIf(!URL_PG)("Ao mesmo tempo: estoque e compras (PostgreSQL real)", () => {
  let prisma: any;
  let n = 0;
  const produto = async (saldo = 100) => prisma.produto.create({ data: { empresaId: "e1", nome: `Filtro ${++n}`, unidade: "un", controlaEstoque: true, saldo } });
  const saldo = async (id: string) => Number((await prisma.produto.findUnique({ where: { id } })).saldo);
  const semErroInterno = (rs: Resposta[]) => expect(rs.filter((r) => r.status >= 500).map((r) => r.json), "nenhum erro interno").toEqual([]);
  const visita = async () => {
    const os = await prisma.ordemServico.create({ data: { empresaId: "e1", numero: `OS-T-${++n}`, clienteId: "c1", criadoPorId: "u1", descricao: "Ar pingando" } });
    const at = await prisma.atividadeOs.create({ data: { empresaId: "e1", ordemServicoId: os.id, titulo: "Visita", tecnicoId: "t1", dataAgendada: new Date(), status: "EM_ANDAMENTO", iniciadaEm: new Date(Date.now() - 3_600_000) } });
    return { os, at };
  };
  const material = async (produtoId: string) => {
    const { os, at } = await visita();
    const item = await prisma.osItemOrcamento.create({ data: { ordemServicoId: os.id, descricao: "Troca", quantidade: 1, valorUnitario: 100, valorTotal: 100 } });
    const m = await prisma.osMaterial.create({ data: { ordemServicoId: os.id, osItemId: item.id, produtoId, descricao: "Filtro", comportamento: "INCLUSO_NO_SERVICO", quantidade: 4, valorVendaUnit: 20 } });
    return { os, at, m };
  };
  const como = (quem: "u1" | "uT") => {
    sessao.atual = { user: { id: quem, name: quem === "u1" ? "Ana Souza" : "João Lima", email: `${quem}@x.com`, empresaId: "e1", role: "ADMIN", permissoes: permissoesTotais(), tecnicoId: quem === "uT" ? "t1" : null } };
  };

  beforeAll(async () => {
    prisma = await prepararBanco(URL_PG!, SCHEMA);
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Total", cnpj: "12345678000190", email: "e@x.com" } });
    await prisma.configuracao.create({ data: { empresaId: "e1", controlarEstoqueVeiculo: true, comissaoQuando: "APROVACAO" } });
    await prisma.usuario.createMany({ data: [
      { id: "u1", empresaId: "e1", nome: "Ana Souza", email: "u1@x.com", senha: "x", role: "ADMIN" },
      { id: "uT", empresaId: "e1", nome: "João Lima", email: "uT@x.com", senha: "x", role: "TECNICO" },
    ] });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Mercado", cpfCnpj: "11222333000181" } });
    await prisma.tecnico.create({ data: { id: "t1", empresaId: "e1", nome: "João Lima", cpf: "1", telefone: "1", email: "uT@x.com", salario: 3000 } });
    await prisma.unidade.create({ data: { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Sede" } });
    await prisma.equipamento.create({ data: { id: "eq1", empresaId: "e1", unidadeId: "un1", tipo: "AR_CONDICIONADO_SPLIT", marca: "LG", modelo: "S4" } });
    await prisma.tipoOs.create({ data: { id: "to1", empresaId: "e1", nome: "Manutenção Preventiva" } });
    await prisma.comissaoRegra.create({ data: { empresaId: "e1", quemTipo: "PESSOA", usuarioId: "u1", sobreTipo: "TODOS_SERVICOS", base: "PERC_VENDA", valor: 5 } });
    await prisma.fornecedor.create({ data: { id: "f1", empresaId: "e1", nome: "Peças Sul" } });
    await prisma.veiculo.create({ data: { id: "v1", empresaId: "e1", placa: "ABC1D23", modelo: "Fiorino" } });
    await prisma.contaBancaria.create({ data: { id: "cb1", empresaId: "e1", nome: "Banco", tipo: "CORRENTE", padrao: true } });
  }, 180_000);
  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  describe.each(JUNTOS)("%i pedidos juntos", (N) => {
    it("entrada manual: uma entrada", async () => {
      como("u1"); const p = await produto();
      soUmValeu(await juntos(N, () => chamar("estoque/[produtoId]/movimentacoes", "POST", { produtoId: p.id }, { operacao: "ENTRADA", quantidade: 5 })));
      expect(await saldo(p.id)).toBe(105);
    });
    it("saída manual: uma saída", async () => {
      como("u1"); const p = await produto();
      soUmValeu(await juntos(N, () => chamar("estoque/[produtoId]/movimentacoes", "POST", { produtoId: p.id }, { operacao: "SAIDA", quantidade: 5, observacao: "Perda" })));
      expect(await saldo(p.id)).toBe(95);
    });
    it("Nova movimentação: entrada, saída e transferência iguais gravam uma vez; confirmada, grava outra", async () => {
      como("u1"); const p = await produto();
      const deposito = await prisma.localEstoque.upsert({ where: { id: "dep" }, update: {}, create: { id: "dep", empresaId: "e1", nome: "Depósito" } });
      const principal = (await prisma.localEstoque.findFirst({ where: { empresaId: "e1", principal: true } }))?.id ?? (await prisma.localEstoque.create({ data: { empresaId: "e1", nome: "Almoxarifado", principal: true, padrao: true } })).id;
      const mover = (corpo: Record<string, unknown>) => chamar("estoque/movimentacoes", "POST", {}, { ...corpo, itens: [{ produtoId: p.id, quantidade: 5 }] });
      soUmValeu(await juntos(N, () => mover({ tipo: "ENTRADA" })));
      soUmValeu(await juntos(N, () => mover({ tipo: "SAIDA", observacao: "Perda" })));
      soUmValeu(await juntos(N, () => mover({ tipo: "TRANSFERENCIA", localId: principal, paraLocalId: deposito.id })));
      soUmValeu(await juntos(N, () => mover({ tipo: "TRANSFERENCIA", localId: principal, paraLocalId: "v1" })));
      expect(await saldo(p.id)).toBe(100);
      expect(await prisma.estoqueTransferenciaLocal.count({ where: { produtoId: p.id } })).toBe(1);
      expect(await prisma.estoqueTransferencia.count({ where: { produtoId: p.id } })).toBe(1);
      const deNovo = await mover({ tipo: "ENTRADA" });
      expect(deNovo).toMatchObject({ status: 409, json: { repetida: true, erro: expect.stringMatching(/Entrada de 5 un já registrada por Ana Souza/) } });
      expect((await mover({ tipo: "ENTRADA", localId: deposito.id })).status).toBe(201);
      expect((await mover({ tipo: "ENTRADA", confirmarRepetida: true })).status).toBe(201);
    });
    it("Nova movimentação com dois produtos: uma entrada de cada", async () => {
      como("u1"); const [a, b] = [await produto(), await produto()];
      soUmValeu(await juntos(N, () => chamar("estoque/movimentacoes", "POST", {}, { tipo: "ENTRADA", itens: [{ produtoId: a.id, quantidade: 5 }, { produtoId: b.id, quantidade: 2 }] })));
      expect([await saldo(a.id), await saldo(b.id)]).toEqual([105, 102]);
    });
    it("ajuste do saldo contado: o saldo é o contado, um lançamento", async () => {
      como("u1"); const p = await produto();
      const rs = await juntos(N, () => chamar("estoque/[produtoId]/movimentacoes", "POST", { produtoId: p.id }, { operacao: "AJUSTE", novoSaldo: 42, observacao: "Contagem" }));
      soUmValeu(rs); expect(await saldo(p.id)).toBe(42);
    });
    it("material para o veículo: uma transferência", async () => {
      como("u1"); const p = await produto();
      soUmValeu(await juntos(N, () => chamar("estoque/veiculos/[veiculoId]/transferencias", "POST", { veiculoId: "v1" }, { produtoId: p.id, quantidade: 3, sentido: "PARA_VEICULO" })));
      expect(await prisma.estoqueTransferencia.count({ where: { produtoId: p.id } })).toBe(1);
    });
    it("receber o pedido inteiro: uma entrada e uma conta", async () => {
      como("u1"); const p = await produto(0);
      const ped = await prisma.pedidoCompraInterno.create({ data: { empresaId: "e1", numero: `PC-T-${++n}`, solicitanteId: "u1", fornecedorId: "f1", status: "SOLICITADO", itens: { create: [{ produtoId: p.id, descricao: "Filtro", quantidade: 10, unidade: "un" }] } }, include: { itens: true } });
      const corpo = { itens: [{ pedidoItemId: ped.itens[0].id, quantidade: 10, valorUnitario: 7 }], parcelas: 1, primeiroVencimento: "2027-12-10" };
      soUmValeu(await juntos(N, () => chamar("pedidos-compra/[id]/recebimentos", "POST", { id: ped.id }, corpo)));
      expect(await saldo(p.id)).toBe(10);
    });
    it("receber uma parte do pedido: uma entrada e uma conta", async () => {
      como("u1"); const p = await produto(0);
      const ped = await prisma.pedidoCompraInterno.create({ data: { empresaId: "e1", numero: `PC-T-${++n}`, solicitanteId: "u1", fornecedorId: "f1", status: "SOLICITADO", itens: { create: [{ produtoId: p.id, descricao: "Filtro", quantidade: 1000, unidade: "un" }] } }, include: { itens: true } });
      const corpo = { itens: [{ pedidoItemId: ped.itens[0].id, quantidade: 10, valorUnitario: 7 }], parcelas: 1, primeiroVencimento: "2027-12-10" };
      soUmValeu(await juntos(N, () => chamar("pedidos-compra/[id]/recebimentos", "POST", { id: ped.id }, corpo)));
      expect(await saldo(p.id)).toBe(10);
    });
    it("separar, informar consumo e devolver o material da OS: a quantidade certa", async () => {
      como("u1"); const p = await produto(); const { os, m } = await material(p.id);
      semErroInterno(await juntos(N, () => chamar("ordens/[id]/separacao", "POST", { id: os.id }, { materiais: [{ id: m.id, quantidade: 4 }] })));
      expect(await saldo(p.id), "separado").toBe(96);
      semErroInterno(await juntos(N, () => chamar("ordens/[id]/consumo", "POST", { id: os.id }, { materiais: [{ id: m.id, quantidade: 3 }] })));
      semErroInterno(await juntos(N, () => chamar("ordens/[id]/devolucao", "POST", { id: os.id }, { materiais: [m.id] })));
      expect(await saldo(p.id), "consumiu 3, voltou 1").toBe(97);
    });
    it("Gerar agora do pedido recorrente: um pedido, e a segunda pessoa sabe quem gerou", async () => {
      como("u1"); const p = await produto();
      const r = await prisma.pedidoCompraRecorrencia.create({ data: { empresaId: "e1", nome: `Gás ${++n}`, solicitanteId: "u1", fornecedorId: "f1", proximaEm: new Date("2030-01-01"), itens: { create: [{ empresaId: "e1", produtoId: p.id, descricao: "Filtro", quantidade: 10, unidade: "un" }] } } });
      const gerar = (corpo?: unknown) => chamar("compras/recorrentes/[id]/[acao]", "POST", { id: r.id, acao: "gerar" }, corpo);
      const rs = await juntos(N, () => gerar());
      soUmValeu(rs);
      const outro = rs.find((x) => x.status === 409)!.json;
      expect([outro.repetida, /^Pedido .+ já registrado por Ana Souza às \d\d:\d\d\.$/.test(outro.erro)]).toEqual([true, true]);
      expect((await gerar({ confirmarRepetida: true })).status).toBe(201);
      expect(await prisma.pedidoCompraInterno.count({ where: { recorrenciaId: r.id } })).toBe(2);
    });
  });
});
