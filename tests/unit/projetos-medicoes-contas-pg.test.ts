/**
 * Projetos / obras (O-4, PR C) — a medição aprovada vira conta a receber do sistema, com rotas reais, Prisma real e
 * PostgreSQL real; o recebimento e o estorno pelo núcleo do financeiro (lib/financeiro). Contas feitas à mão nos
 * comentários. Dados fictícios.
 *
 * A obra (a mesma de projetos-medicoes-pg): valor fechado R$ 100.000,00, Misto com entrada de R$ 30.000,00, retenção de 5%,
 * vencimento 10 dias após a aprovação. A medição 1 (janeiro, a proposta): bruto 46.950,00; desconto da entrada 14.085,00;
 * retenção 1.643,25; a faturar 31.221,75. A medição 2 (fevereiro): bruto 18.000,00; desconto 5.400,00; retenção 630,00;
 * a faturar 11.970,00.
 *
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/projetos-medicoes-contas-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais, type Acao, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_projetos_medicoes_contas_${process.pid}`;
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
  enviar: "projetos/[id]/medicoes/[medicaoId]/enviar", aprovar: "projetos/[id]/medicoes/[medicaoId]/aprovar", recusar: "projetos/[id]/medicoes/[medicaoId]/recusar",
  boletim: "projetos/[id]/medicoes/[medicaoId]/boletim", faturar: "projetos/[id]/medicoes/[medicaoId]/faturar", retencao: "projetos/[id]/medicoes/retencao",
  linkAprovar: "publico/obras/medicoes/[token]/aprovar", linkRecusar: "publico/obras/medicoes/[token]/recusar",
} as const;
type Op = { id?: string; medicaoId?: string; token?: string; corpo?: unknown; form?: FormData; headers?: Record<string, string> };
async function chamar(rota: keyof typeof ROTAS, metodo: string, op: Op = {}) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${ROTAS[rota]}/route`);
  return responder(mod[metodo], metodo, op);
}
async function responder(fn: (req: NextRequest, ctx: unknown) => Promise<Response>, metodo: string, op: Op) {
  const init: RequestInit = op.form
    ? { method: metodo, body: op.form, headers: op.headers }
    : { method: metodo, headers: { "Content-Type": "application/json", ...op.headers }, body: op.corpo === undefined ? undefined : JSON.stringify(op.corpo) };
  const res: Response = await fn(new NextRequest("http://localhost/api/x", init as never), { params: Promise.resolve({ id: op.id ?? "", medicaoId: op.medicaoId ?? "", token: op.token ?? "" }) });
  const tipo = res.headers.get("content-type") ?? "";
  return { status: res.status, json: tipo.includes("json") ? await res.json().catch(() => null) : null, res };
}
const PDF = () => new Uint8Array(Buffer.from("%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\ntrailer << >>\n%%EOF\n"));
const formAprovacao = (campos: Record<string, string>, comArquivo = true) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(campos)) f.append(k, v);
  if (comArquivo) f.append("arquivo", new File([PDF() as unknown as BlobPart], "aprovacao-cliente.pdf", { type: "application/pdf" }));
  return f;
};

describe.skipIf(!URL_PG)("Projetos O-4, PR C — a medição aprovada no contas a receber (PostgreSQL real)", () => {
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
    return o.id as string;
  };
  let os1: string;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    delete process.env.BLOB_READ_WRITE_TOKEN; // sem armazenamento: o arquivo fica no banco (o caminho do CI)
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await Promise.all(Object.values(ROTAS).map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Ventura Climatização (fictícia)", cnpj: "04.252.011/0001-10", email: "e@x.exemplo" },
      { id: "e2", nome: "Outra (fictícia)", cnpj: "98.765.432/0001-10", email: "o@x.exemplo" },
    ] });
    await prisma.usuario.createMany({ data: [{ id: "uA", empresaId: "e1", nome: "Gabriela (fictícia)", email: "g@x.exemplo", senha: "x" }, { id: "uB", empresaId: "e2", nome: "Beto (fictício)", email: "b@x.exemplo", senha: "x" }] });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Condomínio Aurora (fictício)", cpfCnpj: "11222333000181" } });
    // Parte 5a: este teste é do faturamento, não da conferência — a empresa fatura sem esperar a conferência
    await prisma.configuracao.create({ data: { empresaId: "e1", faturarEsperaConferencia: false } });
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
    os1 = await os("OS-1", E1, "2027-01-20", 48);
    await os("OS-2", E1, "2027-02-10", 72);
    await os("OS-3", E2, "2027-01-25", null);
    await os("OS-4", E2, null, null);
  });


  /* ───────── PR C ───────── */

  const hojeBR = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
  const maisDias = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
  const aprovar = async (id: string) => {
    const r = await chamar("aprovar", "POST", { id: obra, medicaoId: id, form: formAprovacao({ nome: "Marta Lins (fictícia)" }) });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    return r.json;
  };
  const contasDe = (medicaoId: string) => prisma.contaReceber.findMany({ where: { projetoMedicaoId: medicaoId }, orderBy: { numero: "asc" } });
  const situacaoDe = async (id: string) => (await prisma.projetoMedicao.findUnique({ where: { id }, select: { situacao: true } })).situacao;
  const receber = async (contaId: string, valor?: number) => {
    const { registrarRecebimento } = await import("@/lib/financeiro/parcelas-server");
    return prisma.$transaction((tx: any) => registrarRecebimento(tx, { empresaId: "e1", contaId, valor, data: new Date("2027-03-05T12:00:00Z"), origem: "MANUAL", usuarioId: "uA" }));
  };
  const resumo = async () => (await chamar("medicoes", "GET", { id: obra })).json.resumo;
  const separado = (pct: number) => chamar("plano", "PUT", { id: obra, corpo: { plano: "MISTO", faturamento: "SEPARADO", divisaoTipo: "PERCENTUAL", divisaoMateriais: pct, linhas: [{ tipo: "ENTRADA", vencimento: "2027-01-05", valor: 30000 }] } });

  it("aprovada vira conta a receber: materiais e serviços pela divisão da obra, vencimento 10 dias após a aprovação; a medição fica Faturada", async () => {
    expect((await separado(40)).status).toBe(200);
    const m1 = await nova("2027-01-01", "2027-01-31");
    const r = await aprovar(m1);
    const contas = await contasDe(m1);
    // a faturar 31.221,75: materiais 40% = 12.488,70; serviços 31.221,75 − 12.488,70 = 18.733,05
    expect(contas.map((c: any) => [c.projetoDocumento, Number(c.valor), c.status, c.dataVencimento.toISOString().slice(0, 10), c.projetoId, c.clienteId, c.projetoRetencao])).toEqual([
      ["MATERIAIS", 12488.7, "A_RECEBER", maisDias(hojeBR(), 10), obra, "c1", false],
      ["SERVICO", 18733.05, "A_RECEBER", maisDias(hojeBR(), 10), obra, "c1", false],
    ]);
    expect(contas.map((c: any) => sp(c.descricao).replace(/OBR-\d+/, "OBR-N"))).toEqual(["Medição 1 (materiais e equipamentos) — OBR-N Sede (fictícia)", "Medição 1 (serviços) — OBR-N Sede (fictícia)"]);
    expect(r.contas).toEqual(contas.map((c: any) => c.numero));
    expect(await situacaoDe(m1)).toBe("FATURADA");
    const m = await ler(m1);
    expect(m).toMatchObject({ situacao: "FATURADA", podeFaturar: false, podeCancelar: true });
    expect(m.contas.map((c: any) => [c.numero, c.valor, c.recebido, c.status])).toEqual(contas.map((c: any) => [c.numero, Number(c.valor), 0, "A_RECEBER"]));
    expect(m.eventos[0].acao).toBe("Faturou");
    expect(sp(m.eventos[0].detalhes)).toContain(`vence em ${maisDias(hojeBR(), 10).split("-").reverse().join("/")}`);
    expect(await prisma.contaReceberEvento.count({ where: { contaReceberId: { in: contas.map((c: any) => c.id) }, tipo: "CRIADA" } })).toBe(2);
    expect(await resumo()).toMatchObject({ medido: 46950, faturado: 31221.75, recebido: 0, retido: 1643.25, retencaoLiberada: 0, retencaoALiberar: 1643.25 });
  });

  it("Recebida só com TODAS as contas quitadas (parcial e uma das duas não bastam; parcelada, as parcelas); o estorno volta a Faturada", async () => {
    expect((await separado(40)).status).toBe(200);
    const m1 = await nova("2027-01-01", "2027-01-31");
    await aprovar(m1);
    const [mat, serv] = (await contasDe(m1)).sort((a: any, b: any) => (a.projetoDocumento < b.projetoDocumento ? -1 : 1));
    expect(mat.projetoDocumento).toBe("MATERIAIS");
    await receber(mat.id, 5000);
    expect(await situacaoDe(m1)).toBe("FATURADA");
    const rec = await receber(mat.id);                    // o resto dos materiais: 12.488,70 − 5.000,00 = 7.488,70
    expect(rec).toMatchObject({ valor: 7488.7, quitou: true });
    expect(await situacaoDe(m1)).toBe("FATURADA");       // os serviços ainda em aberto
    // serviços 18.733,05 parcelados em 2: 9.366,52 + 9.366,53
    const { parcelarConta } = await import("@/lib/financeiro/parcelas-server");
    await prisma.$transaction((tx: any) => parcelarConta(tx, { empresaId: "e1", contaId: serv.id, parcelas: [{ vencimento: "2027-04-10", valor: 9366.52 }, { vencimento: "2027-05-10", valor: 9366.53 }], usuarioId: "uA" }));
    const ps = await prisma.contaReceber.findMany({ where: { lancamentoId: serv.id }, orderBy: { parcelaNumero: "asc" } });
    expect(ps.map((p: any) => Number(p.valor))).toEqual([9366.52, 9366.53]);
    await receber(ps[0].id);
    expect(await situacaoDe(m1)).toBe("FATURADA");
    const ultima = await receber(ps[1].id);
    expect(await situacaoDe(m1)).toBe("RECEBIDA");
    const m = await ler(m1);
    expect(m.eventos[0]).toMatchObject({ acao: "Recebida", usuarioNome: "Gabriela (fictícia)" });
    // recebido: 5.000,00 + 7.488,70 + 9.366,52 + 9.366,53 = 31.221,75 (tudo o que foi faturado)
    expect(await resumo()).toMatchObject({ faturado: 31221.75, recebido: 31221.75 });
    expect(m.contas.find((c: any) => c.documento === "SERVICO")).toMatchObject({ status: "PARCELADO", recebido: 18733.05 });
    // o estorno da última parcela: a medição volta a Faturada; o recebido cai 9.366,53
    const { estornarRecebimento } = await import("@/lib/financeiro/perda-estorno-server");
    const r = await prisma.$transaction((tx: any) => estornarRecebimento(tx, { empresaId: "e1", contaId: ps[1].id, recebimentoId: ultima.recebimentoId, motivo: "Baixa no dia errado", usuarioId: "uA" }));
    expect(r.medicaoReaberta).toBe(true);
    expect(await situacaoDe(m1)).toBe("FATURADA");
    expect((await ler(m1)).eventos[0]).toMatchObject({ acao: "Estorno" });
    expect((await resumo()).recebido).toBe(21855.22);   // 31.221,75 − 9.366,53
  });

  it("cancelar a faturada desfaz as contas sem recebimento; com recebimento, recusa e nada muda", async () => {
    const m1 = await nova("2027-01-01", "2027-01-31");
    await aprovar(m1);
    const [c1] = await contasDe(m1);
    expect(Number(c1.valor)).toBe(31221.75);
    expect((await chamar("cancelar", "POST", { id: obra, medicaoId: m1, corpo: { motivo: "Período errado" } })).status).toBe(200);
    const depois = await prisma.contaReceber.findUnique({ where: { id: c1.id } });
    expect(depois).toMatchObject({ status: "CANCELADO", motivoCancelamento: "Medição 1 cancelada: Período errado" });
    expect(sp((await ler(m1)).eventos[0].detalhes)).toBe(`De Faturada. Motivo: Período errado Conta a receber cancelada: ${c1.numero}.`);
    expect(await resumo()).toMatchObject({ medido: 0, faturado: 0 });
    // a medição 2 (o mesmo janeiro, de novo) com um recebimento de R$ 100,00: não cancela
    const m2 = await nova("2027-01-01", "2027-01-31");
    await aprovar(m2);
    const [c2] = await contasDe(m2);
    await receber(c2.id, 100);
    const r = await chamar("cancelar", "POST", { id: obra, medicaoId: m2, corpo: { motivo: "Período errado" } });
    expect(r.status).toBe(409);
    expect(r.json.erro.startsWith(`A conta ${c2.numero} desta medição não pode ser desfeita:`)).toBe(true);
    expect(await situacaoDe(m2)).toBe("FATURADA");
    expect((await prisma.contaReceber.findUnique({ where: { id: c2.id } })).status).toBe("A_RECEBER");
  });

  it("a retenção: liberada numa conta própria (não duas vezes); a medição com retenção liberada não cancela; o recebido conta a liberação", async () => {
    const m1 = await nova("2027-01-01", "2027-01-31");
    // enviada (ainda não aprovada): a retenção dela não está retida — nada a liberar
    await chamar("enviar", "POST", { id: obra, medicaoId: m1, corpo: { canal: "LINK" } });
    expect(await resumo()).toMatchObject({ retido: 0, retencaoALiberar: 0 });
    expect((await chamar("retencao", "POST", { id: obra, corpo: { vencimento: "2027-05-30" } })).json.erro).toBe("Não há retenção a liberar.");
    await aprovar(m1);
    expect((await chamar("retencao", "POST", { id: obra, corpo: {} })).json.campos).toEqual({ vencimento: "Informe o vencimento." });
    const r = await chamar("retencao", "POST", { id: obra, corpo: { vencimento: "2027-05-30" } });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    expect(r.json.valor).toBe(1643.25);
    const ret = await prisma.contaReceber.findMany({ where: { projetoId: obra, projetoRetencao: true } });
    expect(ret.map((c: any) => [Number(c.valor), c.status, c.dataVencimento.toISOString().slice(0, 10), c.projetoMedicaoId])).toEqual([[1643.25, "A_RECEBER", "2027-05-30", null]]);
    expect(sp(ret[0].descricao)).toMatch(/^Liberação da retenção — OBR-\d+ Sede \(fictícia\)$/);
    expect((await chamar("retencao", "POST", { id: obra, corpo: { vencimento: "2027-05-30" } })).json.erro).toBe("Não há retenção a liberar.");
    // cancelar a medição 1: o liberado (1.643,25) passaria do retido (0)
    const c = await chamar("cancelar", "POST", { id: obra, medicaoId: m1, corpo: { motivo: "Teste" } });
    expect(c.status).toBe(409);
    expect(sp(c.json.erro)).toBe("A retenção desta medição (R$ 1.643,25) já foi liberada em conta a receber. Cancele a conta da liberação antes.");
    // a medição 2 retém mais 630,00: a liberar de novo
    const m2 = await nova("2027-02-01", "2027-02-28");
    await aprovar(m2);
    expect(await resumo()).toMatchObject({ retido: 2273.25, retencaoLiberada: 1643.25, retencaoALiberar: 630 });
    await receber(ret[0].id);
    expect((await resumo()).recebido).toBe(1643.25);
  });

  it("a aprovada antes das contas é faturada pelo botão (uma vez); o link também fatura; nada a faturar fica Recebida", async () => {
    const m1 = await nova("2027-01-01", "2027-01-31");
    await prisma.projetoMedicao.update({ where: { id: m1 }, data: { situacao: "APROVADA", aprovadaEm: new Date("2027-02-03T15:00:00Z") } });
    expect((await ler(m1)).podeFaturar).toBe(true);
    so({ projetos: ["visualizar", "editar"] });
    expect((await chamar("faturar", "POST", { id: obra, medicaoId: m1 })).status).toBe(403);
    como();
    expect((await chamar("faturar", "POST", { id: obra, medicaoId: m1 })).status).toBe(200);
    // aprovada em 03/02/2027 (dia de Brasília) + 10 dias = 13/02/2027
    expect((await contasDe(m1)).map((c: any) => [Number(c.valor), c.dataVencimento.toISOString().slice(0, 10)])).toEqual([[31221.75, "2027-02-13"]]);
    expect((await chamar("faturar", "POST", { id: obra, medicaoId: m1 })).json.erro).toBe("Só a medição aprovada pode ser faturada.");
    // pelo link: o cliente aprova a medição 2 e a conta nasce
    const m2 = await nova("2027-02-01", "2027-02-28");
    await chamar("enviar", "POST", { id: obra, medicaoId: m2, corpo: { canal: "LINK" } });
    const tok = (await prisma.projetoMedicao.findUnique({ where: { id: m2 }, select: { tokenPublico: true } })).tokenPublico;
    expect((await chamar("linkAprovar", "POST", { token: tok, corpo: { nome: "Marta Lins (fictícia)" } })).status).toBe(200);
    expect((await contasDe(m2)).map((c: any) => Number(c.valor))).toEqual([11970]);
    expect(await situacaoDe(m2)).toBe("FATURADA");
    // a entrada do tamanho da obra e sem retenção: a medição 3 não tem nada a faturar
    expect((await chamar("plano", "PUT", { id: obra, corpo: { plano: "MISTO", faturamento: "SERVICO", linhas: [{ tipo: "ENTRADA", vencimento: "2027-01-05", valor: 100000 }] } })).status).toBe(200);
    expect((await chamar("config", "PUT", { id: obra, corpo: { periodicidade: "MENSAL", diasVencimento: 10, retencao: false, assinatura: false } })).status).toBe(200);
    const m3 = await nova("2027-03-01", "2027-03-31");
    expect((await salvar(m3, await ler(m3), { "Grelha de insuflamento": 1 })).status).toBe(200);
    expect((await ler(m3)).valores).toMatchObject({ valorBruto: 33.33, descontoEntrada: 33.33, valorLiquido: 0 });
    await aprovar(m3);
    expect(await situacaoDe(m3)).toBe("RECEBIDA");
    expect(await contasDe(m3)).toEqual([]);
    expect((await ler(m3)).eventos[0]).toMatchObject({ acao: "Recebida", detalhes: "Nada a faturar: o desconto da entrada cobriu a medição." });
  });

  /* ───────── o rascunho acompanha a obra (o valor da tela é o do boletim e o da conta) ───────── */

  const gravado = async (id: string) => {
    const m = await prisma.projetoMedicao.findUnique({ where: { id }, select: { valorBruto: true, descontoEntrada: true, retencaoValor: true, valorLiquido: true } });
    return [m.valorBruto, m.descontoEntrada, m.retencaoValor, m.valorLiquido].map(Number);
  };

  it("mudar a retenção e a entrada depois de criar o rascunho: a conta a receber sai pelo valor da tela", async () => {
    const id = await nova("2027-01-01", "2027-01-31");
    expect(await gravado(id)).toEqual([46950, 14085, 1643.25, 31221.75]);
    // Retenção de 10%: (46.950 − 14.085) × 10% = 3.286,50 → 29.578,50
    expect((await chamar("config", "PUT", { id: obra, corpo: { periodicidade: "MENSAL", diasVencimento: 10, retencao: true, retencaoPercentual: "10", assinatura: false } })).status).toBe(200);
    expect(await gravado(id)).toEqual([46950, 14085, 3286.5, 29578.5]);
    // Entrada de R$ 10.000,00 (10%): desconto 4.695,00; retenção 4.225,50 → 38.029,50
    expect((await chamar("plano", "PUT", { id: obra, corpo: { plano: "MISTO", faturamento: "SERVICO", linhas: [{ tipo: "ENTRADA", vencimento: "2027-01-05", valor: 10000 }] } })).status).toBe(200);
    expect(await gravado(id)).toEqual([46950, 4695, 4225.5, 38029.5]);
    expect((await ler(id)).valores.valorLiquido).toBe(38029.5);
    // O rascunho que ficou com o valor antigo antes desta correção é acertado na hora de aprovar
    await prisma.projetoMedicao.update({ where: { id }, data: { retencaoPercentual: 5, retencaoValor: 1643.25, descontoEntrada: 14085, valorLiquido: 31221.75 } });
    await aprovar(id);
    expect((await contasDe(id)).reduce((t: number, c: any) => t + Number(c.valor), 0)).toBe(38029.5);
  });

  it("enviar o rascunho antigo: a mensagem e a medição enviada levam o valor da tela", async () => {
    const id = await nova("2027-01-01", "2027-01-31");
    await prisma.projetoMedicao.update({ where: { id }, data: { descontoEntrada: 0, retencaoValor: 0, valorLiquido: 46950 } });
    const r = await chamar("enviar", "POST", { id: obra, medicaoId: id, corpo: { canal: "LINK" } });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    expect(sp(decodeURIComponent(r.json.whatsappUrl))).toContain("31.221,75");
    expect([await situacaoDe(id), ...(await gravado(id))]).toEqual(["ENVIADA", 46950, 14085, 1643.25, 31221.75]);
  });

  it("dois rascunhos (a recusada voltou): os dois acompanham; cancelar a anterior zera o acumulado da seguinte", async () => {
    const m1 = await nova("2027-01-01", "2027-01-31");
    await situacao(m1, "ENVIADA");
    const m2 = await nova("2027-02-01", "2027-02-28");
    expect(await gravado(m2)).toEqual([18000, 5400, 630, 11970]);
    expect((await chamar("recusar", "POST", { id: obra, medicaoId: m1, corpo: { motivo: "Conferir a grelha (fictício)" } })).status).toBe(200);
    expect((await chamar("config", "PUT", { id: obra, corpo: { periodicidade: "MENSAL", diasVencimento: 10, retencao: false, retencaoPercentual: "", assinatura: false } })).status).toBe(200);
    expect([await gravado(m1), await gravado(m2)]).toEqual([[46950, 14085, 0, 32865], [18000, 5400, 0, 12600]]);
    const anterior = async () => (await prisma.projetoMedicaoItem.findFirst({ where: { medicaoId: m2, itemId: A } })).quantidadeAnterior;
    expect(Number(await anterior())).toBe(48);
    expect((await chamar("cancelar", "POST", { id: obra, medicaoId: m1, corpo: { motivo: "Lançada errada (fictício)" } })).status).toBe(200);
    expect(Number(await anterior())).toBe(0);
  });

  it("aprovar e cancelar no mesmo instante: nunca sobra conta viva de medição cancelada", async () => {
    for (let k = 0; k < 3; k++) {
      const id = await nova("2027-01-01", "2027-01-31");
      await situacao(id, "ENVIADA");
      await Promise.all([
        chamar("aprovar", "POST", { id: obra, medicaoId: id, form: formAprovacao({ nome: "Marta Lins (fictícia)" }) }),
        chamar("cancelar", "POST", { id: obra, medicaoId: id, corpo: { motivo: "Lançada errada (fictício)" } }),
      ]);
      const vivas = (await contasDe(id)).filter((c: any) => c.status !== "CANCELADO").length;
      const s = await situacaoDe(id);
      expect([s, vivas > 0], `volta ${k}`).toEqual([s, s !== "CANCELADA"]);
      if (s !== "CANCELADA") expect((await chamar("cancelar", "POST", { id: obra, medicaoId: id, corpo: { motivo: "Limpar (fictício)" } })).status).toBe(200);
    }
  });

  it("outra empresa não fatura nem libera; Projetos › Visualizar não libera a retenção", async () => {
    const m1 = await nova("2027-01-01", "2027-01-31");
    await aprovar(m1);
    so({ projetos: ["visualizar"] });
    expect((await chamar("retencao", "POST", { id: obra, corpo: { vencimento: "2027-05-30" } })).status).toBe(403);
    como(permissoesTotais(), "e2");
    expect((await chamar("retencao", "POST", { id: obra, corpo: { vencimento: "2027-05-30" } })).status).toBe(404);
    expect((await chamar("faturar", "POST", { id: obra, medicaoId: m1 })).status).toBe(404);
    como();
  });

  it("Pendências: medição a emitir pela periodicidade (mensal, quinzenal, por etapa), nunca com rascunho; aguardando aprovação há mais que os dias da obra", async () => {
    const { pendenciasDasMedicoes, contarMedicoesPendentes } = await import("@/lib/projetos/medicao-pendencias-server");
    const em = (dia: string) => new Date(`${dia}T15:00:00Z`);
    const emitir = async (dia: string) => (await pendenciasDasMedicoes("e1", em(dia))).aEmitir;
    // a obra ainda em orçamento: não pede medição
    expect(await emitir("2027-02-05")).toEqual([]);
    await prisma.projeto.update({ where: { id: obra }, data: { situacao: "EM_EXECUCAO" } });
    // mensal, sem medição: janeiro (desde o início, 01/01) fechou em 31/01
    expect(await emitir("2027-01-31")).toEqual([]);
    expect(await emitir("2027-02-01")).toEqual([obra]);
    expect(await contarMedicoesPendentes("e1", em("2027-02-01"))).toMatchObject({ medicoesAEmitir: 1, medicaoAEmitirObraId: obra });
    // com a medição de janeiro em rascunho: já está sendo emitida
    const m1 = await nova("2027-01-01", "2027-01-31");
    expect(await emitir("2027-02-05")).toEqual([]);
    await chamar("enviar", "POST", { id: obra, medicaoId: m1, corpo: { canal: "LINK" } });
    // enviada janeiro: fevereiro só fecha em 28/02
    expect(await emitir("2027-02-28")).toEqual([]);
    expect(await emitir("2027-03-01")).toEqual([obra]);
    // quinzenal: desde 01/02, 15 dias = até 15/02; pede em 16/02
    expect((await chamar("config", "PUT", { id: obra, corpo: { periodicidade: "QUINZENAL", diasVencimento: 10, retencao: true, retencaoPercentual: "5", assinatura: false } })).status).toBe(200);
    expect(await emitir("2027-02-15")).toEqual([]);
    expect(await emitir("2027-02-16")).toEqual([obra]);
    // por etapa: os dutos terminam em 10/02 (OS-2), depois da última medição (31/01)
    expect((await chamar("config", "PUT", { id: obra, corpo: { periodicidade: "ETAPA", diasVencimento: 10, retencao: true, retencaoPercentual: "5", assinatura: false } })).status).toBe(200);
    expect(await emitir("2027-02-09")).toEqual([]);
    expect(await emitir("2027-02-10")).toEqual([obra]);

    // aguardando aprovação: enviada há mais que 7 dias (o padrão da obra)
    const enviada = (await prisma.projetoMedicao.findUnique({ where: { id: m1 }, select: { enviadaEm: true } })).enviadaEm as Date;
    const depois = (n: number) => new Date(enviada.getTime() + n * 86_400_000);
    expect((await pendenciasDasMedicoes("e1", depois(7))).aguardando).toEqual([]);
    expect((await pendenciasDasMedicoes("e1", depois(8))).aguardando).toEqual([{ projetoId: obra, medicaoId: m1, dias: 8 }]);
    expect(await contarMedicoesPendentes("e1", depois(8))).toMatchObject({ medicoesAguardando: 1, medicaoAguardandoObraId: obra, medicaoAguardandoId: m1 });
    // a obra avisa em 3 dias
    expect((await chamar("config", "PUT", { id: obra, corpo: { periodicidade: "ETAPA", diasVencimento: 10, retencao: true, retencaoPercentual: "5", assinatura: false, diasAlerta: "3" } })).status).toBe(200);
    expect((await pendenciasDasMedicoes("e1", depois(4))).aguardando.map((a) => a.dias)).toEqual([4]);
    expect((await chamar("config", "PUT", { id: obra, corpo: { periodicidade: "ETAPA", diasAlerta: "0" } })).json.campos).toEqual({ diasAlerta: "Informe de 1 a 365 dias." });
    // aprovada, sai da pendência; outra empresa não vê nada
    await aprovar(m1);
    expect((await pendenciasDasMedicoes("e1", depois(8))).aguardando).toEqual([]);
    expect(await pendenciasDasMedicoes("e2", em("2027-03-01"))).toEqual({ aEmitir: [], aguardando: [] });
    // por etapa: com a medição de fevereiro (até 28/02), os dutos (terminados em 10/02) já foram medidos — nada a emitir
    const m2 = await nova("2027-02-01", "2027-02-28");
    await chamar("enviar", "POST", { id: obra, medicaoId: m2, corpo: { canal: "LINK" } });
    expect(await emitir("2027-03-05")).toEqual([]);
  });

  it("a planilha do contrato mostra o acumulado medido de cada item (sem as canceladas); sem medição, nada", async () => {
    const { carregarPlanilha } = await import("@/lib/projetos/planilha-server");
    expect((await carregarPlanilha("e1", obra, "CONTRATO")).medido).toBeNull();
    const m1 = await nova("2027-01-01", "2027-01-31");
    expect((await salvar(m1, await ler(m1), { "Grelha de insuflamento": 1 })).status).toBe(200);
    await aprovar(m1);
    const m2 = await nova("2027-02-01", "2027-02-28");
    // A: 48 (janeiro) + 72 (fevereiro) = 120; B: 1; C: 5 (+ 0)
    expect((await carregarPlanilha("e1", obra, "CONTRATO")).medido).toEqual({ [A]: 120, [B]: 1, [C]: 5 });
    await chamar("medicao", "DELETE", { id: obra, medicaoId: m2 });
    expect((await carregarPlanilha("e1", obra, "CONTRATO")).medido).toEqual({ [A]: 48, [B]: 1, [C]: 5 });
    // a medição 1 cancelada sai do acumulado: nenhuma medição conta
    expect((await chamar("cancelar", "POST", { id: obra, medicaoId: m1, corpo: { motivo: "Refazer" } })).status).toBe(200);
    expect((await carregarPlanilha("e1", obra, "CONTRATO")).medido).toBeNull();
    expect((await carregarPlanilha("e1", obra, "CUSTO")).medido).toBeNull();
  });
  /* ───────── Loja de Módulos (PR 7): o Financeiro desligado ───────── */

  it("Financeiro desligado: aprovar a medição (escritório e link) vale e NÃO cria conta; faturar, retenção e plano = 403; religado, o Faturar gera as contas (sem retroativo automático)", async () => {
    const { desligar, religarTudo } = await import("../util/modulos-pg");
    const m1 = await nova("2027-01-01", "2027-01-31");
    await chamar("enviar", "POST", { id: obra, medicaoId: m1, corpo: { canal: "LINK" } });
    const tok = (await prisma.projetoMedicao.findUnique({ where: { id: m1 }, select: { tokenPublico: true } })).tokenPublico;
    await desligar(prisma, "e1", "financeiro");
    try {
      // o cliente pelo link (rota pública: a empresa vem da medição): a aprovação vale, sem conta a receber
      expect((await chamar("linkAprovar", "POST", { token: tok, corpo: { nome: "Marta Lins (fictícia)" } })).status).toBe(200);
      expect(await situacaoDe(m1)).toBe("APROVADA");
      expect(await contasDe(m1)).toEqual([]);
      // escritório: idem (APROVADA, contas vazias)
      const m2 = await nova("2027-02-01", "2027-02-28");
      const r = await aprovar(m2);
      expect(r.contas).toEqual([]);
      expect(await situacaoDe(m2)).toBe("APROVADA");
      expect(await contasDe(m2)).toEqual([]);
      // o que só existe para gerar conta a receber: 403 com o módulo, e nada muda
      const f = await chamar("faturar", "POST", { id: obra, medicaoId: m1 });
      expect(f).toMatchObject({ status: 403, json: { modulo: "financeiro" } });
      expect((await chamar("retencao", "POST", { id: obra, corpo: { vencimento: "2027-03-10" } })).json).toMatchObject({ modulo: "financeiro" });
      expect((await chamar("plano", "PUT", { id: obra, corpo: { plano: "MISTO", faturamento: "SERVICO", linhas: [] } })).json).toMatchObject({ modulo: "financeiro" });
      expect((await chamar("plano", "GET", { id: obra })).status).toBe(200); // ler o plano continua
      expect(await prisma.contaReceber.count({ where: { projetoMedicaoId: { not: null } } })).toBe(0);
    } finally {
      await religarTudo(prisma);
    }
    // religado: nada nasceu sozinho; o Faturar da aprovada gera as contas
    expect(await contasDe(m1)).toEqual([]);
    expect((await chamar("faturar", "POST", { id: obra, medicaoId: m1 })).status).toBe(200);
    expect((await contasDe(m1)).map((c: any) => Number(c.valor))).toEqual([31221.75]);
    expect(await situacaoDe(m1)).toBe("FATURADA");
  });
});
