/**
 * A primeira importação de quem vem do Conta Azul, com PostgreSQL real, pelas rotas de verdade e com uma empresa fictícia
 * inteira (tests/unit/apoio/base-conta-azul): cadastros, contas em aberto, pagas, pagas em parte, parceladas e recorrentes.
 *  - a prévia, as contas gravadas e a Conferência da mudança batem com a soma da planilha, feita à mão;
 *  - a linha com erro trava a planilha inteira, a corrigida entra, e enviar de novo não lança nada em dobro;
 *  - as tarifas iguais do mesmo dia entram todas, com aviso (D-71);
 *  - o relatório tirado depois, com parcelas pagas no meio do caminho, também não dobra e diz o que falta baixar;
 *  - a conta antiga já paga não muda o saldo do banco nem manda e-mail ao cliente;
 *  - desfazer tira tudo, e dá para importar de novo.
 *   PG_TESTE_URL=postgresql://... npx vitest run tests/unit/primeira-importacao-pg   (TAMANHO=9: cerca de 8 mil lançamentos)
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";
import { gerarXlsx, lerPlanilha } from "@/lib/folha/planilha";
import { MAX_BYTES_IMPORTACAO } from "@/lib/importacao/motor";
import { criptografar } from "@/lib/crypto";
import { baseContaAzul, DIA_DA_MUDANCA, planilhaCategorias, planilhaCentros, planilhaContas, planilhaPessoas, relatorioContaAzul, somaDaPlanilha, type Celulas, type Lancamento } from "./apoio/base-conta-azul";

const URL_PG = process.env.PG_TESTE_URL;
const EMPRESA = `mudanca-${process.pid}`;
const SCHEMA = `teste_primeira_importacao_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const TAM = Number(process.env.TAMANHO ?? 1);
const sessao = vi.hoisted(() => ({ atual: null as any }));
const email = vi.hoisted(() => ({ mandados: [] as string[] }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("nodemailer", () => ({ default: { createTransport: () => ({ sendMail: async (m: any) => { email.mandados.push(String(m.to)); return { messageId: "x" }; } }) } }));
vi.mock("resend", () => ({ Resend: class { emails = { send: async (m: any) => { email.mandados.push(String(m.to)); return { data: { id: "x" } }; } }; } }));
vi.setConfig({ testTimeout: 600_000 });

const xlsx = (linhas: Celulas) => new File([new Uint8Array(gerarXlsx([{ nome: "Planilha", linhas }]))], "conta-azul.xlsx");
const post = async (mod: any, url: string, fd: FormData, ctx?: any) => { const r: Response = await mod.POST(new NextRequest(`http://localhost${url}`, { method: "POST", body: fd }), ctx); return { status: r.status, json: (await r.json().catch(() => null)) as any }; };
async function cadastro(entidade: string, linhas: Celulas, etapa = "confirmar") {
  const fd = new FormData(); fd.append("arquivo", xlsx(linhas)); fd.append("etapa", etapa);
  return post(await import("@/app/api/importacao/[entidade]/route"), `/api/importacao/${entidade}`, fd, { params: Promise.resolve({ entidade }) });
}
async function lancar(linhas: Celulas, etapa = "previa", extra: Record<string, string> = {}) {
  const fd = new FormData(); fd.append("arquivo", xlsx(linhas)); fd.append("etapa", etapa);
  for (const [k, v] of Object.entries(extra)) fd.append(k, v);
  return post(await import("@/app/api/importacao/lancamentos/route"), "/api/importacao/lancamentos", fd);
}
describe.skipIf(!URL_PG)("primeira importação (PostgreSQL real)", () => {
  let prisma: any;
  const base = baseContaAzul(TAM);
  beforeAll(async () => {
    vi.useFakeTimers({ toFake: ["Date"], shouldAdvanceTime: true }); vi.setSystemTime(new Date(`${DIA_DA_MUDANCA}T13:00:00Z`));
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.create({ data: { id: EMPRESA, nome: "Gélida (fictícia)", cnpj: "73915428000138", email: "e@x.com" } });
    await prisma.configuracao.create({ data: { empresaId: EMPRESA, reguaCobrancaAtiva: true } });
    await prisma.emailConfig.create({ data: { empresaId: EMPRESA, ativo: true, apiKey: criptografar("re_teste"), remetente: "cobranca@exemplo.test", nomeRemetente: "Gélida" } });
    await prisma.usuario.create({ data: { id: "u1", empresaId: EMPRESA, nome: "Bia", email: "bia@x.com", senha: "x" } });
    const { criarPlanoPadrao } = await import("@/lib/financeiro/plano-categorias-server");
    await criarPlanoPadrao(prisma, EMPRESA);
    await prisma.contaBancaria.create({ data: { empresaId: EMPRESA, nome: "Caixa", padrao: true } });
    sessao.atual = { user: { id: "u1", name: "Bia", email: "bia@x.com", empresaId: EMPRESA, role: "ADMIN", permissoes: permissoesTotais(), tecnicoId: null } };
  }, 240_000);
  afterAll(async () => { vi.useRealTimers(); await prisma?.$disconnect(); execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" }); });

  /** O arquivo tem um limite de linhas: o ano grande vai em partes, como quem usa faria */
  const POR_ARQUIVO = 4500;
  const emPartes = (ls: Lancamento[]) => Array.from({ length: Math.ceil(ls.length / POR_ARQUIVO) }, (_, i) => relatorioContaAzul(ls.slice(i * POR_ARQUIVO, (i + 1) * POR_ARQUIVO)));
  const reais = (c: number) => c / 100;
  const contagem = async () => [await prisma.contaReceber.count({ where: { excluidaEm: null } }), await prisma.contaPagar.count({ where: { status: { not: "CANCELADO" } } })];
  const saldos = async () => {
    const { saldosDaEmpresa } = await import("@/lib/financeiro/movimentos-server");
    return JSON.stringify(await saldosDaEmpresa(EMPRESA), (_k, v) => (v instanceof Map ? Object.fromEntries(v) : v));
  };
  const somar = (ps: any[], lado: "RECEITA" | "DESPESA", campo: "quantidade" | "valor" | "baixados") => Math.round(ps.reduce((t, p) => t + p.json.totais[lado][campo], 0) * 100) / 100;
  const S = somaDaPlanilha(base.lancamentos);
  const corrigidas: Celulas[] = [], lotes: string[] = [];
  let saldoAntes = "";
  /** O lote guarda a hora do relógio do teste (DIA_DA_MUDANCA) e as contas, a hora real: sem isto, depois desse dia toda conta pareceria alterada depois da importação */
  const loteNaHoraReal = () => prisma.$executeRaw`UPDATE importacao_lotes SET criado_em = GREATEST(criado_em, clock_timestamp() AT TIME ZONE 'UTC')`;

  it("os cadastros entram, e a mesma planilha de novo não cria nada", async () => {
    const planilhas = [["contas-bancarias", planilhaContas(base)], ["categorias-financeiras", planilhaCategorias(base)], ["centros-custo", planilhaCentros(base)], ["clientes", planilhaPessoas(base.clientes)], ["fornecedores", planilhaPessoas(base.fornecedores)]] as const;
    for (const [entidade, p] of planilhas) {
      const r = await cadastro(entidade, p);
      expect([entidade, r.status, r.json.erro]).toEqual([entidade, 200, undefined]);
    }
    const quantos = async () => [await prisma.contaBancaria.count(), await prisma.categoriaFinanceira.count(), await prisma.centroCusto.count(), await prisma.cliente.count(), await prisma.fornecedor.count()];
    const antes = await quantos();
    expect(antes[3]).toBe(base.clientes.length); expect(antes[4]).toBe(base.fornecedores.length);
    for (const [entidade, p] of planilhas) expect([entidade, (await cadastro(entidade, p, "previa")).json.analise.resumo]).toMatchObject([entidade, { criar: 0, erros: 0 }]);
    for (const c of base.contas) expect(Number((await prisma.contaBancaria.findFirst({ where: { nome: c.nome } })).saldoInicial)).toBe(reais(c.saldo));
    saldoAntes = await saldos();
    // Confirmada de novo, a das contas regrava o mesmo saldo e a mesma data
    await cadastro("contas-bancarias", planilhas[0][1]);
    expect(await quantos()).toEqual(antes);
    expect(await saldos()).toBe(saldoAntes);
  });

  it("a linha com erro diz o que fazer e trava a planilha inteira; a corrigida entra, com os totais da planilha", async () => {
    const previas = [];
    for (const p of emPartes(base.lancamentos)) {
      const r = await lancar(p), erradas = r.json.linhas.filter((l: any) => l.status === "erro");
      expect(r.json.colunasIgnoradas).toEqual([]);
      // Duas tarifas iguais no mesmo dia, todo mês: entram, e a segunda diz qual é a primeira
      const iguais = r.json.linhas.filter((l: any) => l.avisos?.some((a: string) => /^Igual à linha \d+: entra também\. /.test(a)));
      expect(iguais.length).toBe(p.filter((l) => l[2] === "Tarifa de transferência").length / 2);
      expect(erradas).toEqual([]);
      // Uma linha errada de propósito trava a planilha inteira
      const ruim = p.map((l) => [...l]), errada = Math.floor(p.length / 2), VALOR = p[0].indexOf("Valor original da parcela (R$)");
      ruim[errada][VALOR] = "a combinar";
      const comErro = await lancar(ruim);
      expect(comErro.json.linhas.filter((l: any) => l.status === "erro").map((l: any) => l.linha)).toEqual([errada + 1]);
      expect((await lancar(ruim, "confirmar")).status).toBeGreaterThanOrEqual(400); expect(await contagem()).toEqual([0, 0]);
      // Corrigida na "Planilha com os erros" que o Frivo devolve: traz todas as linhas e todas as colunas que ele lê
      const { POST } = await import("@/app/api/importacao/lancamentos/erros/route");
      const corpo = JSON.stringify({ erros: comErro.json.linhas.map(({ linha, erros, valores }: any) => ({ linha, erros, valores })) });
      if (process.env.TAMANHO) console.info(`pedido da planilha de erros: ${p.length} linhas, ${Buffer.byteLength(corpo)} bytes; prévia: ${JSON.stringify(r.json).length}`);
      const xls = await POST(new NextRequest("http://localhost/api/importacao/lancamentos/erros", { method: "POST", body: corpo }));
      const certa = lerPlanilha(Buffer.from(await xls.arrayBuffer()), "erros.xlsx", MAX_BYTES_IMPORTACAO).map((l) => l.map((c) => (c ?? "") as string | number));
      const motivo = certa[0].length - 1;
      expect(certa).toHaveLength(p.length);
      // O motivo também vem na cancelada, que fica de fora
      expect(certa.flatMap((l, i) => (i && /^valor:/.test(String(l[motivo])) ? [i] : []))).toEqual([errada]);
      certa[errada][certa[0].indexOf("valor")] = p[errada][VALOR];
      corrigidas.push(certa);
      previas.push(await lancar(certa));
    }
    for (const lado of ["RECEITA", "DESPESA"] as const) {
      expect([lado, somar(previas, lado, "quantidade"), somar(previas, lado, "valor"), somar(previas, lado, "baixados")]).toEqual([lado, S[lado].quantidade, reais(S[lado].valor), S[lado].pagas.quantidade]);
    }
    for (const p of corrigidas) { const r = await lancar(p, "confirmar"); expect([r.status, r.json.erro]).toEqual([200, undefined]); lotes.push(r.json.loteId); }
    await loteNaHoraReal();
    expect(await contagem()).toEqual([S.RECEITA.quantidade, S.DESPESA.quantidade]);
  });

  it("as contas gravadas e a Conferência da mudança batem com a planilha", async () => {
    const cr = await prisma.contaReceber.findMany({ where: { excluidaEm: null } }), cp = await prisma.contaPagar.findMany({ where: { status: { not: "CANCELADO" } } });
    const cent = (v: unknown) => Math.round(Number(v) * 100), soma = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
    expect(soma(cr.map((c: any) => cent(c.valor)))).toBe(S.RECEITA.valor);
    expect(soma(cr.map((c: any) => cent(c.valorRecebido)))).toBe(S.RECEITA.pagas.valor);
    expect(soma(cp.map((c: any) => cent(c.valorTotal)))).toBe(S.DESPESA.valor);
    expect(soma(cp.map((c: any) => cent(c.saldoRestante)))).toBe(S.DESPESA.emAberto.valor);
    const { carregarConferencia } = await import("@/lib/conferencia-mudanca/servidor");
    const c = await carregarConferencia(EMPRESA, { dinheiro: true, custo: true, temModulo: () => true });
    const linha = (item: string) => { const l = c.linhas.find((x) => x.item === item)!; return [l.quantidade, l.frivo]; };
    expect(linha("receberAberto")).toEqual([S.RECEITA.emAberto.quantidade, reais(S.RECEITA.emAberto.valor)]);
    expect(linha("receberVencido")).toEqual([S.RECEITA.vencidas.quantidade, reais(S.RECEITA.vencidas.valor)]);
    expect(linha("pagarAberto")).toEqual([S.DESPESA.emAberto.quantidade, reais(S.DESPESA.emAberto.valor)]);
    expect(linha("pagarVencido")).toEqual([S.DESPESA.vencidas.quantidade, reais(S.DESPESA.vencidas.valor)]);
  });

  it("a conta antiga já paga não muda o saldo do banco nem manda e-mail ao cliente", async () => {
    expect(await saldos()).toBe(saldoAntes);
    expect(email.mandados).toEqual([]);
    // O controle: uma conta em aberto que vence hoje recebe o lembrete, e então o e-mail de mentira funciona
    const cliente = await prisma.cliente.findFirst({ where: { nome: base.clientes[1].nome } });
    const hoje = await prisma.contaReceber.create({ data: { empresaId: EMPRESA, clienteId: cliente.id, numero: "CONTROLE", descricao: "Controle", valor: 10, status: "A_RECEBER", dataVencimento: new Date(`${DIA_DA_MUDANCA}T00:00:00Z`) } });
    const { processarReguaCobranca } = await import("@/lib/financeiro/regua-cobranca-server");
    await processarReguaCobranca({});
    const lembretes = await prisma.cobrancaLembrete.findMany({ where: { status: "ENVIADO" }, include: { contaReceber: true } });
    expect(lembretes.map((l: any) => l.contaReceberId)).toContain(hoje.id);
    expect(lembretes.filter((l: any) => l.contaReceber.status === "RECEBIDO")).toEqual([]);
    expect(email.mandados.length, JSON.stringify(lembretes.map((l: any) => [l.contaReceber.numero, l.para, l.erro]))).toBe(lembretes.length);
    // A conta que já teve lembrete não sai no desfazer (o cliente recebeu o e-mail): aqui, apaga o envio para seguir o ensaio
    const comLembrete = lembretes.map((l: any) => l.contaReceberId).filter((id: string) => id !== hoje.id);
    const { previaDesfazer } = await import("@/lib/importacao/lotes");
    const presas = [];
    for (const id of lotes) presas.push(...(await previaDesfazer(id, { empresaId: EMPRESA, pode: () => true, temModulo: () => true }))!.ficam);
    expect(presas).toHaveLength(new Set(comLembrete).size);
    await prisma.cobrancaLembrete.deleteMany({}); await prisma.contaReceberEvento.deleteMany({ where: { tipo: "COBRANCA_ENVIADA" } }); await prisma.emailLog.deleteMany({});
    await prisma.contaReceber.delete({ where: { id: hoje.id } });
  });

  it("a mesma planilha de novo, a original ou a corrigida, não lança nada", async () => {
    const antes = await contagem();
    for (const p of [...emPartes(base.lancamentos), ...corrigidas]) {
      const r = await lancar(p);
      expect(r.json.resumo).toMatchObject({ criar: 0, erros: 0, fora: p.length - 1, avisos: 0 });
    }
    await lancar(corrigidas[0], "confirmar");
    expect(await contagem()).toEqual(antes);
  });

  it("o relatório tirado depois não dobra a parcela paga em parte e diz o que mudou", async () => {
    const depois = base.lancamentos.map((l) => ({ ...l }));
    const pega = (f: (l: Lancamento) => boolean) => { const i = depois.findIndex((l) => !l.cancelada && !mexidas.includes(l) && f(l)); mexidas.push(depois[i]); return i; };
    const mexidas: Lancamento[] = [];
    const emParte = (l: Lancamento) => l.pago > 0 && l.pago < l.valor, aberta = (l: Lancamento) => !l.pago && l.vencimento > DIA_DA_MUDANCA;
    const quitada = pega((l) => l.lado === "RECEITA" && emParte(l)), maisUmPouco = pega((l) => l.lado === "DESPESA" && emParte(l)), paga = pega((l) => l.lado === "RECEITA" && aberta(l));
    const adiada = pega((l) => l.lado === "RECEITA" && aberta(l)), renomeada = pega((l) => l.lado === "RECEITA" && aberta(l)), cancelada = pega((l) => l.lado === "DESPESA" && aberta(l));
    for (const i of [quitada, paga]) Object.assign(depois[i], { pago: depois[i].valor, baixa: "2027-01-29" });
    depois[maisUmPouco].pago += 100;
    // No Frivo, a pessoa adiou uma, mudou a descrição de outra e cancelou a terceira
    const conta = async (i: number) => {
      const l = depois[i], onde = { descricao: l.descricao, dataVencimento: new Date(`${l.vencimento}T00:00:00Z`) };
      return l.lado === "RECEITA" ? prisma.contaReceber.findFirst({ where: { ...onde, cliente: { nome: l.pessoa } } }) : prisma.contaPagar.findFirst({ where: { ...onde, fornecedor: l.pessoa } });
    };
    const a = await conta(adiada), n = await conta(renomeada), c = await conta(cancelada);
    await prisma.contaReceber.update({ where: { id: a.id }, data: { dataVencimento: new Date("2028-02-17T00:00:00Z"), vencimentoOriginal: a.dataVencimento } });
    await prisma.contaReceber.update({ where: { id: n.id }, data: { descricao: "Outro nome" } });
    await prisma.contaPagar.update({ where: { id: c.id }, data: { status: "CANCELADO", motivoCancelamento: "Compra desfeita" } });
    // E no sistema anterior apareceu mais uma tarifa igual às duas de janeiro
    const tarifa = depois.filter((l) => l.descricao === "Tarifa de transferência").at(-1)!;
    depois.push({ ...tarifa });

    const linhas: any[] = [];
    for (const [k, p] of emPartes(depois).entries()) linhas.push(...(await lancar(p)).json.linhas.map((l: any) => ({ ...l, i: k * POR_ARQUIVO + l.linha - 2 })));
    const da = (i: number) => { const l = linhas.find((x) => x.i === i); return [l.status, (l.avisos ?? []).join(" ")]; };
    expect(da(quitada)).toEqual(["fora", expect.stringMatching(/^Baixada na planilha em 29\/01\/2027 e em aberto no Frivo \(R\$.*\)\. Registre o recebimento na /)]);
    expect(da(paga)).toEqual(["fora", expect.stringMatching(/^Baixada na planilha/)]);
    expect(da(maisUmPouco)).toEqual(["fora", expect.stringMatching(/^Na planilha faltam .*; no Frivo, .*Registre o pagamento da diferença na /)]);
    expect(da(adiada)).toEqual(["fora", ""]);
    expect(da(renomeada)).toEqual(["criar", expect.stringContaining(`Parecida com a ${n.numero} (Outro nome)`)]);
    expect(da(cancelada)).toEqual(["criar", expect.stringContaining(`A ${c.numero}, igual, foi cancelada no Frivo`)]);
    expect(da(depois.length - 1)).toEqual(["criar", expect.stringMatching(/^Igual à linha \d+, já lançada na CP-.*: entra como outra conta\. Se é repetição, apague esta linha\.$/)]);
    // Fora essas, nada entra e nada avisa
    expect(linhas.filter((l) => l.status === "criar").map((l) => l.i).sort((x, y) => x - y)).toEqual([renomeada, cancelada, depois.length - 1].sort((x, y) => x - y));
    expect(linhas.filter((l) => l.status === "erro")).toEqual([]);
    expect(linhas.filter((l) => l.avisos?.length)).toHaveLength(6);

    // Com um código próprio, a tarifa a mais também entra, sem levar as outras junto
    const so = relatorioContaAzul([tarifa, tarifa, tarifa]); so[3][9] = "TARIFA 3";
    expect((await lancar(so)).json.resumo).toMatchObject({ criar: 1, fora: 2, erros: 0 });
    await prisma.contaReceber.update({ where: { id: a.id }, data: { dataVencimento: a.dataVencimento, vencimentoOriginal: a.vencimentoOriginal } });
    await prisma.contaReceber.update({ where: { id: n.id }, data: { descricao: n.descricao } });
    await prisma.contaPagar.update({ where: { id: c.id }, data: { status: c.status, motivoCancelamento: null } });
  });

  it("a baixa antiga em conta sem saldo inicial avisa antes de importar", async () => {
    const l: Lancamento = { ...base.lancamentos.find((x) => x.lado === "RECEITA" && x.pago === x.valor)!, descricao: "Recebida no caixa", conta: "Caixa" };
    const r = await lancar(relatorioContaAzul([l, { ...l, descricao: "Outra no caixa" }]));
    expect(r.json.semSaldo).toEqual([{ conta: "Caixa", quantidade: 2 }]);
    expect((await lancar(relatorioContaAzul([{ ...l, conta: base.contas[1].nome }]))).json.semSaldo).toEqual([]);
  });

  it("desfazer tira tudo, o saldo volta igual, e a planilha entra de novo sem aviso", async () => {
    const mod = await import("@/app/api/importacao/lotes/[id]/desfazer/route");
    await loteNaHoraReal(); // o passo anterior mexeu em três contas e devolveu
    for (const id of lotes)
      for (let i = 0; i < 30; i++) {
        const d = await (await mod.POST(new Request("http://x"), { params: Promise.resolve({ id }) })).json();
        expect([d.erro, d.ficam]).toEqual([undefined, []]);
        if (!d.restantes) break;
      }
    expect(await contagem()).toEqual([0, 0]);
    expect(await saldos()).toBe(saldoAntes);
    const previas = [];
    for (const p of corrigidas) previas.push(await lancar(p));
    expect(somar(previas, "RECEITA", "valor")).toBe(reais(S.RECEITA.valor));
    expect(somar(previas, "DESPESA", "valor")).toBe(reais(S.DESPESA.valor));
    expect(previas.flatMap((p) => p.json.linhas).filter((l: any) => l.avisos?.some((a: string) => /, igual,|já lançada|Parecida/.test(a)))).toEqual([]);
  });
});
