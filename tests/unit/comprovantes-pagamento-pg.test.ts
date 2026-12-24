/**
 * Importar › Comprovantes de pagamento: a rota real com o Prisma real num PostgreSQL real (schema descartável) e um PDF
 * de verdade, com um comprovante por página. Ler não grava; confirmar dá a baixa (com os juros), guarda SÓ a página de
 * cada conta e não paga duas vezes. Dados fictícios.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { permissoesTotais, type Permissoes } from "@/lib/permissoes";
import { textosDoPdf } from "@/lib/importacoes/pagina-lancamento";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_comprovantes_pg_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const logar = (permissoes: Permissoes = permissoesTotais(), empresaId = "e1") => {
  sessao.atual = { user: { id: "u1", name: "Ana", email: "a@x.com", empresaId, role: "OPERADOR", permissoes, tecnicoId: null } };
};
const LINHA = "34191790010104351004791020150008291070026000123";
const PAGINAS = [
  ["Comprovante de pagamento de boleto", `Codigo de barras: ${LINHA}`, "Valor do documento: R$ 1.000,00", "Valor pago: R$ 1.020,33", "Data do pagamento: 11/11/2026"],
  ["Pix enviado", "Para: TUBOS DO SUL LTDA", "Valor: R$ 85,40", "Realizado em 11/11/2026"],
  ["Pix enviado", "Para: MERCADO CENTRAL", "Valor: R$ 50,00", "Realizado em 11/11/2026"],
  ["Comprovante de agendamento", "Refrigeracao Polar", "Valor: R$ 700,00"],
];
async function pdf(paginas = PAGINAS) {
  const doc = await PDFDocument.create(), fonte = await doc.embedFont(StandardFonts.Helvetica);
  for (const linhas of paginas) { const p = doc.addPage([420, 300]); linhas.forEach((l, i) => p.drawText(l, { x: 20, y: 260 - i * 20, size: 10, font: fonte })); }
  return doc.save();
}
async function enviar(bytes: Uint8Array, itens?: unknown, contaBancariaId?: string) {
  const { POST } = await import("@/app/api/contas-pagar/comprovantes/route");
  const form = new FormData();
  form.append("arquivo", new File([bytes as BlobPart], "comprovantes.pdf", { type: "application/pdf" }));
  if (itens !== undefined) form.append("itens", typeof itens === "string" ? itens : JSON.stringify(itens));
  if (contaBancariaId) form.append("contaBancariaId", contaBancariaId);
  const res = await POST(new NextRequest("http://localhost/api/contas-pagar/comprovantes", { method: "POST", body: form }));
  return { status: res.status, json: await res.json() };
}
vi.setConfig({ testTimeout: 60_000 });

describe.skipIf(!URL_PG)("Comprovantes de pagamento em PDF (PostgreSQL real)", () => {
  let prisma: any;
  const cp = (id: string, d: Record<string, unknown>) => prisma.contaPagar.create({ data: {
    id, empresaId: "e1", numero: id.toUpperCase(), fornecedor: "Refrigeração Polar", descricao: "Peças", valorTotal: d.saldoRestante ?? 1000, saldoRestante: 1000, status: "PENDENTE",
    dataVencimento: new Date("2026-11-10T00:00:00Z"), contaBancariaId: "cb1", ...d,
  } });
  const conta = (id: string) => prisma.contaPagar.findUnique({ where: { id }, include: { pagamentos: true } });

  beforeAll(async () => {
    vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2026-11-12T15:00:00Z"));
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.createMany({ data: [{ id: "e1", nome: "Vento Norte", cnpj: "12345678000190", email: "e@x.com" }, { id: "e2", nome: "Outra", cnpj: "98765432000110", email: "o@x.com" }] });
    await prisma.usuario.create({ data: { id: "u1", empresaId: "e1", nome: "Ana", email: "a@x.com", senha: "x" } });
    await prisma.contaBancaria.createMany({ data: [{ id: "cb1", empresaId: "e1", nome: "Conta Exemplo" }, { id: "cb2", empresaId: "e1", nome: "Segunda conta" }, { id: "cbX", empresaId: "e2", nome: "Da outra" }] });
    await cp("boleto", { linhaDigitavel: LINHA }); await cp("igual", {});
    await cp("pix", { fornecedor: "Tubos do Sul Ltda", saldoRestante: 85.4 });
    await cp("semconta", { fornecedor: "Papelaria Exemplo", saldoRestante: 50, contaBancariaId: null });
    await cp("alheia", { empresaId: "e2", contaBancariaId: "cbX", linhaDigitavel: LINHA });
    logar();
  }, 180_000);
  afterAll(async () => {
    vi.useRealTimers();
    await prisma?.$disconnect();
    if (URL_PG) execFileSync("psql", [URL_PG, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("ler: a conta de cada página, o que falta escolher e o agendamento; nada é gravado", async () => {
    const r = await enviar(await pdf());
    expect(r.status).toBe(200);
    expect(r.json.paginas.map((p: any) => [p.pagina, p.situacao, p.contaId, p.valor, p.data])).toEqual([
      [1, "achada", "boleto", 1020.33, "2026-11-11"], [2, "achada", "pix", 85.4, "2026-11-11"], [3, "escolher", null, 50, "2026-11-11"], [4, "agendado", null, 700, null],
    ]);
    expect(r.json.paginas[2].opcoes[0]).toBe("semconta");
    expect(JSON.stringify(r.json)).not.toContain("alheia");
    expect(await prisma.pagamentoContaPagar.count()).toBe(0);
  });

  it("confirmar: baixa com os juros, só a página de cada conta; sem conta bancária volta com o motivo; de novo não paga em dobro", async () => {
    const bytes = await pdf();
    const itens = [
      { pagina: 1, contaId: "boleto", valor: 1020.33, data: "2026-11-11" }, { pagina: 2, contaId: "pix", valor: 85.4, data: "2026-11-11" },
      { pagina: 3, contaId: "semconta", valor: 50, data: "2026-11-11" },
    ];
    const r = await enviar(bytes, itens);
    expect(r.status).toBe(200);
    expect(r.json.feitas.map((f: any) => [f.pagina, f.contaId, f.baixada, f.juros])).toEqual([[1, "boleto", true, 20.33], [2, "pix", true, 0]]);
    expect(r.json.ignoradas).toHaveLength(1);
    const c = await conta("boleto");
    expect([c.status, Number(c.valorTotal), Number(c.saldoRestante), Number(c.pagamentos[0].jurosMulta), c.pagamentos[0].contaBancariaId]).toEqual(["PAGO_TOTAL", 1020.33, 0, 20.33, "cb1"]);
    // O comprovante é um PDF de uma página: a da conta, sem as dos outros fornecedores
    const guardado = await textosDoPdf(new Uint8Array(Buffer.from(c.pagamentos[0].comprovante.split(",")[1], "base64")));
    expect(guardado.total).toBe(1);
    expect(guardado.textos[0]).toContain("1.020,33");
    expect(guardado.textos[0]).not.toContain("TUBOS");
    const deNovo = await enviar(bytes, itens.slice(0, 2));
    expect(deNovo.json.feitas).toEqual([]);
    expect(deNovo.json.ignoradas.map((i: any) => i.motivo)).toEqual(Array(2).fill("Esta conta já está paga e com comprovante."));
    expect((await enviar(bytes, itens.slice(2), "cb2")).json.feitas).toHaveLength(1);
    expect((await conta("semconta")).pagamentos[0].contaBancariaId).toBe("cb2");
  });

  it("a já paga sem comprovante só recebe a página: nenhuma outra baixa", async () => {
    await cp("paga", { fornecedor: "Gás Exemplo", saldoRestante: 0, valorTotal: 300, valorPago: 300, status: "PAGO_TOTAL", dataPagamento: new Date("2026-11-11T00:00:00Z") });
    await prisma.pagamentoContaPagar.create({ data: { id: "pg", contaPagarId: "paga", valor: 300, dataPagamento: new Date("2026-11-11T00:00:00Z"), contaBancariaId: "cb1" } });
    const bytes = await pdf([["Pix enviado", "Para: GAS EXEMPLO", "Valor: R$ 300,00", "Realizado em 11/11/2026"]]);
    expect((await enviar(bytes)).json.paginas[0]).toMatchObject({ situacao: "achada", contaId: "paga" });
    expect((await enviar(bytes, [{ pagina: 1, contaId: "paga", valor: 300, data: "2026-11-11" }])).json.feitas).toMatchObject([{ baixada: false }]);
    const c = await conta("paga");
    expect(c.pagamentos).toHaveLength(1);
    expect(c.pagamentos[0].comprovante).toMatch(/^data:application\/pdf;base64,/);
  });

  it("a paga em parte: o pagamento já registrado (mesmo valor e dia) só recebe a página; outro valor é outra baixa", async () => {
    await cp("parte", { fornecedor: "Vidros Exemplo", valorTotal: 900, valorPago: 300, saldoRestante: 600, status: "PAGO_PARCIAL" });
    await prisma.pagamentoContaPagar.create({ data: { contaPagarId: "parte", valor: 300, dataPagamento: new Date("2026-11-11T00:00:00Z"), contaBancariaId: "cb1", criadoEm: new Date("2026-11-01T00:00:00Z") } });
    const bytes = await pdf([["Pix enviado", "Valor: R$ 300,00"]]);
    const enviarParte = async (valor: number) => (await enviar(bytes, [{ pagina: 1, contaId: "parte", valor, data: "2026-11-11" }])).json.feitas;
    expect(await enviarParte(300)).toMatchObject([{ baixada: false }]);
    expect((await conta("parte")).pagamentos).toHaveLength(1);
    expect(await enviarParte(600)).toMatchObject([{ baixada: true, juros: 0 }]);
    expect((await conta("parte")).status).toBe("PAGO_TOTAL");
  });

  it("recusas: outra empresa, data futura, página que não existe, pedido torto, arquivo que não é PDF e sem permissão", async () => {
    const bytes = await pdf();
    const r = await enviar(bytes, [{ pagina: 1, contaId: "alheia", valor: 10, data: "2026-11-11" }, { pagina: 2, contaId: "igual", valor: 10, data: "2026-12-01" }, { pagina: 9, contaId: "x", valor: 1, data: "2026-11-11" }]);
    expect(r.json.feitas).toEqual([]);
    expect(r.json.ignoradas).toHaveLength(3);
    expect((await conta("alheia")).pagamentos).toEqual([]);
    expect((await enviar(bytes, "{")).status).toBe(400);
    expect((await enviar(bytes, [{ pagina: 1, contaId: "igual", valor: 0, data: "2026-11-11" }])).status).toBe(400);
    expect((await enviar(bytes, [{ pagina: 1, contaId: "igual", valor: 10, data: "2026-11-11" }], "cbX")).status).toBeGreaterThanOrEqual(400);
    expect((await enviar(new TextEncoder().encode("oi"))).status).toBe(400);
    const sem = permissoesTotais(); sem.financeiro.fluxoCaixa = false; logar(sem);
    expect((await enviar(bytes)).status).toBe(403);
    logar();
  });
});
