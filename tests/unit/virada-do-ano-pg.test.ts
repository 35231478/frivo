/**
 * Caçada de horário e data (docs/varredura/cacada-datas.md): a virada do ano com as rotas de verdade, PostgreSQL real e o
 * relógio simulado de 31/12/2026 às 23h50 até 02/01/2027 em Brasília (em UTC, 02h50 de 01/01).
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/virada-do-ano-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";
import { instanteBR } from "@/lib/fuso";
import { instalarRelogio } from "./apoio/relogio-banco";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_virada_ano_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const SEGREDO = "segredo-de-cron-do-teste";

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));

async function chamar(rota: string, metodo: string, params: Record<string, string> = {}, corpo?: unknown, headers: Record<string, string> = {}, busca = "") {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest(`http://localhost/api/x${busca}`, { method: metodo, headers: { "Content-Type": "application/json", ...headers }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  const texto = await res.text();
  let json: any = null; try { json = JSON.parse(texto); } catch { /* planilha */ }
  return { status: res.status, json, texto };
}
const certo = (r: { status: number; json: any; texto: string }) => { expect(r.status, r.texto.slice(0, 300)).toBeLessThan(300); return r.json; };
const dia = (d: Date) => d.toISOString().slice(0, 10);
const cron = (rota: string) => chamar(rota, "GET", {}, undefined, { authorization: `Bearer ${SEGREDO}` });

const NOITE = "2027-01-01T02:50:00Z", MEIA_NOITE = "2027-01-01T03:10:00Z", MANHA = "2027-01-01T11:30:00Z", DIA2 = "2027-01-02T11:30:00Z";

vi.setConfig({ testTimeout: 60_000 });

describe.skipIf(!URL_PG)("A virada do ano (PostgreSQL real, relógio simulado)", () => {
  let prisma: any;
  let relogio: (iso: string) => Promise<void>;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=5`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    process.env.CRON_SECRET = SEGREDO;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    relogio = await instalarRelogio(prisma, SCHEMA);
    await relogio(NOITE);
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Total", cnpj: "12345678000190", email: "e@x.com" } });
    await prisma.usuario.create({ data: { id: "uA", empresaId: "e1", nome: "Ana", email: "ana@x.com", senha: "x", role: "ADMIN" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Hospital Central", cpfCnpj: "11222333000181", email: "c1@x.com" } });
    await prisma.tecnico.create({ data: { id: "t1", empresaId: "e1", nome: "Rafael Souza", cpf: "12345678909", telefone: "11999990000", email: "t1@x.com" } });
    await prisma.ordemServico.create({ data: { id: "os1", empresaId: "e1", numero: "OS-1", clienteId: "c1", criadoPorId: "uA", descricao: "Troca de capacitor" } });
    await prisma.atividadeOs.create({ data: { id: "a1", empresaId: "e1", ordemServicoId: "os1", titulo: "Visita", status: "AGENDADA", tecnicoId: "t1" } });
    sessao.atual = { user: { id: "uA", name: "Ana", email: "ana@x.com", empresaId: "e1", role: "ADMIN", permissoes: permissoesTotais(), tecnicoId: null } };
  }, 240_000);
  afterAll(async () => {
    vi.useRealTimers();
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  it("a visita de 31/12 às 21:00 fica em 31/12 no banco, no calendário e no aviso ao técnico", async () => {
    const { posicaoNoCalendario } = await import("@/lib/calendario/grid");
    const { quandoBR } = await import("@/lib/push/tipos");
    await relogio("2026-12-22T12:00:00Z");
    certo(await chamar("ordens/[id]/atividades/[atividadeId]", "PUT", { id: "os1", atividadeId: "a1" }, { dataAgendada: instanteBR(2026, 11, 31, 21, 0).toISOString() }));
    const { dataAgendada } = await prisma.atividadeOs.findUnique({ where: { id: "a1" } });
    expect(posicaoNoCalendario(dataAgendada, true)).toEqual({ chave: "2026-12-31", hora: "21:00" });
    expect(posicaoNoCalendario(dataAgendada, false).chave).toBe("2026-12-31");
    expect(quandoBR(dataAgendada)).toBe("qui. 31/12 às 21:00");
  });

  it("a conta que vence em 31/12 só atrasa depois da meia-noite de Brasília", async () => {
    const { marcarContasReceberVencidas } = await import("@/lib/financeiro-server");
    await prisma.contaReceber.create({ data: { id: "cr", empresaId: "e1", numero: "CR-1", clienteId: "c1", descricao: "Manutenção", valor: 100, dataVencimento: new Date("2026-12-31T00:00:00Z"), status: "A_RECEBER" } });
    const status = async () => { await marcarContasReceberVencidas("e1"); return (await prisma.contaReceber.findUnique({ where: { id: "cr" } })).status; };
    await relogio(NOITE);
    expect(await status()).toBe("A_RECEBER");
    await relogio(MEIA_NOITE);
    expect(await status()).toBe("ATRASADO");
  });

  it("a proposta sem início vira contrato no dia de Brasília: dezembro é cobrado", async () => {
    await relogio("2027-01-01T01:00:00Z"); // 31/12 às 22h
    await prisma.orcamento.create({ data: { id: "orc1", empresaId: "e1", clienteId: "c1", codigo: "ORC-1", nome: "Manutenção", criadoPorId: "uA", tipo: "PROPOSTA_CONTRATO", status: "APROVADO", tokenPublico: "tok1", totalGeral: 1200, valorMensal: 1200, dataFimContrato: new Date("2027-12-31T00:00:00Z") } });
    const { contratoId } = certo(await chamar("orcamentos/[id]/gerar-contrato", "POST", { id: "orc1" }, {}));
    const c = await prisma.contrato.findUnique({ where: { id: contratoId } });
    expect(c.dataInicio.toISOString()).toBe("2026-12-31T00:00:00.000Z"); // o dia, sem a hora
    const contas = await prisma.contaReceber.findMany({ where: { contratoId }, orderBy: [{ refAno: "asc" }, { refMes: "asc" }] });
    expect([contas[0].refMes, contas[0].refAno]).toEqual([12, 2026]);
    // A data escolhida na proposta continua valendo
    await prisma.orcamento.create({ data: { id: "orc2", empresaId: "e1", clienteId: "c1", codigo: "ORC-2", nome: "Manutenção", criadoPorId: "uA", tipo: "PROPOSTA_CONTRATO", status: "APROVADO", tokenPublico: "tok2", totalGeral: 900, valorMensal: 900, dataInicioContrato: new Date("2027-02-10T00:00:00Z") } });
    const outro = certo(await chamar("orcamentos/[id]/gerar-contrato", "POST", { id: "orc2" }, {}));
    expect(dia((await prisma.contrato.findUnique({ where: { id: outro.contratoId } })).dataInicio)).toBe("2027-02-10");
  });

  it("a proposta sem início leva o término combinado: 12 meses contados do dia em que vira contrato", async () => {
    await relogio("2027-01-01T01:00:00Z"); // 31/12 às 22h
    const proposta = async (id: string, dados: Record<string, unknown>) => {
      await prisma.orcamento.create({ data: { id, empresaId: "e1", clienteId: "c1", codigo: id, nome: "Manutenção", criadoPorId: "uA", tipo: "PROPOSTA_CONTRATO", status: "APROVADO", tokenPublico: id, totalGeral: 450, valorMensal: 450, ...dados } });
      const { contratoId } = certo(await chamar("orcamentos/[id]/gerar-contrato", "POST", { id }, {}));
      const c = await prisma.contrato.findUnique({ where: { id: contratoId } });
      return [dia(c.dataInicio), c.dataFim && dia(c.dataFim), c.valorTotal && Number(c.valorTotal)];
    };
    // À mão: 12 cobranças de 450,00 = 5.400,00; trimestral em 12 meses, 4 cobranças = 1.800,00
    expect(await proposta("orc-12m", { frequenciaContrato: "MENSAL", vigenciaMeses: 12 })).toEqual(["2026-12-31", "2027-12-30", 5400]);
    expect(await proposta("orc-tri", { frequenciaContrato: "TRIMESTRAL", vigenciaMeses: 12 })).toEqual(["2026-12-31", "2027-12-30", 1800]);
    // Sem vigência, segue por tempo indeterminado; com a data gravada na proposta, vale ela
    expect(await proposta("orc-ind", { frequenciaContrato: "MENSAL" })).toEqual(["2026-12-31", null, null]);
    expect(await proposta("orc-data", { frequenciaContrato: "MENSAL", vigenciaMeses: 6, dataInicioContrato: new Date("2027-02-10T00:00:00Z"), dataFimContrato: new Date("2027-08-09T00:00:00Z") })).toEqual(["2027-02-10", "2027-08-09", 2700]);
  });

  it("o dia da geração já passou no início: a 1ª cobrança vence na data da primeira venda, e as outras no dia da geração", async () => {
    const vencimentos = async (id: string, dados: Record<string, unknown>) => {
      await prisma.orcamento.create({ data: { id, empresaId: "e1", clienteId: "c1", codigo: id, nome: "Manutenção", criadoPorId: "uA", tipo: "PROPOSTA_CONTRATO", status: "APROVADO", tokenPublico: id, totalGeral: 450, valorMensal: 450, vigenciaMeses: 12, ...dados } });
      const { contratoId } = certo(await chamar("orcamentos/[id]/gerar-contrato", "POST", { id }, {}));
      return (await prisma.contaReceber.findMany({ where: { contratoId }, orderBy: [{ refAno: "asc" }, { refMes: "asc" }], take: 3 })).map((c: any) => dia(c.dataVencimento));
    };
    await relogio("2026-12-20T12:00:00Z");
    expect(await vencimentos("orc-v15", { dataInicioContrato: new Date("2027-01-15T00:00:00Z"), diaFaturamento: 1 })).toEqual(["2027-01-15", "2027-02-01", "2027-03-01"]);
    expect(await vencimentos("orc-v01", { dataInicioContrato: new Date("2027-01-01T00:00:00Z"), diaFaturamento: 1 })).toEqual(["2027-01-01", "2027-02-01", "2027-03-01"]);
    // Sem início, convertida em 31/12 às 22h: vence em 31/12, e não em 01/12, já vencida
    await relogio("2027-01-01T01:00:00Z");
    expect(await vencimentos("orc-v31", { diaFaturamento: 1 })).toEqual(["2026-12-31", "2027-01-01", "2027-02-01"]);
  });

  it("quem é admitido em 31/12 às 22h entra na folha de dezembro", async () => {
    const { marcarAdmitido } = await import("@/lib/admissao/admissao-server");
    const { quemEntraNaFolha, admissaoNoMeio } = await import("@/lib/folha/quem-entra");
    const agora = new Date("2027-01-01T01:00:00Z");
    await relogio(agora.toISOString());
    await prisma.tecnico.create({ data: { id: "tAdm", empresaId: "e1", nome: "Bianca Reis", cpf: "98765432100", telefone: "11988887777", tipoEquipe: "ADMINISTRATIVO", ativo: false } });
    await prisma.admissao.create({ data: { id: "adm1", empresaId: "e1", colaboradorId: "tAdm", token: "tok-adm", situacao: "ENVIADO_CONTADOR", expiraEm: new Date("2027-02-01T00:00:00Z") } });
    await marcarAdmitido({ empresaId: "e1", usuarioId: "uA" }, "adm1", agora);
    const t = await prisma.tecnico.findUnique({ where: { id: "tAdm" } });
    expect([t.ativo, t.dataAdmissao.toISOString()]).toEqual([true, "2026-12-31T00:00:00.000Z"]);
    expect(await prisma.tecnico.count({ where: { AND: [{ id: "tAdm", empresaId: "e1" }, quemEntraNaFolha("2026-12")] } })).toBe(1);
    expect(admissaoNoMeio(t.dataAdmissao, "2026-12")).toBe("2026-12-31");
  });

  it("o pedido de compra do dia 31: uma vez só na virada, 28/02 em fevereiro e 31 de novo em março", async () => {
    await relogio("2026-12-22T12:00:00Z");
    const regra = { nome: "Gás do mês", frequencia: "MENSAL", intervalo: 1, proximaEm: "2026-12-31", itens: [{ descricao: "Gás R410A", quantidade: 1 }] };
    const { id } = certo(await chamar("compras/recorrentes", "POST", {}, regra));
    const proxima = async () => dia((await prisma.pedidoCompraRecorrencia.findUnique({ where: { id } })).proximaEm);
    const pedidos = () => prisma.pedidoCompraInterno.count({ where: { recorrenciaId: id } });
    const passos: [string, number, string][] = [
      ["2026-12-31T02:50:00Z", 0, "2026-12-31"], // 30/12 às 23h50: ainda não
      [NOITE, 1, "2027-01-31"], [MEIA_NOITE, 1, "2027-01-31"], [MANHA, 1, "2027-01-31"], [DIA2, 1, "2027-01-31"],
      ["2027-01-31T11:30:00Z", 2, "2027-02-28"], ["2027-02-28T11:30:00Z", 3, "2027-03-31"], ["2027-03-31T11:30:00Z", 4, "2027-04-30"],
    ];
    for (const [quando, total, prox] of passos) {
      await relogio(quando);
      expect((await cron("cron/compras-recorrentes")).json).toMatchObject({ ok: true, erros: [] });
      expect([quando, await pedidos(), await proxima()]).toEqual([quando, total, prox]);
    }
    // Editar outro campo não tira a regra do dia 31; trocar a data passa a valer o dia novo
    certo(await chamar("compras/recorrentes/[id]", "PUT", { id }, { ...regra, nome: "Gás", proximaEm: "2027-04-30" }));
    await relogio("2027-04-30T11:30:00Z");
    await cron("cron/compras-recorrentes");
    expect(await proxima()).toBe("2027-05-31");
    certo(await chamar("compras/recorrentes/[id]", "PUT", { id }, { ...regra, proximaEm: "2027-05-30" }));
    await relogio("2027-05-30T11:30:00Z");
    await cron("cron/compras-recorrentes");
    expect(await proxima()).toBe("2027-06-30");
    await relogio("2027-06-30T11:30:00Z");
    await cron("cron/compras-recorrentes");
    expect(await proxima()).toBe("2027-07-30");
  });

  it("a regra gravada antes da coluna do dia continua gerando pelo dia da próxima data", async () => {
    await prisma.pedidoCompraRecorrencia.create({ data: { id: "antiga", empresaId: "e1", nome: "Antiga", solicitanteId: "uA", proximaEm: new Date("2027-07-31T00:00:00Z"), itens: { create: [{ empresaId: "e1", descricao: "Filtro" }] } } });
    await relogio("2027-07-31T11:30:00Z");
    await cron("cron/compras-recorrentes");
    expect(await prisma.pedidoCompraRecorrencia.findUnique({ where: { id: "antiga" } }).then((r: any) => [dia(r.proximaEm), r.diaBase])).toEqual(["2027-08-31", 31]);
  });
});
