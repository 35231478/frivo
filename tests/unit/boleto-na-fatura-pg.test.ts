/**
 * "Emitir boleto" na fatura (medição), PostgreSQL real e rota real (o Inter e o Resend são simulados):
 *  - emite o boleto de cada cobrança em aberto (parcelas inclusive) e a fatura vai a "Boleto gerado";
 *  - cobrança que já tem boleto não ganha outro; recebida ou cancelada fica de fora;
 *  - sem nota fiscal, sem cobrança em aberto, sem permissão ou de outra empresa: recusa, sem chamar o banco;
 *  - parou no meio: a mensagem diz o que já saiu;
 *  - a fatura da OS sai sem a nota, com a confirmação da pessoa; a que não saiu volta a prevista.
 *   PG_TESTE_URL=postgresql://ci:ci@localhost:5432/ci npx vitest run tests/unit/boleto-na-fatura-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais, permissoesVazias } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_boleto_fatura_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
const inter = vi.hoisted(() => ({ n: 0, falharNa: 0 }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("resend", () => ({ Resend: class { emails = { send: async () => ({ data: { id: "x" } }) }; } }));
vi.mock("@/lib/inter-api", () => ({
  carregarConfigInter: vi.fn(async () => ({ ativo: true, config: {} })),
  emitirBoletoInter: vi.fn(async () => {
    if (inter.falharNa && inter.n + 1 === inter.falharNa) { inter.falharNa = 0; throw new Error("Banco fora do ar"); }
    return { codigoSolicitacao: `cs-${++inter.n}`, nossoNumero: `nn-${inter.n}`, codigoBarras: "0779", linhaDigitavel: "07790 LINHA", pixCopiaECola: null };
  }),
  baixarPdfBoletoInter: vi.fn(async () => `data:application/pdf;base64,${Buffer.from("%PDF").toString("base64")}`),
  consultarBoletoInter: vi.fn(async () => ({ cobranca: { situacao: "A_RECEBER" }, boleto: {} })),
  cancelarBoletoInter: vi.fn(async () => {}),
}));

const logar = (permissoes = permissoesTotais(), empresaId = "e1") => {
  sessao.atual = { user: { id: "uA", name: "Ana", email: "ana@x.com", empresaId, role: "OPERADOR", permissoes, tecnicoId: null } };
};
async function emitir(id: string, corpo?: unknown) {
  const mod = await import("@/app/api/medicoes/[id]/boleto/route");
  const res: Response = await mod.POST(new NextRequest("http://localhost/api/x", { method: "POST", ...(corpo !== undefined && { body: JSON.stringify(corpo) }) }), { params: Promise.resolve({ id }) });
  return { status: res.status, json: await res.json().catch(() => null) };
}

vi.setConfig({ testTimeout: 90_000 });

describe.skipIf(!URL_PG)("Emitir boleto na fatura (PostgreSQL real)", () => {
  let prisma: any;
  let n = 0;
  const fatura = async (status: string, cobrancas: Record<string, unknown>[]) => {
    const id = `m${++n}`;
    await prisma.medicao.create({ data: { id, empresaId: "e1", clienteId: "c1", numero: `MED-${n}`, tokenPublico: `tk-${n}`, status } });
    const base = { empresaId: "e1", clienteId: "c1", descricao: "Fatura", valor: 500, status: "A_RECEBER", dataVencimento: new Date("2026-12-20T00:00:00Z") };
    if (cobrancas.length === 1) {
      await prisma.contaReceber.create({ data: { ...base, id: `${id}-c1`, numero: `CR-${n}1`, medicaoId: id, ...cobrancas[0] } });
      return id;
    }
    // Faturada em parcelas: o lançamento da fatura (PARCELADO) e uma conta por parcela
    await prisma.contaReceber.create({ data: { ...base, id: `${id}-l`, numero: `CR-${n}0`, medicaoId: id, status: "PARCELADO", valor: 500 * cobrancas.length } });
    let k = 0;
    for (const c of cobrancas) {
      k++;
      await prisma.contaReceber.create({ data: { ...base, id: `${id}-c${k}`, numero: `CR-${n}${k}`, lancamentoId: `${id}-l`, parcelaNumero: k, parcelaTotal: cobrancas.length, ...c } });
    }
    return id;
  };
  const contas = (medicaoId: string) => prisma.contaReceber.findMany({
    where: { OR: [{ medicaoId, status: { not: "PARCELADO" } }, { lancamento: { medicaoId } }] }, orderBy: { numero: "asc" }, select: { numero: true, boletoId: true, boletoStatus: true },
  });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    for (const sql of ["2026-11-14_faturamento_travas_retencoes.sql", "2026-11-16_faturar_avulso.sql", "2026-11-18_contas_receber_parcelas.sql", "2027-05-09_recebimento_juros_desconto.sql"]) {
      execFileSync("psql", [URL_PG!, "-v", "ON_ERROR_STOP=1", "-q", "--single-transaction", "-f", path.join(RAIZ, "prisma/sql", sql)], {
        env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA} --client_min_messages=warning` }, stdio: "pipe",
      });
    }
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await import("@/app/api/medicoes/[id]/boleto/route");
    await prisma.empresa.createMany({ data: [{ id: "e1", nome: "Clima Total", cnpj: "12345678000190", email: "e@x.com" }, { id: "e2", nome: "Outra", cnpj: "98765432000110", email: "o@x.com" }] });
    await prisma.usuario.create({ data: { id: "uA", empresaId: "e1", nome: "Ana", email: "ana@x.com", senha: "x" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Hospital", cpfCnpj: "11222333000181", email: "fin@hospital.com", cep: "74000000", endereco: "Rua 1", cidade: "Goiânia", estado: "GO" } });
    await prisma.integracaoInter.create({ data: { empresaId: "e1", ativo: true } });
  }, 240_000);

  beforeEach(() => { inter.n = 0; inter.falharNa = 0; logar(); });

  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  it("emite o boleto de cada cobrança em aberto e a fatura vai a Boleto gerado", async () => {
    const id = await fatura("NF_EMITIDA", [{}, {}, { status: "RECEBIDO" }, { status: "CANCELADO" }]);
    const r = await emitir(id);
    expect(r.status).toBe(201);
    expect(r.json.emitidas).toEqual([`CR-${n}1`, `CR-${n}2`]);
    expect(inter.n).toBe(2);
    const cs = await contas(id);
    expect(cs.map((c: any) => c.boletoStatus)).toEqual(["EMITIDO", "EMITIDO", null, null]);
    expect((await prisma.medicao.findUnique({ where: { id } })).status).toBe("BOLETO_GERADO");
  });

  it("cobrança que já tem boleto não ganha outro", async () => {
    const id = await fatura("NF_EMITIDA", [{ boletoId: "cs-antigo", boletoStatus: "EMITIDO" }, {}]);
    const r = await emitir(id);
    expect(r.status).toBe(201);
    expect(r.json).toMatchObject({ emitidas: [`CR-${n}2`], jaTinham: [`CR-${n}1`] });
    expect((await contas(id))[0].boletoId).toBe("cs-antigo");
    // De novo: nada a emitir, sem chamar o banco
    inter.n = 0;
    const de_novo = await emitir(id);
    expect(de_novo.status).toBe(200);
    expect(de_novo.json.emitidas).toEqual([]);
    expect(inter.n).toBe(0);
  });

  it("sem nota fiscal ou sem cobrança em aberto: recusa, sem chamar o banco", async () => {
    const semNf = await fatura("APROVADA", [{}]);
    const r1 = await emitir(semNf);
    expect(r1.status).toBe(400);
    expect(r1.json.erro).toContain("nota fiscal");
    const paga = await fatura("NF_EMITIDA", [{ status: "RECEBIDO" }]);
    expect((await emitir(paga)).status).toBe(400);
    expect(inter.n).toBe(0);
    expect((await prisma.medicao.findUnique({ where: { id: paga } })).status).toBe("NF_EMITIDA");
  });

  it("sem a permissão de contas a receber ou de outra empresa: recusa", async () => {
    const id = await fatura("NF_EMITIDA", [{}]);
    logar(permissoesVazias());
    expect((await emitir(id)).status).toBe(403);
    logar(permissoesTotais(), "e2");
    expect((await emitir(id)).status).toBe(404);
    expect(inter.n).toBe(0);
  });

  it("parou no meio: a mensagem diz o que já saiu, e a fatura não muda de passo", async () => {
    const id = await fatura("NF_EMITIDA", [{}, {}]);
    inter.falharNa = 2;
    const r = await emitir(id);
    expect(r.status).toBe(502);
    expect(r.json.erro).toContain(`Já emitidos: CR-${n}1`);
    expect((await contas(id)).map((c: any) => c.boletoStatus)).toEqual(["EMITIDO", null]);
    expect((await prisma.medicao.findUnique({ where: { id } })).status).toBe("NF_EMITIDA");
  });

  describe("fatura da OS, antes da nota", () => {
    const daOs = async (cobrancas: Record<string, unknown>[], o: { avulsa?: boolean; item?: Record<string, unknown> } = {}) => {
      const id = await fatura("PC_RECEBIDO", cobrancas.map((c) => ({ status: "PREVISTO", ...c })));
      await prisma.ordemServico.upsert({ where: { id: "os1" }, update: {}, create: { id: "os1", empresaId: "e1", clienteId: "c1", numero: "OS-1", descricao: "Split", criadoPorId: "uA" } });
      await prisma.medicao.update({ where: { id }, data: { avulsa: o.avulsa ?? true, itens: { create: { tipo: "SERVICO", descricao: "Serviço", quantidade: 1, valorUnitario: 500, valorTotal: 500, ...(o.item ?? { ordemServicoId: "os1" }) } } } });
      return id;
    };
    const situacao = async (id: string) => {
      const l = await prisma.contaReceber.findMany({ where: { OR: [{ medicaoId: id, status: { not: "PARCELADO" } }, { lancamento: { medicaoId: id } }] }, orderBy: { numero: "asc" }, include: { eventos: { orderBy: { criadoEm: "asc" } } } });
      return { fatura: (await prisma.medicao.findUnique({ where: { id } })).status, contas: l.map((c: any) => [c.status, c.boletoStatus]), eventos: l.map((c: any) => c.eventos.map((e: any) => e.tipo)) };
    };

    it("sem a confirmação, nada sai; com ela, o boleto sai e a nota continua sendo o próximo passo", async () => {
      const id = await daOs([{}]);
      const r0 = await emitir(id);
      expect([r0.status, r0.json.codigo, r0.json.erro]).toEqual([409, "SEM_NOTA", "A nota ainda não foi emitida. Confirme o boleto sem ela pela tela da fatura."]);
      expect([inter.n, await situacao(id)]).toEqual([0, { fatura: "PC_RECEBIDO", contas: [["PREVISTO", null]], eventos: [[]] }]);
      const r = await emitir(id, { semNota: { valor: 500 } });
      expect(r.status, JSON.stringify(r.json)).toBe(201);
      expect([inter.n, await situacao(id)]).toEqual([1, { fatura: "PC_RECEBIDO", contas: [["A_RECEBER", "EMITIDO"]], eventos: [["LIBERADA_SEM_NOTA", "BOLETO_EMITIDO"]] }]);
    });

    it("o valor que a tela mostrou mudou: não emite", async () => {
      const id = await daOs([{}]);
      const r = await emitir(id, { semNota: { valor: 499.99 } });
      expect([r.status, r.json.erro, inter.n]).toEqual([409, "O valor da fatura mudou. Atualize a página.", 0]);
      expect((await emitir(id, { semNota: { valor: "x" } })).status).toBe(400);
      expect((await situacao(id)).contas).toEqual([["PREVISTO", null]]);
    });

    it("parcelada, o banco cai na segunda: a primeira fica, as outras voltam a previstas e saem depois", async () => {
      const id = await daOs([{}, {}, {}]);
      inter.falharNa = 2;
      const r = await emitir(id, { semNota: { valor: 1500 } });
      expect([r.status, r.json.erro]).toEqual([502, expect.stringContaining(`Já emitidos: CR-${n}1`)]);
      const s = await situacao(id);
      expect(s.contas).toEqual([["A_RECEBER", "EMITIDO"], ["PREVISTO", null], ["PREVISTO", null]]);
      expect(s.eventos[1]).toEqual(["LIBERADA_SEM_NOTA", "REABERTA"]);
      expect((await emitir(id, { semNota: { valor: 1000 } })).json.emitidas).toEqual([`CR-${n}2`, `CR-${n}3`]);
      expect((await situacao(id)).contas.every(([a, b]: string[]) => a === "A_RECEBER" && b === "EMITIDO")).toBe(true);
    });

    it("cinco cliques ao mesmo tempo: um boleto", async () => {
      const id = await daOs([{}]);
      const r = await Promise.all([...Array(5)].map(() => emitir(id, { semNota: { valor: 500 } })));
      expect(r.filter((x) => x.status === 201), JSON.stringify(r)).toHaveLength(1);
      expect([inter.n, (await situacao(id)).contas]).toEqual([1, [["A_RECEBER", "EMITIDO"]]]);
    });

    it("contrato, orçamento sem OS e fatura à mão continuam esperando a nota", async () => {
      await prisma.orcamento.create({ data: { id: `o${n}`, nome: "Troca", empresaId: "e1", clienteId: "c1", codigo: `ORC-${n}`, tokenPublico: `to-${n}`, criadoPorId: "uA" } });
      const orc = `o${n}`;
      for (const id of [await daOs([{}], { avulsa: false }), await daOs([{}], { item: { orcamentoId: orc } }), await daOs([{}], { item: {} })]) {
        const r = await emitir(id, { semNota: { valor: 500 } });
        expect([r.status, r.json.erro]).toEqual([400, "Emita ou registre a nota fiscal antes do boleto: a cobrança só libera com a nota."]);
        expect((await situacao(id)).contas).toEqual([["PREVISTO", null]]);
      }
      expect(inter.n).toBe(0);
    });

    it("recebida com o boleto no banco e estornada: a conta volta a receber, e a fatura a esperar a nota", async () => {
      const id = await daOs([{}]);
      await emitir(id, { semNota: { valor: 500 } });
      const conta = (await prisma.contaReceber.findFirst({ where: { medicaoId: id } })).id;
      const { registrarRecebimento } = await import("@/lib/financeiro/parcelas-server");
      await prisma.$transaction((tx: any) => registrarRecebimento(tx, { empresaId: "e1", contaId: conta, valor: 500, data: new Date("2026-12-10T12:00:00Z"), origem: "MANUAL" } as any));
      expect((await situacao(id)).fatura).toBe("PAGO");
      const { estornarRecebimento } = await import("@/lib/financeiro/perda-estorno-server");
      const rec = await prisma.contaReceberRecebimento.findFirst({ where: { contaReceberId: conta } });
      await prisma.$transaction((tx: any) => estornarRecebimento(tx, { empresaId: "e1", contaId: conta, recebimentoId: rec.id, motivo: "Pix devolvido ao cliente" } as any));
      expect(await situacao(id)).toMatchObject({ fatura: "PC_RECEBIDO", contas: [["A_RECEBER", "EMITIDO"]] });
    });
  });
});
