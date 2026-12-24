/** Pesquisa por telefone e a visita na pesquisa do topo (24/12), no PostgreSQL de verdade: só a empresa de quem pesquisa. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { montarPermissoes } from "@/lib/permissoes";
import { URL_PG, bancoDeTeste } from "../util/modulos-pg";

const banco = bancoDeTeste("teste_busca_telefone");
const E = "emp-fone", OUTRA = "emp-fone-2";
const atendente = { id: "u-fone", empresaId: E, role: "OPERADOR", permissoes: montarPermissoes({ clientes: ["visualizar"], ordens: ["visualizar"], financeiro: ["contasReceber"] }) };

describe.skipIf(!URL_PG)("pesquisa por telefone (PostgreSQL)", () => {
  let db: typeof import("@/lib/prisma").prisma;
  let buscarNoTopo: typeof import("@/lib/busca/global-server").buscarNoTopo;
  let semAcento: typeof import("@/lib/busca-sem-acento").BUSCA_SEM_ACENTO;
  const dia = (n: number) => new Date(Date.now() + n * 86_400_000);

  beforeAll(async () => {
    db = await banco.subir();
    ({ buscarNoTopo } = await import("@/lib/busca/global-server"));
    ({ BUSCA_SEM_ACENTO: semAcento } = await import("@/lib/busca-sem-acento"));
    for (const id of [E, OUTRA]) await db.empresa.create({ data: { id, nome: id, cnpj: id, email: `${id}@ficticio.test` } as never });
    await db.usuario.create({ data: { id: "u-fone", empresaId: E, nome: "Atendente", email: "a@ficticio.test", senha: "x" } as never });
    await db.cliente.create({ data: { id: "f-c1", empresaId: E, nome: "Atrium Office", cpfCnpj: "44.387.055/0001-72", telefone: "(62) 90000-1044" } as never });
    await db.cliente.create({ data: { id: "f-c2", empresaId: E, nome: "Hotel Ipê", contatosCliente: { create: [{ empresaId: E, nome: "Sandra", whatsapp: "+55 62 98888-7777" }, { empresaId: E, nome: "Saiu", telefone: "(62) 97777-0000", ativo: false }] } } as never });
    await db.cliente.create({ data: { id: "f-c3", empresaId: OUTRA, nome: "Da outra", telefone: "(62) 90000-1044" } as never });
    await db.unidade.create({ data: { id: "f-u2", empresaId: E, clienteId: "f-c2", nome: "Recepção", telefone: "(62) 3111-2222" } as never });
    const os = (id: string, status: string, n: number | null, extra: object = {}) => db.ordemServico.create({ data: { id, empresaId: E, numero: `OS-${id}`, clienteId: "f-c1", criadoPorId: "u-fone", descricao: "x", status, previsaoConclusao: n === null ? null : dia(n), ...extra } as never });
    await os("1", "CONCLUIDA", -60, { dataConclusao: dia(-60) });
    await os("2", "AGENDADA", 30);
    await os("3", "AGENDADA", 1);
    await db.atividadeOs.create({ data: { empresaId: E, ordemServicoId: "3", titulo: "Visita", status: "AGENDADA", dataAgendada: new Date("2026-12-24T15:00:00Z") } as never });
    const conta = (id: string, status: string, venc: string) => db.contaReceber.create({ data: { id, empresaId: E, clienteId: "f-c1", numero: id, descricao: "Serviço avulso", valor: 100, status, dataVencimento: new Date(venc) } as never });
    await conta("cr-paga", "RECEBIDO", "2099-01-01");
    await conta("cr-prox", "A_RECEBER", "2098-01-10");
    await conta("cr-velha", "A_RECEBER", "2020-01-10");
  }, 180_000);
  afterAll(() => banco.descer());

  const topo = async (q: string) => Object.fromEntries((await buscarNoTopo(atendente, q)).map((g) => [g.id, g.itens]));

  it("acha pelo telefone do cadastro, do contato ativo e do local, com o número no resultado", async () => {
    expect((await topo("62900001044")).clientes).toEqual([{ id: "f-c1", rotulo: "Atrium Office", detalhe: "(62) 90000-1044", href: "/clientes/f-c1" }]);
    expect((await topo("98888-7777")).clientes.map((c) => c.detalhe)).toEqual(["Sandra · +55 62 98888-7777"]);
    expect((await topo("3111-2222")).clientes.map((c) => c.id)).toEqual(["f-c2"]);
    expect((await topo("97777-0000")).clientes).toBeUndefined();
    // pelo nome continua o CNPJ
    expect((await topo("atrium")).clientes[0].detalhe).toBe("44.387.055/0001-72");
  });

  it("quem só tem a lista mínima (cria OS, sem ver clientes) não descobre o cliente pelo telefone", async () => {
    expect(await semAcento.clientes(E, "90000-1044")).toEqual([{ id: { in: ["f-c1"] } }]);
    expect(await semAcento.clientes(E, "90000-1044", { telefone: false })).toEqual([]);
  });

  it("pelo nome do cliente: as OS em aberto primeiro, com a visita, e as contas em aberto antes da paga", async () => {
    const r = await topo("atrium");
    expect(r.ordens.map((o) => [o.id, o.nota])).toEqual([["3", "Agendada · 24/12 às 12:00"], ["2", "Agendada · sem data"], ["1", expect.stringMatching(/^Concluída · /)]]);
    expect(r.receber.map((c) => c.id)).toEqual(["cr-velha", "cr-prox", "cr-paga"]);
    expect(r.receber[0].nota).toMatch(/venceu 10\/01\/2020$/);
  });
});
