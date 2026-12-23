/**
 * VARREDURA DE PERMISSÃO — Renegociar em quatro passos e modelos de mensagem. Rotas de verdade com PostgreSQL: cada
 * perfil, a empresa vizinha com corpo válido, e nada gravado quando a rota recusa.
 */
import { existsSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { URL_PG } from "../util/modulos-pg";
import { bancoComDuasEmpresas, daEmpresa, entrar, pedir, type Perfil } from "../util/varredura-pg";

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));

const banco = bancoComDuasEmpresas("teste_varr_reneg");
const A = daEmpresa("a", "Empresa"), B = daEmpresa("b", "Empresa"), DIA = new Date("2026-12-10T12:00:00Z");
const pedido = (mais: object = {}) => ({ contaIds: ["vA"], parcelas: [{ vencimento: "2099-02-10", valor: 100 }], ...mais });
const renegociar = (corpo: unknown) => pedir("contas-receber/renegociar", "POST", { corpo });
const lerDe = (cliente: string) => ["contas-receber/renegociar", "contas-receber/renegociar/contexto"].map((r) => pedir(r, "GET", { busca: `?clienteId=${cliente}` }));
const intacta = async (id: string) => {
  const c = await banco.prisma.contaReceber.findUnique({ where: { id } });
  expect([c.status, c.renegociadaEmId]).toEqual(["A_RECEBER", null]);
  expect(await banco.prisma.contaReceber.count({ where: { descricao: { contains: "Renegocia" } } })).toBe(0);
};

/** Vale a partir da entrada do #1480: antes dele, a parte nova não existe nesta branch */
const chegou = existsSync(path.resolve(__dirname, "../../lib/financeiro/renegociacao-contexto-server.ts"));
describe.skipIf(!URL_PG || !chegou)("varredura: renegociar", () => {
  beforeAll(() => banco.subir(), 180_000);
  afterAll(() => banco.descer());
  beforeEach(async () => {
    await banco.prisma.contaReceber.deleteMany({ where: { id: { in: ["vA", "vB"] } } });
    for (const [id, k, empresaId] of [["vA", "a", A], ["vB", "b", B]] as const) await banco.prisma.contaReceber.create({ data: { id, empresaId, numero: id, clienteId: daEmpresa(k, "Cliente"), descricao: "Serviço", valor: 100, dataVencimento: DIA, status: "A_RECEBER" } });
  });

  it("perfis: sem a permissão não lê as cobranças do cliente nem renegocia, nem no ensaio", async () => {
    for (const perfil of ["semNada", "soVe", "tecnico", "supervisor"] as Perfil[]) {
      entrar(sessao, "a", perfil);
      const lidas = await Promise.all(lerDe(daEmpresa("a", "Cliente")));
      expect([perfil, ...lidas.map((r) => r.status), (await renegociar(pedido())).status, (await renegociar(pedido({ ensaio: true }))).status]).toEqual([perfil, 403, 403, 403, 403]);
    }
    // O Financeiro pronto lê, mas renegociar pede Perdas, que a empresa liga se quiser
    entrar(sessao, "a", "financeiro", { financeiro: { perdas: false } });
    expect((await renegociar(pedido())).status).toBe(403);
    await intacta("vA");
  });

  it("a empresa B não lê o cliente da A nem renegocia a cobrança da A, sozinha ou junto com a dela", async () => {
    entrar(sessao, "b", "administrador");
    for (const r of await Promise.all(lerDe(daEmpresa("a", "Cliente")))) {
      expect(r.texto).not.toMatch(/CANARIO_A|cana0|"vA"/);
      expect(r.status === 404 || r.texto === "[]").toBe(true);
    }
    for (const ensaio of [false, true]) {
      expect((await renegociar(pedido({ ensaio }))).status).toBe(404);
      expect((await renegociar(pedido({ ensaio, contaIds: ["vA", "vB"], parcelas: [{ vencimento: "2099-02-10", valor: 200 }] }))).status).toBe(404);
      // A conta bancária da A, na renegociação ou numa parcela
      for (const corpo of [pedido({ ensaio, contaIds: ["vB"], contaBancariaId: daEmpresa("a", "ContaBancaria") }), pedido({ ensaio, contaIds: ["vB"], parcelas: [{ vencimento: "2099-02-10", valor: 100, contaBancariaId: daEmpresa("a", "ContaBancaria") }] })]) {
        const r = await renegociar(corpo);
        expect(r.status, r.texto).toBeGreaterThanOrEqual(400);
        expect(r.status).toBeLessThan(500);
        expect(r.texto).not.toContain("CANARIO_A");
      }
    }
    await intacta("vA"); await intacta("vB");
  });

  it("quem pode: o ensaio não grava e a renegociação vale", async () => {
    entrar(sessao, "a", "administrador");
    expect((await renegociar(pedido({ ensaio: true }))).status).toBe(200);
    await intacta("vA");
    const r = await renegociar(pedido());
    expect(r.status, r.texto).toBe(201);
    expect((await banco.prisma.contaReceber.findUnique({ where: { id: "vA" } })).status).toBe("RENEGOCIADO");
    expect((await banco.prisma.contaReceber.findUnique({ where: { id: r.json.id } })).empresaId).toBe(A);
  });

  it("modelo de e-mail: a B não edita, não exclui nem envia teste com o modelo da A; sem Configurações, 403", async () => {
    const params = { id: daEmpresa("a", "EmailTemplate") }, corpo = { nome: "x", assunto: "x", corpo: "x", ativo: true };
    const antes = JSON.stringify(await banco.prisma.emailTemplate.findUnique({ where: params }));
    const todas = () => Promise.all([pedir("email/templates/[id]", "PUT", { params, corpo }), pedir("email/templates/[id]", "DELETE", { params }), pedir("email/templates/[id]/teste", "POST", { params, corpo })]);
    entrar(sessao, "b", "administrador");
    expect((await todas()).map((r) => r.status)).toEqual([404, 404, 404]);
    for (const perfil of ["semNada", "soVe", "tecnico", "supervisor", "financeiro"] as Perfil[]) { entrar(sessao, "a", perfil); expect([perfil, ...(await todas()).map((r) => r.status)]).toEqual([perfil, 403, 403, 403]); }
    expect(JSON.stringify(await banco.prisma.emailTemplate.findUnique({ where: params }))).toBe(antes);
  });
});
