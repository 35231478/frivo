/**
 * Excluir o lançamento (parcelado inteiro ou avulso, receita e despesa) e a conta a pagar cancelada: PostgreSQL real, rotas de verdade.
 *  - O lançamento e todas as parcelas saem juntos, com o motivo e um evento em cada conta; o clique duplo não repete.
 *  - Recusa inteira, dizendo a parcela: baixa, boleto ativo ou em dúvida, nota, conciliação, perda; mês fechado e origem.
 *  - A parcela cancelada não impede. A despesa excluída some da lista, do detalhe e da busca, e não reabre.
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/excluir-parcelado-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_excluir_parcelado_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));

const como = (empresaId = "e1", sem?: [string, string]) => {
  const permissoes: any = permissoesTotais();
  if (sem) permissoes[sem[0]][sem[1]] = false;
  sessao.atual = { user: { id: empresaId === "e1" ? "uA" : "uB", name: "Ana Souza", email: "ana@x.com", empresaId, role: "OPERADOR", permissoes, tecnicoId: null } };
};
async function chamar(rota: string, metodo: string, id: string, corpo?: unknown, busca = "") {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest(`http://localhost/api/x${busca}`, { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve({ id }) });
  return { status: res.status, json: await res.json().catch(() => null) };
}
const MOTIVO = { motivo: "Parcelamento lançado errado" };
const receber = (id: string, corpo: unknown = MOTIVO) => chamar("contas-receber/[id]", "DELETE", id, corpo);
const pagar = (id: string, corpo: unknown = MOTIVO) => chamar("contas-pagar/[id]/exclusao", "DELETE", id, corpo, "?lancamento=1");
const pagarUma = (id: string, corpo: unknown = MOTIVO) => chamar("contas-pagar/[id]/exclusao", "DELETE", id, corpo);
const D = (s: string) => new Date(`${s}T00:00:00.000Z`);
const DIAS = ["2099-01-10", "2099-02-10", "2099-03-10"];

describe.skipIf(!URL_PG)("Excluir o lançamento parcelado (PostgreSQL real)", () => {
  let prisma: any;
  let n = 0;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Polar Clima", cnpj: "12.345.678/0001-90", email: "e@x.com" },
      { id: "e2", nome: "Frio Norte", cnpj: "98.765.432/0001-10", email: "o@x.com" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana Souza", email: "ana@x.com", senha: "x" },
      { id: "uB", empresaId: "e2", nome: "Beto", email: "beto@x.com", senha: "x" },
    ] });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Clínica Vitta", cpfCnpj: "11.111.111/0001-11" } });
    await prisma.contaBancaria.create({ data: { id: "cb1", empresaId: "e1", nome: "Inter PJ", padrao: true } });
    await prisma.extratoImportacao.create({ data: { id: "imp", empresaId: "e1", contaBancariaId: "cb1", arquivoNome: "x.ofx" } });
  }, 240_000);

  afterAll(async () => {
    if (!URL_PG) return;
    await prisma.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma.$disconnect();
  });
  beforeEach(() => como());

  /** Um parcelado de receita: o lançamento e 3 parcelas de R$ 100. `p2`: o que a 2ª parcela tem de diferente */
  async function receita(p2: Record<string, unknown> = {}, pai: Record<string, unknown> = {}) {
    const l = await prisma.contaReceber.create({ data: { empresaId: "e1", clienteId: "c1", numero: `CR-${++n}`, descricao: "Chiller", valor: 300, status: "PARCELADO", dataVencimento: D(DIAS[0]), dataCompetencia: D("2026-05-10"), ...pai } });
    const ps: any[] = [];
    for (let i = 0; i < 3; i++) {
      ps.push(await prisma.contaReceber.create({ data: {
        empresaId: "e1", clienteId: "c1", numero: `CR-${++n}`, descricao: `Chiller (${i + 1}/3)`, valor: 100, status: "A_RECEBER", dataVencimento: D(DIAS[i]),
        lancamentoId: l.id, parcelaNumero: i + 1, parcelaTotal: 3, ...(i === 1 && p2),
      } }));
    }
    return { l, ps, ids: [l.id, ...ps.map((p) => p.id)] };
  }
  /** Um parcelado de despesa: 3 parcelas, a 1ª é o lançamento */
  async function despesa(p2: Record<string, unknown> = {}, todas: Record<string, unknown> = {}) {
    const ps: any[] = [];
    for (let i = 0; i < 3; i++) {
      const c = await prisma.contaPagar.create({ data: {
        empresaId: "e1", numero: `CP-${++n}`, fornecedor: "Imobiliária Centro", descricao: `Reforma (${i + 1}/3)`, valorTotal: 100, saldoRestante: 100, dataVencimento: D(DIAS[i]),
        dataCompetencia: D("2026-05-10"), parcelaNumero: i + 1, parcelaTotal: 3, ...todas, ...(i === 1 && p2),
      } });
      ps.push(await prisma.contaPagar.update({ where: { id: c.id }, data: { lancamentoId: ps[0]?.id ?? c.id } }));
    }
    return { ps, ids: ps.map((p) => p.id) };
  }
  const contasR = (ids: string[]) => prisma.contaReceber.findMany({ where: { id: { in: ids } }, orderBy: { numero: "asc" } });
  const contasP = (ids: string[]) => prisma.contaPagar.findMany({ where: { id: { in: ids } }, orderBy: { parcelaNumero: "asc" } });
  const eventosR = (ids: string[]) => prisma.contaReceberEvento.findMany({ where: { contaReceberId: { in: ids }, tipo: "EXCLUIDA" } });
  const eventosP = (ids: string[]) => prisma.contaPagarEvento.findMany({ where: { contaPagarId: { in: ids }, tipo: "EXCLUIDA" } });
  /** Recusou e nada mudou */
  async function intactaR(ids: string[]) {
    expect((await contasR(ids)).every((c: any) => c.excluidaEm === null)).toBe(true);
    expect(await eventosR(ids)).toHaveLength(0);
  }
  async function conciliar(alvo: Record<string, string>) {
    const item = await prisma.extratoItem.create({ data: { empresaId: "e1", contaBancariaId: "cb1", importacaoId: "imp", data: D("2026-05-10"), valor: 100, descricao: "PIX", idBanco: `k${++n}`, situacao: "CONCILIADO" } });
    await prisma.conciliacao.create({ data: { empresaId: "e1", extratoItemId: item.id, ...alvo } });
  }

  describe("receita", () => {
    it("tira o lançamento e as parcelas de uma vez, com o motivo e um evento em cada; a cancelada não impede", async () => {
      const { l, ids, ps } = await receita({ status: "CANCELADO", motivoCancelamento: "Cobrada a mais" });
      const previa = await chamar("contas-receber/[id]/exclusao", "GET", l.id);
      expect(previa.json).toMatchObject({ numero: l.numero, valor: 300, impede: null, pessoa: "Clínica Vitta" });
      expect(previa.json.parcelas.map((p: any) => [p.rotulo, p.status, p.impede])).toEqual([["1/3", "A_RECEBER", null], ["2/3", "CANCELADO", null], ["3/3", "A_RECEBER", null]]);

      expect(await receber(l.id)).toMatchObject({ status: 200, json: { ok: true, parcelas: 3 } });
      const contas = await contasR(ids);
      expect(contas.every((c: any) => c.excluidaEm && c.status === "CANCELADO")).toBe(true);
      expect(contas.find((c: any) => c.id === ps[1].id).motivoCancelamento).toBe("Cobrada a mais");
      expect(contas.find((c: any) => c.id === l.id).motivoCancelamento).toBe(MOTIVO.motivo);
      const ev = await eventosR(ids);
      expect(ev).toHaveLength(4);
      expect(ev.every((e: any) => e.usuarioId === "uA" && e.detalhe.includes(MOTIVO.motivo))).toBe(true);
      // De novo: já não existe para excluir, e nada se repete
      expect((await receber(l.id)).status).toBe(409);
      expect(await eventosR(ids)).toHaveLength(4);
    });

    it("clique duplo ao mesmo tempo: um exclui, o outro é recusado, e os eventos não dobram", async () => {
      const { l, ids } = await receita();
      const r = await Promise.all([receber(l.id), receber(l.id)]);
      expect(r.map((x) => x.status).sort()).toEqual([200, 409]);
      expect(await eventosR(ids)).toHaveLength(4);
    });

    it("a janela aberta pela parcela mostra o lançamento dela; a da avulsa segue a regra da lista", async () => {
      const { l, ps } = await receita();
      expect((await chamar("contas-receber/[id]/exclusao", "GET", ps[1].id)).json).toMatchObject({ id: l.id, numero: l.numero, impede: null, parcelas: [{}, {}, {}] });
      const avulsa = (extra: Record<string, unknown> = {}) => prisma.contaReceber.create({ data: { empresaId: "e1", clienteId: "c1", numero: `CR-${++n}`, descricao: "Visita", valor: 80, status: "A_RECEBER", dataVencimento: D(DIAS[0]), ...extra } });
      const a = await avulsa(), paga = await avulsa({ status: "RECEBIDO", valorRecebido: 80 });
      expect((await chamar("contas-receber/[id]/exclusao", "GET", a.id)).json).toMatchObject({ id: a.id, impede: null, parcelas: [] });
      expect((await chamar("contas-receber/[id]/exclusao", "GET", paga.id)).json.impede).toBe("Já tem recebimento: estorne antes de excluir.");
      expect((await receber(a.id)).status).toBe(200);
    });

    it("sem motivo, recusa; a parcela sozinha continua sem excluir", async () => {
      const { l, ps, ids } = await receita();
      expect(await receber(l.id, {})).toMatchObject({ status: 400, json: { erro: "Informe o motivo da exclusão.", campo: "motivo" } });
      expect(await receber(ps[0].id)).toMatchObject({ status: 409, json: { erro: "Parcela: exclua o lançamento parcelado inteiro ou use Cancelar." } });
      await intactaR(ids);
    });

    const TRAVAS: [string, Record<string, unknown>, RegExp][] = [
      ["recebida", { status: "RECEBIDO", valorRecebido: 100 }, /^Parcela 2\/3: já tem recebimento\./],
      ["recebida em parte", { valorRecebido: 40 }, /^Parcela 2\/3: já tem recebimento\./],
      ["com boleto em aberto", { boletoStatus: "EMITIDO" }, /^Parcela 2\/3: tem boleto em aberto\./],
      ["com o boleto em dúvida", { boletoPedidoSituacao: "A_CONFIRMAR" }, /^Parcela 2\/3: o banco ainda não confirmou o boleto\./],
      ["em perda", { status: "PERDA", valorPerda: 100, perdaEm: new Date() }, /^Parcela 2\/3: está em perda\./],
      ["renegociada", { status: "RENEGOCIADO" }, /^Parcela 2\/3: foi renegociada\./],
      ["cancelada com boleto ainda ativo no banco", { status: "CANCELADO", boletoStatus: "EMITIDO" }, /^Parcela 2\/3: tem boleto em aberto\./],
    ];
    it.each(TRAVAS)("recusa o lançamento inteiro com a parcela %s, dizendo qual", async (_nome, p2, erro) => {
      const { l, ids } = await receita(p2);
      const r = await receber(l.id);
      expect(r.status).toBe(409);
      expect(r.json.erro).toMatch(erro);
      expect((await chamar("contas-receber/[id]/exclusao", "GET", l.id)).json.parcelas.map((p: any) => !!p.impede)).toEqual([false, true, false]);
      await intactaR(ids);
    });

    it("boleto cancelado ou pago fora não impede", async () => {
      const { l } = await receita({ boletoStatus: "CANCELADO", boletoPedidoSituacao: "FALHOU" });
      expect((await receber(l.id)).status).toBe(200);
    });

    it("recusa com nota fiscal no lançamento ou na parcela; a rejeitada não impede", async () => {
      const nota = (contaReceberId: string, status: string) => prisma.notaFiscal.create({ data: {
        empresaId: "e1", clienteId: "c1", contaReceberId, origem: "CONTA_RECEBER", ambiente: "HOMOLOGACAO", grupo: `g${++n}`, valorServicos: 300, discriminacao: "x", tomadorCpfCnpj: "11111111000111", tomadorNome: "Clínica Vitta", status,
      } });
      const a = await receita(); await nota(a.l.id, "CONCLUIDO");
      expect((await receber(a.l.id)).json.erro).toBe("O lançamento tem nota fiscal: cancele a nota antes de excluir.");
      const b = await receita(); await nota(b.ps[2].id, "PROCESSANDO");
      expect((await receber(b.l.id)).json.erro).toMatch(/^Parcela 3\/3: tem nota fiscal\./);
      await intactaR([...a.ids, ...b.ids]);
      const c = await receita(); await nota(c.l.id, "REJEITADO");
      expect((await receber(c.l.id)).status).toBe(200);
    });

    it("recusa com recebimento conciliado", async () => {
      const { l, ps, ids } = await receita({ status: "RECEBIDO", valorRecebido: 100 });
      const r = await prisma.contaReceberRecebimento.create({ data: { empresaId: "e1", contaReceberId: ps[1].id, valor: 100, data: D("2026-05-10") } });
      await conciliar({ recebimentoId: r.id });
      expect((await receber(l.id)).json.erro).toMatch(/^Parcela 2\/3: recebimento conciliado com o extrato do banco\./);
      await intactaR(ids);
    });

    it("recusa o que nasceu de contrato, orçamento ou fatura", async () => {
      const ct = await prisma.contrato.findFirst() ?? null;
      expect(ct).toBeNull();
      const { impedeLancamentoReceber } = await import("@/lib/financeiro/excluir-lancamento");
      const base = { status: "PARCELADO" };
      expect(impedeLancamentoReceber({ ...base, contratoId: "x" })).toMatch(/vem de contrato/);
      expect(impedeLancamentoReceber({ ...base, orcamentoId: "x" })).toMatch(/vem de orçamento/);
      expect(impedeLancamentoReceber({ ...base, medicaoId: "x" })).toMatch(/vem de fatura/);
      expect(impedeLancamentoReceber({ ...base, projetoMedicaoId: "x" })).toMatch(/vem de obra/);
      expect(impedeLancamentoReceber({ ...base, renegociacao: true })).toMatch(/vem de renegociação/);
      expect(impedeLancamentoReceber(base)).toBeNull();
    });

    it("outra empresa não acha; sem a permissão, 403", async () => {
      const { l, ids } = await receita();
      como("e2");
      expect((await receber(l.id)).status).toBe(404);
      expect((await chamar("contas-receber/[id]/exclusao", "GET", l.id)).status).toBe(404);
      como("e1", ["financeiro", "contasReceber"]);
      expect((await receber(l.id)).status).toBe(403);
      expect((await chamar("contas-receber/[id]/exclusao", "GET", l.id)).status).toBe(403);
      await intactaR(ids);
    });
  });

  describe("despesa", () => {
    it("de qualquer parcela, tira todas, com o motivo e um evento em cada; some da lista, da busca e do detalhe", async () => {
      const { ps, ids } = await despesa({ status: "CANCELADO", motivoCancelamento: "Desconto do fornecedor" });
      const previa = await chamar("contas-pagar/[id]/exclusao", "GET", ps[2].id, undefined, "?lancamento=1");
      expect(previa.json).toMatchObject({ numero: ps[0].numero, valor: 300, impede: null });
      expect(await pagar(ps[2].id)).toMatchObject({ status: 200, json: { ok: true, contas: 3 } });
      expect((await contasP(ids)).map((c: any) => [c.status, c.motivoCancelamento])).toEqual([["CANCELADO", MOTIVO.motivo], ["CANCELADO", "Desconto do fornecedor"], ["CANCELADO", MOTIVO.motivo]]);
      expect(await eventosP(ids)).toHaveLength(3);

      const { whereContasPagar } = await import("@/lib/listas/filtros");
      for (const sp of [{}, { cancelados: "1" }, { status: "CANCELADO" }]) expect(await prisma.contaPagar.count({ where: { AND: [whereContasPagar("e1", sp as any), { id: { in: ids } }] } })).toBe(0);
      expect((await chamar("contas-pagar/[id]/detalhe", "GET", ps[0].id)).status).toBe(404);
      const { buscarNoTopo } = await import("@/lib/busca/global-server") as any;
      if (buscarNoTopo) expect(JSON.stringify(await buscarNoTopo({ ...sessao.atual.user }, "Reforma"))).not.toContain(ps[0].id);
      expect(await chamar("contas-pagar/[id]/reabrir", "POST", ps[0].id)).toMatchObject({ status: 409, json: { erro: "A conta foi excluída." } });
      const { historicoDaEmpresa } = await import("@/lib/financeiro/historico-server");
      expect((await historicoDaEmpresa("e1", {}) as any[]).filter((h) => h.fonte === "despesa-evento" && h.acao.startsWith("Excluiu a despesa “Reforma"))).toHaveLength(3);
      expect((await pagar(ps[0].id)).status).toBe(409);
      expect(await eventosP(ids)).toHaveLength(3);
    });

    it("clique duplo por parcelas diferentes: um exclui, o outro é recusado", async () => {
      const { ps, ids } = await despesa();
      const r = await Promise.all([pagar(ps[0].id), pagar(ps[2].id)]);
      expect(r.map((x) => x.status).sort()).toEqual([200, 409]);
      expect(await eventosP(ids)).toHaveLength(3);
    });

    it("recusa com pagamento, conciliação, despesa de campo, folha e compra, dizendo a parcela", async () => {
      const paga = await despesa({ status: "PAGO_PARCIAL", valorPago: 40, saldoRestante: 60 });
      expect((await pagar(paga.ps[0].id)).json.erro).toMatch(/^Parcela 2\/3: já tem pagamento\./);
      const pg = await prisma.pagamentoContaPagar.create({ data: { contaPagarId: paga.ps[1].id, valor: 40, dataPagamento: D("2026-05-10") } });
      await conciliar({ pagamentoId: pg.id });
      expect((await pagar(paga.ps[0].id)).json.erro).toMatch(/^Parcela 2\/3: pagamento conciliado/);
      const campo = await despesa({ reembolsoTipo: "TECNICO" });
      expect((await pagar(campo.ps[0].id)).json.erro).toMatch(/^Parcela 2\/3: vem de despesa de campo/);
      const folha = await despesa();
      await prisma.contaPagarEvento.create({ data: { empresaId: "e1", contaPagarId: folha.ps[2].id, tipo: "FOLHA" } });
      expect((await pagar(folha.ps[0].id)).json.erro).toMatch(/^Parcela 3\/3: vem da folha/);
      const { impedeContaPagar } = await import("@/lib/financeiro/excluir-lancamento");
      expect(impedeContaPagar({ status: "PENDENTE", deCompra: true })).toMatch(/^vem de compra/);
      expect(impedeContaPagar({ status: "PENDENTE", deNotaRecebida: true })).toMatch(/^vem de nota fiscal recebida/);
      const ids = [...paga.ids, ...campo.ids, ...folha.ids];
      expect(await eventosP(ids)).toHaveLength(0);
      expect((await contasP(ids)).some((c: any) => c.status === "CANCELADO")).toBe(false);
    });

    it("a cancelada à mão sai; a em aberto pede para cancelar antes; a paga antes, com o pagamento estornado, sai", async () => {
      const nova = (extra: Record<string, unknown> = {}) => prisma.contaPagar.create({ data: { empresaId: "e1", numero: `CP-${++n}`, fornecedor: "Internet", descricao: "Internet", valorTotal: 90, saldoRestante: 90, dataVencimento: D(DIAS[0]), ...extra } });
      const aberta = await nova(), cancelada = await nova({ status: "CANCELADO", motivoCancelamento: "Em duplicidade" });
      expect(await pagarUma(aberta.id)).toMatchObject({ status: 409, json: { erro: "Cancele a conta antes de excluir." } });
      expect((await pagarUma(cancelada.id, { motivo: "x" })).status).toBe(400);
      expect(await pagarUma(cancelada.id)).toMatchObject({ status: 200, json: { contas: 1 } });
      expect((await prisma.contaPagar.findUnique({ where: { id: cancelada.id } })).motivoCancelamento).toBe("Em duplicidade");
      expect((await eventosP([cancelada.id]))[0].detalhe).toContain(MOTIVO.motivo);
      expect(await pagarUma(cancelada.id)).toMatchObject({ status: 409, json: { erro: "Esta conta já foi excluída. Atualize a página." } });
      const estornada = await nova({ status: "CANCELADO" });
      await prisma.pagamentoContaPagar.create({ data: { contaPagarId: estornada.id, valor: 90, dataPagamento: D("2026-05-10"), estornadoEm: new Date() } });
      expect((await pagarUma(estornada.id)).status).toBe(200);
      const campo = await nova({ status: "CANCELADO", reembolsoTipo: "TECNICO" });
      expect((await pagarUma(campo.id)).json.erro).toBe("A conta vem de despesa de campo da OS. Desaprove a despesa na OS.");
    });

    it("a avulsa em aberto sai de vez pelo Excluir lançamento (Extrato e Competência), com as mesmas travas", async () => {
      const nova = (extra: Record<string, unknown> = {}) => prisma.contaPagar.create({ data: { empresaId: "e1", numero: `CP-${++n}`, fornecedor: "Internet", descricao: "Internet", valorTotal: 90, saldoRestante: 90, dataVencimento: D(DIAS[0]), ...extra } });
      const aberta = await nova();
      expect((await chamar("contas-pagar/[id]/exclusao", "GET", aberta.id, undefined, "?lancamento=1")).json).toMatchObject({ numero: aberta.numero, valor: 90, parcelas: [], impede: null });
      const r = await Promise.all([pagar(aberta.id), pagar(aberta.id)]);
      expect(r.map((x) => x.status).sort()).toEqual([200, 409]);
      expect(await prisma.contaPagar.findUnique({ where: { id: aberta.id } })).toMatchObject({ status: "CANCELADO", motivoCancelamento: MOTIVO.motivo });
      expect(await eventosP([aberta.id])).toHaveLength(1);
      expect((await chamar("contas-pagar/[id]/detalhe", "GET", aberta.id)).status).toBe(404);

      const paga = await nova({ status: "PAGO_TOTAL", valorPago: 90, saldoRestante: 0 });
      expect((await pagar(paga.id)).json.erro).toBe("A conta já tem pagamento. Estorne antes de excluir.");
      const pg = await prisma.pagamentoContaPagar.create({ data: { contaPagarId: paga.id, valor: 90, dataPagamento: D("2026-05-10") } });
      await conciliar({ pagamentoId: pg.id });
      expect((await pagar(paga.id)).json.erro).toMatch(/pagamento conciliado com o extrato do banco/);
      const campo = await nova({ reembolsoTipo: "TECNICO" });
      expect((await pagar(campo.id)).json.erro).toMatch(/^A conta vem de despesa de campo/);
      // O adiantamento que a folha já descontou, como no Cancelar
      const vale = await nova();
      const pessoa = await prisma.tecnico.create({ data: { empresaId: "e1", nome: "Caio Lima", cpf: "111.222.333-44", telefone: "11999990000" } });
      await prisma.folhaVale.create({ data: {
        empresaId: "e1", colaboradorId: pessoa.id, contaPagarId: vale.id, data: D("2026-05-10"), competencia: "2026-05", criadoPorNome: "Ana Souza",
        descontos: { create: { empresaId: "e1", colaboradorId: pessoa.id, competencia: "2026-05", valor: 90 } },
      } });
      expect((await pagar(vale.id)).json.erro).toMatch(/já descontado na folha/);
      expect(await eventosP([paga.id, campo.id, vale.id])).toHaveLength(0);
    });

    it("Excluir em lote: a avulsa sai de vez; paga, parcela e despesa de campo ficam, com o motivo", async () => {
      const nova = (extra: Record<string, unknown> = {}) => prisma.contaPagar.create({ data: { empresaId: "e1", numero: `CP-${++n}`, fornecedor: "Internet", descricao: "Internet", valorTotal: 90, saldoRestante: 90, dataVencimento: D(DIAS[0]), ...extra } });
      const [aberta, cancelada, paga, campo] = [await nova(), await nova({ status: "CANCELADO", motivoCancelamento: "Repetida" }), await nova({ status: "PAGO_TOTAL", valorPago: 90, saldoRestante: 0 }), await nova({ reembolsoTipo: "TECNICO" })];
      const { ids } = await despesa();
      const r = await chamar("contas-pagar/lote", "POST", "", { acao: "excluir", ids: [aberta.id, cancelada.id, paga.id, campo.id, ids[1]] });
      expect(r.status).toBe(200);
      expect(r.json.feitas.map((f: any) => [f.id, f.detalhe])).toEqual([[aberta.id, "Excluída"], [cancelada.id, "Excluída"]]);
      const motivos = Object.fromEntries(r.json.ignoradas.map((i: any) => [i.id, i.motivo]));
      expect(motivos[paga.id]).toBe("Despesa paga: estorne o pagamento antes.");
      expect(motivos[ids[1]]).toBe("Parcela: exclua o lançamento parcelado inteiro ou use Cancelar.");
      expect(motivos[campo.id]).toMatch(/^A conta vem de despesa de campo/);
      expect((await eventosP([aberta.id, cancelada.id])).every((e: any) => e.detalhe.includes("Ação em lote"))).toBe(true);
      expect(await eventosP([aberta.id, cancelada.id])).toHaveLength(2);
      expect(await eventosP([paga.id, campo.id, ...ids])).toHaveLength(0);
    });

    it("o detalhe diz a baixa conciliada (receita e despesa): o Editar abre só com a descrição e os anexos", async () => {
      const cp = await prisma.contaPagar.create({ data: { empresaId: "e1", numero: `CP-${++n}`, fornecedor: "Internet", descricao: "Internet", valorTotal: 90, valorPago: 90, saldoRestante: 0, status: "PAGO_TOTAL", dataVencimento: D(DIAS[0]) } });
      const pg = await prisma.pagamentoContaPagar.create({ data: { contaPagarId: cp.id, valor: 90, dataPagamento: D("2026-05-10") } });
      const cr = await prisma.contaReceber.create({ data: { empresaId: "e1", clienteId: "c1", numero: `CR-${++n}`, descricao: "Limpeza", valor: 100, valorRecebido: 100, status: "RECEBIDO", dataVencimento: D(DIAS[0]) } });
      const rc = await prisma.contaReceberRecebimento.create({ data: { empresaId: "e1", contaReceberId: cr.id, valor: 100, data: D("2026-05-10"), origem: "MANUAL" } });
      const daPagar = async () => (await chamar("contas-pagar/[id]/detalhe", "GET", cp.id)).json.baixaConciliadaId;
      const daReceber = async () => (await chamar("contas-receber/[id]", "GET", cr.id)).json.baixaConciliadaId;
      expect([await daPagar(), await daReceber()]).toEqual([null, null]);
      await conciliar({ pagamentoId: pg.id });
      await conciliar({ recebimentoId: rc.id });
      expect([await daPagar(), await daReceber()]).toEqual([pg.id, rc.id]);
    });

    it("Reabrir e Excluir ao mesmo tempo: a excluída não volta a valer", async () => {
      const c = await prisma.contaPagar.create({ data: { empresaId: "e1", numero: `CP-${++n}`, fornecedor: "Luz", descricao: "Luz", valorTotal: 90, saldoRestante: 90, status: "CANCELADO", dataVencimento: D(DIAS[0]) } });
      const [r, e] = await Promise.all([chamar("contas-pagar/[id]/reabrir", "POST", c.id), pagarUma(c.id)]);
      expect([r.status, e.status].sort()).toEqual([200, 409]);
      const depois = await prisma.contaPagar.findUnique({ where: { id: c.id } });
      expect(depois.status === "CANCELADO").toBe(e.status === 200);
    });

    it("a ocorrência da repetição excluída não volta quando a repetição é retomada", async () => {
      const { competenciaCorrente, retomarRecorrencia } = await import("@/lib/financeiro/conta-pagar-recorrencia-server");
      const { ano, mes } = competenciaCorrente();
      const regra = await prisma.contaPagarRecorrencia.create({ data: { empresaId: "e1", descricao: "Aluguel", favorecidoNome: "Imobiliária", diaVencimento: 28, valor: 500, inicioAno: ano, inicioMes: mes, fimAno: ano, fimMes: mes, situacao: "PAUSADA" } });
      const c = await prisma.contaPagar.create({ data: {
        empresaId: "e1", numero: `CP-${++n}`, fornecedor: "Imobiliária", descricao: "Aluguel", valorTotal: 500, saldoRestante: 500, status: "CANCELADO", observacao: "Despesa recorrente pausada: esta ocorrência não será cobrada.",
        dataVencimento: new Date(Date.UTC(ano, mes - 1, 28)), recorrenciaId: regra.id, refAno: ano, refMes: mes, recorrenciaNumero: 1,
      } });
      expect((await pagarUma(c.id)).status).toBe(200);
      await retomarRecorrencia("e1", regra.id, "uA");
      expect((await prisma.contaPagar.findMany({ where: { recorrenciaId: regra.id } })).map((x: any) => [x.id, x.status])).toEqual([[c.id, "CANCELADO"]]);
    });

    it("parcela de folha no lançamento: sem Custo de pessoal, não mostra o valor dela nem exclui; com a permissão, segue", async () => {
      const cat = await prisma.categoriaFinanceira.create({ data: { empresaId: "e1", nome: "Salários", tipo: "DESPESA", codigo: "4.03.01" } });
      const { ps, ids } = await despesa({ categoriaId: cat.id, valorTotal: 777, saldoRestante: 777 });
      await prisma.contaPagarAnexo.create({ data: { empresaId: "e1", contaPagarId: ps[0].id, nome: "contrato.pdf", tipo: "application/pdf", tamanho: 1 } });
      const parcelas = async (id: string) => { const r = await chamar("contas-pagar/[id]/detalhe", "GET", id); expect(r.status).toBe(200); return r.json; };
      como("e1", ["financeiro", "folha"]);
      const previa = await chamar("contas-pagar/[id]/exclusao", "GET", ps[0].id, undefined, "?lancamento=1");
      expect(previa.status).toBe(403);
      expect(JSON.stringify(previa.json)).not.toContain("777");
      expect((await pagar(ps[0].id)).status).toBe(403);
      expect(await eventosP(ids)).toHaveLength(0);
      expect((await parcelas(ps[0].id)).parcelas.map((p: any) => p.id)).toEqual([ps[0].id, ps[2].id]);
      expect((await parcelas(ps[2].id)).anexos).toHaveLength(1);
      // O lançamento é a parcela de folha: o anexo dele também não aparece nas irmãs
      await prisma.contaPagar.update({ where: { id: ps[0].id }, data: { categoriaId: cat.id } });
      expect((await parcelas(ps[2].id)).anexos).toHaveLength(0);
      // Clonar leva o lançamento inteiro (valor e parcelas): a parcela de folha barra a cópia
      const { recusaFolhaDoLancamento } = await import("@/lib/financeiro/sigilo-folha-server");
      expect((await recusaFolhaDoLancamento(sessao.atual.user, ps[2].id))?.status).toBe(403);
      // O "a pagar" da ficha é a soma de um favorecido só: a folha fica de fora
      const { aPagarDoCadastro } = await import("@/lib/clientes/a-pagar-server");
      await prisma.fornecedor.create({ data: { id: "fSocio", empresaId: "e1", nome: "Sócio" } });
      await prisma.contaPagar.updateMany({ where: { id: { in: ids } }, data: { fornecedorId: "fSocio", dataVencimento: D("2026-01-10") } });
      expect((await aPagarDoCadastro(sessao.atual.user, "fSocio"))?.vencido).toBe(100);
      como();
      expect((await parcelas(ps[2].id)).parcelas).toHaveLength(3);
      expect((await aPagarDoCadastro(sessao.atual.user, "fSocio"))?.vencido).toBe(977);
      expect(await recusaFolhaDoLancamento(sessao.atual.user, ps[2].id)).toBeNull();
      expect((await pagar(ps[2].id)).status).toBe(200);
      expect(await eventosP(ids)).toHaveLength(3);
    });

    it("outra empresa não acha; sem a permissão, 403", async () => {
      const { ps, ids } = await despesa();
      como("e2");
      expect((await pagar(ps[0].id)).status).toBe(404);
      como("e1", ["financeiro", "fluxoCaixa"]);
      expect((await pagar(ps[0].id)).status).toBe(403);
      expect((await chamar("contas-pagar/[id]/exclusao", "GET", ps[0].id)).status).toBe(403);
      expect(await eventosP(ids)).toHaveLength(0);
    });
  });

  it("mês fechado: recusa a receita e a despesa do mês; as parcelas todas canceladas podem sair", async () => {
    const mes = { dataCompetencia: D("2026-03-10") };
    const r = await receita({}, mes), d = await despesa({}, mes);
    const canceladas = await despesa({}, { ...mes, status: "CANCELADO" });
    await prisma.financeiroFechamento.create({ data: { empresaId: "e1", competencia: "2026-03", acao: "FECHAR", usuarioNome: "Ana Souza" } });
    expect((await receber(r.l.id)).json.erro).toMatch(/^Março.* está fechado/i);
    expect((await pagar(d.ps[0].id)).json.erro).toMatch(/^Março.* está fechado/i);
    await intactaR(r.ids);
    expect(await eventosP(d.ids)).toHaveLength(0);
    expect((await pagar(canceladas.ps[0].id)).status).toBe(200);
  });
});
