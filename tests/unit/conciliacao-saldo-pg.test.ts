/**
 * Conciliação bancária, PR4 (saldo do dia, banco x Frivo), PostgreSQL real:
 *  - a importação guarda o saldo do arquivo (LEDGERBAL); com DTASOF depois do fim do período, vale o fim do período;
 *  - o saldo do banco por dia anda para trás a partir dele, pelas linhas do extrato; o do Frivo é o realizado da conta;
 *  - a tarifa que o Frivo não tem aparece como diferença a partir do dia dela (o primeiro dia com diferença);
 *  - a linha repetida conta até ser arquivada; fora do período do arquivo, o banco fica sem saldo;
 *  - arquivo sem saldo, conta sem saldo e outra empresa: nada.
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/conciliacao-saldo-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_conc_saldo_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const AGORA = new Date("2026-12-10T15:00:00Z");
const dia = (d: string) => new Date(`${d}T00:00:00Z`);
const DEZ = { de: "2026-12-01", ate: "2026-12-31" };

const ofx = (linhas: [string, string, string, string][], saldo = "", inicio = "20261201", fim = "20261209") => `OFXHEADER:100
DATA:OFXSGML
<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><BANKTRANLIST><DTSTART>${inicio}<DTEND>${fim}
${linhas.map(([id, d, v, m]) => `<STMTTRN><TRNTYPE>OTHER<DTPOSTED>${d}<TRNAMT>${v}<FITID>${id}<MEMO>${m}`).join("\n")}
</BANKTRANLIST>${saldo}</STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>`;
// O banco gerou o arquivo no dia 21, depois do fim do período (9): o saldo vale para o dia 9
const SALDO = "<LEDGERBAL><BALAMT>1207.10<DTASOF>20261221120000[-3:BRT]</LEDGERBAL><AVAILBAL><BALAMT>9999.99<DTASOF>20261221</AVAILBAL>";

vi.setConfig({ testTimeout: 90_000 });

describe.skipIf(!URL_PG)("Conciliação: saldo do dia banco x Frivo (PostgreSQL real)", () => {
  let prisma: any;
  let srv: typeof import("@/lib/financeiro/conciliacao-server");
  let saldo: typeof import("@/lib/financeiro/conciliacao-saldo-server");
  const importar = (conta: string, texto: string) => srv.importarExtrato({ empresaId: "e1", contaId: conta, usuarioId: "u1", arquivoNome: "extrato.ofx", bytes: new TextEncoder().encode(texto) });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    execFileSync("psql", [url.replace(/\?.*$/, ""), "-q", "-v", "ON_ERROR_STOP=1", "-c", `SET search_path TO ${SCHEMA};`, "-f", path.join(RAIZ, "prisma/sql/2027-05-21_conciliacao_bancaria.sql")], { stdio: "pipe", env: { ...process.env, PGOPTIONS: `-c search_path=${SCHEMA}` } });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    srv = await import("@/lib/financeiro/conciliacao-server");
    saldo = await import("@/lib/financeiro/conciliacao-saldo-server");
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total", cnpj: "12345678000190", email: "e@x.com" },
      { id: "e2", nome: "Outra", cnpj: "98765432000110", email: "o@x.com" },
    ] });
    await prisma.usuario.createMany({ data: [{ id: "u1", empresaId: "e1", nome: "Ana", email: "a@x.com", senha: "x" }] });
    await prisma.contaBancaria.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Itaú", tipo: "CORRENTE", saldoInicial: 1000, saldoInicialEm: dia("2026-11-30") },
      { id: "c2", empresaId: "e1", nome: "Caixa da loja", tipo: "CORRENTE", saldoInicial: 0, saldoInicialEm: dia("2026-11-30") },
    ] });
    await prisma.cliente.create({ data: { id: "cli1", empresaId: "e1", nome: "João", cpfCnpj: "11122233344" } });
    await prisma.contaReceber.create({ data: { id: "cr1", empresaId: "e1", clienteId: "cli1", numero: "R-1", descricao: "Serviço R-1", valor: 300, status: "A_RECEBER", dataVencimento: dia("2026-12-03"), contaBancariaId: "c1" } });
    await prisma.contaPagar.create({ data: { id: "cp1", empresaId: "e1", numero: "P-1", fornecedor: "", descricao: "Despesa P-1", valorTotal: 80, valorPago: 0, saldoRestante: 80, status: "PENDENTE", dataVencimento: dia("2026-12-04"), contaBancariaId: "c1" } });
    const { registrarRecebimento } = await import("@/lib/financeiro/parcelas-server");
    const { registrarPagamentoPagar } = await import("@/lib/financeiro/pagamento-pagar-server");
    await prisma.$transaction((tx: any) => registrarRecebimento(tx, { empresaId: "e1", contaId: "cr1", valor: 300, data: dia("2026-12-03"), contaBancariaId: "c1", origem: "MANUAL", observacao: null, usuarioId: "u1" }));
    await prisma.$transaction((tx: any) => registrarPagamentoPagar(tx, { empresaId: "e1", contaId: "cp1", pagamento: { valor: 80, dataPagamento: dia("2026-12-04"), contaBancariaId: "c1", banco: "Itaú" } }));
  }, 240_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    if (URL_PG) execFileSync("psql", [URL_PG, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("antes de importar um arquivo com saldo, não há saldo do banco", async () => {
    expect(await saldo.saldoDoBancoDaConta("e1", "c1", DEZ, AGORA)).toBeNull();
  });

  it("a importação guarda o saldo do arquivo (LEDGERBAL, não o disponível) no fim do período", async () => {
    expect(await importar("c1", ofx([
      ["B1", "20261203", "300.00", "PIX JOAO"], ["B2", "20261204", "-80.00", "PAGTO FORNECEDOR"], ["B3", "20261205", "-12.90", "TARIFA PACOTE"],
    ], SALDO))).toMatchObject({ ok: true });
    const imp = await prisma.extratoImportacao.findFirst({ where: { contaBancariaId: "c1" } });
    expect(Number(imp.saldoBanco)).toBe(1207.1);
    expect(imp.saldoBancoEm.toISOString().slice(0, 10)).toBe("2026-12-09");
  });

  it("dia a dia: bate até a tarifa que o Frivo não tem; dali em diante, a diferença", async () => {
    const r = await saldo.saldoDoBancoDaConta("e1", "c1", DEZ, AGORA);
    expect(r!.ultimo).toEqual({ dia: "2026-12-09", banco: 1207.1, frivo: 1220, diferenca: -12.9 });
    expect(r!.dias).toEqual([
      { dia: "2026-12-01", banco: 1000, frivo: 1000, diferenca: 0, doArquivo: false },
      { dia: "2026-12-03", banco: 1300, frivo: 1300, diferenca: 0, doArquivo: false },
      { dia: "2026-12-04", banco: 1220, frivo: 1220, diferenca: 0, doArquivo: false },
      { dia: "2026-12-05", banco: 1207.1, frivo: 1220, diferenca: -12.9, doArquivo: false },
      { dia: "2026-12-09", banco: 1207.1, frivo: 1220, diferenca: -12.9, doArquivo: true },
      // hoje (o mês ainda não fechou): depois do último saldo informado, o banco não tem saldo
      { dia: "2026-12-10", banco: null, frivo: 1220, diferenca: null, doArquivo: false },
    ]);
    expect(r!.primeiroDiferente).toBe("2026-12-05");
  });

  it("OFX em dobro (outro identificador): a linha repetida já entra arquivada e não desarruma o banco; restaurada, desarruma", async () => {
    expect(await importar("c1", ofx([["B1-DUP", "20261203", "300.00", "PIX JOAO"]]))).toMatchObject({ ok: true, novos: 0, arquivados: 1 });
    const dup = await prisma.extratoItem.findFirst({ where: { idBanco: "B1-DUP" } });
    expect(dup).toMatchObject({ situacao: "ARQUIVADO", arquivadoMotivo: "REPETIDA" });
    await prisma.extratoItem.update({ where: { id: dup.id }, data: { situacao: "PENDENTE" } });
    let r = await saldo.saldoDoBancoDaConta("e1", "c1", DEZ, AGORA);
    expect(r!.dias[0]).toMatchObject({ dia: "2026-12-01", banco: 700, diferenca: -300 });
    expect(r!.primeiroDiferente).toBe("2026-12-01");
    await prisma.extratoItem.update({ where: { id: dup.id }, data: { situacao: "ARQUIVADO" } });
    r = await saldo.saldoDoBancoDaConta("e1", "c1", DEZ, AGORA);
    expect(r!.dias[0]).toMatchObject({ banco: 1000, diferenca: 0 });
    expect(r!.primeiroDiferente).toBe("2026-12-05");
  });

  it("fora do período do arquivo (novembro), o banco fica sem saldo; o Frivo continua", async () => {
    const r = await saldo.saldoDoBancoDaConta("e1", "c1", { de: "2026-11-01", ate: "2026-11-30" }, AGORA);
    expect(r!.dias[0]).toEqual({ dia: "2026-11-01", banco: null, frivo: 0, diferenca: null, doArquivo: false });
    // o fechamento de novembro: o saldo de abertura do arquivo de dezembro
    expect(r!.dias.at(-1)).toEqual({ dia: "2026-11-30", banco: 1000, frivo: 1000, diferenca: 0, doArquivo: false });
    expect(r!.ultimo.dia).toBe("2026-12-09");
  });

  it("arquivo sem saldo não vira âncora; outra empresa e conta de outra empresa não veem nada", async () => {
    expect(await importar("c2", ofx([["C1", "20261205", "-50.00", "TED"]]))).toMatchObject({ ok: true });
    const imp = await prisma.extratoImportacao.findFirst({ where: { contaBancariaId: "c2" } });
    expect([imp.saldoBanco, imp.saldoBancoEm]).toEqual([null, null]);
    expect(await saldo.saldoDoBancoDaConta("e1", "c2", DEZ, AGORA)).toBeNull();
    expect(await saldo.saldoDoBancoDaConta("e2", "c1", DEZ, AGORA)).toBeNull();
  });

  it("um arquivo mais novo com saldo passa a ser o último; o do meio do período continua valendo para os dias dele", async () => {
    // Novo arquivo de 10 a 10/12: um Pix de 100 que o Frivo não tem; saldo 1307,10 no dia 10
    expect(await importar("c1", ofx([["B4", "20261210", "100.00", "PIX NOVO"]], "<LEDGERBAL><BALAMT>1307.10<DTASOF>20261210</LEDGERBAL>", "20261210", "20261210"))).toMatchObject({ ok: true });
    const r = await saldo.saldoDoBancoDaConta("e1", "c1", DEZ, AGORA);
    expect(r!.ultimo).toEqual({ dia: "2026-12-10", banco: 1307.1, frivo: 1220, diferenca: 87.1 });
    expect(r!.dias.find((d) => d.dia === "2026-12-09")).toMatchObject({ banco: 1207.1, doArquivo: true });
    expect(r!.dias.at(-1)).toMatchObject({ dia: "2026-12-10", banco: 1307.1, doArquivo: true });
  });
});
