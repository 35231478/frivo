/**
 * OPERAÇÕES › ATIVIDADES DO DIA (Field) em PostgreSQL real: quem é do dia, a ordem do roteiro, a situação, os filtros
 * (com vários tipos de OS), a página, o resumo do dia inteiro e o isolamento entre empresas. Pula sem PG_TESTE_URL.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
vi.setConfig({ testTimeout: 60_000, hookTimeout: 180_000 });
const RAIZ = path.resolve(__dirname, "../..");
const SCHEMA = `teste_ativ_dia_${process.pid}`;
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => null) }));

const DIA = "2026-12-22";
const as = (hhmm: string, dia = DIA) => new Date(`${dia}T${hhmm}:00-03:00`);
const AGORA = as("08:00", "2026-12-21");
const quem = { id: "u1", role: "ADMIN", permissoes: permissoesTotais() };

describe.skipIf(!URL_PG)("Atividades do dia (PostgreSQL real)", () => {
  let prisma: any;
  let carregar: typeof import("@/lib/atividades/dia-server").carregarAtividadesDoDia;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    ({ carregarAtividadesDoDia: carregar } = await import("@/lib/atividades/dia-server"));
    await prisma.empresa.createMany({ data: [{ id: "e1", nome: "Clima", cnpj: "1", email: "a@x.test" }, { id: "e2", nome: "Outra", cnpj: "2", email: "b@x.test" }] });
    await prisma.usuario.createMany({ data: ["1", "2"].map((n) => ({ id: `u${n}`, empresaId: `e${n}`, nome: `Ana ${n}`, email: `a${n}@x.test`, senha: "x", role: "ADMIN" })) });
    await prisma.cliente.createMany({ data: [{ id: "c1", empresaId: "e1", nome: "Escola", cpfCnpj: "1" }, { id: "c2", empresaId: "e1", nome: "Hotel", cpfCnpj: "2" }, { id: "cx", empresaId: "e2", nome: "De outra", cpfCnpj: "3" }] });
    await prisma.unidade.create({ data: { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Matriz", logradouro: "Rua A", numero: "10", cidade: "Goiânia", estado: "GO" } });
    await prisma.tecnico.createMany({ data: ["1", "2"].map((n) => ({ id: `t${n}`, empresaId: "e1", nome: `Técnico ${n}`, cpf: n, telefone: "1", email: `t${n}@x.test` })) });
    await prisma.tipoOs.createMany({ data: ["Preventiva", "Corretiva", "Instalação"].map((nome, i) => ({ id: `tp${i + 1}`, empresaId: "e1", nome })) });
    const os = (n: number, extra: object = {}) => ({ id: `os${n}`, empresaId: "e1", numero: `OS-${n}`, clienteId: "c1", unidadeId: "un1", criadoPorId: "u1", descricao: `Serviço ${n}`, status: "AGENDADA", ...extra });
    await prisma.ordemServico.createMany({ data: [
      os(1), os(2, { clienteId: "c2", unidadeId: null }), os(3, { descricao: "Troca do compressor" }), os(4, { status: "CONCLUIDA" }), os(5),
      os(6, { origem: "PORTAL_CLIENTE", status: "AGUARDANDO_ATENDIMENTO" }),
      { ...os(7), empresaId: "e2", clienteId: "cx", unidadeId: null, criadoPorId: "u2" },
    ] });
    const atv = (n: number, dataAgendada: Date, extra: object = {}) => ({ id: `a${n}`, empresaId: "e1", ordemServicoId: `os${n}`, titulo: `Visita ${n}`, dataAgendada, duracaoMin: 60, tecnicoId: "t1", tipoOsId: "tp1", ...extra });
    await prisma.atividadeOs.createMany({ data: [
      atv(1, as("14:00")), atv(2, as("08:30"), { tipoOsId: "tp2", tecnicoId: "t2" }), atv(3, as("12:00"), { semHorario: true, tipoOsId: "tp3", tecnicoId: null }),
      atv(4, as("10:00"), { status: "CONCLUIDA", arquivadaEm: new Date() }), atv(5, as("09:00", "2026-12-23")), atv(6, as("09:00")), atv(7, as("09:00"), { empresaId: "e2", tecnicoId: null, tipoOsId: null }),
    ] });
    await prisma.atividadeTecnico.create({ data: { atividadeId: "a2", tecnicoId: "t1" } });
  });
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });
  const ids = async (sp: Record<string, string> = {}) => (await carregar("e1", sp, DIA, AGORA, quem)).visitas.map((v) => v.id);

  it("o inativo só entra nas opções quando já está no filtro, e o de outra empresa nunca (43ª volta)", async () => {
    const nomes = async (sp: Record<string, string>) => (await carregar("e1", sp, DIA, AGORA, quem)).opcoes;
    await prisma.tecnico.update({ where: { id: "t2" }, data: { ativo: false } });
    await prisma.cliente.update({ where: { id: "c2" }, data: { ativo: false } });
    try {
      expect((await nomes({})).colaboradores.map((o) => o.value)).toEqual(["t1"]);
      const o = await nomes({ tecnicoId: "t2", clienteId: "c2,cx" });
      expect(o.colaboradores.map((x) => x.label)).toEqual(["Técnico 1", "Técnico 2 (inativo)"]);
      expect(o.clientes.map((x) => x.value).sort()).toEqual(["c1", "c2"]);
    } finally {
      await prisma.tecnico.update({ where: { id: "t2" }, data: { ativo: true } });
      await prisma.cliente.update({ where: { id: "c2" }, data: { ativo: true } });
    }
  });

  it("só as do dia e da empresa, da primeira para a última, com a sem horário no fim; a solicitação pendente fica fora", async () => {
    const d = await carregar("e1", {}, DIA, AGORA, quem);
    expect(d.visitas.map((v) => v.id)).toEqual(["a2", "a4", "a1", "a3"]);
    expect(d.total).toBe(4);
    expect(d.visitas[2]).toMatchObject({ identificador: "OS-1", cliente: "Escola", tipo: "Preventiva", localizacao: "Matriz", descricao: "Serviço 1", situacaoDia: "AGENDADA", duracaoMin: 60 });
    expect(d.visitas[0].executores.map((e) => e.nome)).toEqual(["Técnico 2", "Técnico 1"]);
    expect(d.visitas[3].executores).toEqual([]);
  });
  it("os filtros valem sobre o dia; o resumo continua o do dia inteiro", async () => {
    expect(await ids({ tipoOsId: "tp1" })).toEqual(["a4", "a1"]);
    expect(await ids({ tipoOsId: "tp2,tp3" })).toEqual(["a2", "a3"]);
    expect(await ids({ descricao: "compressor" })).toEqual(["a3"]);
    expect(await ids({ numero: "OS-2" })).toEqual(["a2"]);
    expect(await ids({ clienteId: "c2" })).toEqual(["a2"]);
    expect(await ids({ tecnicoId: "t1" })).toEqual(["a2", "a4", "a1"]);
    expect(await ids({ situacao: "CONCLUIDA" })).toEqual(["a4"]);
    expect(await ids({ situacao: "AGENDADA", tecnicoId: "t1" })).toEqual(["a2", "a1"]);
    const d = await carregar("e1", { situacao: "CONCLUIDA" }, DIA, AGORA, quem);
    expect(d.resumo).toMatchObject({ concluidas: 1, total: 4, noDia: 4 });
    expect(d.resumo.contagem.find((c) => c.situacao === "AGENDADA")?.quantidade).toBe(3);
  });
  it("página fora do total volta para a última; dia vazio e outra empresa não trazem nada daqui", async () => {
    expect(await carregar("e1", { pagina: "9" }, DIA, AGORA, quem)).toMatchObject({ pagina: 1, porPagina: 25, total: 4 });
    expect(await carregar("e1", {}, "2026-01-05", AGORA, quem)).toMatchObject({ visitas: [], total: 0, resumo: { noDia: 0 } });
    expect((await carregar("e2", {}, DIA, AGORA, { ...quem, id: "u2" })).visitas.map((v) => v.id)).toEqual(["a7"]);
  });
});
