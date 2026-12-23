/**
 * Faturar o mês (docs/faturar-o-mes.md, PR1): "A faturar" + "Gerar faturas". Rotas reais, Prisma real, PostgreSQL real.
 * Prova:
 *  - o "A faturar" da competência padrão (até o dia 10, o mês anterior) junta por cliente a mensalidade do contrato,
 *    as OS concluídas com valor e o orçamento aprovado já executado (a OS gerada aparece como o orçamento);
 *  - duas OS, um contrato e um orçamento do mesmo cliente viram UMA fatura (itens ligados a cada origem; a previsão
 *    do contrato vira a cobrança; uma conta só, pelo valor da fatura); o desmarcado fica para o próximo faturamento;
 *  - repetir o pedido (e 3 pedidos ao mesmo tempo) não cobra nada duas vezes;
 *  - cliente "Com aprovação": a fatura vai como boletim de medição (enviada, e-mail com o link), sem conta liberada;
 *  - "Uma fatura por contrato": uma fatura do contrato e outra das OS avulsas;
 *  - travas: o cliente que exige o pedido de compra trava a OS sem pedido (motivo na linha, fora do resumo);
 *  - permissão Financeiro › Medições; a outra empresa não vê nada.
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/faturar-mes-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais } from "@/lib/permissoes";
import { calcularOrcamento } from "@/lib/orcamentos/calculo";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_faturar_mes_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
const email = vi.hoisted(() => ({ enviarMedicao: vi.fn(async () => ({ ok: true })) }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
// getEmailsCobranca: a prévia da NFS-e sugere os e-mails do cliente (#1338, lib/nfse/emails-server)
vi.mock("@/lib/email", () => ({ getEmailsCobranca: vi.fn(async () => []), enviarMedicao: email.enviarMedicao, enviarBoleto: vi.fn(async () => ({ ok: true })), enviarConfirmacaoPagamento: vi.fn(async () => {}) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));

const logar = (empresaId = "e1", permissoes = permissoesTotais()) => {
  sessao.atual = { user: { id: empresaId === "e1" ? "uA" : "uB", name: "Ana", email: "ana@x.com", empresaId, role: "OPERADOR", permissoes, tecnicoId: null } };
};

async function chamar(rota: string, metodo: string, corpo?: unknown, query = "") {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest(`http://localhost/api/x${query}`, {
    method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo),
  });
  const res: Response = await mod[metodo](req, { params: Promise.resolve({}) });
  return { status: res.status, json: (res.headers.get("content-type") ?? "").includes("json") ? await res.json().catch(() => null) : null };
}
const aFaturar = (competencia?: string) => chamar("faturar-mes", "GET", undefined, competencia ? `?competencia=${competencia}` : "");
const gerar = (competencia: string, clientes: { clienteId: string; chaves: string[] }[]) => chamar("faturar-mes", "POST", { competencia, clientes });

vi.setConfig({ testTimeout: 90_000 });

describe.skipIf(!URL_PG)("Faturar o mês: A faturar + Gerar faturas (PostgreSQL real)", () => {
  let prisma: any;
  let n = 0;
  const seq = () => String(++n).padStart(4, "0");

  const novaOs = async (clienteId: string, valor: number, dados: Record<string, unknown> = {}) => {
    const os = await prisma.ordemServico.create({ data: {
      empresaId: "e1", numero: `OS-2026-${seq()}`, clienteId, criadoPorId: "uA", status: "CONCLUIDA", origem: "MANUAL",
      descricao: "Limpeza dos splits\nDetalhes", dataConclusao: new Date("2026-11-20T15:00:00Z"), ...dados,
    } });
    await prisma.osItemOrcamento.create({ data: {
      ordemServicoId: os.id, descricao: "Limpeza", quantidade: 1, valorUnitario: valor, valorTotal: valor, executado: true, servicoId: "sSN",
    } });
    return os;
  };
  const novoContrato = async (clienteId: string, valorMensal: number, extra: Record<string, unknown> = {}) => {
    const r = await chamar("contratos", "POST", {
      numero: `CT-${seq()}`, clienteId, tipo: "MANUTENCAO_PREVENTIVA", status: "ATIVO", valorMensal, dataInicio: "2026-11-01", dataFim: "2027-10-31", diaFaturamento: 5, ...extra,
    });
    expect(r.status).toBe(201);
    return r.json as { id: string; numero: string };
  };
  const novoOrcamentoExecutado = async (clienteId: string, valor: number) => {
    const servicos = [{ servicoId: "sSN", descricao: "Troca de compressor", quantidade: 1, valorUnitario: valor, valorTotal: valor, ordem: 0 }];
    const t = calcularOrcamento({ servicos, produtos: [], descontoServicos: 0, tipoDescontoServicos: "PERCENTUAL", descontoProdutos: 0, tipoDescontoProdutos: "VALOR", issAliquota: 0 });
    const orc = await prisma.orcamento.create({ data: {
      empresaId: "e1", codigo: `ORC-2026-${seq()}`, nome: "Troca de compressor", clienteId, criadoPorId: "uA", status: "APROVADO", tipo: "COMUM",
      tokenPublico: `tok-${n}`, totalGeral: t.totalGeral, totalServicos: t.subtotalServicos, servicos: { create: servicos },
    } });
    const os = await novaOs(clienteId, valor, { orcamentoOrigemId: orc.id });
    return { orc, os };
  };
  const doCliente = (dados: any, clienteId: string) => dados.clientes.find((c: any) => c.id === clienteId);
  const chaves = (c: any) => c.linhas.map((l: any) => l.chave);

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=12`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await Promise.all(["faturar-mes", "contratos"].map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total", cnpj: "12345678000190", email: "e@x.com" },
      { id: "e2", nome: "Outra", cnpj: "98765432000110", email: "o@x.com" },
    ] });
    await prisma.configuracao.create({ data: { empresaId: "e1", issAliquota: 5, faturarEsperaConferencia: false } });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana", email: "ana@x.com", senha: "x" },
      { id: "uB", empresaId: "e2", nome: "Beto", email: "b@x.com", senha: "x" },
    ] });
    await prisma.servico.create({ data: { id: "sSN", empresaId: "e1", nome: "Manutenção", codigo: "MANU01", codigoLc116: "14.01" } });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Hospital Central", cpfCnpj: "11222333000181", diaFaturamento: 10 },
      { id: "c2", empresaId: "e1", nome: "SESI Unidade 3", cpfCnpj: "11222333000262", diaFaturamento: 10, tipoFaturamento: "COM_APROVACAO" },
      { id: "c3", empresaId: "e1", nome: "Indústria Norte", cpfCnpj: "11222333000343", diaFaturamento: 10, faturaPorContrato: true },
      { id: "c4", empresaId: "e1", nome: "Construtora Sul", cpfCnpj: "11222333000424", diaFaturamento: 10, exigePcAntesNf: true },
    ] });
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-08T15:00:00.000Z"));
    logar();
  }, 240_000);

  afterAll(async () => {
    vi.useRealTimers();
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  it("duas OS, um contrato e um orçamento do mesmo cliente: A faturar junta tudo; Gerar faturas faz UMA fatura; o desmarcado fica", async () => {
    const ct = await novoContrato("c1", 1500);
    const os1 = await novaOs("c1", 300);
    const os2 = await novaOs("c1", 200);
    const { orc, os: osDoOrc } = await novoOrcamentoExecutado("c1", 1000);

    // Dia 08/12: a competência padrão é novembro
    const r = await aFaturar();
    expect(r.status).toBe(200);
    expect(r.json.competencia).toEqual({ ano: 2026, mes: 11 });
    const c1 = doCliente(r.json, "c1");
    expect(c1).toMatchObject({ nome: "Hospital Central", comAprovacao: false, porContrato: false });
    expect(chaves(c1)).toEqual([`contrato:${ct.id}`, `os:${os1.id}`, `os:${os2.id}`, `orcamento:${orc.id}`]);
    expect(c1.linhas.map((l: any) => [l.valor, l.bloqueio])).toEqual([[1500, null], [300, null], [200, null], [1000, null]]);
    // A OS gerada do orçamento não aparece duas vezes: a linha é o orçamento, com o número da OS
    expect(c1.linhas[3].detalhe).toContain(osDoOrc.numero);

    // Desmarca a segunda OS
    const g = await gerar("2026-11", [{ clienteId: "c1", chaves: [`contrato:${ct.id}`, `os:${os1.id}`, `orcamento:${orc.id}`] }]);
    expect(g.status).toBe(200);
    expect(g.json.faturas).toHaveLength(1);
    const [f] = g.json.faturas;
    expect(f).toMatchObject({ cliente: "Hospital Central", valor: 2800, caminho: "aprovada" });
    expect(g.json.total).toBe(2800);
    expect(g.json.fora).toEqual([expect.objectContaining({ cliente: "Hospital Central", item: expect.stringContaining(os2.numero), motivo: expect.stringMatching(/^Desmarcado/) })]);

    const m = await prisma.medicao.findUnique({ where: { id: f.id }, include: { itens: { orderBy: { ordem: "asc" } } } });
    expect(m).toMatchObject({ clienteId: "c1", contratoId: ct.id, tipo: "MENSAL_FIXO", mes: 11, ano: 2026, descricao: "Fatura 11/2026", avulsa: false });
    expect(["PC_RECEBIDO", "NF_EMITIDA"]).toContain(m.status);
    expect(Number(m.valorLiquido)).toBe(2800);
    // Cada OS e orçamento continua sendo ele mesmo: os itens apontam para a origem
    expect(m.itens.filter((i: any) => i.ordemServicoId === os1.id)).toHaveLength(1);
    expect(m.itens.filter((i: any) => i.orcamentoId === orc.id)).toHaveLength(1);
    expect(m.itens.some((i: any) => i.ordemServicoId === os2.id)).toBe(false);
    // Uma conta só: a previsão de novembro do contrato virou a cobrança da fatura inteira
    const contas = await prisma.contaReceber.findMany({ where: { medicaoId: m.id, status: { not: "CANCELADO" } } });
    expect(contas).toHaveLength(1);
    expect([contas[0].contratoId, contas[0].refMes, Number(contas[0].valor)]).toEqual([ct.id, 11, 2800]);
    // O faturamento ficou registrado na OS e no orçamento
    expect(await prisma.osHistorico.count({ where: { ordemServicoId: os1.id, acao: "OS faturada" } })).toBe(1);
    expect(await prisma.orcamentoEvento.count({ where: { orcamentoId: orc.id, tipo: "FATURADO" } })).toBe(1);

    // Repetir o pedido não cobra de novo
    const de2 = await gerar("2026-11", [{ clienteId: "c1", chaves: [`contrato:${ct.id}`, `os:${os1.id}`, `orcamento:${orc.id}`] }]);
    expect(de2.json.faturas).toHaveLength(0);
    expect(de2.json.fora.filter((x: any) => /Não está mais a faturar/.test(x.motivo))).toHaveLength(3);
    expect(await prisma.medicao.count({ where: { clienteId: "c1", status: { not: "CANCELADA" } } })).toBe(1);

    // O desmarcado ficou: no A faturar de novembro só sobra a OS 2; em dezembro, ela e a mensalidade de dezembro
    expect(chaves(doCliente((await aFaturar("2026-11")).json, "c1"))).toEqual([`os:${os2.id}`]);
    expect(chaves(doCliente((await aFaturar("2026-12")).json, "c1"))).toEqual([`contrato:${ct.id}`, `os:${os2.id}`]);
  });

  it("três pedidos ao mesmo tempo: uma fatura só", async () => {
    const os = await novaOs("c1", 450, { dataConclusao: new Date("2026-10-15T15:00:00Z") });
    const pedido = [{ clienteId: "c1", chaves: [`os:${os.id}`] }];
    const rs = await Promise.all([gerar("2026-10", pedido), gerar("2026-10", pedido), gerar("2026-10", pedido)]);
    expect(rs.map((r) => r.status)).toEqual([200, 200, 200]);
    expect(rs.reduce((s, r) => s + r.json.faturas.length, 0)).toBe(1);
    expect(await prisma.medicaoItem.count({ where: { ordemServicoId: os.id, medicao: { status: { not: "CANCELADA" } } } })).toBe(1);
  });

  it("cliente Com aprovação: a fatura vai como boletim de medição (enviada, e-mail com o link), sem conta liberada", async () => {
    const os = await novaOs("c2", 700);
    const c2 = doCliente((await aFaturar("2026-11")).json, "c2");
    expect(c2.comAprovacao).toBe(true);
    email.enviarMedicao.mockClear();
    const g = await gerar("2026-11", [{ clienteId: "c2", chaves: [`os:${os.id}`] }]);
    expect(g.json.faturas).toEqual([expect.objectContaining({ cliente: "SESI Unidade 3", valor: 700, caminho: "aprovacao", nota: null })]);
    const m = await prisma.medicao.findUnique({ where: { id: g.json.faturas[0].id } });
    expect(m).toMatchObject({ status: "AGUARDANDO_APROVACAO", tipo: "ADICIONAL", contratoId: null, mes: 11, ano: 2026 });
    expect(m.dataEnvio).toBeTruthy();
    expect(email.enviarMedicao).toHaveBeenCalledWith(m.id);
    expect(await prisma.contaReceber.count({ where: { medicaoId: m.id, status: { in: ["A_RECEBER", "RECEBIDO"] } } })).toBe(0);
  });

  it("Uma fatura por contrato: a fatura do contrato e outra das OS avulsas", async () => {
    const ct = await novoContrato("c3", 900);
    const os = await novaOs("c3", 250);
    const c3 = doCliente((await aFaturar("2026-11")).json, "c3");
    expect(c3.porContrato).toBe(true);
    const g = await gerar("2026-11", [{ clienteId: "c3", chaves: chaves(c3) }]);
    expect(g.json.faturas.map((f: any) => f.valor).sort()).toEqual([250, 900]);
    const ms = await prisma.medicao.findMany({ where: { clienteId: "c3" }, include: { itens: true }, orderBy: { valorLiquido: "desc" } });
    expect(ms.map((m: any) => [m.contratoId, m.tipo, m.itens.some((i: any) => i.ordemServicoId === os.id)])).toEqual([[ct.id, "MENSAL_FIXO", false], [null, "ADICIONAL", true]]);
  });

  it("PR2: a fatura aparece na aba Faturas de Contas a receber, a OS mostra a fatura e o detalhe lista o que está dentro", async () => {
    const ct = await novoContrato("c3", 700);
    const os = await novaOs("c3", 180);
    const g = await gerar("2026-11", [{ clienteId: "c3", chaves: chaves(doCliente((await aFaturar("2026-11")).json, "c3")) }]);
    const ids = g.json.faturas.map((f: any) => f.id);
    expect(ids.length).toBeGreaterThan(0);

    const { whereContasReceber } = await import("@/lib/listas/filtros");
    const todas = await prisma.contaReceber.findMany({ where: whereContasReceber("e1", { periodo: "todos" }), select: { id: true, medicaoId: true } });
    const faturas = await prisma.contaReceber.findMany({ where: whereContasReceber("e1", { periodo: "todos", fatura: "1" }), select: { id: true, medicaoId: true } });
    // Só as contas que vêm de uma fatura; as previsões dos contratos (sem fatura) ficam na aba "Todas as contas"
    expect(faturas.length).toBeGreaterThan(0);
    expect(faturas.every((c: any) => c.medicaoId)).toBe(true);
    expect(faturas.map((c: any) => c.medicaoId)).toEqual(expect.arrayContaining(ids));
    expect(todas.some((c: any) => !c.medicaoId)).toBe(true);
    // A outra empresa não vê as faturas desta
    expect(await prisma.contaReceber.count({ where: whereContasReceber("e2", { periodo: "todos", fatura: "1" }) })).toBe(0);

    // A ficha da OS acha a fatura que a cobrou (o "Cobrada na fatura N" com o link)
    const { osJaFaturada } = await import("@/lib/faturamento-os");
    const daOs = await osJaFaturada(os.id, prisma);
    expect(ids).toContain(daOs!.id);

    // O detalhe: o que está dentro (o contrato e a OS) e o próximo passo da fatura que foi direto para a nota
    const { conteudoDaFatura, proximoPasso } = await import("@/lib/faturamento/fatura-detalhe");
    const ms = await prisma.medicao.findMany({ where: { id: { in: ids } }, include: {
      contrato: { select: { id: true, numero: true } },
      itens: { include: { ordemServico: { select: { id: true, numero: true } }, orcamento: { select: { id: true, codigo: true } } } },
      contasReceber: { select: { contrato: { select: { id: true, numero: true } } } },
    } });
    const dentro = ms.flatMap((m: any) => conteudoDaFatura({ contrato: m.contrato, contas: m.contasReceber, itens: m.itens }));
    expect(dentro.map((i: any) => i.href).sort()).toEqual([`/contratos/${ct.id}`, `/ordens/${os.id}`].sort());
    for (const m of ms) expect(proximoPasso({ status: m.status, emiteNota: false, emiteBoleto: false })?.chave).toMatch(/^(NOTA|BOLETO)$/);
  });

  it("trava do pedido de compra: a OS sem pedido vem travada com o motivo e não entra mesmo se pedida", async () => {
    const os = await novaOs("c4", 380);
    const c4 = doCliente((await aFaturar("2026-11")).json, "c4");
    expect(c4.linhas).toEqual([expect.objectContaining({ chave: `os:${os.id}`, bloqueio: expect.stringMatching(/pedido/i) })]);
    const g = await gerar("2026-11", [{ clienteId: "c4", chaves: [`os:${os.id}`] }]);
    expect(g.json.faturas).toHaveLength(0);
    expect(g.json.fora).toEqual(expect.arrayContaining([expect.objectContaining({ cliente: "Construtora Sul", motivo: expect.stringMatching(/pedido/i) })]));
    expect(await prisma.medicao.count({ where: { clienteId: "c4" } })).toBe(0);
  });

  it("permissão Financeiro › Medições; a outra empresa não vê nada; pedido vazio e competência inválida recusados", async () => {
    logar("e1", montarPermissoes({ financeiro: ["visualizar"] }));
    expect((await aFaturar("2026-11")).status).toBe(403);
    expect((await gerar("2026-11", [{ clienteId: "c1", chaves: ["os:x"] }])).status).toBe(403);
    logar("e2");
    expect((await aFaturar("2026-11")).json.clientes).toEqual([]);
    expect((await gerar("2026-11", [{ clienteId: "c1", chaves: ["os:x"] }])).json.faturas).toEqual([]);
    logar();
    expect((await aFaturar("2026-13")).status).toBe(400);
    expect((await gerar("2026-11", [{ clienteId: "c1", chaves: [] }])).status).toBe(400);
  });

  // Velocidade (23/12): o "A faturar" lê tudo em lote; a resposta tem de ser a das travas uma a uma, que a gravação usa
  it("em lote dá o mesmo que uma a uma: contratos já cobrados e orçamentos já faturados", async () => {
    const { cobrancaDoContrato, contaLancadaDoContrato, contratosJaCobrados } = await import("@/lib/faturamento/medicao-contrato-server");
    const { orcamentoJaFaturado, orcamentosJaFaturadosEmLote } = await import("@/lib/faturamento-os");
    const lancada = await novoContrato("c1", 300);
    await prisma.contaReceber.updateMany({ where: { contratoId: lancada.id, refAno: 2026, refMes: 12 }, data: { status: "A_RECEBER" } });
    const contratos: string[] = (await prisma.contrato.findMany({ select: { id: true } })).map((c: any) => c.id);
    let cobrados = 0;
    for (const mes of [11, 12]) {
      const lote = await contratosJaCobrados(prisma, contratos, 2026, mes);
      for (const id of contratos) {
        const um = !!(await cobrancaDoContrato(prisma, id, 2026, mes)) || !!(await contaLancadaDoContrato(prisma, id, 2026, mes));
        expect(lote.has(id), `${id} ${mes}`).toBe(um);
        if (um) cobrados++;
      }
      if (mes === 12) expect(lote.has(lancada.id)).toBe(true);
    }
    expect(cobrados).toBeGreaterThan(1);
    await novoOrcamentoExecutado("c1", 90);
    const orcs: string[] = (await prisma.orcamento.findMany({ select: { id: true } })).map((o: any) => o.id);
    const faturados = await orcamentosJaFaturadosEmLote(orcs);
    for (const id of orcs) expect(faturados.has(id), id).toBe(!!(await orcamentoJaFaturado(id)));
    expect(faturados.size).toBeGreaterThan(0);
    expect(faturados.size).toBeLessThan(orcs.length);
  });
});
