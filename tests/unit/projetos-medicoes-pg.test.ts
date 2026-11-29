/**
 * Projetos / obras (O-4, PR B) — as medições da obra com rotas reais, Prisma real e PostgreSQL real. Contas feitas à mão
 * nos comentários. Dados fictícios.
 *
 * A obra (valor fechado R$ 100.000,00, plano Misto com entrada de R$ 30.000,00, retenção de 5%):
 *   1 Dutos         A  120 m  × 250,00   = 30.000,00  (etapa Dutos: 120 m previstos; OS1 48 m em 20/01; OS2 72 m em 10/02)
 *                   B    3 un × 33,3333  =    100,00  (sem etapa)
 *   2 Equipamentos  C   10 un × 6.990,00 = 69.900,00  (etapa Equipamentos, sem quantidade: OS3 concluída em 25/01; OS4 aberta)
 *                                          100.000,00
 *
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/projetos-medicoes-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais, type Acao, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_projetos_medicoes_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const como = (permissoes: Permissoes = permissoesTotais(), empresaId = "e1") => {
  sessao.atual = { user: { id: empresaId === "e1" ? "uA" : "uB", name: "Gabriela (fictícia)", email: "g@x.exemplo", empresaId, role: "OPERADOR", permissoes, tecnicoId: null } };
};
const so = (m: Record<string, Acao[]>) => como(montarPermissoes(m));
const sp = (s: string) => s.replace(/ /g, " ");

const ROTAS = {
  projetos: "projetos", plano: "projetos/[id]/plano-recebimento", medicoes: "projetos/[id]/medicoes", medicao: "projetos/[id]/medicoes/[medicaoId]",
  cancelar: "projetos/[id]/medicoes/[medicaoId]/cancelar", proposta: "projetos/[id]/medicoes/[medicaoId]/proposta", config: "projetos/[id]/medicoes/config",
} as const;
async function chamar(rota: keyof typeof ROTAS, metodo: string, op: { id?: string; medicaoId?: string; corpo?: unknown } = {}) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${ROTAS[rota]}/route`);
  const req = new NextRequest("http://localhost/api/x", { method: metodo, headers: { "Content-Type": "application/json" }, body: op.corpo === undefined ? undefined : JSON.stringify(op.corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve({ id: op.id ?? "", medicaoId: op.medicaoId ?? "" }) });
  return { status: res.status, json: await res.json().catch(() => null) };
}

describe.skipIf(!URL_PG)("Projetos O-4, PR B — as medições da obra (PostgreSQL real)", () => {
  let prisma: any;
  let obra: string;
  let A: string, B: string, C: string, E1: string, E2: string;

  /** A medição como a tela recebe: [descrição, anterior, período, valor do período] por linha, e os valores */
  const ler = async (medicaoId: string) => (await chamar("medicao", "GET", { id: obra, medicaoId })).json;
  const linhas = (m: any) => m.linhas.map((l: any) => [l.descricao, l.quantidadeAnterior, l.quantidadePeriodo, l.valorPeriodo]);
  const nova = async (periodoInicio: string, periodoFim: string) => {
    const r = await chamar("medicoes", "POST", { id: obra, corpo: { periodoInicio, periodoFim } });
    expect(r.status, JSON.stringify(r.json)).toBe(201);
    return r.json.id as string;
  };
  const salvar = (medicaoId: string, m: any, q: Record<string, number | string>, extra: Record<string, unknown> = {}) => chamar("medicao", "PUT", {
    id: obra, medicaoId,
    corpo: { periodoInicio: m.periodoInicio, periodoFim: m.periodoFim, observacao: m.observacao, linhas: m.linhas.map((l: any) => ({ id: l.id, quantidadePeriodo: q[l.descricao] ?? l.quantidadePeriodo })), ...extra },
  });
  const situacao = (medicaoId: string, s: string) => prisma.projetoMedicao.update({ where: { id: medicaoId }, data: { situacao: s } });
  const os = async (numero: string, etapaId: string, concluida: string | null, qtd: number | null) => {
    const o = await prisma.ordemServico.create({ data: { empresaId: "e1", numero, clienteId: "c1", criadoPorId: "uA", descricao: `OS ${numero} (fictícia)`, status: concluida ? "CONCLUIDA" : "AGENDADA", dataConclusao: concluida ? new Date(`${concluida}T15:00:00Z`) : null } });
    await prisma.projetoOs.create({ data: { empresaId: "e1", projetoId: obra, etapaId, ordemServicoId: o.id, origem: "MANUAL", quantidadeExecutada: qtd } });
  };

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await Promise.all(Object.values(ROTAS).map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Ventura Climatização (fictícia)", cnpj: "04.252.011/0001-10", email: "e@x.exemplo" },
      { id: "e2", nome: "Outra (fictícia)", cnpj: "98.765.432/0001-10", email: "o@x.exemplo" },
    ] });
    await prisma.usuario.createMany({ data: [{ id: "uA", empresaId: "e1", nome: "Gabriela (fictícia)", email: "g@x.exemplo", senha: "x" }, { id: "uB", empresaId: "e2", nome: "Beto (fictício)", email: "b@x.exemplo", senha: "x" }] });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Condomínio Aurora (fictício)", cpfCnpj: "11222333000181" } });
  }, 180_000);
  afterAll(async () => { await prisma?.$disconnect(); execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" }); });

  beforeEach(async () => {
    await prisma.contaReceber.deleteMany({});
    await prisma.projeto.deleteMany({});
    await prisma.ordemServico.deleteMany({});
    await prisma.numeracao.deleteMany({});
    como();
    obra = (await chamar("projetos", "POST", { corpo: { titulo: "Sede (fictícia)", clienteId: "c1", dataInicio: "2027-01-01", dataFim: "2027-04-30", valorFechado: 100000 } })).json.id;
    expect((await chamar("plano", "PUT", { id: obra, corpo: { plano: "MISTO", faturamento: "SERVICO", linhas: [{ tipo: "ENTRADA", vencimento: "2027-01-05", valor: 30000 }] } })).status).toBe(200);
    expect((await chamar("config", "PUT", { id: obra, corpo: { periodicidade: "MENSAL", diasVencimento: 10, retencao: true, retencaoPercentual: "5", assinatura: false } })).status).toBe(200);
    E1 = (await prisma.projetoEtapa.create({ data: { empresaId: "e1", projetoId: obra, ordem: 1, nome: "Dutos", quantidadePrevista: 120, unidadeQuantidade: "m" } })).id;
    E2 = (await prisma.projetoEtapa.create({ data: { empresaId: "e1", projetoId: obra, ordem: 2, nome: "Equipamentos" } })).id;
    const cap1 = await prisma.projetoCapitulo.create({ data: { empresaId: "e1", projetoId: obra, planilha: "CONTRATO", ordem: 1, codigo: "1", nome: "Dutos" } });
    const cap2 = await prisma.projetoCapitulo.create({ data: { empresaId: "e1", projetoId: obra, planilha: "CONTRATO", ordem: 2, codigo: "2", nome: "Equipamentos" } });
    const item = (capituloId: string, ordem: number, descricao: string, unidade: string, quantidade: number, valorUnitario: number, etapaId: string | null) =>
      prisma.projetoItem.create({ data: { empresaId: "e1", projetoId: obra, capituloId, planilha: "CONTRATO", ordem, descricao, unidade, quantidade, valorUnitario, etapaId } });
    A = (await item(cap1.id, 1, "Duto galvanizado", "m", 120, 250, E1)).id;
    B = (await item(cap1.id, 2, "Grelha de insuflamento", "un", 3, 33.3333, null)).id;
    C = (await item(cap2.id, 1, "Split 36.000 BTU/h", "un", 10, 6990, E2)).id;
    await os("OS-1", E1, "2027-01-20", 48);
    await os("OS-2", E1, "2027-02-10", 72);
    await os("OS-3", E2, "2027-01-25", null);
    await os("OS-4", E2, null, null);
  });

  it("a medição nova PROPÕE pelo executado até o fim do período; o desconto da entrada e a retenção (contas à mão)", async () => {
    const id = await nova("2027-01-01", "2027-01-31");
    const m = await ler(id);
    // A: 48 de 120 m executados até 31/01 → 48 m; B sem etapa → 0; C: 1 de 2 OS concluídas até 31/01 → 50% de 10 = 5 un
    expect(linhas(m)).toEqual([["Duto galvanizado", 0, 48, 12000], ["Grelha de insuflamento", 0, 0, 0], ["Split 36.000 BTU/h", 0, 5, 34950]]);
    // bruto 12.000 + 34.950 = 46.950,00; desconto da entrada: 30.000 × 46.950 ÷ 100.000 = 14.085,00
    // retenção: 5% de (46.950 − 14.085 = 32.865,00) = 1.643,25; líquido: 32.865,00 − 1.643,25 = 31.221,75
    expect(m.valores).toEqual({ valorBruto: 46950, descontoEntrada: 14085, retencaoPercentual: 5, retencaoValor: 1643.25, valorLiquido: 31221.75 });
    expect(m).toMatchObject({ numero: 1, titulo: "Medição 1", situacao: "RASCUNHO", base: "PLANILHA", podeEditar: true, podeExcluir: true, podeCancelar: true });
    expect(m.linhas.map((l: any) => l.capitulo)).toEqual(["1 Dutos", "1 Dutos", "2 Equipamentos"]);
    expect(sp(m.eventos[0].detalhes)).toBe("Período 01/01/2027 a 31/01/2027. Proposta pela execução: 2 de 3 itens. bruto R$ 46.950,00 · desconto da entrada R$ 14.085,00 · retenção 5% R$ 1.643,25 · líquido R$ 31.221,75.");
    expect(sp((await prisma.projetoHistorico.findFirst({ where: { projetoId: obra, acao: "MEDICAO" }, orderBy: { criadoEm: "desc" } })).detalhes)).toBe("Medição 1 criada (01/01/2027 a 31/01/2027): R$ 46.950,00.");
  });

  it("editar o rascunho: o arredondamento sai do acumulado; passar de 100% do item bloqueia, cada linha no seu campo", async () => {
    const id = await nova("2027-01-01", "2027-01-31");
    let m = await ler(id);
    // B: 1 de 3 a 33,3333 → R$ 33,33 (33,3333 arredondado)
    expect((await salvar(id, m, { "Grelha de insuflamento": "1" })).status).toBe(200);
    m = await ler(id);
    expect(linhas(m)[1]).toEqual(["Grelha de insuflamento", 0, 1, 33.33]);
    // bruto 46.983,33; desconto 30.000 × 46.983,33 ÷ 100.000 = 14.094,999 → 14.095,00
    // retenção 5% de 32.888,33 = 1.644,4165 → 1.644,42; líquido 32.888,33 − 1.644,42 = 31.243,91
    expect(m.valores).toEqual({ valorBruto: 46983.33, descontoEntrada: 14095, retencaoPercentual: 5, retencaoValor: 1644.42, valorLiquido: 31243.91 });
    // 121 m em A e 4 un em B: as duas passam de 100%
    const r = await salvar(id, m, { "Duto galvanizado": "121", "Grelha de insuflamento": "4" });
    expect(r.status).toBe(400);
    const [la, lb] = [m.linhas[0].id, m.linhas[1].id];
    expect(r.json.erro).toBe("2 itens passam de 100%. Ajuste as quantidades.");
    expect(r.json.campos).toEqual({ [`linha:${la}`]: "Passa de 100% do item: o saldo é 120 m.", [`linha:${lb}`]: "Passa de 100% do item: o saldo é 3 un." });
    // nada foi gravado
    expect(linhas(await ler(id))[0]).toEqual(["Duto galvanizado", 0, 48, 12000]);
    // quantidade negativa e fim antes do início: erro no campo
    expect((await salvar(id, m, { "Duto galvanizado": "-1" })).json.campos).toEqual({ "linhas.0.quantidadePeriodo": "Quantidade inválida." });
    expect((await salvar(id, m, {}, { periodoFim: "2026-12-31" })).json.campos).toEqual({ periodoFim: "O fim não pode ser antes do início." });
  });

  it("três medições fecham EXATAMENTE o contratado e a entrada (contas à mão)", async () => {
    const m1 = await nova("2027-01-01", "2027-01-31");
    expect((await salvar(m1, await ler(m1), { "Grelha de insuflamento": 1 })).status).toBe(200);
    await situacao(m1, "ENVIADA");
    // Medição 2 (fevereiro): A executou 120 de 120 → 120 − 48 = 72 m; C segue 1 de 2 OS → nada novo
    const m2 = await nova("2027-02-01", "2027-02-28");
    let m = await ler(m2);
    expect(linhas(m)).toEqual([["Duto galvanizado", 48, 72, 18000], ["Grelha de insuflamento", 1, 0, 0], ["Split 36.000 BTU/h", 5, 0, 0]]);
    // desconto: 30.000 × (46.983,33 + 18.000) ÷ 100.000 = 19.494,999 → 19.495,00 − 14.095,00 já descontado = 5.400,00
    // retenção 5% de 12.600 = 630,00; líquido 11.970,00
    expect(m.valores).toEqual({ valorBruto: 18000, descontoEntrada: 5400, retencaoPercentual: 5, retencaoValor: 630, valorLiquido: 11970 });
    await situacao(m2, "APROVADA");
    // Medição 3: o resto (B 2 un, C 5 un)
    const m3 = await nova("2027-03-01", "2027-03-31");
    m = await ler(m3);
    expect((await salvar(m3, m, { "Grelha de insuflamento": 2, "Split 36.000 BTU/h": 5 })).status).toBe(200);
    m = await ler(m3);
    // B: R$ (33,3333 × 3 = 100,00) − R$ (33,3333 × 1 = 33,33) = 66,67 — a grelha fecha em 33,33 + 66,67 = 100,00
    // C: 69.900,00 − 34.950,00 = 34.950,00; bruto 35.016,67 — as três: 46.983,33 + 18.000,00 + 35.016,67 = 100.000,00
    expect(linhas(m)).toEqual([["Duto galvanizado", 120, 0, 0], ["Grelha de insuflamento", 1, 2, 66.67], ["Split 36.000 BTU/h", 5, 5, 34950]]);
    // desconto: alvo 30.000 (a obra toda) − 19.495,00 = 10.505,00 → a entrada fecha em 14.095 + 5.400 + 10.505 = 30.000,00
    // retenção 5% de 24.511,67 = 1.225,5835 → 1.225,58; líquido 24.511,67 − 1.225,58 = 23.286,09
    expect(m.valores).toEqual({ valorBruto: 35016.67, descontoEntrada: 10505, retencaoPercentual: 5, retencaoValor: 1225.58, valorLiquido: 23286.09 });
    const lista = (await chamar("medicoes", "GET", { id: obra })).json;
    // retido: 1.644,42 (m1, já com a grelha) + 630,00 + 1.225,58 = 3.500,00 — 5% de (100.000 − 30.000)
    expect(lista.resumo).toEqual({ contratado: 100000, medido: 100000, saldo: 0, retido: 3500, descontoEntrada: 30000, entrada: 30000 });
    // Nada passa de 100%: qualquer quantidade a mais no rascunho é recusada (saldo 0)
    const r = await salvar(m3, m, { "Duto galvanizado": "0,01" });
    expect(r.json.campos[`linha:${m.linhas[0].id}`]).toBe("Passa de 100% do item: o saldo é 0 m.");
  });

  it("cancelar com motivo tira a medição do acumulado (o saldo volta); a recebida não cancela; excluir só o rascunho", async () => {
    const m1 = await nova("2027-01-01", "2027-01-31");
    await situacao(m1, "ENVIADA");
    const m2 = await nova("2027-02-01", "2027-02-28");
    expect(linhas(await ler(m2))[0]).toEqual(["Duto galvanizado", 48, 72, 18000]);
    expect((await chamar("cancelar", "POST", { id: obra, medicaoId: m1, corpo: { motivo: "" } })).json.campos).toEqual({ motivo: "Informe o motivo do cancelamento." });
    expect((await chamar("cancelar", "POST", { id: obra, medicaoId: m1, corpo: { motivo: "Cliente pediu para refazer o período" } })).status).toBe(200);
    // m2 (rascunho): o anterior volta a 0 e o limite volta a 120
    const m = await ler(m2);
    expect(m.linhas[0]).toMatchObject({ quantidadeAnterior: 0, quantidadePeriodo: 72, limite: 120 });
    expect((await ler(m1))).toMatchObject({ situacao: "CANCELADA", cancelamentoMotivo: "Cliente pediu para refazer o período", podeEditar: false, podeCancelar: false });
    expect(sp((await ler(m1)).eventos[0].detalhes)).toBe("De Enviada ao cliente. Motivo: Cliente pediu para refazer o período");
    expect((await chamar("medicoes", "GET", { id: obra })).json.resumo.medido).toBe(18000);
    // excluir: a enviada/cancelada não; o rascunho sim
    expect((await chamar("medicao", "DELETE", { id: obra, medicaoId: m1 })).json.erro).toBe("Só a medição em rascunho pode ser excluída. Cancele a medição.");
    expect((await chamar("medicao", "DELETE", { id: obra, medicaoId: m2 })).status).toBe(200);
    expect(await prisma.projetoMedicao.count({ where: { id: m2 } })).toBe(0);
    // a recebida não cancela
    const m3 = await nova("2027-03-01", "2027-03-31");
    await situacao(m3, "RECEBIDA");
    expect((await chamar("cancelar", "POST", { id: obra, medicaoId: m3, corpo: { motivo: "Teste" } })).status).toBe(409);
  });

  it("uma medição em rascunho por vez; editar só o rascunho; a versão que mudou; refazer a proposta", async () => {
    const m1 = await nova("2027-01-01", "2027-01-31");
    expect((await chamar("medicoes", "POST", { id: obra, corpo: { periodoInicio: "2027-02-01", periodoFim: "2027-02-28" } })).json.erro).toBe("Já existe uma medição em rascunho. Conclua ou exclua antes de criar outra.");
    let m = await ler(m1);
    expect((await salvar(m1, m, { "Duto galvanizado": 10 }, { versao: "2000-01-01T00:00:00.000Z" })).status).toBe(409);
    expect((await salvar(m1, m, { "Duto galvanizado": 10 }, { versao: m.versao })).status).toBe(200);
    // estender o período até fevereiro e refazer a proposta: A vira 120 (executado até 28/02)
    m = await ler(m1);
    expect((await salvar(m1, m, {}, { periodoFim: "2027-02-28" })).status).toBe(200);
    expect((await chamar("proposta", "POST", { id: obra, medicaoId: m1 })).status).toBe(200);
    m = await ler(m1);
    expect(linhas(m)[0]).toEqual(["Duto galvanizado", 0, 120, 30000]);
    expect(m.eventos[0].acao).toBe("Refez a proposta pela execução");
    await situacao(m1, "ENVIADA");
    expect((await salvar(m1, m, { "Duto galvanizado": 1 })).json.erro).toBe("Só a medição em rascunho pode ser alterada.");
  });

  it("obra sem planilha mede pelas etapas com valor; sem retenção e fora do Misto, sem desconto", async () => {
    await prisma.projetoItem.deleteMany({ where: { projetoId: obra } });
    await prisma.projetoCapitulo.deleteMany({ where: { projetoId: obra } });
    await prisma.projetoEtapa.update({ where: { id: E1 }, data: { valor: 60000 } });
    await prisma.projetoEtapa.update({ where: { id: E2 }, data: { valor: 40000 } });
    expect((await chamar("plano", "PUT", { id: obra, corpo: { plano: "MEDICAO", faturamento: "SERVICO", linhas: [] } })).status).toBe(200);
    expect((await chamar("config", "PUT", { id: obra, corpo: { periodicidade: "QUINZENAL", diasVencimento: "", retencao: false, assinatura: true } })).status).toBe(200);
    const id = await nova("2027-01-01", "2027-01-31");
    const m = await ler(id);
    // Dutos: 40% executado → 0,4 vb × 60.000 = 24.000; Equipamentos: 50% → 20.000
    expect(m.base).toBe("ETAPAS");
    expect(m.linhas.map((l: any) => [l.descricao, l.unidade, l.quantidadeContratada, l.quantidadePeriodo, l.valorPeriodo])).toEqual([["Dutos", "vb", 1, 0.4, 24000], ["Equipamentos", "vb", 1, 0.5, 20000]]);
    expect(m.valores).toEqual({ valorBruto: 44000, descontoEntrada: 0, retencaoPercentual: null, retencaoValor: 0, valorLiquido: 44000 });
    expect((await chamar("medicoes", "GET", { id: obra })).json.config).toEqual({ periodicidade: "QUINZENAL", diasVencimento: null, retencaoPercentual: null, assinatura: true });
  });

  it("quando não dá: plano sem medição, obra sem planilha nem valor; permissão; outra empresa; configuração com erro no campo", async () => {
    expect((await chamar("config", "PUT", { id: obra, corpo: { periodicidade: "MENSAL", retencao: true, retencaoPercentual: "" } })).json.campos).toEqual({ retencaoPercentual: "A retenção vai de 0,01% a 99,99%." });
    expect((await chamar("config", "PUT", { id: obra, corpo: { periodicidade: "MENSAL", diasVencimento: "400", retencao: false } })).json.campos).toEqual({ diasVencimento: "Informe de 0 a 365 dias." });
    expect(sp((await prisma.projetoHistorico.findFirst({ where: { projetoId: obra, acao: "MEDICAO" } })).detalhes)).toBe("Configuração das medições: Vencimento: — → 10 dias após a aprovação; Retenção: sem → 5%.");
    so({ projetos: ["visualizar", "editar"] });
    expect((await chamar("medicoes", "POST", { id: obra, corpo: { periodoInicio: "2027-01-01", periodoFim: "2027-01-31" } })).status).toBe(403);
    expect((await chamar("medicoes", "GET", { id: obra })).status).toBe(200);
    como(permissoesTotais(), "e2");
    expect((await chamar("medicoes", "GET", { id: obra })).status).toBe(404);
    como();
    expect((await chamar("plano", "PUT", { id: obra, corpo: { plano: "ENTRADA_PARCELAS", faturamento: "SERVICO", linhas: [{ tipo: "ENTRADA", vencimento: "2027-01-05", valor: 100000 }] } })).status).toBe(200);
    expect((await chamar("medicoes", "POST", { id: obra, corpo: { periodoInicio: "2027-01-01", periodoFim: "2027-01-31" } })).json.erro).toBe("O plano de recebimento desta obra não tem medições.");
    expect((await chamar("plano", "PUT", { id: obra, corpo: { plano: "MEDICAO", faturamento: "SERVICO", linhas: [] } })).status).toBe(200);
    await prisma.projetoItem.deleteMany({ where: { projetoId: obra } });
    expect((await chamar("medicoes", "GET", { id: obra })).json.bloqueioNova).toBe("Cadastre a planilha do contrato ou o valor das etapas para medir.");
  });
});
