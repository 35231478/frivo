/**
 * Caçada, 37ª volta: a cobrança de uma fatura vale o que a fatura vale, e a cancelada por engano volta sem precisar
 * cancelar a fatura. Pelas rotas, em PostgreSQL.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";
import { bancoDeTeste, URL_PG } from "../util/modulos-pg";

vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => ({ user: { id: "cf-u", name: "Ana (fictícia)", email: "a@ficticio.test", empresaId: "cf-e", role: "ADMIN", permissoes: permissoesTotais(), tecnicoId: null } })) }));
const banco = bancoDeTeste("teste_cobranca_fatura");
const E = "cf-e", dia = (d: string) => new Date(`${d}T00:00:00.000Z`);

describe.skipIf(!URL_PG)("a cobrança da fatura", () => {
  let db: any, n = 0;
  const pedir = async (rota: Promise<any>, metodo: string, id: string, corpo?: unknown) => {
    const r: Response = await (await rota)[metodo](new NextRequest("http://localhost/api/x", { method: metodo, ...(corpo !== undefined && { body: JSON.stringify(corpo), headers: { "Content-Type": "application/json" } }) }), { params: Promise.resolve({ id }) });
    return { status: r.status, json: await r.json().catch(() => null) };
  };
  const mudar = (id: string, corpo: object) => pedir(import("@/app/api/contas-receber/[id]/route"), "PUT", id, corpo);
  const reabrir = (id: string) => pedir(import("@/app/api/contas-receber/[id]/reabrir/route"), "POST", id);
  const acao = (id: string, corpo: object) => pedir(import("@/app/api/medicoes/[id]/acao/route"), "POST", id, corpo);
  const cancelar = (id: string) => mudar(id, { status: "CANCELADO", motivoCancelamento: "Cliquei errado" });
  const conta = (extra: object = {}) => db.contaReceber.create({ data: { empresaId: E, clienteId: "cf-c", numero: `CR-F${++n}`, descricao: "Cobrança (fictícia)", valor: 1000, status: "PREVISTO", dataVencimento: dia("2099-12-10"), contaBancariaId: "cf-b", ...extra } });
  const fatura = async (id: string, status = "PC_RECEBIDO", extra: object = {}) => {
    await db.medicao.create({ data: { id, empresaId: E, clienteId: "cf-c", numero: id.toUpperCase(), tokenPublico: `tk-${id}`, status, valorTotal: 1000, valorLiquido: 1000, ...extra } });
    return conta({ medicaoId: id, status: status === "PC_RECEBIDO" ? "PREVISTO" : "A_RECEBER" });
  };
  const situacao = async (id: string) => (await db.contaReceber.findUnique({ where: { id } })).status;

  beforeAll(async () => {
    db = await banco.subir();
    await db.empresa.create({ data: { id: E, nome: "Clima (fictícia)", cnpj: "12.345.678/0001-90", email: "e@ficticio.test" } });
    await db.usuario.create({ data: { id: "cf-u", empresaId: E, nome: "Ana (fictícia)", email: "a@ficticio.test", senha: "x" } });
    await db.cliente.create({ data: { id: "cf-c", empresaId: E, nome: "Cliente (fictício)" } });
    await db.contaBancaria.create({ data: { id: "cf-b", empresaId: E, nome: "Banco (fictício)" } });
  }, 180_000);
  afterAll(() => banco.descer());

  it("o valor vem da fatura; o vencimento e a descrição mudam", async () => {
    const c = await fatura("cf-m1");
    const r = await mudar(c.id, { valor: 1500 });
    expect([r.status, r.json.erro]).toEqual([409, "O valor vem da fatura. Para mudar, cancele a fatura e gere outra."]);
    expect((await mudar(c.id, { valor: 1000, dataVencimento: "2099-12-20", descricao: "Outra" })).status).toBe(200);
    const avulsa = await conta({ status: "A_RECEBER" });
    expect((await mudar(avulsa.id, { valor: 1500 })).status).toBe(200);
  });

  it("cancelada só a cobrança, ela volta: sem nota, prevista; com nota, a receber. E a fatura recebe", async () => {
    const a = await fatura("cf-m2"), b = await fatura("cf-m3", "NF_EMITIDA", { nfNumero: "7" });
    for (const c of [a, b]) { expect((await cancelar(c.id)).status).toBe(200); expect((await reabrir(c.id)).status).toBe(200); }
    expect([await situacao(a.id), await situacao(b.id)]).toEqual(["PREVISTO", "A_RECEBER"]);
    const r = await acao("cf-m3", { acao: "REGISTRAR_PAGAMENTO", dataPagamento: "2026-12-20", valorPago: 1000, formaPagamento: "PIX", contaBancariaId: "cf-b" });
    expect([r.status, await situacao(b.id)]).toEqual([200, "RECEBIDO"]);
  });

  it("a fatura cancelada não devolve a cobrança; com outra no lugar, também não", async () => {
    const c = await fatura("cf-m4");
    expect((await acao("cf-m4", { acao: "CANCELAR" })).status).toBe(200);
    expect((await reabrir(c.id)).json.erro).toBe("A conta vem de fatura. Emita a fatura de novo.");
    const d = await fatura("cf-m5");
    await cancelar(d.id);
    await conta({ medicaoId: "cf-m5" });
    expect((await reabrir(d.id)).status).toBe(409);
    expect(await situacao(d.id)).toBe("CANCELADO");
  });

  it("parcela cancelada volta, da fatura e da receita à mão; dois cliques reabrem uma vez", async () => {
    const parcelar = (id: string) => pedir(import("@/app/api/contas-receber/[id]/parcelar/route"), "POST", id, { parcelas: [{ vencimento: "2099-01-10", valor: 400 }, { vencimento: "2099-02-10", valor: 600 }] });
    const f = await fatura("cf-m6"), m = await conta({ status: "A_RECEBER" });
    const pf = (await parcelar(f.id)).json.parcelas, pm = (await parcelar(m.id)).json.parcelas;
    await cancelar(pf[1].id); await cancelar(pm[1].id);
    const dois = await Promise.all([reabrir(pf[1].id), reabrir(pf[1].id)]);
    expect(dois.map((r) => r.status).sort()).toEqual([200, 409]);
    expect((await reabrir(pm[1].id)).status).toBe(200);
    expect([await situacao(pf[1].id), await situacao(pm[1].id)]).toEqual(["PREVISTO", "A_RECEBER"]);
  });
});
