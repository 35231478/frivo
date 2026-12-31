/**
 * Faturar o mês (PR4): dia de corte configurável e "Faturar o mês sozinho". Rotas reais, Prisma real, PostgreSQL real.
 * Prova:
 *  - Configurações: o dia de corte muda o mês que o Faturar o mês abre; ligar grava quem ligou; sem Financeiro ›
 *    Medições, recusado; dia fora de 1 a 28, recusado;
 *  - a rotina diária: só a empresa que ligou, só no dia escolhido, o mês que acabou, com tudo o que vem marcado
 *    (a mesma fatura do "Gerar faturas"); uma vez por competência (a segunda chamada não gera nada);
 *  - quem ligou ficou inativo: não gera e o resumo diz o motivo; o sino avisa por alguns dias e depois some.
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/faturar-mes-pr4-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_faturar_mes_pr4_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
// getEmailsCobranca: a prévia da NFS-e sugere os e-mails do cliente (#1338, lib/nfse/emails-server)
vi.mock("@/lib/email", () => ({ getEmailsCobranca: vi.fn(async () => []), enviarMedicao: vi.fn(async () => ({ ok: true })), enviarBoleto: vi.fn(async () => ({ ok: true })), enviarConfirmacaoPagamento: vi.fn(async () => {}) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));

const logar = (permissoes = permissoesTotais(), id = "uA") => {
  sessao.atual = { user: { id, name: "Ana", email: "ana@x.com", empresaId: "e1", role: "OPERADOR", permissoes, tecnicoId: null } };
};

async function chamar(rota: string, metodo: string, corpo?: unknown, query = "") {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest(`http://localhost/api/x${query}`, {
    method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo),
  });
  const res: Response = await mod[metodo](req, { params: Promise.resolve({}) });
  return { status: res.status, json: (res.headers.get("content-type") ?? "").includes("json") ? await res.json().catch(() => null) : null };
}
const configurar = (corpo: unknown) => chamar("configuracoes/faturar-mes", "PUT", corpo);

vi.setConfig({ testTimeout: 90_000 });

describe.skipIf(!URL_PG)("Faturar o mês PR4: dia de corte e geração automática (PostgreSQL real)", () => {
  let prisma: any;
  let auto: typeof import("@/lib/faturamento/faturar-mes-auto-server");
  let n = 0;
  const novaOs = async (empresaId: string, clienteId: string, valor: number) => {
    const os = await prisma.ordemServico.create({ data: {
      empresaId, numero: `OS-2026-${String(++n).padStart(4, "0")}`, clienteId, criadoPorId: empresaId === "e1" ? "uA" : "uB", status: "CONCLUIDA", origem: "MANUAL",
      descricao: "Limpeza dos splits", dataConclusao: new Date("2026-11-20T15:00:00Z"),
    } });
    await prisma.osItemOrcamento.create({ data: { ordemServicoId: os.id, descricao: "Limpeza", quantidade: 1, valorUnitario: valor, valorTotal: valor, executado: true } });
    return os;
  };
  const faturasDe = (empresaId: string) => prisma.medicao.findMany({ where: { empresaId }, select: { clienteId: true, valorLiquido: true } });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    auto = await import("@/lib/faturamento/faturar-mes-auto-server");
    await Promise.all(["faturar-mes", "configuracoes/faturar-mes"].map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total", cnpj: "12345678000190", email: "e@x.com" },
      { id: "e2", nome: "Outra", cnpj: "98765432000110", email: "o@x.com" },
    ] });
    await prisma.configuracao.createMany({ data: [
      { empresaId: "e1", issAliquota: 5, faturarEsperaConferencia: false },
      { empresaId: "e2", issAliquota: 5, faturarEsperaConferencia: false },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana", email: "ana@x.com", senha: "x", role: "ADMIN" },
      { id: "uC", empresaId: "e1", nome: "Caio", email: "caio@x.com", senha: "x", role: "ADMIN" },
      { id: "uB", empresaId: "e2", nome: "Beto", email: "b@x.com", senha: "x", role: "ADMIN" },
    ] });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Hospital Central", cpfCnpj: "11222333000181", diaFaturamento: 10 },
      { id: "c9", empresaId: "e2", nome: "Cliente da outra", cpfCnpj: "11222333000262", diaFaturamento: 10 },
    ] });
    await novaOs("e1", "c1", 300);
    await novaOs("e1", "c1", 200);
    await novaOs("e2", "c9", 150);
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-12T15:00:00.000Z"));
    logar();
  }, 240_000);

  afterAll(async () => {
    vi.useRealTimers();
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  it("dia de corte: 10 (padrão) abre dezembro no dia 12; 15 abre novembro; fora de 1 a 28 e sem permissão, recusado", async () => {
    expect((await chamar("faturar-mes", "GET")).json.competencia).toEqual({ ano: 2026, mes: 12 });
    expect((await configurar({ corte: 15, auto: false, dia: 5 })).status).toBe(200);
    expect((await chamar("faturar-mes", "GET")).json.competencia).toEqual({ ano: 2026, mes: 11 });
    expect((await configurar({ corte: 31, auto: false, dia: 5 })).status).toBe(400);
    logar(montarPermissoes({ financeiro: ["visualizar"] }), "uX");
    expect((await configurar({ corte: 10, auto: true, dia: 5 })).status).toBe(403);
    logar();
  });

  it("ligado: só no dia escolhido, o mês que acabou, uma vez; em nome de quem ligou; a outra empresa não", async () => {
    vi.setSystemTime(new Date("2026-12-03T15:00:00.000Z")); // ligado antes do dia 5: a rotina de dezembro ainda vai rodar
    expect((await configurar({ corte: 10, auto: true, dia: 5 })).status).toBe(200);
    vi.setSystemTime(new Date("2026-12-12T15:00:00.000Z"));
    expect((await prisma.configuracao.findUnique({ where: { empresaId: "e1" } })).faturarMesAutoPorId).toBe("uA");
    // outro usuário salva com a geração ligada: continua em nome de quem ligou
    logar(permissoesTotais(), "uC");
    await configurar({ corte: 10, auto: true, dia: 5 });
    expect((await prisma.configuracao.findUnique({ where: { empresaId: "e1" } })).faturarMesAutoPorId).toBe("uA");
    logar();

    expect(await auto.rodarFaturarMesAutomatico(new Date("2027-01-04T12:00:00Z"))).toEqual({ faturarMes: 0 }); // dia 4
    expect(await faturasDe("e1")).toEqual([]);
    expect(await auto.rodarFaturarMesAutomatico(new Date("2026-12-05T12:00:00Z"))).toEqual({ faturarMes: 1 });
    const f = await faturasDe("e1");
    expect(f.map((x: any) => [x.clienteId, Number(x.valorLiquido)])).toEqual([["c1", 500]]);
    const cfg = await prisma.configuracao.findUnique({ where: { empresaId: "e1" } });
    expect([cfg.faturarMesUltima, cfg.faturarMesUltimoResumo]).toEqual(["2026-11", { competencia: "2026-11", faturas: 1, total: 500, fora: 0 }]);
    // a segunda chamada do dia (e a do mesmo mês) não gera nada
    expect(await auto.rodarFaturarMesAutomatico(new Date("2026-12-05T20:00:00Z"))).toEqual({ faturarMes: 0 });
    expect(await faturasDe("e1")).toHaveLength(1);
    expect(await faturasDe("e2")).toEqual([]);
    const hist = await prisma.osHistorico.findMany({ where: { acao: "OS faturada" }, select: { usuarioId: true } });
    expect(hist.map((h: any) => h.usuarioId)).toEqual(["uA", "uA"]);

    // o sino avisa nos dias seguintes e depois some
    expect(await auto.avisoDoFaturarMes("e1", new Date("2026-12-08T12:00:00Z"))).toMatchObject({ faturas: 1, total: 500 });
    expect(await auto.avisoDoFaturarMes("e1", new Date("2026-12-20T12:00:00Z"))).toBeNull();
  });

  it("quem ligou ficou inativo: não gera e o resumo diz o motivo (o sino leva ao Faturar o mês)", async () => {
    await novaOs("e1", "c1", 80);
    await prisma.ordemServico.updateMany({ where: { empresaId: "e1", numero: `OS-2026-${String(n).padStart(4, "0")}` }, data: { dataConclusao: new Date("2026-12-20T15:00:00Z") } });
    await prisma.usuario.update({ where: { id: "uA" }, data: { ativo: false } });
    expect(await auto.rodarFaturarMesAutomatico(new Date("2027-01-05T12:00:00Z"))).toEqual({ faturarMes: 1 });
    expect(await faturasDe("e1")).toHaveLength(1);
    const aviso = await auto.avisoDoFaturarMes("e1", new Date("2027-01-06T12:00:00Z"));
    expect(aviso).toMatchObject({ competencia: "2026-12", faturas: 0 });
    expect(aviso!.erro).toMatch(/não está mais ativo/);
  });

  it("C-2: com quem ligou inativo, o Salvar de outro usuário passa a geração para ele e a rodada seguinte sai", async () => {
    // (continua do caso de cima: uA inativo, a geração ligada em nome dele)
    expect((await prisma.configuracao.findUnique({ where: { empresaId: "e1" } })).faturarMesAutoPorId).toBe("uA");
    logar(permissoesTotais(), "uC");
    expect((await configurar({ corte: 10, auto: true, dia: 5 })).status).toBe(200);
    expect((await prisma.configuracao.findUnique({ where: { empresaId: "e1" } })).faturarMesAutoPorId).toBe("uC");
    await prisma.configuracao.update({ where: { empresaId: "e1" }, data: { faturarMesUltima: null } });
    expect(await auto.rodarFaturarMesAutomatico(new Date("2027-01-05T12:00:00Z"))).toEqual({ faturarMes: 1 });
    expect(await faturasDe("e1")).toHaveLength(2);
    // com o responsável válido, outro usuário salvar não muda quem responde (a regra de antes segue)
    await prisma.usuario.update({ where: { id: "uA" }, data: { ativo: true } });
    logar(permissoesTotais(), "uA");
    await configurar({ corte: 10, auto: true, dia: 5 });
    expect((await prisma.configuracao.findUnique({ where: { empresaId: "e1" } })).faturarMesAutoPorId).toBe("uC");
    logar();
  });

  it("FX-22: rotina parada no dia 5 gera no dia 7; interrompida no meio, termina na rodada seguinte; ligada depois do dia, não gera o mês", async () => {
    const os = async (valor: number, em: string) => {
      await novaOs("e1", "c1", valor);
      await prisma.ordemServico.updateMany({ where: { empresaId: "e1", numero: `OS-2026-${String(n).padStart(4, "0")}` }, data: { dataConclusao: new Date(em) } });
    };
    const antes = (await faturasDe("e1")).length;
    await os(90, "2027-01-20T15:00:00Z");
    expect((await prisma.configuracao.findUnique({ where: { empresaId: "e1" } })).faturarMesUltima).toBe("2026-12");
    // 05 e 06/02 sem rotina; no dia 7 três rodadas ao mesmo tempo
    const sete = new Date("2027-02-07T12:00:00Z");
    const rs = await Promise.all([1, 2, 3].map(() => auto.rodarFaturarMesAutomatico(sete)));
    expect(rs.reduce((s, r) => s + r.faturarMes, 0)).toBe(1);
    expect(await faturasDe("e1")).toHaveLength(antes + 1);

    // Março: a rodada marcou a competência e o processo caiu antes de gerar (sem resumo)
    await os(70, "2027-02-10T15:00:00Z");
    await prisma.configuracao.update({ where: { empresaId: "e1" }, data: { faturarMesUltima: "2027-02", faturarMesUltimaEm: new Date("2027-03-05T11:23:00Z") } });
    expect(await auto.rodarFaturarMesAutomatico(new Date("2027-03-05T11:30:00Z"))).toEqual({ faturarMes: 0 }); // pode ainda estar gerando
    expect(await auto.rodarFaturarMesAutomatico(new Date("2027-03-06T11:23:00Z"))).toEqual({ faturarMes: 1 });
    expect(await faturasDe("e1")).toHaveLength(antes + 2);
    expect(await auto.rodarFaturarMesAutomatico(new Date("2027-03-07T11:23:00Z"))).toEqual({ faturarMes: 0 });

    // Desligada em abril e religada no dia 12: abril não gera sozinho; maio, no dia
    await os(60, "2027-03-10T15:00:00Z");
    vi.setSystemTime(new Date("2027-04-12T15:00:00.000Z"));
    await configurar({ corte: 10, auto: false, dia: 5 });
    await configurar({ corte: 10, auto: true, dia: 5 });
    expect(await auto.rodarFaturarMesAutomatico(new Date("2027-04-13T11:23:00Z"))).toEqual({ faturarMes: 0 });
    expect(await auto.rodarFaturarMesAutomatico(new Date("2027-05-05T11:23:00Z"))).toEqual({ faturarMes: 1 });
    vi.setSystemTime(new Date("2026-12-12T15:00:00.000Z"));
  });

  // Depois do FX-22: a OS de novembro deste teste fica sem faturar e entraria nas rodadas automáticas dele
  it("caçada FA-7: a OS concluída em 30/11 às 23h30 de Brasília (já 1º/12 em UTC) é de novembro, não de dezembro", async () => {
    const { aFaturarDoMes } = await import("@/lib/faturamento/faturar-mes-server");
    await prisma.cliente.create({ data: { id: "cFuso", empresaId: "e1", nome: "Clínica do Fuso", cpfCnpj: "11222333000343", diaFaturamento: 10 } });
    const os = await novaOs("e1", "cFuso", 450);
    await prisma.ordemServico.update({ where: { id: os.id }, data: { dataConclusao: new Date("2026-12-01T02:30:00Z") } });
    const chaves = async (mes: number) => ((await aFaturarDoMes("e1", { ano: 2026, mes })).clientes.find((c) => c.id === "cFuso")?.linhas ?? []).map((l) => l.chave);
    expect(await chaves(11)).toContain(`os:${os.id}`);
  });

  it("o mês anterior já faturado: a tela abre o atual; sem nada nos dois, fica no anterior; a geração automática não muda", async () => {
    await prisma.empresa.create({ data: { id: "e3", nome: "Terceira", cnpj: "11222333000424", email: "t@x.com" } });
    await prisma.usuario.create({ data: { id: "uD", empresaId: "e3", nome: "Duda", email: "duda@x.com", senha: "x", role: "ADMIN" } });
    await prisma.cliente.create({ data: { id: "c3", empresaId: "e3", nome: "Hotel do Lago", cpfCnpj: "11222333000505", diaFaturamento: 10 } });
    const agora = new Date("2027-01-04T15:00:00Z");
    const mes = async () => (await auto.aFaturarAoAbrir("e3", agora)).competencia;
    expect(await mes()).toEqual({ ano: 2026, mes: 12 });
    const os = async (numero: string, dia: string) => {
      const o = await prisma.ordemServico.create({ data: { empresaId: "e3", numero, clienteId: "c3", criadoPorId: "uD", status: "CONCLUIDA", origem: "MANUAL", descricao: "Limpeza", dataConclusao: new Date(dia) } });
      await prisma.osItemOrcamento.create({ data: { ordemServicoId: o.id, descricao: "Limpeza", quantidade: 1, valorUnitario: 100, valorTotal: 100, executado: true } });
      return o;
    };
    await os("OS-J", "2027-01-03T15:00:00Z");
    expect(await mes()).toEqual({ ano: 2027, mes: 1 });
    // Sobrou algo em dezembro: é ele que abre
    await os("OS-D", "2026-12-20T15:00:00Z");
    expect(await mes()).toEqual({ ano: 2026, mes: 12 });
    expect(await auto.competenciaPadraoDaEmpresa("e3", agora)).toEqual({ ano: 2026, mes: 12 });
  });
});
