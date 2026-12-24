/**
 * O ATRASADO DO MAPA É O DA LISTA (PostgreSQL real): para o mesmo dia e a mesma hora, os ids marcados no mapa
 * (lib/operacao/atraso-do-dia-server) são exatamente os da lista de Atividades (`passouHorario=1` e `atrasadas=1`).
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { permissoesTotais } from "@/lib/permissoes";
import { hrefDoAtraso } from "@/lib/operacao/atraso-do-dia";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_mapa_atraso_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000 });
const br = (dia: string, h: string) => new Date(`${dia}T${h}:00.000-03:00`);
const HOJE = "2027-03-15", ONTEM = "2027-03-14", AGORA = br(HOJE, "13:30");
const quem = { id: "uA", role: "OPERADOR", permissoes: permissoesTotais(), tecnicoId: null } as any;

describe.skipIf(!URL_PG)("Mapa: atrasado igual ao da lista", () => {
  let prisma: any;
  const naLista = async (url: string) => {
    const { carregarAtividades } = await import("@/lib/atividades/lista-server");
    const r = await carregarAtividades("e1", { ...Object.fromEntries(new URL(url, "http://x").searchParams), porPagina: "100" }, AGORA, quem);
    return r.linhas.map((a) => a.id).sort();
  };
  const noMapa = async (dia = HOJE, empresa = "e1") => (await import("@/lib/operacao/atraso-do-dia-server")).atrasoDoDia(empresa, quem, dia, AGORA);
  const ids = (r: { doDia: Record<string, string> }, a: string) => Object.keys(r.doDia).filter((i) => r.doDia[i] === a).sort();

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=5`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url; process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.createMany({ data: [{ id: "e1", nome: "A", cnpj: "1", email: "a@x.com" }, { id: "e2", nome: "B", cnpj: "2", email: "b@x.com" }] });
    await prisma.usuario.createMany({ data: [{ id: "uA", empresaId: "e1", nome: "Ana", email: "ana@x.com", senha: "x" }, { id: "uB", empresaId: "e2", nome: "Beto", email: "beto@x.com", senha: "x" }] });
    await prisma.cliente.createMany({ data: [{ id: "c1", empresaId: "e1", nome: "C1" }, { id: "c2", empresaId: "e2", nome: "C2" }] });
    const os = (id: string, empresaId = "e1", extra = {}) => ({ id, empresaId, clienteId: empresaId === "e1" ? "c1" : "c2", numero: id, descricao: id, criadoPorId: empresaId === "e1" ? "uA" : "uB", ...extra });
    await prisma.ordemServico.createMany({ data: [os("o1"), os("oCanc", "e1", { status: "CANCELADA" }), os("oArq", "e1"), os("o2", "e2")] });
    const a = (id: string, dataAgendada: Date | null, x = {}) => ({ id, empresaId: "e1", ordemServicoId: "o1", titulo: id, status: "AGENDADA", dataAgendada, ...x });
    await prisma.atividadeOs.createMany({ data: [
      a("passou", br(HOJE, "10:00")), a("futura", br(HOJE, "14:00")), a("semHora", br(HOJE, "03:00"), { semHorario: true }),
      a("andando", br(HOJE, "09:00"), { status: "EM_ANDAMENTO", iniciadaEm: br(HOJE, "11:00") }), a("feita", br(HOJE, "08:00"), { status: "CONCLUIDA" }),
      a("prazoVencido", br(HOJE, "11:00"), { prazo: new Date("2027-03-12T00:00:00Z") }), a("osCancelada", br(HOJE, "10:00"), { ordemServicoId: "oCanc" }),
      a("arquivada", br(HOJE, "10:00"), { arquivadaEm: AGORA }), a("ontem1", br(ONTEM, "10:00")), a("ontem2", br(ONTEM, "15:00")), a("ontemFeita", br(ONTEM, "15:00"), { status: "CONCLUIDA" }),
      a("vizinha", br(HOJE, "10:00"), { empresaId: "e2", ordemServicoId: "o2" }),
    ] });
  }, 180_000);
  afterAll(async () => { await prisma?.$disconnect(); execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" }); });

  it("hoje: marca as da lista, com a hora marcada já passada; o prazo vencido é Atrasada; nada de outra empresa", async () => {
    const r = await noMapa();
    expect(ids(r, "PASSOU_HORARIO")).toEqual(["passou"]);
    expect(ids(r, "ATRASADA")).toEqual(["prazoVencido"]);
    expect(await naLista(hrefDoAtraso("PASSOU_HORARIO"))).toEqual(["passou", "prazoVencido"]); // as duas marcas somam o que o mapa conta
    expect(r.outrosDias).toBe(2);
    expect(await naLista(hrefDoAtraso("ATRASADA"))).toEqual(["ontem1", "ontem2", "prazoVencido"]);
    expect(Object.keys((await noMapa(HOJE, "e2")).doDia)).toEqual(["vizinha"]);
  });
  it("dia passado: as que não começaram; dia futuro: nenhuma", async () => {
    const r = await noMapa(ONTEM);
    expect(r).toEqual({ doDia: { ontem1: "ATRASADA", ontem2: "ATRASADA" }, outrosDias: 0 });
    expect(await naLista(hrefDoAtraso("ATRASADA", ONTEM))).toEqual(["ontem1", "ontem2"]);
    expect(await noMapa("2027-03-16")).toEqual({ doDia: {}, outrosDias: 0 });
  });
});
