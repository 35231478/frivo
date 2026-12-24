/**
 * Caçada, Custo de pessoal (docs/varredura/cacada-folha.md) — rotas reais num PostgreSQL descartável:
 *  - F1: diarista sem as horas informadas grava dias × 8 h (era 220), na ficha e na planilha; hora digitada fica;
 *  - F2/F3: a folha do mês não tem quem foi admitido depois dele e tem quem foi demitido depois dele;
 *  - D-42: quem foi demitido durante o mês entra na foto dele, marcado, com a hora extra lançada antes, e vem desmarcado
 *    em Lançar no financeiro;
 *  - F4: mês em que ninguém trabalhava não troca a foto; F5: ficha sem salário aparece como pendência;
 *  - F6: quem não entra na folha do mês não recebe lançamento;
 *  - F7: lançar e fechar o mês juntos: o lançamento aceito está sempre na foto.
 *   PG_TESTE_URL="postgresql://..." npx vitest run tests/unit/cacada-folha-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";
import { prepararBanco } from "./helpers/ao-mesmo-tempo";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_caca_folha_${process.pid}`;
vi.setConfig({ testTimeout: 60_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));

const json = (corpo: unknown, method = "POST") => new NextRequest("http://localhost/api/x", { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
const resposta = async (r: Response) => ({ status: r.status, json: await r.json().catch(() => null) });
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
const dia = (d: string) => new Date(`${d}T00:00:00Z`);

describe.skipIf(!URL_PG)("Caçada: Custo de pessoal (PostgreSQL real)", () => {
  let prisma: any;
  const fechar = async (competencia: string) => resposta(await (await import("@/app/api/folha/fechar-mes/route")).POST(json({ competencia })));
  const salvar = async (id: string, corpo: Record<string, unknown>) =>
    resposta(await (await import("@/app/api/folha/colaboradores/[id]/route")).PUT(json({ adicionalTipo: "NENHUM", ...corpo }, "PUT"), ctx(id)));
  const lancar = async (colaboradorId: string, valor = 100) =>
    resposta(await (await import("@/app/api/folha/lancamentos/route")).POST(json({ colaboradorId, tipo: "BONUS", data: "2026-12-08", porHoras: false, valor })));
  const horaExtra = async (colaboradorId: string, data: string, valor = 150) =>
    resposta(await (await import("@/app/api/folha/lancamentos/route")).POST(json({ colaboradorId, tipo: "HORA_EXTRA", data, porHoras: false, valor })));
  const listar = async (colaboradorId: string) =>
    resposta(await (await import("@/app/api/folha/lancamentos/route")).GET(new NextRequest(`http://localhost/api/x?colaboradorId=${colaboradorId}`)));
  const importar = async (csv: string) => {
    const f = new FormData();
    f.set("arquivo", new File([csv], "equipe.csv", { type: "text/csv" })); f.set("etapa", "confirmar"); f.set("atualizar", "1");
    return resposta(await (await import("@/app/api/folha/importar/route")).POST(new NextRequest("http://localhost/api/x", { method: "POST", body: f })));
  };
  const pessoa = (id: string, extra: Record<string, unknown> = {}) =>
    prisma.tecnico.create({ data: { id, empresaId: "e1", nome: id, cpf: id, telefone: "1", salario: 2200, ...extra } });
  const naFoto = async (competencia: string) =>
    (await prisma.folhaSnapshot.findMany({ where: { empresaId: "e1", competencia }, orderBy: { nome: "asc" } })).map((s: any) => s.nome);
  const horasDe = async (id: string) => (await prisma.colaboradorFolha.findUnique({ where: { colaboradorId: id } })).horasMes;

  beforeAll(async () => {
    prisma = await prepararBanco(URL_PG!, SCHEMA);
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Total", cnpj: "12345678000190", email: "e@x.com" } });
    await prisma.usuario.create({ data: { id: "uA", empresaId: "e1", nome: "Ana Souza", email: "ana@x.com", senha: "x", role: "ADMIN" } });
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-10T15:00:00-03:00"));
  }, 180_000);
  afterAll(async () => {
    vi.useRealTimers();
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });
  beforeEach(async () => {
    for (const m of ["folhaLancamento", "folhaSnapshot", "colaboradorFolha", "tecnico"]) await prisma[m].deleteMany({});
    sessao.atual = { user: { id: "uA", name: "Ana Souza", email: "ana@x.com", empresaId: "e1", role: "ADMIN", permissoes: permissoesTotais(), tecnicoId: null } };
  });

  it("F1: na ficha, o diarista sem as horas grava dias × 8 h e o custo-hora sai certo; hora digitada fica; CLT continua em 220", async () => {
    await pessoa("Rui"); await pessoa("Bia");
    const r = await salvar("Rui", { regime: "DIARISTA", valorDiaria: 200, diasMes: 10, horasMes: null });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    expect(await horasDe("Rui")).toBe(80);
    // 10 × R$ 200 = R$ 2.000 em 80 h = R$ 25,00 a hora (com 220 h saía R$ 9,09)
    expect(r.json.custo).toMatchObject({ total: 2000, horasMes: 80, custoHora: 25 });
    await salvar("Rui", { regime: "DIARISTA", valorDiaria: 200, diasMes: 10, horasMes: 60 });
    expect(await horasDe("Rui")).toBe(60);
    await salvar("Bia", { regime: "CLT", salario: 2200, horasMes: null });
    expect(await horasDe("Bia")).toBe(220);
  });

  it("F1: na planilha, o mesmo; atualizar refaz só as horas automáticas", async () => {
    const cab = "nome;cpf;tipo_contrato;valor_diaria;dias_mes;horas_mes\n";
    const linha = (h = "", dias = "12") => `Rui Alves;529.982.247-25;Diarista;200;${dias};${h}\n`;
    const horas = async () => (await prisma.tecnico.findFirst({ where: { nome: "Rui Alves" }, include: { folha: true } })).folha.horasMes;
    const r = await importar(cab + linha());
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    expect(await horas()).toBe(96);
    await importar(cab + linha("", "15"));
    expect(await horas()).toBe(120);
    // quem estava com o 220 de fábrica se acerta na próxima planilha
    await prisma.colaboradorFolha.updateMany({ data: { horasMes: 220 } });
    await importar(cab + linha("", "15"));
    expect(await horas()).toBe(120);
    await importar(cab + linha("70", "15"));
    await importar(cab + linha("", "10"));
    expect(await horas()).toBe(70);
  });

  it("F2 e F3: o mês passado não tem quem entrou depois e tem quem saiu depois dele", async () => {
    await pessoa("Antigo", { dataAdmissao: dia("2024-03-01") });
    await pessoa("SemData");
    await pessoa("UltimoDia", { dataAdmissao: dia("2026-11-30") });
    await pessoa("Novo", { dataAdmissao: dia("2026-12-01") });
    await pessoa("SaiuDepois", { ativo: false, dataDemissao: new Date("2026-12-01T12:00:00Z") });
    await pessoa("SaiuNoMes", { ativo: false, dataDemissao: new Date("2026-11-20T12:00:00Z") });
    await pessoa("Inativo", { ativo: false });
    const r = await fechar("2026-11");
    expect(r.json).toMatchObject({ ok: true, colaboradores: 5, total: r.json.total });
    expect(await naFoto("2026-11")).toEqual(["Antigo", "SaiuDepois", "SaiuNoMes", "SemData", "UltimoDia"]);
    await fechar("2026-12");
    // quem saiu em 01/12 trabalhou em dezembro; quem saiu em novembro, não
    expect(await naFoto("2026-12")).toEqual(["Antigo", "Novo", "SaiuDepois", "SemData", "UltimoDia"]);
    // a tela do mês e a foto são a mesma lista
    const { folhaAtual } = await import("@/lib/folha/server");
    expect((await folhaAtual("e1", "2026-11")).linhas.map((l: any) => l.nome).sort()).toEqual(await naFoto("2026-11"));
  });

  it("D-42: demitido no meio do mês entra na foto, marcado, com a hora extra de antes, e vem desmarcado em Lançar no financeiro", async () => {
    await pessoa("Ana"); await pessoa("Caio");
    expect((await horaExtra("Caio", "2026-12-03")).status).toBe(201);
    // a demissão pela rota de verdade
    const demitir = await (await import("@/app/api/tecnicos/[id]/demitir/route")).POST(json({ data: "2026-12-09", motivo: "Pedido" }), ctx("Caio"));
    expect(demitir.status, JSON.stringify(await demitir.clone().json())).toBe(200);
    // o que trabalhou ainda pode ser lançado; depois da saída, não
    expect((await horaExtra("Caio", "2026-12-08", 50)).status).toBe(201);
    const tarde = await horaExtra("Caio", "2026-12-10");
    expect([tarde.status, JSON.stringify(tarde.json)]).toEqual([400, expect.stringContaining("A data é depois da demissão")]);

    const { folhaAtual } = await import("@/lib/folha/server");
    const marca = async (mes: string) => Object.fromEntries((await folhaAtual("e1", mes)).linhas.map((l: any) => [l.nome, l.demitidoNoMes]));
    expect(await marca("2026-12")).toEqual({ Ana: false, Caio: true });
    expect(await marca("2026-11")).toEqual({ Ana: false, Caio: false });
    expect(await marca("2027-01")).toEqual({ Ana: false });

    expect((await fechar("2026-12")).json).toMatchObject({ ok: true, colaboradores: 2 });
    const foto = await prisma.folhaSnapshot.findFirst({ where: { colaboradorId: "Caio", competencia: "2026-12" } });
    expect(Number(foto.base) + Number(foto.adicionais)).toBe(2400);
    expect(foto.detalhe).toMatchObject({ demitidoNoMes: true, lancamentos: { horasExtras: 200 } });

    const { previaDaFolha } = await import("@/lib/folha/financeiro-server");
    const { vemMarcada } = await import("@/lib/folha/financeiro");
    const { previa } = await previaDaFolha("e1", "2026-12");
    expect(previa.linhas.filter((l: any) => l.grupo === "PESSOAS").map((l: any) => [l.favorecido, l.demitidos, l.horasExtras, vemMarcada(l)])).toEqual([["Ana", 0, 0, true], ["Caio", 1, 200, false]]);
    // a guia é do conjunto: continua marcada e diz quantos demitidos tem
    expect(previa.linhas.filter((l: any) => l.item === "FGTS").map((l: any) => [l.pessoas, l.demitidos, vemMarcada(l)])).toEqual([[2, 1, true]]);
    expect(previa.totais.diferenca).toBe(0);
  });

  it("admitido no meio do mês: a foto guarda o dia e o salário vem desmarcado em Lançar, com o proporcional; no mês seguinte, normal", async () => {
    await pessoa("Ana", { dataAdmissao: new Date("2026-11-01T12:00:00Z") }); await pessoa("Eva", { dataAdmissao: new Date("2026-11-08T12:00:00Z") });
    const { previaDaFolha } = await import("@/lib/folha/financeiro-server");
    const { vemMarcada } = await import("@/lib/folha/financeiro");
    const salarios = async (mes: string) => {
      expect((await fechar(mes)).json).toMatchObject({ ok: true, colaboradores: 2 });
      return (await previaDaFolha("e1", mes)).previa.linhas.filter((l: any) => l.grupo === "PESSOAS").map((l: any) => [l.favorecido, l.admissao ?? null, vemMarcada(l)]);
    };
    const base = Number((await prisma.colaboradorFolha.findFirst({ where: { colaboradorId: "Eva" } }))?.salario ?? (await prisma.tecnico.findUnique({ where: { id: "Eva" } })).salario);
    expect(await salarios("2026-11")).toEqual([["Ana", null, true], ["Eva", { em: "2026-11-08", dias: 23, valor: Math.round((base * 100 * 23) / 30) / 100 }, false]]);
    expect(await salarios("2026-12")).toEqual([["Ana", null, true], ["Eva", null, true]]);
  });

  it("D-42: readmitido volta sem a marca; inativo sem data de demissão continua fora", async () => {
    await pessoa("Caio", { ativo: false, dataDemissao: new Date("2026-12-09T12:00:00Z") }); await pessoa("Inativo", { ativo: false });
    const { folhaAtual } = await import("@/lib/folha/server");
    expect((await folhaAtual("e1", "2026-12")).linhas.map((l: any) => [l.nome, l.demitidoNoMes])).toEqual([["Caio", true]]);
    await prisma.tecnico.update({ where: { id: "Caio" }, data: { ativo: true, dataDemissao: null } });
    expect((await folhaAtual("e1", "2026-12")).linhas.map((l: any) => [l.nome, l.demitidoNoMes])).toEqual([["Caio", false]]);
  });

  it("F4: mês em que ninguém trabalhava é recusado e a foto que existe fica", async () => {
    await pessoa("Ana");
    await fechar("2026-10");
    await prisma.tecnico.update({ where: { id: "Ana" }, data: { dataAdmissao: dia("2026-12-01") } });
    const r = await fechar("2026-10");
    expect(r.status).toBe(409);
    expect(r.json.erro).toMatch(/Ninguém na folha de/);
    expect(await naFoto("2026-10")).toEqual(["Ana"]);
  });

  it("F5: ficha salva sem salário é pendência; quem só tem bônus no mês conta como com dados", async () => {
    await pessoa("Vazio", { salario: null }); await pessoa("SoBonus", { salario: null }); await pessoa("Ok");
    await salvar("Vazio", { regime: "CLT", salario: null });
    expect((await lancar("SoBonus", 300)).status).toBe(201);
    const { folhaAtual } = await import("@/lib/folha/server");
    const { linhas } = await folhaAtual("e1", "2026-12");
    expect(Object.fromEntries(linhas.map((l: any) => [l.nome, l.semDados]))).toEqual({ Vazio: true, SoBonus: false, Ok: false });
    // o total da tela é a soma de quem tem dados
    const soma = (ls: any[]) => ls.reduce((s, l) => s + l.custo.total, 0);
    expect(soma(linhas.filter((l: any) => !l.semDados))).toBeCloseTo(soma(linhas), 2);
  });

  it("F6: inativo ou admitido depois do mês não recebe lançamento, com o motivo; demitido no mês que vem recebe", async () => {
    await pessoa("Inativo", { ativo: false }); await pessoa("Futuro", { dataAdmissao: dia("2027-01-04") });
    await pessoa("Aviso", { ativo: false, dataDemissao: new Date("2027-01-05T12:00:00Z") });
    for (const [id, motivo] of [["Inativo", /inativo não entra/], ["Futuro", /admissão é depois/]] as const) {
      const r = await lancar(id);
      expect(r.status).toBe(409);
      expect(r.json.erro).toMatch(motivo);
      expect((await listar(id)).json).toMatchObject({ aberta: false, motivo: expect.stringMatching(motivo) });
    }
    expect((await lancar("Aviso")).status).toBe(201);
    expect(await prisma.folhaLancamento.count()).toBe(1);
  });

  it("F7: lançar e fechar juntos: o aceito está na foto, o recusado não foi gravado", async () => {
    await pessoa("Ana");
    for (let i = 0; i < 6; i++) {
      await prisma.folhaLancamento.deleteMany({}); await prisma.folhaSnapshot.deleteMany({});
      const [f, ...ls] = await Promise.all([fechar("2026-12"), ...[1, 2, 3, 4].map(() => lancar("Ana", 10))]);
      expect(f.status).toBe(200);
      const aceitos = ls.filter((l) => l.status === 201).length;
      expect(ls.every((l) => l.status === 201 || l.status === 409)).toBe(true);
      expect(await prisma.folhaLancamento.count()).toBe(aceitos);
      const foto = await prisma.folhaSnapshot.findFirst({ where: { competencia: "2026-12" } });
      expect((foto.detalhe as any).lancamentos.bonus, `volta ${i}`).toBe(aceitos * 10);
    }
  });
});
