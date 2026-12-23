/**
 * Decisões D7, D8 e D9 (medição) num PostgreSQL real (schema descartável), pelas rotas de verdade.
 *
 *  - D7 (F13): pagamento só depois da aprovação do cliente. Rascunho e "aguardando aprovação" recusam
 *    REGISTRAR_PAGAMENTO com mensagem clara e o banco fica IGUAL; aprovada (ou fatura avulsa, que nasce
 *    aprovada) recebe como antes, com a conta a receber baixada;
 *  - D8 (F14): enviar para aprovação continua pela ação própria (ENVIAR); a cópia do link do rascunho é só
 *    da tela (não chama a rota): o rascunho continua rascunho;
 *  - D9 (F15): excluir rascunho sem conta e sem nota apaga a medição e os itens, e nada mais. Com conta,
 *    nota (do sistema ou registrada à mão) ou fora do rascunho: 409 com a orientação de cancelar;
 *  - permissão (Financeiro › medições) e multiempresa (404 para outra empresa) nas duas rotas.
 *
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/decisoes-medicao-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";
import { MSG_PAGAMENTO_ANTES_DA_APROVACAO } from "@/lib/faturamento/fatura";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_dec_medicao_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));

const como = (permissoes: Permissoes = permissoesTotais(), empresaId = "e1") => {
  sessao.atual = { user: { id: empresaId === "e1" ? "uA" : "uB", name: "Ana Souza", email: "ana@x.com", empresaId, role: "OPERADOR", permissoes, tecnicoId: null } };
};
/** Quem vê o financeiro e mexe em contas, mas não em medições */
const SEM_MEDICOES = montarPermissoes({ financeiro: ["visualizar", "contasReceber", "fluxoCaixa"] });

async function acao(medicaoId: string, corpo: unknown) {
  const mod = await import("@/app/api/medicoes/[id]/acao/route");
  const req = new NextRequest("http://localhost/api/x", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
  const res: Response = await mod.POST(req, { params: Promise.resolve({ id: medicaoId }) });
  return { status: res.status, json: await res.json().catch(() => null) };
}
async function excluir(medicaoId: string) {
  const mod = await import("@/app/api/medicoes/[id]/route");
  const res: Response = await mod.DELETE(new NextRequest("http://localhost/api/x", { method: "DELETE" }), { params: Promise.resolve({ id: medicaoId }) });
  return { status: res.status, json: await res.json().catch(() => null) };
}
const pagar = (id: string) => acao(id, { acao: "REGISTRAR_PAGAMENTO", dataPagamento: "2026-11-15", contaBancariaId: "cb1", formaPagamento: "PIX" });

describe.skipIf(!URL_PG)("Decisões D7 a D9: medição (PostgreSQL real)", () => {
  let prisma: any;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total", cnpj: "12.345.678/0001-90", email: "e@x.com" },
      { id: "e2", nome: "Outra Refrigeração", cnpj: "98.765.432/0001-10", email: "o@x.com" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana Souza", email: "ana@x.com", senha: "x" },
      { id: "uB", empresaId: "e2", nome: "Beto Lima", email: "beto@x.com", senha: "x" },
    ] });
    await prisma.contaBancaria.create({ data: { id: "cb1", empresaId: "e1", nome: "Banco Exemplo" } });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Hospital Santa Clara", cpfCnpj: "1", email: "contas@hsc.com" },
      { id: "cE2", empresaId: "e2", nome: "Clínica Bela Vista", cpfCnpj: "2" },
    ] });
    await prisma.contrato.create({ data: {
      id: "ct1", empresaId: "e1", clienteId: "c1", numero: "CT-1", tipo: "MANUTENCAO_PREVENTIVA", valorMensal: 8400,
      dataInicio: new Date("2026-01-01T12:00:00Z"), diaVencimento: 10,
    } });
    await prisma.ordemServico.create({ data: { id: "os1", empresaId: "e1", numero: "OS-0001", clienteId: "c1", criadoPorId: "uA", descricao: "Manutenção do chiller" } });
  }, 240_000);

  afterAll(async () => {
    if (!URL_PG) return;
    await prisma.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma.$disconnect();
  });

  beforeEach(async () => {
    // limpa o faturamento do teste anterior (e o que aponta para ele: itens, NF, relatório, execução, baixas)
    await prisma.$executeRawUnsafe(`TRUNCATE "${SCHEMA}".medicoes, "${SCHEMA}".contas_receber, "${SCHEMA}".notas_fiscais CASCADE`);
    como();
  });

  /** Uma medição de teste, com um item ligado à OS */
  const criar = (id: string, extra: Record<string, unknown> = {}, empresaId = "e1") => prisma.medicao.create({
    data: {
      id, empresaId, clienteId: empresaId === "e1" ? "c1" : "cE2", numero: `MED-${id}`, tipo: "MENSAL_FIXO", mes: 11, ano: 2026,
      valorTotal: 8400, valorLiquido: 8400, tokenPublico: `tok-${id}`, ...extra,
      itens: { create: [{ tipo: "SERVICO", descricao: "Manutenção mensal", quantidade: 1, valorUnitario: 8400, valorTotal: 8400, ordem: 0, ...(empresaId === "e1" ? { ordemServicoId: "os1" } : {}) }] },
    },
  });
  const contaDe = (id: string, medicaoId: string, status = "PREVISTO") => prisma.contaReceber.create({
    data: { id, empresaId: "e1", clienteId: "c1", medicaoId, numero: `CR-${id}`, descricao: "Medição", valor: 8400, status, dataVencimento: new Date("2026-12-10T12:00:00Z") },
  });
  /** O retrato do que o dinheiro toca: nada pode mudar numa recusa */
  const retrato = async (id: string) => {
    const m = await prisma.medicao.findUnique({ where: { id } });
    const contas = await prisma.contaReceber.findMany({ where: { medicaoId: id }, orderBy: { id: "asc" } });
    return {
      status: m?.status, pagamento: m?.dataPagamento ?? null, forma: m?.formaPagamento ?? null,
      contas: contas.map((c: any) => ({ id: c.id, status: c.status, recebido: Number(c.valorRecebido) })),
    };
  };

  /* ───────── D7: pagamento só depois da aprovação ───────── */

  describe("D7: pagamento só depois da aprovação do cliente", () => {
    it("rascunho: o pagamento é recusado com a mensagem clara, e nada muda", async () => {
      await criar("m1");
      const antes = await retrato("m1");
      const r = await pagar("m1");
      expect([r.status, r.json.erro]).toEqual([400, MSG_PAGAMENTO_ANTES_DA_APROVACAO]);
      expect(await retrato("m1")).toEqual(antes);
    });

    it("aguardando aprovação: recusado, e a conta a receber (se houver) fica como estava", async () => {
      await criar("m1", { status: "AGUARDANDO_APROVACAO", contratoId: "ct1" });
      await contaDe("cr1", "m1");
      const antes = await retrato("m1");
      const r = await pagar("m1");
      expect([r.status, r.json.erro]).toEqual([400, MSG_PAGAMENTO_ANTES_DA_APROVACAO]);
      expect(await retrato("m1")).toEqual(antes);
      expect(antes).toMatchObject({ status: "AGUARDANDO_APROVACAO", pagamento: null, contas: [{ status: "PREVISTO", recebido: 0 }] });
    });

    it("depois da aprovação manual o pagamento entra: medição paga e conta recebida", async () => {
      await criar("m1", { status: "AGUARDANDO_APROVACAO" });
      expect((await acao("m1", { acao: "APROVAR_MANUAL" })).status).toBe(200);
      const aprovada = await retrato("m1");
      expect(aprovada.contas).toHaveLength(1); // a aprovação gerou a conta a receber
      const r = await pagar("m1");
      expect([r.status, r.json]).toEqual([200, { ok: true, status: "PAGO" }]);
      const depois = await retrato("m1");
      expect([depois.status, depois.forma]).toEqual(["PAGO", "PIX"]);
      expect(depois.pagamento).toBeInstanceOf(Date);
      expect(depois.contas.map((c: { status: string; recebido: number }) => [c.status, c.recebido])).toEqual([["RECEBIDO", 8400]]);
    });

    it("D-14: data do recebimento no futuro é recusada (como no Informar recebimento), e nada muda", async () => {
      await criar("mf", { status: "APROVADA" });
      await contaDe("cr-mf", "mf", "A_RECEBER");
      const antes = await retrato("mf");
      const r = await acao("mf", { acao: "REGISTRAR_PAGAMENTO", dataPagamento: "2099-01-10", formaPagamento: "PIX" });
      expect([r.status, r.json.erro]).toEqual([400, "Data do recebimento: não pode ser uma data futura (o que ainda não foi pago fica sem esta data)."]);
      expect(await retrato("mf")).toEqual(antes);
      expect(antes.status).toBe("APROVADA");
    });

    it("todo status depois da aprovação aceita o pagamento (inclui a fatura avulsa, que nasce aprovada)", async () => {
      // A conta nasce na aprovação (QA-49: aprovada sem conta não recebe); aqui ela vem junto com a medição
      for (const status of ["APROVADA", "AGUARDANDO_PC", "PC_RECEBIDO", "NF_EMITIDA", "BOLETO_GERADO"]) {
        await criar(`m-${status}`, { status });
        await contaDe(`cr-${status}`, `m-${status}`, "A_RECEBER");
        expect((await pagar(`m-${status}`)).status, status).toBe(200);
        expect((await prisma.medicao.findUnique({ where: { id: `m-${status}` } })).status, status).toBe("PAGO");
      }
      await criar("fat", { status: "PC_RECEBIDO", avulsa: true, tipo: "ADICIONAL", dataAprovacao: new Date() });
      await contaDe("cr-fat", "fat", "A_RECEBER");
      expect((await pagar("fat")).status).toBe(200);
    });

    it("cancelada continua recusada", async () => {
      await criar("m1", { status: "CANCELADA" });
      const r = await pagar("m1");
      expect([r.status, r.json.erro]).toEqual([400, "Fatura cancelada"]);
      expect((await retrato("m1")).status).toBe("CANCELADA");
    });

    it("sem Financeiro › medições: 403; outra empresa: 404; e nada muda", async () => {
      await criar("m1", { status: "PC_RECEBIDO" });
      const antes = await retrato("m1");
      como(SEM_MEDICOES);
      expect((await pagar("m1")).status).toBe(403);
      como(permissoesTotais(), "e2");
      expect((await pagar("m1")).status).toBe(404);
      expect(await retrato("m1")).toEqual(antes);
    });
  });

  /* ───────── D8: enviar continua pela ação própria ───────── */

  describe("D8: copiar não envia; enviar continua pela ação própria", () => {
    it("o rascunho só muda de status pela ação ENVIAR (a cópia do link não chama a rota)", async () => {
      await criar("m1");
      // nada além da ação de envio leva o rascunho a "aguardando aprovação": sem chamada, segue rascunho
      expect((await retrato("m1")).status).toBe("RASCUNHO");
      const r = await acao("m1", { acao: "ENVIAR" });
      expect(r.status).toBe(200);
      expect(r.json.publicUrl).toContain("/medicao/tok-m1");
      expect((await retrato("m1")).status).toBe("AGUARDANDO_APROVACAO");
    });
  });

  /* ───────── Varredura FIN-40 e FIN-41: o envio recusado deixa o rascunho como estava ───────── */

  describe("FIN-40 e FIN-41: o envio confere tudo antes de mudar o status", () => {
    it("sem o contato do canal escolhido: 400, nada sai e o rascunho continua rascunho", async () => {
      await criar("m1");
      // c1 tem e-mail e não tem WhatsApp
      const r = await acao("m1", { acao: "ENVIAR", canal: "whatsapp" });
      expect([r.status, r.json.erro]).toEqual([400, "Cliente sem WhatsApp de faturamento. Preencha no cadastro do cliente para enviar a medição."]);
      expect((await retrato("m1")).status).toBe("RASCUNHO");
      const e = await acao("m1", { acao: "ENVIAR", canal: "email" });
      expect(e.status).toBe(200);
      expect(e.json.mailtoUrl).toContain("mailto:contas%40hsc.com");
      expect((await retrato("m1")).status).toBe("AGUARDANDO_APROVACAO");
    });

    it("a mensagem pronta diz fatura para a avulsa e medição para a do contrato", async () => {
      await criar("av1", { avulsa: true });
      await criar("md1");
      const texto = async (id: string) => decodeURIComponent((await acao(id, { acao: "ENVIAR", canal: "email" })).json.mailtoUrl);
      const avulsa = await texto("av1");
      expect(avulsa).toContain("Segue a fatura nº av1:");
      expect(avulsa).not.toMatch(/medição|aprovação/i);
      expect(await texto("md1")).toContain("Segue a medição MED-md1 para avaliação e aprovação:");
    });

    it("sem e-mail: 400 com a mesma regra", async () => {
      await criar("m2", { clienteId: "c1" });
      await prisma.cliente.update({ where: { id: "c1" }, data: { email: null } });
      try {
        const r = await acao("m2", { acao: "ENVIAR", canal: "email" });
        expect([r.status, r.json.erro]).toEqual([400, "Cliente sem e-mail de faturamento. Preencha no cadastro do cliente para enviar a medição."]);
        expect((await retrato("m2")).status).toBe("RASCUNHO");
      } finally {
        await prisma.cliente.update({ where: { id: "c1" }, data: { email: "contas@hsc.com" } });
      }
    });

    it("sem itens ou com valor zero: 400 e o rascunho fica", async () => {
      await prisma.medicao.create({ data: { id: "vazia", empresaId: "e1", clienteId: "c1", numero: "MED-vazia", tipo: "MENSAL_FIXO", tokenPublico: "tok-vazia" } });
      const r = await acao("vazia", { acao: "ENVIAR", canal: "email" });
      expect([r.status, r.json.erro]).toEqual([400, "Inclua ao menos um item na medição antes de enviar."]);
      expect((await retrato("vazia")).status).toBe("RASCUNHO");
      await criar("zero", { valorTotal: 0, valorLiquido: 0 });
      const z = await acao("zero", { acao: "ENVIAR", canal: "email" });
      expect([z.status, z.json.erro]).toEqual([400, "A medição está com valor zero. Confira os itens e o desconto antes de enviar."]);
      expect((await retrato("zero")).status).toBe("RASCUNHO");
    });
  });

  /* ───────── D9: excluir o rascunho ───────── */

  describe("D9: excluir rascunho sem conta e sem nota", () => {
    it("apaga só o rascunho e os itens; OS, cliente, outras medições e vínculos continuam", async () => {
      await criar("m1");
      await criar("m2"); // outra medição da mesma empresa: não pode ser tocada
      await criar("mE2", {}, "e2");
      await prisma.relatorioOs.create({ data: {
        id: "rel1", empresaId: "e1", ordemServicoId: "os1", numero: "REL-1", mesReferencia: 11, anoReferencia: 2026, tokenPublico: "tok-rel1", medicaoId: "m1",
      } });
      await prisma.faturamentoContratoExecucao.create({ data: { id: "ex1", empresaId: "e1", contratoId: "ct1", refAno: 2026, refMes: 11, medicaoId: "m1" } });
      const itensAntes = await prisma.medicaoItem.count();

      const r = await excluir("m1");
      expect([r.status, r.json]).toEqual([200, { ok: true }]);

      expect(await prisma.medicao.findUnique({ where: { id: "m1" } })).toBeNull();
      expect(await prisma.medicaoItem.count({ where: { medicaoId: "m1" } })).toBe(0);
      expect(await prisma.medicaoItem.count()).toBe(itensAntes - 1); // só o item do rascunho
      // nada mais é apagado
      expect(await prisma.medicao.count({ where: { id: { in: ["m2", "mE2"] } } })).toBe(2);
      expect(await prisma.ordemServico.count({ where: { id: "os1" } })).toBe(1);
      expect(await prisma.cliente.count({ where: { id: "c1" } })).toBe(1);
      // relatório e execução da rotina seguem existindo, só sem o vínculo com o rascunho apagado
      const rel = await prisma.relatorioOs.findUnique({ where: { id: "rel1" } });
      const ex = await prisma.faturamentoContratoExecucao.findUnique({ where: { id: "ex1" } });
      expect([rel?.numero, rel?.medicaoId]).toEqual(["REL-1", null]);
      expect([ex?.refMes, ex?.medicaoId]).toEqual([11, null]);
    });

    it("com conta a receber (qualquer status): 409 com a orientação de cancelar, e nada muda", async () => {
      await criar("m1");
      await contaDe("cr1", "m1", "CANCELADO");
      const r = await excluir("m1");
      expect(r).toEqual({ status: 409, json: { erro: "Esta medição já gerou conta a receber. Cancele em vez de excluir." } });
      expect(await prisma.medicao.count({ where: { id: "m1" } })).toBe(1);
      expect(await prisma.medicaoItem.count({ where: { medicaoId: "m1" } })).toBe(1);
      expect(await prisma.contaReceber.count({ where: { id: "cr1", medicaoId: "m1" } })).toBe(1);
    });

    it("com nota fiscal do sistema ou NF registrada à mão: 409, e nada muda", async () => {
      await criar("mNfse");
      await prisma.notaFiscal.create({ data: {
        empresaId: "e1", clienteId: "c1", medicaoId: "mNfse", origem: "MEDICAO", ambiente: "HOMOLOGACAO", status: "REJEITADO",
        grupo: "g", valorServicos: 8400, discriminacao: "Manutenção", tomadorCpfCnpj: "11222333000181", tomadorNome: "Hospital",
      } });
      await criar("mNfMao", { nfs: { create: [{ numero: "123" }] } });
      for (const id of ["mNfse", "mNfMao"]) {
        const r = await excluir(id);
        expect([id, r.status, r.json.erro]).toEqual([id, 409, "Esta medição já tem nota fiscal. Cancele em vez de excluir."]);
        expect(await prisma.medicao.count({ where: { id } }), id).toBe(1);
      }
      expect(await prisma.notaFiscal.count({ where: { medicaoId: "mNfse" } })).toBe(1);
      expect(await prisma.medicaoNf.count({ where: { medicaoId: "mNfMao" } })).toBe(1);
    });

    it("fora do rascunho: 409 (enviada se cancela, não se apaga)", async () => {
      await criar("m1", { status: "AGUARDANDO_APROVACAO" });
      const r = await excluir("m1");
      expect(r).toEqual({ status: 409, json: { erro: "Só o rascunho pode ser excluído. Depois de enviada, a medição é cancelada, não apagada." } });
      expect(await prisma.medicao.count({ where: { id: "m1" } })).toBe(1);
    });

    it("sem Financeiro › medições: 403; rascunho de outra empresa: 404; e nada é apagado", async () => {
      await criar("m1");
      await criar("mE2", {}, "e2");
      como(SEM_MEDICOES);
      expect((await excluir("m1")).status).toBe(403);
      como(permissoesTotais(), "e1");
      expect((await excluir("mE2")).status).toBe(404);
      como(permissoesTotais(), "e2");
      expect((await excluir("m1")).status).toBe(404);
      expect(await prisma.medicao.count({ where: { id: { in: ["m1", "mE2"] } } })).toBe(2);
      expect(await prisma.medicaoItem.count()).toBe(2);
    });
  });

  describe("caçada FA-1: editar o rascunho guarda o vínculo dos itens com a OS", () => {
    async function editar(medicaoId: string, corpo: unknown) {
      const mod = await import("@/app/api/medicoes/[id]/route");
      const req = new NextRequest("http://localhost/api/x", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
      const res: Response = await mod.PUT(req, { params: Promise.resolve({ id: medicaoId }) });
      return { status: res.status, json: await res.json().catch(() => null) };
    }
    it("salvar sem mudar nada (a tela manda só o id do item) mantém a OS; o item novo entra sem vínculo; id de outra fatura não empresta nada", async () => {
      await criar("mR");
      await criar("mOutra");
      const [item] = await prisma.medicaoItem.findMany({ where: { medicaoId: "mR" } });
      const [alheio] = await prisma.medicaoItem.findMany({ where: { medicaoId: "mOutra" } });
      await prisma.medicaoItem.update({ where: { id: alheio.id }, data: { ordemServicoId: null } }); // a OS só numa fatura viva
      // o que a tela manda: tipo, catálogo, descrição, quantidade, valor, observação e o id do item
      const r = await editar("mR", { clienteId: "c1", tipo: "MENSAL_FIXO", mes: 12, ano: 2026, itens: [
        { id: item.id, tipo: "SERVICO", descricao: "Manutenção mensal", quantidade: 1, valorUnitario: 8400 },
        { id: "uuid-local-1", tipo: "SERVICO", descricao: "Visita extra", quantidade: 1, valorUnitario: 300 },
        { id: alheio.id, tipo: "SERVICO", descricao: "Copiado", quantidade: 1, valorUnitario: 10 },
      ] });
      expect(r.status).toBe(200);
      const itens = await prisma.medicaoItem.findMany({ where: { medicaoId: "mR" }, orderBy: { ordem: "asc" } });
      expect(itens.map((i: any) => [i.descricao, i.ordemServicoId])).toEqual([["Manutenção mensal", "os1"], ["Visita extra", null], ["Copiado", null]]);
    });
  });
});
