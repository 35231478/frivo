/**
 * Conferência dos números: contrato, Faturar o mês e retenções por nota (docs/financeiro/conferencia-numeros.md).
 * Cada valor esperado foi calculado à mão antes (a conta está no comentário). Rotas reais, PostgreSQL real, nenhuma
 * nota emitida: a rede está cortada e o teste confere que ninguém a usou. "Hoje" é 22/12/2026.
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/conferencia-contrato-notas-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";
import { mensalidadePrevista } from "@/lib/contratos/itens";
import { valorReajustado } from "@/lib/contratos/reajuste";
import { mesesDaVigencia } from "@/lib/contratos/renovacao";
import { competenciasDoContrato, equivalenteEmMeses, vencimentoDaCompetencia } from "@/lib/financeiro/contrato-previsao";
import { baseRetencoes, calcularRetencoes } from "@/lib/financeiro/retencoes";
import { calcularTotaisMedicao } from "@/lib/medicao-helpers";
import { totaisDaNota } from "@/lib/nfse/totais-nota";
import { totalDoUnitario } from "@/lib/orcamentos/calculo";
import { valoresDaMedicao } from "@/lib/projetos/medicao";

/** 12h de Brasília de 22/12/2026, a de helpers/empresa-conferencia (importar de lá abriria o Prisma antes do schema do teste) */
const AGORA_CONFERENCIA = new Date("2026-12-22T15:00:00.000Z");
const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_conf_contrato_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("@/lib/email", () => ({ getEmailsCobranca: vi.fn(async () => []), enviarMedicao: vi.fn(async () => ({ ok: true })), enviarBoleto: vi.fn(async () => ({ ok: true })), enviarConfirmacaoPagamento: vi.fn(async () => {}) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));

const dia = (d: string) => new Date(`${d}T00:00:00.000Z`);
const logar = (empresaId = "e1") => {
  sessao.atual = { user: { id: empresaId === "e1" ? "uA" : "uB", name: "Ana", email: "ana@x.com", empresaId, role: "ADMIN", permissoes: permissoesTotais(), tecnicoId: null } };
};
async function chamar(rota: string, metodo: string, params: Record<string, string> = {}, corpo?: unknown, query = "") {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const res: Response = await mod[metodo](new NextRequest(`http://localhost/api/x${query}`, {
    method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo),
  }), { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json().catch(() => null) };
}

describe("Contas de contrato e de nota, à mão", () => {
  it("meio centavo sobe: item, soma das linhas, reajuste e imposto", () => {
    expect(totalDoUnitario(0.5, 4.27)).toBe(2.14); // 0,5 × 4,27 = 2,135
    // Duas linhas de 2,14 (como ficam gravadas) = 4,28, e não 4,27
    const l = { quantidade: 0.5, valorUnitario: 4.27 } as any;
    expect(calcularTotaisMedicao([l, l], 0, 0)).toEqual({ valorTotal: 4.28, desconto: 0, valorLiquido: 4.28 });
    expect(valorReajustado(2.3, 5)).toBe(2.42); // 2,30 × 1,05 = 2,415
    expect(valorReajustado(1234.56, 5.5)).toBe(1302.46); // 1.302,4608
    expect(calcularRetencoes(50, { iss: 2.01 })).toMatchObject({ total: 1.01, liquido: 48.99 }); // 50 × 2,01% = 1,005
    expect(totaisDaNota({ valorServicos: 50, valorDesconto: 0, aliquotaIss: 2.01, issRetido: true })).toMatchObject({ iss: 1.01, liquido: 48.99 });
  });

  it("contra a conta em inteiros: nenhum centavo de diferença no reajuste nem no imposto", () => {
    const meio = (n: bigint, d: bigint) => Number((n * BigInt(2) + d) / (BigInt(2) * d)) / 100;
    let erros = 0;
    for (const p of [201, 450, 477, 500, 550, 65, 150, 300, 1100]) for (let c = 1; c <= 60_000; c += 7) {
      if (valorReajustado(c / 100, p / 100) !== meio(BigInt(c) * BigInt(10_000 + p), BigInt(10_000))) erros++;
      if (calcularRetencoes(c / 100, { iss: p / 100 }).total !== meio(BigInt(c) * BigInt(p), BigInt(10_000))) erros++;
    }
    expect(erros).toBe(0);
  });

  it("a previsão com outro valor: os itens somam exatamente ela, mesmo sem item de quantidade 1", () => {
    const itens = [{ servicoId: null, descricao: "Visita", quantidade: 3, valorUnitario: 100 }];
    // 100,00 ÷ 3 = 33,33 cada; 3 × 33,33 = 99,99; a linha vale 100,00
    expect(mensalidadePrevista(itens, { tipo: null, valor: null }, 100)).toEqual({ linhas: [{ ...itens[0], valorUnitario: 33.33, subtotal: 100 }], desconto: 0 });
    // Desconto de 10%: 300 − 30 = 270; previsão de 135 (metade): 150 − 15
    expect(mensalidadePrevista(itens, { tipo: "PERCENTUAL", valor: 10 }, 135)).toMatchObject({ linhas: [{ subtotal: 150 }], desconto: 15 });
    expect(mensalidadePrevista(itens, { tipo: "PERCENTUAL", valor: 10 })).toMatchObject({ linhas: [{ subtotal: 300 }], desconto: 30 });
  });

  it("material na nota: o imposto só sobre o serviço, com a parte dele do desconto", () => {
    // Serviço 800 + peça 200 − desconto 100: a parte do serviço no desconto é 80 → base 720; ISS 5% = 36; INSS 11% = 79,20
    const m = { valorTotal: 1000, valorLiquido: 900, itens: [{ tipo: "SERVICO", valorTotal: 800 }, { tipo: "PRODUTO", valorTotal: 200 }] };
    expect(baseRetencoes(m)).toBe(720);
    expect(calcularRetencoes(720, { iss: 5, inss: 11 })).toMatchObject({ total: 115.2, liquido: 604.8 });
  });

  it("dia 31, meio do mês, virada do ano e trimestre", () => {
    const comps = (i: string, f: string, passo = 1) => competenciasDoContrato(dia(i), dia(f), AGORA_CONFERENCIA, passo).map((c) => `${c.ano}-${c.mes}`);
    // 31/10/2026 a 31/03/2027: out, nov (30), dez, jan, fev (28); março já é o fim
    expect(comps("2026-10-31", "2027-03-31")).toEqual(["2026-10", "2026-11", "2026-12", "2027-1", "2027-2"]);
    expect(mesesDaVigencia("2026-10-31", "2027-03-31")).toBe(5);
    // 15/11 a 14/02: três meses cheios, sem proporcional
    expect(comps("2026-11-15", "2027-02-14")).toEqual(["2026-11", "2026-12", "2027-1"]);
    // Trimestral, um ano a partir de 01/11: nov, fev, mai, ago
    expect(comps("2026-11-01", "2027-10-31", 3)).toEqual(["2026-11", "2027-2", "2027-5", "2027-8"]);
    const ct = {
      numero: "1", dataInicio: dia("2026-10-31"), dataFim: null, valorMensal: 100, diaFaturamento: 31, diaFixoMes: 31, diaVencimento: null,
      tipoVencimento: null, diasAposVencimento: null, ajusteFinsDeSemana: null,
    };
    expect(vencimentoDaCompetencia(ct, 2027, 2).toISOString().slice(0, 10)).toBe("2027-02-28");
  });

  it("lista de contratos: o equivalente por mês e por ano", () => {
    // Trimestral 1.000 e mensal 500: 333,33 + 500 = 833,33 por mês; 4.000 + 6.000 = 10.000 por ano (e não 833,33 × 12 = 9.999,96)
    const grupos = [{ periodicidade: "TRIMESTRAL", _sum: { valorMensal: 1000 } }, { periodicidade: "MENSAL", _sum: { valorMensal: 500 } }];
    expect([equivalenteEmMeses(grupos, 1), equivalenteEmMeses(grupos, 12), equivalenteEmMeses([], 12)]).toEqual([833.33, 10000, 0]);
  });

  it("caução da obra: 5% do medido depois da entrada; a obra inteira desconta a entrada exata", () => {
    // Obra de 30.000 com 6.000 de entrada. 1ª medição 10.000,10: entrada 6.000 × 10.000,10 ÷ 30.000 = 2.000,02;
    // retenção 5% de 8.000,08 = 400,00 (400,004); líquido 7.600,08
    const m1 = valoresDaMedicao({ brutoLinhas: [10000, 0.1], plano: "MISTO", entrada: 6000, valorFechado: 30000, brutoAnterior: 0, descontoAnterior: 0, retencaoPercentual: 5 });
    expect(m1).toEqual({ valorBruto: 10000.1, descontoEntrada: 2000.02, retencaoPercentual: 5, retencaoValor: 400, valorLiquido: 7600.08 });
    // 2ª (final) 19.999,90: entrada 3.999,98; retenção 5% de 15.999,92 = 800,00 (799,996); líquido 15.199,92
    const m2 = valoresDaMedicao({ brutoLinhas: [19999.9], plano: "MISTO", entrada: 6000, valorFechado: 30000, brutoAnterior: 10000.1, descontoAnterior: 2000.02, retencaoPercentual: 5 });
    // 2,5% de 97,00 = 2,425: a retenção é 2,43
    expect(valoresDaMedicao({ brutoLinhas: [97], plano: null, entrada: 0, valorFechado: 97, brutoAnterior: 0, descontoAnterior: 0, retencaoPercentual: 2.5 })).toMatchObject({ retencaoValor: 2.43, valorLiquido: 94.57 });
    expect(m2).toEqual({ valorBruto: 19999.9, descontoEntrada: 3999.98, retencaoPercentual: 5, retencaoValor: 800, valorLiquido: 15199.92 });
  });
});

vi.setConfig({ testTimeout: 90_000 });

describe.skipIf(!URL_PG)("Contrato, Faturar o mês e retenções: o mesmo número em todo lugar (PostgreSQL real)", () => {
  let prisma: any;
  const rede = vi.fn(async () => { throw new Error("rede cortada no teste"); });
  const item = (servicoId: string, descricao: string, quantidade: number, valorUnitario: number) => ({ servicoId, descricao, quantidade, valorUnitario });
  const contrato = async (numero: string, clienteId: string, itens: unknown[], extra: Record<string, unknown> = {}) => {
    const r = await chamar("contratos", "POST", {}, {
      numero, clienteId, tipo: "MANUTENCAO_PREVENTIVA", status: "ATIVO", dataInicio: "2026-11-01", dataFim: "2027-10-31", diaFaturamento: 10, categoriaId: "cat", itens, ...extra,
    });
    expect(r.status, JSON.stringify(r.json)).toBe(201);
    return r.json as { id: string };
  };
  const linhasDaTela = async (comp: string, clienteId: string) => {
    const r = await chamar("faturar-mes", "GET", {}, undefined, `?competencia=${comp}`);
    return (r.json.clientes.find((c: any) => c.id === clienteId)?.linhas ?? []) as { chave: string; valor: number; retencoes: number; dentroDe?: string }[];
  };
  const gerar = async (comp: string, clienteId: string) =>
    (await chamar("faturar-mes", "POST", {}, { competencia: comp, clientes: [{ clienteId, chaves: (await linhasDaTela(comp, clienteId)).map((l) => l.chave) }] })).json;
  // O relógio deste teste é parado: as contas dos dois contratos nascem no mesmo instante, e o id desempata
  const contas = async (medicaoId: string) => (await prisma.contaReceber.findMany({ where: { medicaoId }, orderBy: [{ criadoEm: "asc" }, { id: "asc" }] })).map((c: any) => [c.contratoId, Number(c.valor)]);
  const previsao = async (contratoId: string, refAno: number, refMes: number) => Number((await prisma.contaReceber.findFirst({ where: { contratoId, refAno, refMes } })).valor);
  const relatorio = async (empresaId = "e1") =>
    (await import("@/lib/financeiro/relatorio-retencoes-server")).relatorioRetencoesDaEmpresa(empresaId, { ano: "2026", mes: "12" }, AGORA_CONFERENCIA);
  const margem = async (contratoId: string) =>
    (await (await import("@/lib/financeiro/margem-server")).margemDaEmpresa("e1", { visao: "contrato", mes: "2026-12" }, AGORA_CONFERENCIA)).linhas.find((l: any) => l.id === contratoId)?.receita ?? 0;
  const dre = async () => {
    const d = await (await import("@/lib/financeiro/dre-server")).dreDaEmpresa("e1", "competencia", { ano: "2026" }, AGORA_CONFERENCIA);
    const s = (x: string) => (d.linhas.find((l: any) => l.tipo === "secao" && l.secao.secao === x) as any).secao.valores[11];
    return { bruta: s("RECEITA_BRUTA"), deducoes: s("DEDUCOES") };
  };
  /** Só o que o teste criou conta nos relatórios: as contas de fora são tiradas da frente */
  const limpar = async () => {
    await prisma.contaReceber.updateMany({ where: { empresaId: "e1" }, data: { excluidaEm: new Date() } });
  };

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=12`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    vi.stubGlobal("fetch", rede);
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Fictício", cnpj: "12345678000190", email: "e@x.com" }, { id: "e2", nome: "Outra", cnpj: "98765432000110", email: "o@x.com" },
    ] });
    await prisma.configuracao.create({ data: { empresaId: "e1", issAliquota: 5, faturarEsperaConferencia: false } });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana", email: "ana@x.com", senha: "x" }, { id: "uB", empresaId: "e2", nome: "Beto", email: "b@x.com", senha: "x" },
    ] });
    await prisma.categoriaFinanceira.create({ data: { id: "grupo", empresaId: "e1", nome: "Receitas de serviços", grupo: true, codigo: "3.01", tipo: "RECEITA" } });
    await prisma.categoriaFinanceira.create({ data: { id: "cat", empresaId: "e1", nome: "Mensalidades", grupoId: "grupo", tipo: "RECEITA" } });
    await prisma.servico.createMany({ data: [
      { id: "sTodos", empresaId: "e1", nome: "Manutenção", codigo: "S1", codigoLc116: "14.01", issRetido: true, aliquotaISS: 2.01, retIr: true, aliquotaIR: 1.5, retPis: true, aliquotaPIS: 0.65, retCofins: true, aliquotaCOFINS: 3, retCsll: true, aliquotaCSLL: 1, retInss: true, aliquotaINSS: 11 },
      { id: "sIss", empresaId: "e1", nome: "Limpeza", codigo: "S2", codigoLc116: "14.01", issRetido: true, aliquotaISS: 5 },
      { id: "sNada", empresaId: "e1", nome: "Visita", codigo: "S3", codigoLc116: "14.01" },
    ] });
    await prisma.cliente.createMany({ data: ["c1", "c2", "c3", "c4", "c5"].map((id, k) => ({ id, empresaId: "e1", nome: `Cliente ${id}`, cpfCnpj: `1122233300${String(k + 1).padStart(4, "0")}`, diaFaturamento: 10 })) });
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(AGORA_CONFERENCIA);
    logar();
  }, 240_000);

  afterAll(async () => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  it("tela = fatura = conta = relatório = DRE = margem, com seis impostos; duas abas não cobram em dobro; a parcela cancelada leva a parte dela", async () => {
    // 1.000,00 + 2 × 117,28 = 1.234,56. ISS 2,01% 24,81 · IR 1,5% 18,52 · PIS 0,65% 8,02 · COFINS 3% 37,04 · CSLL 1% 12,35 · INSS 11% 135,80
    // = 236,54; líquido 998,02
    const ct = await contrato("CT-1", "c1", [item("sTodos", "Manutenção preventiva", 1, 1000), item("sTodos", "Visita técnica", 2, 117.28)]);
    expect((await linhasDaTela("2026-12", "c1")).map((l) => [l.valor, l.retencoes])).toEqual([[1234.56, 236.54]]);
    logar("e2");
    expect(await linhasDaTela("2026-12", "c1")).toEqual([]);
    logar();

    await prisma.contaReceber.updateMany({ where: { contratoId: ct.id }, data: { excluidaEm: null } });
    // Duas abas ao mesmo tempo: uma fatura
    const chaves = [`contrato:${ct.id}`];
    const pedido = () => chamar("faturar-mes", "POST", {}, { competencia: "2026-12", clientes: [{ clienteId: "c1", chaves }] });
    const abas = await Promise.all([pedido(), pedido()]);
    expect(abas.reduce((s, r) => s + r.json.faturas.length, 0)).toBe(1);
    const ms = await prisma.medicao.findMany({ where: { clienteId: "c1", mes: 12 }, include: { itens: true } });
    expect(ms).toHaveLength(1);
    const m = ms[0];
    expect([Number(m.valorTotal), Number(m.valorLiquido), Number(m.valorRetencoes)]).toEqual([1234.56, 1234.56, 236.54]);
    expect(m.itens.reduce((s: number, i: any) => s + Math.round(Number(i.valorTotal) * 100), 0)).toBe(123456);
    expect(await contas(m.id)).toEqual([[ct.id, 998.02]]);

    const r = await relatorio();
    expect([r.itens[0].base, r.totais.total, r.totais.valores]).toMatchObject([1234.56, 236.54, { iss: 24.81, ir: 18.52, pis: 8.02, cofins: 37.04, csll: 12.35, inss: 135.8 }]);
    expect(await dre()).toEqual({ bruta: 1234.56, deducoes: -236.54 });
    expect(await margem(ct.id)).toBe(1234.56);
    expect((await relatorio("e2")).itens).toHaveLength(0);

    // Parcelada em duas de 499,01 e uma cancelada: metade de cada imposto
    // 12,41 + 9,26 + 4,01 + 18,52 + 6,18 + 67,90 = 118,28
    const conta = await prisma.contaReceber.findFirst({ where: { medicaoId: m.id } });
    await prisma.contaReceber.update({ where: { id: conta.id }, data: { status: "A_RECEBER" } });
    const { parcelarConta } = await import("@/lib/financeiro/parcelas-server");
    await prisma.$transaction((tx: any) => parcelarConta(tx, { empresaId: "e1", contaId: conta.id, usuarioId: "uA", parcelas: [{ valor: 499.01, vencimento: "2026-12-22" }, { valor: 499.01, vencimento: "2027-01-22" }] } as any));
    const p2 = await prisma.contaReceber.findFirst({ where: { lancamentoId: conta.id }, orderBy: { parcelaNumero: "desc" } });
    await prisma.contaReceber.update({ where: { id: p2.id }, data: { status: "CANCELADO" } });
    expect((await relatorio()).totais.total).toBe(118.28);
  });

  it("dois contratos na mesma fatura: cada conta com o valor e o desconto do seu contrato; a margem também; cancelada, some dos relatórios", async () => {
    await limpar();
    // A: 1.000 − 10% = 900. B: 1.000. Mesma descrição nos dois. Fatura 2.000 − 100 = 1.900; ISS 5% = 95; a receber 1.805
    // A: 900/1.900 × 1.805 = 855; B: 950
    const a = await contrato("CT-2A", "c2", [item("sIss", "Limpeza mensal", 1, 1000)], { descontoTipo: "PERCENTUAL", desconto: 10 });
    const b = await contrato("CT-2B", "c2", [item("sIss", "Limpeza mensal", 1, 1000)]);
    expect((await linhasDaTela("2026-12", "c2")).map((l) => [l.valor, l.retencoes])).toEqual([[900, 45], [1000, 50]]);
    const g = await gerar("2026-12", "c2");
    expect(g.total).toBe(1900);
    const m = await prisma.medicao.findFirst({ where: { clienteId: "c2", mes: 12 } });
    expect([Number(m.valorTotal), Number(m.descontoValor), Number(m.valorLiquido), Number(m.valorRetencoes)]).toEqual([2000, 100, 1900, 95]);
    // O documento que o cliente vê e imprime em PDF: subtotal, desconto e total
    const { renderToStaticMarkup } = await import("react-dom/server");
    const { MedicaoDocumento } = await import("@/components/medicao/medicao-documento");
    const { createElement } = await import("react");
    const doc = await prisma.medicao.findUnique({ where: { id: m.id }, include: { itens: true, empresa: true, cliente: true } });
    const texto = renderToStaticMarkup(createElement(MedicaoDocumento, { medicao: doc, empresa: doc.empresa, cliente: doc.cliente, fatura: true } as any)).replace(/<[^>]+>/g, " ").replace(/\u00a0/g, " ");
    for (const v of ["R$ 2.000,00", "R$ 100,00", "R$ 1.900,00"]) expect(texto).toContain(v);
    expect(await contas(m.id)).toEqual([[a.id, 855], [b.id, 950]]);
    // Chamar de novo não muda a divisão
    await (await import("@/lib/financeiro-server")).gerarContaReceberDaMedicao(m.id);
    expect(await contas(m.id)).toEqual([[a.id, 855], [b.id, 950]]);
    expect((await relatorio()).totais.total).toBe(95);
    expect(await dre()).toEqual({ bruta: 1900, deducoes: -95 });
    expect([await margem(a.id), await margem(b.id)]).toEqual([900, 1000]);

    const c = await chamar("medicoes/[id]/acao", "POST", { id: m.id }, { acao: "CANCELAR", motivo: "Teste da conferência" });
    expect(c.status, JSON.stringify(c.json)).toBe(200);
    expect([await previsao(a.id, 2026, 12), await previsao(b.id, 2026, 12)]).toEqual([900, 1000]);
    expect((await relatorio()).totais.total).toBe(0);
    expect((await dre()).deducoes).toBe(0);
  });

  it("dois contratos de valores diferentes e itens livres: o segundo não fica com zero; a linha com o texto mudado também tem dono", async () => {
    // 1.234,56 + 765,44 = 2.000, sem retenção
    const a = await contrato("CT-3A", "c3", [item("sNada", "Preventiva do bloco A", 1, 1234.56)]);
    const b = await contrato("CT-3B", "c3", [item("sNada", "Preventiva do bloco B", 1, 700), item("sNada", "Relatório", 1, 65.44)]);
    await gerar("2026-12", "c3");
    const m = await prisma.medicao.findFirst({ where: { clienteId: "c3", mes: 12 } });
    expect(await contas(m.id)).toEqual([[a.id, 1234.56], [b.id, 765.44]]);
    await prisma.medicaoItem.updateMany({ where: { medicaoId: m.id, descricao: "Preventiva do bloco A" }, data: { descricao: "Texto novo" } });
    await (await import("@/lib/financeiro-server")).gerarContaReceberDaMedicao(m.id);
    expect(await contas(m.id)).toEqual([[a.id, 1234.56], [b.id, 765.44]]);
  });

  it("reajuste no aniversário: novembro em aberto sai pelo valor antigo, dezembro pelo novo; o valor só da parcela vale só nela", async () => {
    vi.setSystemTime(new Date("2026-11-20T15:00:00.000Z"));
    // 1.000,00 + 2 × 117,28 = 1.234,56; 5,5% em dezembro: 1.302,46
    const ct = await contrato("CT-4", "c4", [item("sNada", "Mensal", 1, 1000), item("sNada", "Visita", 2, 117.28)], {
      dataInicio: "2025-12-01", dataFim: "2027-11-30", reajusteAtivo: true, reajusteIndice: "PERCENTUAL_FIXO", reajustePercentual: 5.5, reajusteMesAniversario: 12,
    });
    vi.setSystemTime(AGORA_CONFERENCIA);
    const { decidirReajuste } = await import("@/lib/contratos/reajuste-server");
    expect(await decidirReajuste("e1", ct.id, { acao: "APLICAR", ano: 2026, valorEsperado: 1234.56 }, "uA")).toMatchObject({ valorNovo: 1302.46 });
    expect([await previsao(ct.id, 2026, 11), await previsao(ct.id, 2026, 12)]).toEqual([1234.56, 1302.46]);
    for (const [comp, valor] of [["2026-11", 1234.56], ["2026-12", 1302.46]] as const) {
      const [ano, mes] = comp.split("-");
      expect((await chamar("medicoes/mensalidade", "GET", {}, undefined, `?contratoId=${ct.id}&ano=${ano}&mes=${mes}`)).json.linha.valor).toBe(valor);
      expect((await linhasDaTela(comp, "c4")).map((l) => l.valor)).toEqual([valor]);
      expect((await gerar(comp, "c4")).total).toBe(valor);
      const m = await prisma.medicao.findFirst({ where: { clienteId: "c4", mes: Number(mes) } });
      expect([Number(m.valorLiquido), await contas(m.id)]).toEqual([valor, [[ct.id, valor]]]);
    }
    // Janeiro de 2027 custa 1.400,00 só nele; fevereiro segue em 1.302,46
    const { proximaParcelaPrevista, valorSoNaParcela } = await import("@/lib/contratos/valor-contrato-server");
    const parcela = (await proximaParcelaPrevista(prisma, await prisma.contrato.findUnique({ where: { id: ct.id } })))!;
    expect([parcela.refAno, parcela.refMes, parcela.valor]).toEqual([2027, 1, 1302.46]);
    await valorSoNaParcela(prisma, { empresaId: "e1", contratoNumero: "CT-4", parcela, valor: 1400, usuarioId: "uA" });
    expect((await linhasDaTela("2027-01", "c4")).map((l) => l.valor)).toEqual([1400]);
    expect((await linhasDaTela("2027-02", "c4")).map((l) => l.valor)).toEqual([1302.46]);
    expect((await gerar("2027-01", "c4")).total).toBe(1400);
  });

  it("OS concluída às 23h30 do último dia (Brasília) é do mês que acaba: na tela, na fatura e no relatório do contrato", async () => {
    const ct = await contrato("CT-5", "c5", [item("sNada", "Mensal", 1, 500)], { faturamentoAdicionais: "CONSOLIDADO" });
    const os = async (numero: string, quando: string, valor: number) => {
      const o = await prisma.ordemServico.create({ data: { empresaId: "e1", numero, clienteId: "c5", contratoId: ct.id, criadoPorId: "uA", status: "CONCLUIDA", origem: "MANUAL", descricao: "Chamado", dataConclusao: new Date(quando) } });
      await prisma.osItemOrcamento.create({ data: { ordemServicoId: o.id, descricao: "Limpeza", quantidade: 1, valorUnitario: valor, valorTotal: valor, executado: true, servicoId: "sNada" } });
      return o.id as string;
    };
    const novembro = await os("OS-2026-9001", "2026-12-01T02:30:00Z", 150); // 30/11 às 23h30
    const dezembro = await os("OS-2026-9002", "2027-01-01T02:30:00Z", 80); // 31/12 às 23h30
    expect((await linhasDaTela("2026-11", "c5")).map((l) => [l.chave, l.valor, l.dentroDe])).toEqual([
      [`contrato:${ct.id}`, 500, undefined], [`os:${novembro}`, 150, `contrato:${ct.id}`],
    ]);
    expect((await gerar("2026-11", "c5")).total).toBe(650);
    expect((await linhasDaTela("2026-12", "c5")).map((l) => [l.chave, l.valor])).toEqual([[`contrato:${ct.id}`, 500], [`os:${dezembro}`, 80]]);
    const m = await prisma.medicao.findFirst({ where: { clienteId: "c5", mes: 11 } });
    expect(await contas(m.id)).toEqual([[ct.id, 650]]);
    const { dadosRelatorioMensalContrato } = await import("@/lib/relatorio-mensal-contrato");
    expect((await dadosRelatorioMensalContrato(m.id))!.ossDoMes.map((o) => o.numero)).toEqual(["OS-2026-9001"]);
  });

  it("nenhuma chamada saiu para fora", () => { expect(rede).not.toHaveBeenCalled(); });
});
