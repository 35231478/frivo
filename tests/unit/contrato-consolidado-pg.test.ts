/**
 * Caçada 28ª volta: contrato com os adicionais "Consolidados na fatura do mês" (PostgreSQL). A OS concluída depois da
 * cobrança do mês não some do "A faturar"; a peça sai como produto e o serviço com o cadastro; o material de campo por
 * conferir segura a OS; a fila "OS a faturar" soma pelo preço aprovado no orçamento.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { URL_PG, bancoDeTeste } from "../util/modulos-pg";
import { inicioDiaBR, partesBR } from "@/lib/fuso";

const banco = bancoDeTeste("teste_consolidado");
const E = "emp-consolidado", AGORA = partesBR(new Date());
const HOJE = { ano: AGORA.ano, mes: AGORA.mes + 1 };
const ANTES = HOJE.mes === 1 ? { ano: HOJE.ano - 1, mes: 12 } : { ano: HOJE.ano, mes: HOJE.mes - 1 };

describe.skipIf(!URL_PG)("contrato com adicionais consolidados (PostgreSQL)", () => {
  let db: typeof import("@/lib/prisma").prisma;
  let fat: typeof import("@/lib/faturamento/faturar-mes-server");
  let med: typeof import("@/lib/faturamento/medicao-contrato-server");
  let n = 0;

  const cliente = (id: string) => db.cliente.create({ data: { id, empresaId: E, nome: `Cliente ${id}` } as never });
  const contrato = (id: string, clienteId: string, extra: object) => db.contrato.create({ data: {
    id, empresaId: E, clienteId, numero: id.toUpperCase(), tipo: "MANUTENCAO_PREVENTIVA", status: "ATIVO", valorMensal: 500, diaVencimento: 10,
    dataInicio: new Date("2025-01-01T12:00:00Z"), faturamentoAdicionais: "CONSOLIDADO", ...extra,
  } as never });
  // No primeiro instante do mês: uma hora depois, entre 0h e 1h do dia 1º, a OS seria concluída no futuro, já com a
  // etapa Conferir valendo na empresa recém-criada, e esperaria a conferência
  const os = (contratoId: string, clienteId: string, comp: { ano: number; mes: number }, itens: object[]) => db.ordemServico.create({ data: {
    empresaId: E, clienteId, contratoId, criadoPorId: "cs-u", numero: `OS-${++n}`, descricao: "Visita", status: "CONCLUIDA",
    dataConclusao: inicioDiaBR(comp.ano, comp.mes - 1, 1),
    itensOrcamento: { create: itens.map((i, ordem) => ({ ordem, quantidade: 1, executado: true, ...i })) },
  } as never });
  const servico = (v: number, extra = {}) => ({ tipo: "SERVICO", descricao: "Limpeza", valorUnitario: v, valorTotal: v, ...extra });
  const chaves = async (clienteId: string, comp = HOJE) =>
    ((await fat.aFaturarDoMes(E, comp)).clientes.find((c) => c.id === clienteId)?.linhas ?? []).filter((l) => l.tipo === "os");

  beforeAll(async () => {
    db = await banco.subir();
    fat = await import("@/lib/faturamento/faturar-mes-server");
    med = await import("@/lib/faturamento/medicao-contrato-server");
    await db.empresa.create({ data: { id: E, nome: "Consolidado", cnpj: E, email: "c@ficticio.test" } as never });
    await db.usuario.create({ data: { id: "cs-u", empresaId: E, nome: "Ana", email: "ana@consolidado.test", senha: "x" } as never });
    await db.servico.create({ data: { id: "cs-sv", empresaId: E, nome: "Limpeza" } as never });
    await db.produto.create({ data: { id: "cs-pd", empresaId: E, nome: "Compressor" } as never });
  }, 180_000);
  afterAll(() => banco.descer());

  it("faturamento automático: a OS concluída depois da cobrança do mês volta ao A faturar; antes, espera a rotina", async () => {
    const c = await cliente("cs-c1");
    const ct = await contrato("cs-ct1", c.id, { faturamentoAutomatico: true });
    const doMes = await os(ct.id, c.id, HOJE, [servico(100)]);
    const deAntes = await os(ct.id, c.id, ANTES, [servico(70)]);
    // A do mês espera a rotina; a do mês passado ela não leva mais
    expect((await chaves(c.id)).map((l) => [l.id, l.valor, l.bloqueio])).toEqual([[deAntes.id, 70, null]]);
    // A rotina cobrou o mês com a OS que existia; outra foi concluída depois
    const r = await med.gerarMedicaoDeContratos({ empresaId: E, cliente: c, contratos: [ct], ...HOJE, porContrato: true });
    expect(r.status).toBe("criada");
    const depois = await os(ct.id, c.id, HOJE, [servico(40)]);
    expect((await chaves(c.id)).map((l) => l.id).sort()).toEqual([deAntes.id, depois.id].sort());
    expect((await chaves(c.id)).map((l) => l.id)).not.toContain(doMes.id);
  });

  it("dentro do contrato a peça sai como produto e o serviço com o cadastro dele", async () => {
    const c = await cliente("cs-c2");
    const ct = await contrato("cs-ct2", c.id, {});
    await os(ct.id, c.id, HOJE, [servico(80, { servicoId: "cs-sv" }), { tipo: "PRODUTO", descricao: "Compressor", produtoId: "cs-pd", valorUnitario: 300, valorTotal: 300 }]);
    const r = await med.gerarMedicaoDeContratos({ empresaId: E, cliente: c, contratos: [ct], ...HOJE, porContrato: true });
    if (r.status !== "criada") throw new Error(r.status);
    const itens = await db.medicaoItem.findMany({ where: { medicaoId: r.medicao.id, ordemServicoId: { not: null } }, orderBy: { ordem: "asc" }, select: { tipo: true, servicoId: true, produtoId: true, valorTotal: true } });
    expect(itens.map((i) => [i.tipo, i.servicoId, i.produtoId, Number(i.valorTotal)])).toEqual([["SERVICO", "cs-sv", null, 80], ["PRODUTO", null, "cs-pd", 300]]);
  });

  it("o material de campo por conferir segura a OS, na tela e na fatura; conferido, ela entra", async () => {
    const c = await cliente("cs-c3");
    const ct = await contrato("cs-ct3", c.id, {});
    const o = await os(ct.id, c.id, HOJE, [servico(90), { tipo: "PRODUTO", descricao: "Gás R410A", valorUnitario: 55, valorTotal: 55, conferirCampo: true }]);
    const [linha] = await chaves(c.id);
    expect([linha.id, linha.dentroDe, !!linha.bloqueio]).toEqual([o.id, `contrato:${ct.id}`, true]);
    const linhas = async () => (await med.montarFatura({ empresaId: E, cliente: c, contratos: [ct], ...HOJE, porContrato: true })).itens.filter((i) => i.ordemServicoId === o.id).length;
    expect(await linhas()).toBe(0);
    await db.osItemOrcamento.updateMany({ where: { ordemServicoId: o.id }, data: { conferirCampo: false } });
    expect(await linhas()).toBe(2);
    expect((await chaves(c.id))[0]).toMatchObject({ valor: 145, bloqueio: null });
  });

  it("a fila OS a faturar soma pelo preço que o cliente aprovou", async () => {
    const { contarAFaturar } = await import("@/lib/os/a-faturar-server");
    const total = async () => (await contarAFaturar(E, { role: "ADMIN" } as never)).osAFaturarTotal;
    await db.configuracao.create({ data: { empresaId: E, conferirMateriais: false, conferenciaDesde: new Date("2025-01-01T12:00:00Z") } as never });
    const antes = await total();
    const c = await cliente("cs-c4");
    const orc = await db.orcamento.create({ data: {
      empresaId: E, codigo: "ORC-1", tokenPublico: "cs-orc1", nome: "Limpeza", clienteId: c.id, criadoPorId: "cs-u", status: "APROVADO", tipo: "COMUM", totalServicos: 1000, totalGeral: 900,
      descontoServicos: 10, tipoDescontoServicos: "PERCENTUAL", servicos: { create: [{ descricao: "Limpeza", quantidade: 1, valorUnitario: 1000, valorTotal: 1000, ordem: 0 }] },
    } as never, include: { servicos: true } });
    await db.ordemServico.create({ data: {
      empresaId: E, clienteId: c.id, numero: "OS-ORC", criadoPorId: "cs-u", descricao: "Do orçamento", status: "CONCLUIDA", dataConclusao: new Date(), orcamentoOrigemId: orc.id,
      itensOrcamento: { create: [{ ...servico(1000), quantidade: 1, ordem: 0, executado: true, orcamentoServicoId: orc.servicos[0].id }] },
    } as never });
    expect(Math.round(((await total()) - antes) * 100) / 100).toBe(900);
  });
});
