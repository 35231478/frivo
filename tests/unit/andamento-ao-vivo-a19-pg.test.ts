/**
 * SEGUNDA RODADA, ITEM 8 (A19 NO ESCRITÓRIO): o "Em andamento" ao vivo com o Prisma real num PostgreSQL real (schema
 * descartável via `prisma db push`):
 *  - lista de OS: o início da atividade correndo vai na linha; pausada, concluída ou sem atividade, não;
 *  - painel (OS do dia por técnico): o início por técnico;
 *  - mapa (página e atualização): o início da OS de cada técnico; pausado, não;
 *  - a chave da empresa: padrão ligada (sem linha de configuração); salva pela tela de Configurações; desligada,
 *    nenhuma das três telas recebe o início; multiempresa: a chave de uma empresa não vale para a outra.
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/andamento-ao-vivo-a19-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_a19_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const MIN = 60_000;
const AGORA = new Date("2026-12-07T14:00:00.000Z"); // 11h em Brasília
const ha = (min: number) => new Date(AGORA.getTime() - min * MIN);

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const comoEscritorio = (empresaId = "e1") => {
  sessao.atual = { user: { id: empresaId === "e1" ? "uA" : "uB", name: "Ana", email: "ana@x.com", empresaId, role: "OPERADOR", permissoes: permissoesTotais(), tecnicoId: null } };
};
async function chamar(rota: string, metodo: string, corpo?: unknown) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest("http://localhost/api/x", { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve({}) });
  return { status: res.status, json: (res.headers.get("content-type") ?? "").includes("json") ? await res.json() : null };
}

describe.skipIf(!URL_PG)("A19: Em andamento ao vivo no escritório (PostgreSQL real)", () => {
  let prisma: any;
  let lista: typeof import("@/lib/os/lista-server");
  let painel: typeof import("@/lib/dashboard/dados");
  const linhaDa = async (empresaId: string, id: string) => (await lista.carregarListaOs(empresaId, { periodo: "todos" }, AGORA)).linhas.find((l) => l.id === id)!;
  const mapa = async (empresaId = "e1") => { comoEscritorio(empresaId); return (await chamar("mapa/posicoes", "GET")).json; };
  const osNoMapa = async (tecnicoId: string, empresaId = "e1") => (await mapa(empresaId)).tecnicos.find((t: any) => t.id === tecnicoId).os;
  const chave = (ligada: boolean, empresaId = "e1") => prisma.configuracao.update({ where: { empresaId }, data: { osAndamentoAoVivo: ligada } });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    lista = await import("@/lib/os/lista-server");
    painel = await import("@/lib/dashboard/dados");
    await Promise.all(["mapa/posicoes", "configuracoes"].map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total (fictícia)", cnpj: "12.345.678/0001-90", email: "e@x.com" },
      { id: "e2", nome: "Outra (fictícia)", cnpj: "98.765.432/0001-10", email: "o@x.com" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana Souza", email: "ana@x.com", senha: "x" },
      { id: "uB", empresaId: "e2", nome: "Beto Lima", email: "beto@x.com", senha: "x" },
    ] });
    await prisma.tecnico.createMany({ data: [
      { id: "t1", empresaId: "e1", nome: "João Silva", cpf: "1", telefone: "1" },
      { id: "t2", empresaId: "e1", nome: "Bia Reis", cpf: "2", telefone: "2" },
      { id: "t3", empresaId: "e1", nome: "Caio Lima", cpf: "3", telefone: "3" },
      { id: "tE2", empresaId: "e2", nome: "Zeca (outra empresa)", cpf: "4", telefone: "4" },
    ] });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Hospital Santa Luzia", cpfCnpj: "1" },
      { id: "c2", empresaId: "e2", nome: "Mercado (fictício)", cpfCnpj: "2" },
    ] });
    const os = (id: string, numero: string, status: string, empresaId = "e1", clienteId = "c1", criadoPorId = "uA") => ({ id, empresaId, numero, clienteId, criadoPorId, descricao: "Limpeza", status });
    await prisma.ordemServico.createMany({ data: [
      os("osCorre", "OS-0001", "EM_ANDAMENTO"), os("osPausa", "OS-0002", "EM_ANDAMENTO"), os("osFeita", "OS-0003", "CONCLUIDA"),
      os("osAntiga", "OS-0004", "EM_ANDAMENTO"), os("osE2", "OS-0001", "EM_ANDAMENTO", "e2", "c2", "uB"),
    ] });
    const hojeMeioDia = new Date("2026-12-07T12:00:00.000Z"); // 9h em Brasília: hoje
    await prisma.atividadeOs.createMany({ data: [
      // João: duas atividades correndo na mesma OS — vale a que começou primeiro
      { id: "a1", empresaId: "e1", ordemServicoId: "osCorre", titulo: "Limpeza térreo", tecnicoId: "t1", status: "EM_ANDAMENTO", dataAgendada: hojeMeioDia, iniciadaEm: ha(72) },
      { id: "a1b", empresaId: "e1", ordemServicoId: "osCorre", titulo: "Limpeza 1º andar", tecnicoId: "t1", status: "EM_ANDAMENTO", dataAgendada: hojeMeioDia, iniciadaEm: ha(20) },
      { id: "a1c", empresaId: "e1", ordemServicoId: "osCorre", titulo: "Visita anterior", tecnicoId: "t1", status: "CONCLUIDA", dataAgendada: hojeMeioDia, iniciadaEm: ha(300) },
      // Bia: em andamento, mas pausada (falta de peça)
      { id: "a2", empresaId: "e1", ordemServicoId: "osPausa", titulo: "Corretiva", tecnicoId: "t2", status: "EM_ANDAMENTO", dataAgendada: hojeMeioDia, iniciadaEm: ha(90) },
      { id: "a3", empresaId: "e1", ordemServicoId: "osFeita", titulo: "Preventiva", tecnicoId: "t2", status: "CONCLUIDA", dataAgendada: hojeMeioDia, iniciadaEm: ha(200) },
      // Caio: atividade antiga, sem iniciada_em gravado — vale a hora agendada (a mesma regra do aviso do gestor)
      { id: "a4", empresaId: "e1", ordemServicoId: "osAntiga", titulo: "Instalação", tecnicoId: "t3", status: "EM_ANDAMENTO", dataAgendada: ha(45), iniciadaEm: null },
      { id: "aE2", empresaId: "e2", ordemServicoId: "osE2", titulo: "Limpeza", tecnicoId: "tE2", status: "EM_ANDAMENTO", dataAgendada: hojeMeioDia, iniciadaEm: ha(30) },
    ] });
    await prisma.atividadePausa.create({ data: { empresaId: "e1", atividadeId: "a2", motivo: "Falta de peça/material", impedimento: true, inicio: ha(30), clientId: "p-a2" } });
  }, 180_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  beforeEach(async () => {
    await prisma.configuracao.deleteMany({});
    await prisma.configuracao.createMany({ data: [{ empresaId: "e1", appRastrearLocalizacao: true }, { empresaId: "e2", appRastrearLocalizacao: true }] });
  });

  it("lista de OS: a atividade correndo leva o início (a que começou primeiro); pausada, concluída e antiga pela hora agendada", async () => {
    expect((await linhaDa("e1", "osCorre")).aoVivoDesde).toBe(ha(72).toISOString());
    expect((await linhaDa("e1", "osPausa")).aoVivoDesde).toBeNull();
    expect((await linhaDa("e1", "osPausa")).pausa).toMatchObject({ motivo: "Falta de peça/material", impedimento: true }); // o selo da pausa continua
    expect((await linhaDa("e1", "osFeita")).aoVivoDesde).toBeNull();
    expect((await linhaDa("e1", "osAntiga")).aoVivoDesde).toBe(ha(45).toISOString());
  });

  it("padrão de fábrica: empresa sem linha de configuração também vê o ao vivo", async () => {
    await prisma.configuracao.deleteMany({ where: { empresaId: "e1" } });
    expect((await linhaDa("e1", "osCorre")).aoVivoDesde).toBe(ha(72).toISOString());
    const { linhas } = await painel.dadosOsDoDia("e1", AGORA);
    expect(linhas.find((l) => l.chave === "t1")!.aoVivoDesde).toBe(ha(72).toISOString());
  });

  it("painel (OS do dia por técnico): o início por técnico; pausado não corre; a conta de sempre continua", async () => {
    const { linhas } = await painel.dadosOsDoDia("e1", AGORA);
    const de = (t: string) => linhas.find((l) => l.chave === t)!;
    expect(de("t1")).toMatchObject({ total: 3, concluidas: 1, emAndamento: 2, aoVivoDesde: ha(72).toISOString() });
    expect(de("t2")).toMatchObject({ total: 2, concluidas: 1, emAndamento: 1, aoVivoDesde: null });
  });

  it("mapa (a atualização da tela): o início da OS do técnico; pausado não; outra empresa só vê a dela", async () => {
    expect(await osNoMapa("t1")).toMatchObject({ situacao: "EM_ANDAMENTO", aoVivoDesde: expect.any(String) });
    expect(["a1", "a1b"]).toContain((await osNoMapa("t1")).atividadeId);
    expect(await osNoMapa("t2")).toMatchObject({ atividadeId: "a2", situacao: "EM_ANDAMENTO", aoVivoDesde: null });
    expect(await osNoMapa("t3")).toMatchObject({ atividadeId: "a4", aoVivoDesde: ha(45).toISOString() });
    const daOutra = await mapa("e2");
    expect(daOutra.tecnicos.map((t: any) => t.id)).toEqual(["tE2"]);
    expect(daOutra.tecnicos[0].os.aoVivoDesde).toBe(ha(30).toISOString());
  });

  it("a chave é salva pela tela de Configurações; desligada, nenhuma tela recebe o início; a da outra empresa não muda", async () => {
    comoEscritorio("e1");
    expect((await chamar("configuracoes", "GET")).json.osAndamentoAoVivo).toBe(true);
    expect((await chamar("configuracoes", "PUT", { osAndamentoAoVivo: false })).status).toBe(200);
    expect((await prisma.configuracao.findUnique({ where: { empresaId: "e1" } })).osAndamentoAoVivo).toBe(false);

    expect((await lista.carregarListaOs("e1", { periodo: "todos" }, AGORA)).linhas.every((l) => l.aoVivoDesde === null)).toBe(true);
    expect((await painel.dadosOsDoDia("e1", AGORA)).linhas.every((l) => l.aoVivoDesde === null)).toBe(true);
    expect((await mapa("e1")).tecnicos.every((t: any) => !t.os || t.os.aoVivoDesde === null)).toBe(true);
    expect(await osNoMapa("t1")).toMatchObject({ numero: "OS-0001", situacao: "EM_ANDAMENTO" }); // o "Executando" de sempre continua
    // a empresa 2 segue com a dela (ligada)
    expect((await mapa("e2")).tecnicos[0].os.aoVivoDesde).toBe(ha(30).toISOString());
    expect((await linhaDa("e2", "osE2")).aoVivoDesde).toBe(ha(30).toISOString());

    await chave(true);
    expect((await linhaDa("e1", "osCorre")).aoVivoDesde).toBe(ha(72).toISOString());
  });
});
