/**
 * D-35 (aprovada pelo Edione em 23/12), pelas rotas de verdade em PostgreSQL. Dados fictícios. Marcar como garantia a OS
 * de um orçamento aprovado e ainda não faturado pergunta: cobrar (ele continua em A faturar) ou cancelar o orçamento.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { bancoDeTeste, URL_PG } from "../util/modulos-pg";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
vi.setConfig({ testTimeout: 60_000 });
const banco = bancoDeTeste("teste_gar_orc");
const E = "go-e", DIA = 86_400_000;

describe.skipIf(!URL_PG)("D-35: garantia em OS de orçamento aprovado", () => {
  let db: any, n = 0;
  const logar = (permissoes: Permissoes = permissoesTotais(), id = "go-u") => { sessao.atual = { user: { id, name: "Ana", empresaId: E, role: "OPERADOR", permissoes, tecnicoId: null } }; };
  const marcar = async (id: string, corpo: object = {}) => {
    const { PUT } = await import("@/app/api/ordens/[id]/garantia/route");
    const r = await PUT(new NextRequest("http://localhost/api/x", { method: "PUT", body: JSON.stringify({ emGarantia: true, ...corpo }) }), { params: Promise.resolve({ id }) });
    return { status: r.status, json: await r.json() };
  };
  const orcamento = (extra: object = {}) => db.orcamento.create({ data: { empresaId: E, clienteId: "go-c", codigo: `ORC-${++n}`, nome: "Troca da placa (fictícia)", status: "APROVADO", totalGeral: 1200, tokenPublico: `go-tk-${n}`, criadoPorId: "go-u", ...extra } });
  const osDe = async (orcamentoId: string | null, extra: object = {}) => {
    const os = await db.ordemServico.create({ data: { empresaId: E, numero: `OS-${++n}`, clienteId: "go-c", unidadeId: "go-un", criadoPorId: "go-u", descricao: "O defeito voltou", status: "ABERTA", orcamentoOrigemId: orcamentoId, ...extra } });
    if (orcamentoId) await db.orcamentoOs.create({ data: { orcamentoId, ordemServicoId: os.id } });
    return os;
  };
  const ler = async (osId: string, orcId: string) => [(await db.ordemServico.findUnique({ where: { id: osId } })).emGarantia, (await db.orcamento.findUnique({ where: { id: orcId } })).status];
  const aFaturar = async () => (await (await import("@/lib/financeiro/a-faturar")).itensAFaturar(E)).map((i) => i.codigo);
  const historico = async (osId: string) => (await db.osHistorico.findFirst({ where: { ordemServicoId: osId, acao: { startsWith: "Marcada" } } })).detalhes;

  beforeAll(async () => {
    db = await banco.subir();
    await db.empresa.create({ data: { id: E, nome: "Clima (fictícia)", cnpj: "12.345.678/0001-90", email: "go@ficticio.test" } });
    await db.usuario.create({ data: { id: "go-u", empresaId: E, nome: "Ana", email: "go-u@ficticio.test", senha: "x" } });
    await db.cliente.create({ data: { id: "go-c", empresaId: E, nome: "Clínica (fictícia)" } });
    await db.unidade.create({ data: { id: "go-un", empresaId: E, clienteId: "go-c", nome: "Matriz" } });
    // O serviço de 20 dias atrás, no mesmo local: em garantia
    await db.ordemServico.create({ data: { id: "go-os0", empresaId: E, numero: "OS-ORIGINAL", clienteId: "go-c", unidadeId: "go-un", criadoPorId: "go-u", descricao: "Serviço", status: "CONCLUIDA", dataConclusao: new Date(Date.now() - 20 * DIA), criadoEm: new Date(Date.now() - 21 * DIA) } });
    logar();
  }, 180_000);
  afterAll(() => banco.descer());

  it("sem a escolha, avisa e nada muda; cobrar marca a garantia e o orçamento continua para faturar, e fatura", async () => {
    const o = await orcamento(), os = await osDe(o.id);
    const r = await marcar(os.id);
    expect(r.status).toBe(409);
    expect(r.json.orcamentos).toEqual([expect.objectContaining({ id: o.id, codigo: o.codigo, valor: 1200, motivoNaoCancelar: null })]);
    expect(await ler(os.id, o.id)).toEqual([false, "APROVADO"]);

    expect((await marcar(os.id, { orcamento: "COBRAR" })).status).toBe(200);
    expect(await ler(os.id, o.id)).toEqual([true, "APROVADO"]);
    expect(await aFaturar()).toContain(o.codigo);
    expect(await historico(os.id)).toContain(`O orçamento ${o.codigo} continua para faturar.`);
    // O topo da OS lembra o orçamento; faturado, some
    const topo = async () => (await (await import("@/lib/garantia/servidor")).garantiaNaOs(E, await db.ordemServico.findUnique({ where: { id: os.id } }), { verCusto: false, temFatura: false, quem: sessao.atual.user })).orcamentosACobrar;
    expect(await topo()).toEqual([{ id: o.id, codigo: o.codigo, valor: 1200 }]);
    await db.orcamentoServico.create({ data: { orcamentoId: o.id, descricao: "Placa", quantidade: 1, valorUnitario: 1200, valorTotal: 1200 } });
    const { faturarOrcamento } = await import("@/lib/faturamento/faturar-server");
    expect(await faturarOrcamento({ empresaId: E, usuarioId: "go-u", orcamentoId: o.id })).toMatchObject({ tipo: "criada" });
    expect(await topo()).toEqual([]);
  });

  it("cancelar: o orçamento sai do A faturar, com o motivo na linha do tempo, e a OS fica de garantia", async () => {
    const o = await orcamento(), os = await osDe(o.id);
    expect((await marcar(os.id, { orcamento: "CANCELAR" })).status).toBe(200);
    expect(await ler(os.id, o.id)).toEqual([true, "CANCELADO"]);
    expect(await aFaturar()).not.toContain(o.codigo);
    expect(await historico(os.id)).toContain(`Orçamento ${o.codigo} cancelado.`);
    expect((await db.orcamentoEvento.findFirst({ where: { orcamentoId: o.id, tipo: "STATUS" } })).detalhe).toBe(`Cancelado: a ${os.numero} virou garantia`);
  });

  it("outra OS em andamento do mesmo orçamento segura o cancelamento, e a garantia não é marcada; a OS de garantia não segura", async () => {
    const o = await orcamento(), os = await osDe(o.id), outra = await osDe(null);
    await db.orcamentoOs.create({ data: { orcamentoId: o.id, ordemServicoId: outra.id } });
    expect((await marcar(os.id)).json.orcamentos[0].motivoNaoCancelar).toContain(outra.numero);
    expect((await marcar(os.id, { orcamento: "CANCELAR" })).status).toBe(409);
    expect(await ler(os.id, o.id)).toEqual([false, "APROVADO"]);
    // As duas de garantia: o orçamento pode ser cancelado depois, pelo Cancelar dele
    expect((await marcar(os.id, { orcamento: "COBRAR" })).status).toBe(200);
    expect((await marcar(outra.id, { orcamento: "COBRAR" })).status).toBe(200);
    const { impactoOrcamento } = await import("@/lib/inativacao-server");
    expect((await impactoOrcamento(o.id, E))!.bloqueio).toBeNull();
  });

  it("sem permissão de cancelar orçamento, só cobra; sem ver orçamentos, o valor não sai do servidor", async () => {
    const o = await orcamento(), os = await osDe(o.id);
    logar(montarPermissoes({ ordens: ["visualizar", "editar"], orcamentos: ["visualizar"] }));
    expect((await marcar(os.id)).json.orcamentos[0]).toMatchObject({ valor: 1200, motivoNaoCancelar: "Seu perfil não cancela orçamentos." });
    expect((await marcar(os.id, { orcamento: "CANCELAR" })).status).toBe(403);
    logar(montarPermissoes({ ordens: ["visualizar", "editar"], orcamentos: ["excluir"] }));
    expect((await marcar(os.id)).json.orcamentos[0].valor).toBeNull();
    // "Ver só os próprios": o orçamento de outra pessoa também não abre nem cancela
    logar(montarPermissoes({ ordens: ["visualizar", "editar"], orcamentos: ["visualizar", "excluir", "verSoProprios"] }), "go-u2");
    expect((await marcar(os.id)).json.orcamentos[0]).toMatchObject({ valor: null, motivoNaoCancelar: "Seu perfil não cancela orçamentos." });
    expect((await marcar(os.id, { orcamento: "CANCELAR" })).status).toBe(403);
    expect(await ler(os.id, o.id)).toEqual([false, "APROVADO"]);
    logar();
  });

  it("não pergunta: OS sem orçamento, orçamento ainda não aprovado, já cancelado", async () => {
    expect((await marcar((await osDe(null)).id)).status).toBe(200);
    for (const status of ["ENVIADO", "CANCELADO"]) expect((await marcar((await osDe((await orcamento({ status })).id)).id)).status).toBe(200);
  });
});
