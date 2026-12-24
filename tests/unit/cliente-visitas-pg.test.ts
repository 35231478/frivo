/** As visitas do cabeçalho do cliente no PostgreSQL de verdade: só da empresa, do cliente e do que a pessoa pode ver. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { montarPermissoes } from "@/lib/permissoes";
import { URL_PG, bancoDeTeste } from "../util/modulos-pg";

const banco = bancoDeTeste("teste_cliente_visitas");
const E = "emp-vis", OUTRA = "emp-vis-2";
const quem = (id: string, ordens: string[]) => ({ id, empresaId: E, role: "OPERADOR", permissoes: montarPermissoes({ clientes: ["visualizar"], ordens: ordens as never }) });

describe.skipIf(!URL_PG)("visitas em aberto do cliente (PostgreSQL)", () => {
  let db: typeof import("@/lib/prisma").prisma;
  let visitas: typeof import("@/lib/clientes/visitas-cabecalho-server").visitasEmAberto;
  const AGORA = new Date("2026-12-24T13:00:00Z");

  beforeAll(async () => {
    db = await banco.subir();
    ({ visitasEmAberto: visitas } = await import("@/lib/clientes/visitas-cabecalho-server"));
    for (const id of [E, OUTRA]) {
      await db.empresa.create({ data: { id, nome: id, cnpj: id, email: `${id}@ficticio.test` } as never });
      await db.usuario.create({ data: { id: `u-${id}`, empresaId: id, nome: "Thiago", email: `${id}@u.test`, senha: "x" } as never });
      await db.tecnico.create({ data: { id: `t-${id}`, empresaId: id, nome: "Thiago", cpf: "1", telefone: "1" } as never });
      await db.cliente.create({ data: { id: `c-${id}`, empresaId: id, nome: "Cliente" } as never });
    }
    const visita = async (n: string, quando: string, extra: object = {}, statusOs = "AGENDADA", empresaId = E) => {
      await db.ordemServico.create({ data: { id: n, empresaId, numero: n, clienteId: `c-${empresaId}`, criadoPorId: `u-${empresaId}`, descricao: "x", status: statusOs } as never });
      await db.atividadeOs.create({ data: { empresaId, ordemServicoId: n, titulo: "Visita", status: "AGENDADA", dataAgendada: new Date(quando), tecnicoId: `t-${empresaId}`, ...extra } as never });
    };
    await visita("velha", "2026-12-20T12:00:00Z");
    await visita("ontem", "2026-12-23T12:00:00Z");
    await visita("hoje", "2026-12-24T11:00:00Z");
    await visita("depois", "2026-12-30T12:00:00Z");
    await visita("arquivada", "2026-12-24T10:00:00Z", { arquivadaEm: new Date() });
    await visita("cancelada", "2026-12-24T09:00:00Z", {}, "CANCELADA");
    await visita("da-outra", "2026-12-24T09:00:00Z", {}, "AGENDADA", OUTRA);
  }, 180_000);
  afterAll(() => banco.descer());

  it("a atrasada mais recente e a próxima; arquivada, cancelada e de outra empresa ficam de fora", async () => {
    const r = await visitas(quem("u-emp-vis", ["visualizar"]), `c-${E}`, AGORA);
    expect(r.map((x) => [x.numero, x.status, x.tecnico])).toEqual([["ontem", "AGENDADA", "Thiago"], ["hoje", "AGENDADA", "Thiago"]]);
    expect(await visitas(quem("u-emp-vis", ["visualizar"]), `c-${OUTRA}`, AGORA)).toEqual([]);
  });
  it("quem não vê as OS não recebe a visita", async () => {
    expect(await visitas(quem("u-emp-vis", []), `c-${E}`, AGORA)).toEqual([]);
  });
});
