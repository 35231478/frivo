/**
 * Excluir o lançamento que se repete, com alcance (D-70): PostgreSQL real, rotas de verdade.
 *  - Só esta, esta e as próximas, ou todas, na receita e na despesa, com o motivo e um evento em cada conta.
 *  - A que tem baixa, conciliação, nota ou mês fechado fica, e a janela e a resposta dizem por quê; as outras saem.
 *  - A rotina que gera as próximas não recria nada; "esta e as próximas" e "todas" encerram a regra da despesa.
 *  - O Desfazer e excluir da conciliação pergunta o mesmo alcance. Clique duplo, folha e outra empresa.
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/excluir-recorrente-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_excluir_recorrente_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
/** "Hoje": 16/11/2026, meio-dia em Brasília */
const AGORA = new Date("2026-11-16T15:00:00Z");
vi.setConfig({ testTimeout: 60_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const como = (empresaId = "e1", sem?: [string, string]) => {
  const permissoes: any = permissoesTotais();
  if (sem) permissoes[sem[0]][sem[1]] = false;
  sessao.atual = { user: { id: empresaId === "e1" ? "uA" : "uB", name: "Ana Souza", email: "ana@x.com", empresaId, role: "OPERADOR", permissoes, tecnicoId: null } };
};
async function chamar(rota: string, metodo: string, id = "", corpo?: unknown, busca = "", headers: Record<string, string> = {}) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest(`http://localhost/api/x${busca}`, { method: metodo, headers: { "Content-Type": "application/json", ...headers }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve({ id }) });
  return { status: res.status, json: await res.json().catch(() => null) };
}
type Lado = "receber" | "pagar";
type Alcance = "esta" | "proximas" | "todas";
const MOTIVO = "Contrato encerrado pelo cliente";
const excluir = (lado: Lado, id: string, alcance?: Alcance | string) => lado === "receber"
  ? chamar("contas-receber/[id]", "DELETE", id, { motivo: MOTIVO, alcance })
  : chamar("contas-pagar/[id]/exclusao", "DELETE", id, { motivo: MOTIVO, alcance }, "?lancamento=1");
const previa = (lado: Lado, id: string) => chamar(`contas-${lado}/[id]/exclusao`, "GET", id, undefined, "?lancamento=1");
const D = (s: string) => new Date(`${s}T00:00:00.000Z`);

describe.skipIf(!URL_PG)("Excluir o lançamento que se repete (PostgreSQL real)", () => {
  let prisma: any;
  let n = 0;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(AGORA);
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Polar Clima", cnpj: "12.345.678/0001-90", email: "e@x.com" },
      { id: "e2", nome: "Frio Norte", cnpj: "98.765.432/0001-10", email: "o@x.com" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana Souza", email: "ana@x.com", senha: "x" },
      { id: "uB", empresaId: "e2", nome: "Beto", email: "beto@x.com", senha: "x" },
    ] });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Clínica Vitta", cpfCnpj: "11.111.111/0001-11" } });
    await prisma.fornecedor.create({ data: { id: "f1", empresaId: "e1", nome: "Imobiliária Centro" } });
    await prisma.contaBancaria.create({ data: { id: "cb1", empresaId: "e1", nome: "Inter PJ", padrao: true } });
    await prisma.extratoImportacao.create({ data: { id: "imp", empresaId: "e1", contaBancariaId: "cb1", arquivoNome: "x.ofx" } });
  }, 240_000);

  afterAll(async () => {
    vi.useRealTimers();
    if (!URL_PG) return;
    await prisma.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma.$disconnect();
  });
  beforeEach(() => como());

  /** Cinco ocorrências mensais, de 10/11/2026 a 10/03/2027, pela mesma rota da tela. Devolve os ids na ordem */
  async function repetir(lado: Lado): Promise<string[]> {
    const repeticao = { unidade: "MES", passo: 1, ocorrencias: 5, diaVencimento: 10, primeiroVencimento: "2026-11-10" };
    const r = lado === "receber"
      ? await chamar("contas-receber", "POST", "", { clienteId: "c1", descricao: `Locação ${++n}`, valor: 300, dataVencimento: "2026-11-10", dataCompetencia: "2026-11-10", contaBancariaId: "cb1", repeticao })
      : await chamar("contas-pagar", "POST", "", { fornecedorId: "f1", descricao: `Aluguel ${++n}`, valorTotal: 300, dataVencimento: "2026-11-10", dataCompetencia: "2026-11-10", contaBancariaId: "cb1", repeticao });
    expect(r.status, JSON.stringify(r.json)).toBeLessThan(300);
    const tabela = lado === "receber" ? prisma.contaReceber : prisma.contaPagar;
    const uma = await tabela.findFirst({ where: { descricao: { startsWith: `${lado === "receber" ? "Locação" : "Aluguel"} ${n}` } } });
    const contas = await tabela.findMany({ where: { recorrenciaId: uma.recorrenciaId }, orderBy: { recorrenciaNumero: "asc" } });
    expect(contas).toHaveLength(5);
    return contas.map((c: any) => c.id);
  }
  /** As posições (1 a 5) que ainda aparecem na lista */
  async function restam(lado: Lado, ids: string[]): Promise<number[]> {
    const { whereContasPagar } = await import("@/lib/listas/filtros");
    const vivas = lado === "receber" ? await prisma.contaReceber.findMany({ where: { id: { in: ids }, excluidaEm: null } })
      : await prisma.contaPagar.findMany({ where: { AND: [whereContasPagar("e1", { cancelados: "1" } as any), { id: { in: ids } }] } });
    return ids.flatMap((id, i) => (vivas.some((v: any) => v.id === id) ? [i + 1] : []));
  }
  const eventos = (lado: Lado, ids: string[]) => lado === "receber"
    ? prisma.contaReceberEvento.findMany({ where: { contaReceberId: { in: ids }, tipo: "EXCLUIDA" } })
    : prisma.contaPagarEvento.findMany({ where: { contaPagarId: { in: ids }, tipo: "EXCLUIDA" } });
  /** Baixa a conta; com `conciliar`, liga o pagamento a uma linha do banco e devolve o movimento do extrato */
  async function baixar(lado: Lado, id: string, conciliar = false): Promise<string> {
    const b = lado === "receber"
      ? await prisma.contaReceberRecebimento.create({ data: { empresaId: "e1", contaReceberId: id, contaBancariaId: "cb1", valor: 300, data: D("2026-11-10") } })
      : await prisma.pagamentoContaPagar.create({ data: { contaPagarId: id, contaBancariaId: "cb1", valor: 300, dataPagamento: D("2026-11-10") } });
    if (lado === "receber") await prisma.contaReceber.update({ where: { id }, data: { status: "RECEBIDO", valorRecebido: 300, dataRecebimento: D("2026-11-10") } });
    else await prisma.contaPagar.update({ where: { id }, data: { status: "PAGO_TOTAL", valorPago: 300, saldoRestante: 0 } });
    if (conciliar) {
      const item = await prisma.extratoItem.create({ data: { empresaId: "e1", contaBancariaId: "cb1", importacaoId: "imp", data: D("2026-11-10"), valor: lado === "receber" ? 300 : -300, descricao: "PIX", idBanco: `k${++n}`, situacao: "CONCILIADO" } });
      await prisma.conciliacao.create({ data: { empresaId: "e1", extratoItemId: item.id, [lado === "receber" ? "recebimentoId" : "pagamentoId"]: b.id } });
    }
    return `${lado === "receber" ? "r" : "p"}-${b.id}`;
  }
  /** A rotina diária de verdade (contratos, previsões e despesas recorrentes), dois meses depois */
  async function rodarRotina() {
    process.env.CRON_SECRET = "segredo-de-cron-do-teste";
    vi.setSystemTime(new Date("2027-01-18T15:00:00Z"));
    try {
      const r = await chamar("cron/faturar-contratos", "GET", "", undefined, "", { authorization: "Bearer segredo-de-cron-do-teste" });
      expect(r.status, JSON.stringify(r.json)).toBe(200);
      return r.json;
    } finally { vi.setSystemTime(AGORA); }
  }
  const total = (lado: Lado, id: string) => (lado === "receber" ? prisma.contaReceber : prisma.contaPagar).count({ where: { recorrencia: { contas: { some: { id } } } } });
  const situacaoDaRegra = async (id: string) => (await prisma.contaPagar.findUnique({ where: { id }, include: { recorrencia: true } })).recorrencia.situacao;

  describe.each(["receber", "pagar"] as const)("contas a %s", (lado) => {
    it.each([
      ["esta", [1, 2, 4, 5]],
      ["proximas", [1, 2]],
      ["todas", []],
    ] as [Alcance, number[]][])("%s: a partir da 3ª, restam %j; motivo e evento em cada uma; a rotina não recria", async (alcance, sobram) => {
      const ids = await repetir(lado), saem = ids.filter((_, i) => !sobram.includes(i + 1));
      const p = (await previa(lado, ids[2])).json;
      expect(p.repeticao.ocorrencias.map((o: any) => [o.rotulo, o.posicao, o.impede])).toEqual([1, 2, 3, 4, 5].map((i) => [`${i}/5`, i < 3 ? "antes" : i === 3 ? "esta" : "depois", null]));
      const r = await excluir(lado, ids[2], alcance);
      expect(r).toMatchObject({ status: 200, json: { ok: true } });
      if (alcance !== "esta") expect(r.json).toMatchObject({ excluidas: saem.length, ficaram: [] });
      expect(await restam(lado, ids)).toEqual(sobram);
      const ev = await eventos(lado, ids);
      expect([ev.length, ev.every((e: any) => e.detalhe.includes(MOTIVO))]).toEqual([saem.length, true]);
      if (lado === "pagar") expect(await situacaoDaRegra(ids[0])).toBe(alcance === "esta" ? "ATIVA" : "ENCERRADA");

      await rodarRotina();
      expect([await total(lado, ids[0]), await restam(lado, ids)]).toEqual([5, sobram]);
    });

    it("a baixada e a conciliada ficam, com o motivo na janela e na resposta; a cancelada sai", async () => {
      const ids = await repetir(lado);
      await baixar(lado, ids[0]);
      await baixar(lado, ids[3], true);
      const cancelada = lado === "receber" ? prisma.contaReceber : prisma.contaPagar;
      await cancelada.update({ where: { id: ids[4] }, data: { status: "CANCELADO", motivoCancelamento: "Suspensa" } });
      const impede = (await previa(lado, ids[1])).json.repeticao.ocorrencias.map((o: any) => o.impede);
      expect(impede.map((m: string | null) => !!m)).toEqual([true, false, false, true, false]);
      expect(impede[0]).toMatch(lado === "receber" ? /^Já tem recebimento/ : /^A conta já tem pagamento/);
      expect(impede[3]).toMatch(/conciliado com o extrato do banco/);

      const r = await excluir(lado, ids[1], "todas");
      expect(r).toMatchObject({ status: 200, json: { excluidas: 3 } });
      expect(r.json.ficaram.map((f: any) => f.motivo)).toEqual([impede[0], impede[3]]);
      expect(await restam(lado, ids)).toEqual([1, 4]);
      // Partindo de uma que não pode sair, nada sai: como no Cancelar
      for (const a of ["esta", "todas"]) expect((await excluir(lado, ids[0], a)).status).toBe(409);
      expect(await eventos(lado, ids)).toHaveLength(3);
    });

    it("o mês fechado fica, com o motivo; as dos outros meses saem", async () => {
      const ids = await repetir(lado);
      await prisma.financeiroFechamento.create({ data: { empresaId: "e1", competencia: "2026-12", acao: "FECHAR", usuarioNome: "Ana Souza" } });
      try {
        const r = await excluir(lado, ids[0], "proximas");
        expect(r).toMatchObject({ status: 200, json: { excluidas: 4 } });
        expect(r.json.ficaram).toEqual([{ numero: expect.any(String), motivo: expect.stringMatching(/dezembro.*está fechado/i) }]);
        expect(await restam(lado, ids)).toEqual([2]);
      } finally { await prisma.financeiroFechamento.deleteMany(); }
    });

    it("clique duplo, por ocorrências diferentes: um exclui, o outro é recusado e nada se repete", async () => {
      const ids = await repetir(lado);
      const r = await Promise.all([excluir(lado, ids[0], "todas"), excluir(lado, ids[3], "todas")]);
      expect(r.map((x) => x.status).sort()).toEqual([200, 409]);
      expect(await eventos(lado, ids)).toHaveLength(5);
    });

    it("alcance que não existe, sem motivo, sem permissão, outra empresa e conta que não se repete: nada muda", async () => {
      const ids = await repetir(lado);
      expect(await excluir(lado, ids[0], "tudo")).toMatchObject({ status: 400, json: { campo: "alcance" } });
      const semMotivo = lado === "receber" ? await chamar("contas-receber/[id]", "DELETE", ids[0], { alcance: "todas" }) : await chamar("contas-pagar/[id]/exclusao", "DELETE", ids[0], { alcance: "todas" }, "?lancamento=1");
      expect(semMotivo).toMatchObject({ status: 400, json: { campo: "motivo" } });
      como("e1", ["financeiro", lado === "receber" ? "contasReceber" : "fluxoCaixa"]);
      expect((await excluir(lado, ids[0], "todas")).status).toBe(403);
      como("e2");
      expect((await excluir(lado, ids[0], "todas")).status).toBeGreaterThanOrEqual(404);
      como();
      const avulsa = lado === "receber"
        ? await prisma.contaReceber.create({ data: { empresaId: "e1", clienteId: "c1", numero: `CR-A${++n}`, descricao: "Avulsa", valor: 10, status: "A_RECEBER" } })
        : await prisma.contaPagar.create({ data: { empresaId: "e1", numero: `CP-A${++n}`, fornecedor: "X", descricao: "Avulsa", valorTotal: 10, saldoRestante: 10 } });
      expect((await previa(lado, avulsa.id)).json.repeticao).toBeNull();
      expect(await excluir(lado, avulsa.id, "todas")).toMatchObject({ status: 409, json: { erro: "O lançamento não se repete. Atualize a página." } });
      expect([await restam(lado, ids), await eventos(lado, [...ids, avulsa.id])]).toEqual([[1, 2, 3, 4, 5], []]);
    });

    it("Desfazer e excluir da conciliação: a conciliada e as próximas saem; as anteriores ficam", async () => {
      const ids = await repetir(lado), movimento = await baixar(lado, ids[1], true);
      const p = await chamar("financeiro/conciliacao/desfazer", "GET", "", undefined, `?movimento=${movimento}`);
      expect(p.json.lancamentos[0].repeticao.ocorrencias.map((o: any) => [o.posicao, o.impede])).toEqual([["antes", null], ["esta", null], ["depois", null], ["depois", null], ["depois", null]]);
      const r = await chamar("financeiro/conciliacao/desfazer", "POST", "", { movimento, modo: "EXCLUIR", alcance: "proximas", motivo: MOTIVO });
      expect(r).toMatchObject({ status: 200, json: { estornados: 1, excluidos: 4, ficaram: [] } });
      expect(await restam(lado, ids)).toEqual([1]);
      expect(await prisma.conciliacao.count({ where: { desfeitaEm: null, extratoItem: { conciliacoes: { some: lado === "receber" ? { recebimento: { contaReceberId: ids[1] } } : { pagamento: { contaPagarId: ids[1] } } } } } })).toBe(0);
    });
  });

  it("receita: a que tem nota emitida ou boleto fica, com o motivo", async () => {
    const ids = await repetir("receber");
    await prisma.notaFiscal.create({ data: {
      empresaId: "e1", clienteId: "c1", contaReceberId: ids[2], origem: "CONTA_RECEBER", ambiente: "HOMOLOGACAO", grupo: `g${++n}`, valorServicos: 300, discriminacao: "x", tomadorCpfCnpj: "11111111000111", tomadorNome: "Clínica Vitta", status: "CONCLUIDO",
    } });
    await prisma.contaReceber.update({ where: { id: ids[3] }, data: { boletoStatus: "EMITIDO" } });
    const r = await excluir("receber", ids[0], "todas");
    expect(r).toMatchObject({ status: 200, json: { excluidas: 3 } });
    expect(r.json.ficaram.map((f: any) => f.motivo)).toEqual([expect.stringMatching(/nota/i), "Cancele o boleto antes de excluir."]);
    expect(await restam("receber", ids)).toEqual([3, 4]);
  });

  it("receita: a ocorrência parcelada sai com as parcelas; com uma parcela recebida, fica inteira e diz qual", async () => {
    const parcelar = async (id: string, recebida: boolean) => {
      await prisma.contaReceber.update({ where: { id }, data: { status: "PARCELADO" } });
      return Promise.all([1, 2].map((i) => prisma.contaReceber.create({ data: {
        empresaId: "e1", clienteId: "c1", numero: `CR-P${++n}`, descricao: `Locação (${i}/2)`, valor: 150, lancamentoId: id, parcelaNumero: i, parcelaTotal: 2,
        ...(recebida && i === 2 ? { status: "RECEBIDO", valorRecebido: 150 } : { status: "A_RECEBER" }),
      } }).then((c: any) => c.id)));
    };
    const ids = await repetir("receber"), livres = await parcelar(ids[1], false), presas = await parcelar(ids[2], true);
    const r = await excluir("receber", ids[0], "todas");
    expect(r).toMatchObject({ status: 200, json: { excluidas: 4 } });
    expect(r.json.ficaram.map((f: any) => f.motivo)).toEqual(["Parcela 2/2: já tem recebimento. Estorne antes de excluir."]);
    expect([await restam("receber", ids), await restam("receber", livres), await restam("receber", presas)]).toEqual([[3], [], [1, 2]]);
    // Pela parcela, a janela responde pelo lançamento dela e também pergunta o alcance
    expect((await previa("receber", presas[0])).json).toMatchObject({ id: ids[2], repeticao: null });
  });

  describe("despesa sem fim (regra antiga): a rotina cria as próximas", () => {
    /** Aluguel mensal desde 11/2026, sem término: a rotina mantém 12 meses à frente */
    async function semFim(): Promise<{ regra: string; ids: string[] }> {
      const regra = await prisma.contaPagarRecorrencia.create({ data: { empresaId: "e1", descricao: `Galpão ${++n}`, favorecidoNome: "Imobiliária Centro", fornecedorId: "f1", passoMeses: 1, diaVencimento: 10, valor: 500, inicioAno: 2026, inicioMes: 11 } });
      const { gerarContasDaRecorrencia } = await import("@/lib/financeiro/conta-pagar-recorrencia-server");
      expect(await gerarContasDaRecorrencia(regra.id)).toBeGreaterThan(11);
      const contas = await prisma.contaPagar.findMany({ where: { recorrenciaId: regra.id }, orderBy: [{ refAno: "asc" }, { refMes: "asc" }] });
      return { regra: regra.id, ids: contas.map((c: any) => c.id) };
    }
    const doMes = (regra: string, refAno: number, refMes: number) => prisma.contaPagar.findMany({ where: { recorrenciaId: regra, refAno, refMes }, include: { eventos: true } });
    const quantas = (regra: string) => prisma.contaPagar.count({ where: { recorrenciaId: regra } });

    it("só esta: o mês excluído não nasce de novo, e a rotina segue com os seguintes", async () => {
      const { regra, ids } = await semFim();
      expect((await excluir("pagar", ids[1], "esta")).status).toBe(200);
      await rodarRotina();
      expect(await quantas(regra)).toBe(ids.length + 2);
      const dezembro = await doMes(regra, 2026, 12);
      expect(dezembro.map((c: any) => [c.id, c.status])).toEqual([[ids[1], "CANCELADO"]]);
    });

    it("só esta, com a repetição pausada: retomar não traz a excluída de volta", async () => {
      const { regra, ids } = await semFim();
      const { pausarRecorrencia, retomarRecorrencia } = await import("@/lib/financeiro/conta-pagar-recorrencia-server");
      await pausarRecorrencia("e1", regra, "uA");
      expect((await excluir("pagar", ids[2], "esta")).status).toBe(200);
      await retomarRecorrencia("e1", regra, "uA");
      expect(await restam("pagar", ids)).toEqual(ids.map((_, i) => i + 1).filter((i) => i !== 3));
      expect((await prisma.contaPagar.findUnique({ where: { id: ids[2] } })).status).toBe("CANCELADO");
    });

    it.each([["proximas", 2], ["todas", 0]] as [Alcance, number][])("%s: a regra é encerrada, fica no histórico e a rotina não cria mais nada", async (alcance, sobram) => {
      const { regra, ids } = await semFim();
      expect((await excluir("pagar", ids[2], alcance)).json).toMatchObject({ excluidas: ids.length - sobram, ficaram: [] });
      expect(await prisma.contaPagarRecorrencia.findUnique({ where: { id: regra } })).toMatchObject({ situacao: "ENCERRADA", encerramentoMotivo: MOTIVO });
      const trilha = await prisma.empresaEvento.findMany({ where: { empresaId: "e1", detalhe: { contains: `Galpão ${n}` } } });
      expect(trilha.map((t: any) => t.detalhe).join()).toContain(`Contas excluídas: ${ids.length - sobram}`);
      await rodarRotina();
      expect([await quantas(regra), (await restam("pagar", ids)).length]).toEqual([ids.length, sobram]);
    });

    it("sobrou uma só: a pergunta continua, porque a rotina ainda cria as próximas; encerrada a regra, não pergunta mais", async () => {
      const { regra, ids } = await semFim();
      for (const id of ids.slice(1)) expect((await excluir("pagar", id, "esta")).status).toBe(200);
      expect((await previa("pagar", ids[0])).json.repeticao).toMatchObject({ encerra: true, ocorrencias: [{ posicao: "esta" }] });
      await prisma.contaPagarRecorrencia.update({ where: { id: regra }, data: { situacao: "ENCERRADA" } });
      expect((await previa("pagar", ids[0])).json.repeticao).toBeNull();
    });
  });

  it("folha: sem a permissão Folha, o alcance não mostra nem exclui a repetição que tem ocorrência de folha", async () => {
    const ids = await repetir("pagar");
    const pessoa = await prisma.tecnico.create({ data: { empresaId: "e1", nome: "Caio Lima", cpf: "111.222.333-44", telefone: "11999990000" } });
    await prisma.contaPagar.update({ where: { id: ids[4] }, data: { tecnicoId: pessoa.id } });
    expect((await previa("pagar", ids[0])).json.repeticao.ocorrencias).toHaveLength(5);
    como("e1", ["financeiro", "folha"]);
    expect((await previa("pagar", ids[0])).json.repeticao).toBeNull();
    expect((await excluir("pagar", ids[0], "todas")).status).toBe(403);
    como();
    expect(await restam("pagar", ids)).toEqual([1, 2, 3, 4, 5]);
  });
});
