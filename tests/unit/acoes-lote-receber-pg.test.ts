/**
 * Ações em lote do Contas a Receber, as do PR 7 (docs/contas-receber/proposta.md, Parte 3) — rotas reais com o Prisma
 * real num PostgreSQL real (schema descartável via `prisma db push`):
 *  - Definir como em aberto: o MESMO estorno da linha (cada recebimento que vale, ou a baixa antiga), com o motivo; o
 *    pago pelo boleto, a cancelada e a sem recebimento ficam de fora; o resultado é igual ao do "Estornar recebimento";
 *  - Alterar vencimento ou previsão: os dois modos (data única e ±dias) nos dois campos; a previsão muda só ela;
 *  - Alterar valor: só onde o Editar deixaria (parcial, boleto e nota ficam); o rateio vai para o valor novo, na
 *    proporção; o que não fecha fica de fora;
 *  - Alterar conta: a conta nova (e o nome em `banco`); a parcelada e a de boleto emitido ficam; conta de outra empresa = 400;
 *  - Download de cobrança: os boletos das marcadas num PDF só (o banco simulado, como nos testes de boleto); as sem
 *    boleto ficam de fora e vão no resumo;
 *  - cada conta grava o próprio evento; conta de outra empresa = ignorada; a cobrança não entra no pagar.
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/acoes-lote-receber-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { PDFDocument } from "pdf-lib";
import { permissoesTotais, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_lote_receber_pg_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("@/lib/email", () => ({ enviarConfirmacaoPagamento: vi.fn(async () => ({ ok: true })), enviarBoleto: vi.fn(async () => {}) }));
// O banco Inter simulado: cada boleto é um PDF de uma página (o código do boleto escrito nele); "falha" recusa
const inter = vi.hoisted(() => ({ pedidos: [] as string[] }));
vi.mock("@/lib/inter-api", () => ({
  carregarConfigInter: vi.fn(async () => ({ ativo: true, config: {} })),
  baixarPdfBoletoInter: vi.fn(async (_empresaId: string, codigo: string) => {
    inter.pedidos.push(codigo);
    if (codigo === "falha") throw new Error("Falha ao baixar PDF (500)");
    const { PDFDocument: Doc } = await import("pdf-lib");
    const doc = await Doc.create();
    doc.addPage([200, 100]).drawText(codigo, { x: 10, y: 50, size: 12 });
    doc.setTitle(codigo);
    return `data:application/pdf;base64,${Buffer.from(await doc.save()).toString("base64")}`;
  }),
}));

const logar = (permissoes: Permissoes = permissoesTotais(), id = "u1", empresaId = "e1") => {
  sessao.atual = { user: { id, name: "Ana", email: `${id}@x.com`, empresaId, role: "OPERADOR", permissoes, tecnicoId: null } };
};

async function lote(corpo: unknown, lista: "receber" | "pagar" = "receber") {
  const mod = await import(`@/app/api/contas-${lista}/lote/route`);
  const res = await mod.POST(new NextRequest(`http://localhost/api/contas-${lista}/lote`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) }));
  return { status: res.status, json: await res.json() };
}
async function cobranca(ids: string[]) {
  const mod = await import("@/app/api/contas-receber/lote/cobranca/route");
  const res = await mod.POST(new NextRequest("http://localhost/api/contas-receber/lote/cobranca", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids }) }));
  return res;
}
async function estornoDaLinha(id: string, corpo: unknown) {
  const mod = await import("@/app/api/contas-receber/[id]/recebimentos/estornar/route");
  const res = await mod.POST(new NextRequest(`http://localhost/api/contas-receber/${id}/recebimentos/estornar`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) }), { params: Promise.resolve({ id }) });
  return { status: res.status, json: await res.json() };
}
const dia = (s: string) => new Date(`${s}T00:00:00.000Z`);
const chave = (d: Date | null) => d?.toISOString().slice(0, 10) ?? null;
// O real com o espaço que o Intl põe ("R$ 1.000,00" com espaço fino ou comum)
const brl = (s: string) => s.replace(/R\$\s?/g, "R$ ");
vi.setConfig({ testTimeout: 60_000 });

describe.skipIf(!URL_PG)("Ações em lote do receber, PR 7 (PostgreSQL real)", () => {
  let prisma: any;
  let n = 0;
  const cr = (dados: Record<string, unknown> = {}) => prisma.contaReceber.create({ data: {
    id: `cr${++n}`, empresaId: "e1", clienteId: "c1", numero: `CR-${n}`, descricao: "Serviço", valor: 1000, status: "A_RECEBER", dataVencimento: dia("2026-11-20"), ...dados,
  } });
  const receb = (contaReceberId: string, valor: number, dados: Record<string, unknown> = {}) => prisma.contaReceberRecebimento.create({ data: {
    empresaId: "e1", contaReceberId, valor, data: dia("2026-11-10"), origem: "MANUAL", ...dados,
  } });
  const eventos = async (id: string): Promise<[string, string][]> => (await prisma.contaReceberEvento.findMany({ where: { contaReceberId: id }, orderBy: { criadoEm: "asc" } })).map((e: any) => [e.tipo, brl(e.detalhe ?? "")]);
  const conta = (id: string) => prisma.contaReceber.findUnique({ where: { id }, include: { recebimentos: { orderBy: { criadoEm: "asc" } } } });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await Promise.all([
      import("@/app/api/contas-receber/lote/route"), import("@/app/api/contas-pagar/lote/route"),
      import("@/app/api/contas-receber/lote/cobranca/route"), import("@/app/api/contas-receber/[id]/recebimentos/estornar/route"),
    ]);
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total", cnpj: "12345678000190", email: "e@x.com" },
      { id: "e2", nome: "Outra", cnpj: "98765432000110", email: "o@x.com" },
    ] });
    await prisma.usuario.createMany({ data: [{ id: "u1", empresaId: "e1", nome: "Ana", email: "a@x.com", senha: "x" }] });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Hospital Santa Luzia", cpfCnpj: "11222333000181" },
      { id: "cX", empresaId: "e2", nome: "Da outra", cpfCnpj: "11222333000343" },
    ] });
    await prisma.contaBancaria.createMany({ data: [
      { id: "cb1", empresaId: "e1", nome: "Inter PJ", banco: "Banco Inter (077)" },
      { id: "cb2", empresaId: "e1", nome: "Caixa da loja" },
      { id: "cbInativa", empresaId: "e1", nome: "Antiga", ativo: false },
      { id: "cbX", empresaId: "e2", nome: "Da outra" },
    ] });
    await prisma.categoriaFinanceira.createMany({ data: [
      { id: "serv", empresaId: "e1", nome: "Serviços avulsos", tipo: "RECEITA" },
      { id: "pecas", empresaId: "e1", nome: "Venda de peças", tipo: "RECEITA" },
    ] });
    logar();
  }, 120_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  describe("Definir como em aberto", () => {
    it("estorna cada recebimento que vale (e a baixa antiga), com o motivo; pago pelo boleto, cancelada e sem recebimento ficam de fora", async () => {
      const total = await cr({ status: "RECEBIDO", valorRecebido: 1000, dataRecebimento: dia("2026-11-10") });
      await receb(total.id, 400); await receb(total.id, 600, { data: dia("2026-11-12") });
      const parcial = await cr({ valor: 800, valorRecebido: 300 }); await receb(parcial.id, 300);
      const antiga = await cr({ status: "RECEBIDO", valor: 350, dataRecebimento: dia("2026-10-01") }); // baixa de antes do histórico
      const boleto = await cr({ status: "RECEBIDO", valorRecebido: 1000, boletoStatus: "PAGO" }); await receb(boleto.id, 1000, { origem: "BOLETO" });
      const aberta = await cr(); const cancelada = await cr({ status: "CANCELADO" });
      const ids = [total.id, parcial.id, antiga.id, boleto.id, aberta.id, cancelada.id];

      const r = await lote({ acao: "emAberto", ids, motivo: "Baixa lançada em duplicidade" });
      expect(r.status).toBe(200);
      expect(r.json.resumo).toEqual({ pedidas: 6, feitas: 3, ignoradas: 3 });
      expect(r.json.total).toBe(1650); // 1000 + 300 + 350
      expect(r.json.ignoradas.map((i: any) => [i.numero, i.motivo])).toEqual([
        [boleto.numero, "Pago pelo boleto no banco: o estorno é com o banco, não aqui."],
        [aberta.numero, "Já está em aberto: não tem recebimento."],
        [cancelada.numero, "Conta cancelada."],
      ]);
      const t = await conta(total.id);
      expect([t.status, Number(t.valorRecebido), t.dataRecebimento]).toEqual(["A_RECEBER", 0, null]);
      expect(t.recebimentos.map((x: any) => [Number(x.valor), !!x.estornadoEm, x.motivoEstorno, x.estornadoPorId])).toEqual([
        [400, true, "Baixa lançada em duplicidade", "u1"], [600, true, "Baixa lançada em duplicidade", "u1"],
      ]);
      // Cada recebimento grava o evento da linha, marcado como do lote
      expect((await eventos(total.id)).map((e) => e[0])).toEqual(["ESTORNADA", "ESTORNADA"]);
      expect((await eventos(total.id)).every(([, d]) => d.endsWith("Baixa lançada em duplicidade (ação em lote)"))).toBe(true);
      expect(Number((await conta(parcial.id)).valorRecebido)).toBe(0);
      const a = await conta(antiga.id);
      expect([a.status, a.recebimentos.length, a.recebimentos[0].origem, !!a.recebimentos[0].estornadoEm]).toEqual(["A_RECEBER", 1, "LEGADO", true]);
      const b = await conta(boleto.id);
      expect([b.status, Number(b.valorRecebido), b.recebimentos[0].estornadoEm]).toEqual(["RECEBIDO", 1000, null]);
      expect(await eventos(boleto.id)).toEqual([]);
    });

    it("é o mesmo estorno da linha: duas contas iguais, uma pela linha e outra pelo lote, ficam iguais (o evento do lote diz que veio dele)", async () => {
      const pelaLinha = await cr({ valor: 900, valorRecebido: 900, status: "RECEBIDO", dataRecebimento: dia("2026-11-10") });
      const rl = await receb(pelaLinha.id, 900);
      const peloLote = await cr({ valor: 900, valorRecebido: 900, status: "RECEBIDO", dataRecebimento: dia("2026-11-10") });
      await receb(peloLote.id, 900);
      expect((await estornoDaLinha(pelaLinha.id, { recebimentoId: rl.id, motivo: "Cheque devolvido" })).status).toBe(200);
      expect((await lote({ acao: "emAberto", ids: [peloLote.id], motivo: "Cheque devolvido" })).json.resumo).toMatchObject({ feitas: 1 });
      const campos = (c: any) => [c.status, Number(c.valorRecebido), c.dataRecebimento, c.recebimentos.map((x: any) => [Number(x.valor), !!x.estornadoEm, x.motivoEstorno])];
      expect(campos(await conta(peloLote.id))).toEqual(campos(await conta(pelaLinha.id)));
      const [[, linha]] = await eventos(pelaLinha.id);
      expect(await eventos(peloLote.id)).toEqual([["ESTORNADA", `${linha} (ação em lote)`]]);
    });
  });

  it("Excluir: o mesmo da linha (exclusão lógica, com quem); recebida, com boleto e já excluída ficam, com o motivo", async () => {
    const a = await cr(); const paga = await cr({ status: "RECEBIDO", valorRecebido: 1000 }); await receb(paga.id, 1000);
    const boleto = await cr({ boletoStatus: "EMITIDO" });
    const r = await lote({ acao: "excluir", ids: [a.id, paga.id, boleto.id] });
    expect([r.status, r.json.feitas.map((f: any) => f.id)]).toEqual([200, [a.id]]);
    expect(r.json.ignoradas.map((i: any) => i.id ?? i.numero)).toHaveLength(2);
    const c = await conta(a.id);
    expect([!!c.excluidaEm, Number(c.valor)]).toEqual([true, 1000]);
    expect((await conta(paga.id)).excluidaEm).toBeNull();
    expect((await conta(boleto.id)).excluidaEm).toBeNull();
    expect((await lote({ acao: "excluir", ids: [a.id] })).json.feitas).toEqual([]);
  });

  describe("Alterar vencimento ou previsão", () => {
    it("vencimento: data única e ±dias, como antes (recebida e boleto ficam)", async () => {
      const a = await cr(); const paga = await cr({ status: "RECEBIDO", valorRecebido: 1000 }); const boleto = await cr({ boletoStatus: "EMITIDO" });
      const r = await lote({ acao: "vencimento", ids: [a.id, paga.id, boleto.id], vencimento: { modo: "dias", dias: -5, campo: "vencimento" } });
      expect(r.json.feitas.map((f: any) => f.detalhe)).toEqual(["Vencimento: 20/11/2026 → 15/11/2026"]);
      expect(r.json.ignoradas.map((i: any) => i.motivo)).toEqual(["Conta recebida.", "Boleto emitido: mude o vencimento na janela do boleto."]);
      expect(chave((await conta(a.id)).dataVencimento)).toBe("2026-11-15");
      // Vencimento original (decisão 1, 12/12): o de antes da primeira troca, e só dela
      expect(chave((await conta(a.id)).vencimentoOriginal)).toBe("2026-11-20");
      await lote({ acao: "vencimento", ids: [a.id], vencimento: { modo: "dias", dias: 3, campo: "vencimento" } });
      expect([chave((await conta(a.id)).dataVencimento), chave((await conta(a.id)).vencimentoOriginal)]).toEqual(["2026-11-18", "2026-11-20"]);
      expect((await conta(paga.id)).vencimentoOriginal).toBeNull();
    });

    it("previsão: muda só a previsão (vencimento, status e boleto ficam), nos dois modos; recebida e cancelada ficam; ±dias sem previsão fica de fora", async () => {
      const a = await cr({ status: "ATRASADO", dataVencimento: dia("2026-10-01") });
      const comPrev = await cr({ previsaoRecebimento: dia("2026-12-01") });
      const boleto = await cr({ boletoStatus: "EMITIDO" }); // a previsão não mexe no boleto: entra
      const paga = await cr({ status: "RECEBIDO", valorRecebido: 1000 }); const cancelada = await cr({ status: "CANCELADO" });
      const ids = [a.id, comPrev.id, boleto.id, paga.id, cancelada.id];

      const r = await lote({ acao: "vencimento", ids, vencimento: { modo: "data", data: "2026-12-20", campo: "previsao" } });
      expect(r.status).toBe(200);
      expect(r.json.feitas.map((f: any) => [f.numero, f.detalhe])).toEqual([
        [a.numero, "Previsão de recebimento: — → 20/12/2026"], [comPrev.numero, "Previsão de recebimento: 01/12/2026 → 20/12/2026"],
        [boleto.numero, "Previsão de recebimento: — → 20/12/2026"],
      ]);
      expect(r.json.ignoradas.map((i: any) => i.motivo)).toEqual(["Conta recebida.", "Conta cancelada."]);
      const ga = await conta(a.id);
      expect([chave(ga.previsaoRecebimento), chave(ga.dataVencimento), ga.status]).toEqual(["2026-12-20", "2026-10-01", "ATRASADO"]);
      expect((await conta(boleto.id)).boletoStatus).toBe("EMITIDO");
      expect(await eventos(a.id)).toEqual([["EDITADA", "Previsão de recebimento: — → 20/12/2026 (ação em lote)"]]);
      expect((await conta(paga.id)).previsaoRecebimento).toBeNull();

      // ±dias parte da previsão de cada uma; a sem previsão fica de fora
      const semPrev = await cr();
      const r2 = await lote({ acao: "vencimento", ids: [comPrev.id, semPrev.id], vencimento: { modo: "dias", dias: 10, campo: "previsao" } });
      expect(r2.json.feitas.map((f: any) => f.detalhe)).toEqual(["Previsão de recebimento: 20/12/2026 → 30/12/2026"]);
      expect(r2.json.ignoradas.map((i: any) => i.motivo)).toEqual(["Sem previsão: escolha uma data única."]);
      expect(chave((await conta(comPrev.id)).dataVencimento)).toBe("2026-11-20");
    });

    it("as duas datas de uma vez, como no Conta Azul: a vazia não muda; com o vencimento, a do boleto fica de fora; sem nenhuma, 400", async () => {
      const a = await cr({ previsaoRecebimento: dia("2026-11-22") }); const boleto = await cr({ boletoStatus: "EMITIDO" });
      const r = await lote({ acao: "vencimento", ids: [a.id, boleto.id], vencimento: { modo: "datas", vencimento: "2027-02-10", previsao: "2027-02-12" } });
      expect([r.status, r.json.resumo]).toEqual([200, { pedidas: 2, feitas: 1, ignoradas: 1 }]);
      const c = await conta(a.id);
      expect([chave(c.dataVencimento), chave(c.previsaoRecebimento), chave(c.vencimentoOriginal)]).toEqual(["2027-02-10", "2027-02-12", "2026-11-20"]);
      // Só a previsão: vale também para a do boleto, e o vencimento dela fica
      const p = await lote({ acao: "vencimento", ids: [a.id, boleto.id], vencimento: { modo: "datas", previsao: "2027-03-01" } });
      expect(p.json.resumo.feitas).toBe(2);
      const b = await conta(boleto.id);
      expect([chave(b.dataVencimento), chave(b.previsaoRecebimento), b.boletoStatus]).toEqual(["2026-11-20", "2027-03-01", "EMITIDO"]);
      expect(chave((await conta(a.id)).dataVencimento)).toBe("2027-02-10");
      expect((await lote({ acao: "vencimento", ids: [a.id], vencimento: { modo: "datas" } })).status).toBe(400);
    });

    it("\"os dois\" (vencimento e previsão juntos) não existe no receber: pedido inválido", async () => {
      // "Os dois" é só do pagar (P7)
      expect((await lote({ acao: "vencimento", ids: ["x"], vencimento: { modo: "data", data: "2026-12-20", campo: "ambos" } })).status).toBe(400);
    });
  });

  describe("Alterar valor", () => {
    it("só onde o Editar deixaria (parcial, boleto e recebida ficam; nota e parcela nas regras puras); evento 'Valor: antes → depois'; valor inválido = 400", async () => {
      const a = await cr(); const b = await cr({ valor: 250 }); const igual = await cr({ valor: 1200 });
      const parcial = await cr({ valorRecebido: 100 }); const boleto = await cr({ boletoStatus: "EMITIDO" }); const paga = await cr({ status: "RECEBIDO", valorRecebido: 1000 });
      const ids = [a.id, b.id, igual.id, parcial.id, boleto.id, paga.id];
      expect((await lote({ acao: "valor", ids, valor: 0 })).status).toBe(400);
      expect((await lote({ acao: "valor", ids })).json.erro).toBe("Informe o novo valor, maior que zero.");
      const r = await lote({ acao: "valor", ids, valor: 1200 });
      expect(r.status).toBe(200);
      expect(r.json.feitas.map((f: any) => [f.numero, brl(f.detalhe)])).toEqual([[a.numero, "Valor: R$ 1.000,00 → R$ 1.200,00"], [b.numero, "Valor: R$ 250,00 → R$ 1.200,00"]]);
      expect(r.json.ignoradas.map((i: any) => i.motivo)).toEqual([
        "Já tem este valor.", "Já tem recebimento: o valor não muda.", "Boleto emitido: cancele o boleto para mudar.", "Conta recebida.",
      ]);
      expect(Number((await conta(a.id)).valor)).toBe(1200);
      expect(Number((await conta(parcial.id)).valor)).toBe(1000);
      expect(await eventos(b.id)).toEqual([["EDITADA", "Valor: R$ 250,00 → R$ 1.200,00 (ação em lote)"]]);
    });

    it("com rateio: as linhas vão para o valor novo, na proporção (fecha em centavos); o rateio que não fecha deixa a conta de fora", async () => {
      const r1 = await cr({ valor: 1000 });
      await prisma.contaReceberRateio.createMany({ data: [
        { empresaId: "e1", contaReceberId: r1.id, categoriaId: "serv", valor: 700, percentual: 70, ordem: 0 },
        { empresaId: "e1", contaReceberId: r1.id, categoriaId: "pecas", valor: 300, percentual: 30, ordem: 1 },
      ] });
      const r2 = await cr({ valor: 1000 });
      await prisma.contaReceberRateio.createMany({ data: [
        { empresaId: "e1", contaReceberId: r2.id, categoriaId: "serv", valor: 999.99, percentual: 99.999, ordem: 0 },
        { empresaId: "e1", contaReceberId: r2.id, categoriaId: "pecas", valor: 0.01, percentual: 0.001, ordem: 1 },
      ] });
      const r = await lote({ acao: "valor", ids: [r1.id, r2.id], valor: 0.5 });
      expect(r.json.feitas.map((f: any) => f.numero)).toEqual([r1.numero]);
      expect(r.json.ignoradas.map((i: any) => i.motivo)).toEqual(["Tem rateio que não fecha no valor novo: altere em Editar."]);
      const linhas = await prisma.contaReceberRateio.findMany({ where: { contaReceberId: r1.id }, orderBy: { ordem: "asc" } });
      expect(linhas.map((l: any) => [l.categoriaId, Number(l.valor)])).toEqual([["serv", 0.35], ["pecas", 0.15]]);
      expect(Number((await conta(r1.id)).valor)).toBe(0.5);
      expect(Number((await conta(r2.id)).valor)).toBe(1000);
    });
  });

  describe("Alterar conta", () => {
    it("a conta nova (e o nome em banco), evento 'Conta bancária: antes → depois'; a parcelada e a que já está nela ficam; inativa ou de outra empresa = 400", async () => {
      const a = await cr({ contaBancariaId: "cb1", banco: "Inter PJ" }); const semConta = await cr();
      const paga = await cr({ status: "RECEBIDO", valorRecebido: 1000 }); // o Editar da linha troca a conta da recebida também
      const parcelada = await cr({ status: "PARCELADO" }); const jaNela = await cr({ contaBancariaId: "cb2" });
      const boleto = await cr({ contaBancariaId: "cb1", boletoStatus: "EMITIDO", boletoId: "cod-conta" }); // como no Conta Azul
      const ids = [a.id, semConta.id, paga.id, parcelada.id, jaNela.id, boleto.id];
      expect((await lote({ acao: "conta", ids })).json.erro).toBe("Escolha a conta de recebimento.");
      expect((await lote({ acao: "conta", ids, contaBancariaId: "cbX" })).status).toBe(400);
      expect((await lote({ acao: "conta", ids, contaBancariaId: "cbInativa" })).status).toBe(400);
      expect((await conta(a.id)).contaBancariaId).toBe("cb1");
      const r = await lote({ acao: "conta", ids, contaBancariaId: "cb2" });
      expect(r.status).toBe(200);
      expect(r.json.feitas.map((f: any) => f.detalhe)).toEqual(["Conta bancária: Inter PJ → Caixa da loja", "Conta bancária: — → Caixa da loja", "Conta bancária: — → Caixa da loja"]);
      expect(r.json.ignoradas.map((i: any) => i.motivo)).toEqual(["Conta parcelada: edite as parcelas.", "Já está nesta conta.", "Boleto emitido: a conta é a do boleto."]);
      for (const c of [a, semConta, paga]) expect(await conta(c.id)).toMatchObject({ contaBancariaId: "cb2", banco: "Caixa da loja" });
      expect(await eventos(a.id)).toEqual([["EDITADA", "Conta bancária: Inter PJ → Caixa da loja (ação em lote)"]]);
      expect((await conta(parcelada.id)).contaBancariaId).toBeNull();
      expect((await conta(boleto.id)).contaBancariaId).toBe("cb1");
    });
  });

  describe("Download de cobrança", () => {
    it("um PDF só com os boletos das marcadas (na ordem); as sem boleto e as de outra empresa ficam de fora e vão no resumo; nada é gravado", async () => {
      const b1 = await cr({ boletoStatus: "EMITIDO", boletoId: "cod-1" }); const b2 = await cr({ boletoStatus: "EMITIDO", boletoId: "cod-2" });
      const sem = await cr(); const pago = await cr({ boletoStatus: "PAGO", boletoId: "cod-pago" });
      const outra = await prisma.contaReceber.create({ data: { id: `crX${++n}`, empresaId: "e2", clienteId: "cX", numero: "CR-X", descricao: "x", valor: 10, status: "A_RECEBER", boletoStatus: "EMITIDO", boletoId: "cod-x" } });
      inter.pedidos.length = 0;
      const res = await cobranca([b2.id, sem.id, b1.id, pago.id, outra.id]);
      expect(res.status).toBe(200);
      expect(res.headers.get("Content-Type")).toBe("application/pdf");
      const doc = await PDFDocument.load(new Uint8Array(await res.arrayBuffer()));
      expect(doc.getPageCount()).toBe(2);
      expect(inter.pedidos.sort()).toEqual(["cod-1", "cod-2"]); // o boleto da outra empresa nunca é pedido ao banco
      const resumo = JSON.parse(decodeURIComponent(res.headers.get("X-Lote-Resultado")!));
      expect(resumo.feitas.map((f: any) => f.numero)).toEqual([b2.numero, b1.numero]);
      expect(resumo.ignoradas.map((i: any) => [i.numero, i.motivo])).toEqual([
        [sem.numero, "Sem boleto emitido."], [pago.numero, "Sem boleto emitido."], [outra.id, "Conta não encontrada. Atualize a página."],
      ]);
      expect(resumo.resumo).toEqual({ pedidas: 5, feitas: 2, ignoradas: 3 });
      expect(await eventos(b1.id)).toEqual([]);
    });

    it("sem nenhum boleto: 409 com o resumo; o banco que recusa um boleto deixa só ele de fora", async () => {
      const sem = await cr();
      const r = await cobranca([sem.id]);
      expect(r.status).toBe(409);
      expect(await r.json()).toMatchObject({ erro: "Nenhum boleto para baixar.", ignoradas: [{ id: sem.id, motivo: "Sem boleto emitido." }] });
      const ok = await cr({ boletoStatus: "EMITIDO", boletoId: "cod-ok" }); const falha = await cr({ boletoStatus: "EMITIDO", boletoId: "falha" });
      const r2 = await cobranca([ok.id, falha.id]);
      expect(r2.status).toBe(200);
      const resumo = JSON.parse(decodeURIComponent(r2.headers.get("X-Lote-Resultado")!));
      expect(resumo.feitas.map((f: any) => f.id)).toEqual([ok.id]);
      expect(resumo.ignoradas).toEqual([{ id: falha.id, numero: falha.numero, motivo: "O banco não devolveu o boleto: Falha ao baixar PDF (500)" }]);
    });

    it("permissão: Financeiro › Visualizar e Contas a receber", async () => {
      const b = await cr({ boletoStatus: "EMITIDO", boletoId: "cod-p" });
      for (const acao of ["visualizar", "contasReceber"] as const) {
        const p = permissoesTotais(); p.financeiro[acao] = false;
        logar(p);
        try { expect((await cobranca([b.id])).status, acao).toBe(403); } finally { logar(); }
      }
    });
  });

  describe("isolamento e listas", () => {
    it("id de outra empresa = ignorada em todas as ações novas (nada muda nela); a cobrança não entra no pagar nem o agendado no receber; sem Contas a receber = 403", async () => {
      const outra = await prisma.contaReceber.create({ data: {
        id: `crX${++n}`, empresaId: "e2", clienteId: "cX", numero: "CR-X2", descricao: "x", valor: 10, valorRecebido: 10, status: "RECEBIDO",
      } });
      for (const corpo of [
        { acao: "emAberto", motivo: "Tentativa" }, { acao: "valor", valor: 99 }, { acao: "conta", contaBancariaId: "cb1" },
        { acao: "vencimento", vencimento: { modo: "data", data: "2027-01-01", campo: "previsao" } },
      ]) {
        const r = await lote({ ...corpo, ids: [outra.id] });
        expect(r.json.ignoradas, corpo.acao).toEqual([{ id: outra.id, numero: outra.id, motivo: "Conta não encontrada. Atualize a página." }]);
      }
      const g = await prisma.contaReceber.findUnique({ where: { id: outra.id } });
      expect([g.status, Number(g.valor), g.contaBancariaId, g.previsaoRecebimento]).toEqual(["RECEBIDO", 10, null, null]);
      // O Download de cobrança não existe no pagar; o agendado não existe no receber (as outras o pagar ganhou no P7)
      expect((await lote({ acao: "cobranca", ids: ["x"] }, "pagar")).status).toBe(400);
      for (const acao of ["agendar", "desagendar"]) expect((await lote({ acao, ids: ["x"] })).status, acao).toBe(400);
      expect((await lote({ acao: "cobranca", ids: ["x"] })).status).toBe(400); // tem rota própria
      const sem = permissoesTotais(); sem.financeiro.contasReceber = false;
      logar(sem);
      try { expect((await lote({ acao: "valor", ids: ["x"], valor: 10 })).status).toBe(403); } finally { logar(); }
    });
  });
});
