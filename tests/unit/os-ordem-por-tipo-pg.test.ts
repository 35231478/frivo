/**
 * Velocidade (24/12): a lista de OS ordenada pela coluna Tipo de OS lê três listas simples no lugar da árvore de
 * atividades, e compara só os textos diferentes. A ordem é a mesma de antes, OS por OS, nas duas direções.
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/os-ordem-por-tipo-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { compararPorTipo, ordenarPorTipo, tiposDaOs, type OsPorTipo } from "@/lib/os/ordem-por-tipo";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_ordem_tipo_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000, hookTimeout: 120_000 });

/** Sorteio repetível */
const sorteio = (semente: number) => () => { semente = (semente * 1103515245 + 12345) % 2147483648; return semente / 2147483648; };
// Caixa, acento e número: textos diferentes que a comparação trata como iguais, e "2" antes de "10"
const NOMES = ["Corretiva", "corretiva", "Higienização", "Higienizacao", "Etapa 10", "Etapa 2", "Preventiva", "Instalação antiga"];

it("a ordem pela posição do texto é a mesma da comparação OS a OS", () => {
  const r = sorteio(7), umTipo = () => NOMES[Math.floor(r() * NOMES.length)];
  const lista: OsPorTipo[] = Array.from({ length: 1500 }, (_, i) => ({
    id: `os${String(i).padStart(4, "0")}`, criadoEm: new Date(2026, 0, 1 + Math.floor(r() * 40)), tipos: tiposDaOs(Array.from({ length: Math.floor(r() * 4) }, umTipo)),
  }));
  for (const dir of ["asc", "desc"] as const) {
    expect(ordenarPorTipo(lista, dir).map((o) => o.id)).toEqual([...lista].sort(compararPorTipo(dir)).map((o) => o.id));
  }
  expect(ordenarPorTipo([], "asc")).toEqual([]);
});

describe.skipIf(!URL_PG)("lista de OS ordenada pelo tipo (PostgreSQL real)", () => {
  let prisma: any;
  let lista: typeof import("@/lib/os/lista-server");
  let ordem: typeof import("@/lib/os/ordem-por-tipo-server");
  let filtros: typeof import("@/lib/listas/filtros-server");

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    lista = await import("@/lib/os/lista-server");
    ordem = await import("@/lib/os/ordem-por-tipo-server");
    filtros = await import("@/lib/listas/filtros-server");
    const r = sorteio(11);
    for (const [e, cnpj] of [["e1", "45.723.174/0001-10"], ["e2", "11.222.333/0001-81"]]) {
      await prisma.empresa.create({ data: { id: e, nome: `Empresa ${e} (fictícia)`, cnpj, email: `${e}@ficticio.test` } });
      await prisma.usuario.create({ data: { id: `u-${e}`, empresaId: e, nome: "Ana", email: `u-${e}@ficticio.test`, senha: "x", role: "ADMIN" } });
      await prisma.cliente.create({ data: { id: `c-${e}`, empresaId: e, nome: "Cliente (fictício)", cpfCnpj: "" } });
      // o nome do tipo não se repete na empresa; o inativo continua na coluna
      await prisma.tipoOs.createMany({ data: NOMES.map((nome, i) => ({ id: `t-${e}-${i}`, empresaId: e, nome, ativo: i !== 7 })) });
      const os = Array.from({ length: 120 }, (_, i) => ({
        id: `${e}-${String(i).padStart(3, "0")}`, empresaId: e, numero: `OS-${i}`, clienteId: `c-${e}`, criadoPorId: `u-${e}`, descricao: "Teste",
        status: i % 3 ? "ABERTA" : "CONCLUIDA", criadoEm: new Date(Date.UTC(2026, 0, 1 + Math.floor(r() * 15))),
      }));
      await prisma.ordemServico.createMany({ data: os });
      // de nenhuma a três atividades, algumas sem tipo
      await prisma.atividadeOs.createMany({ data: os.flatMap((o) => Array.from({ length: Math.floor(r() * 4) }, (_, k) => ({
        id: `${o.id}-a${k}`, empresaId: e, ordemServicoId: o.id, titulo: "Atividade", status: "AGENDADA", dataAgendada: new Date(),
        tipoOsId: r() < 0.2 ? null : `t-${e}-${Math.floor(r() * NOMES.length)}`,
      }))) });
    }
  });
  afterAll(async () => { await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`); await prisma?.$disconnect(); });

  /** Como era: a árvore de atividades de cada OS, e a comparação OS a OS */
  const comoEra = async (where: any, dir: "asc" | "desc") => {
    const todas = await prisma.ordemServico.findMany({ where, select: { id: true, criadoEm: true, atividades: { select: { tipoOs: { select: { nome: true } } } } } });
    return todas.map((o: any) => ({ id: o.id, criadoEm: o.criadoEm, tipos: tiposDaOs(o.atividades.map((a: any) => a.tipoOs?.nome)) })).sort(compararPorTipo(dir)).map((o: any) => o.id);
  };

  it.each([["tudo", {}], ["com filtro", { status: "CONCLUIDA" }], ["sem resultado", { busca: "nada com este nome" }]] as [string, Record<string, string>][])(
    "a mesma ordem de antes, só da empresa: %s", async (_nome, sp) => {
      const where = await filtros.whereOrdensDaLista("e1", { periodo: "todos", ...sp });
      for (const dir of ["asc", "desc"] as const) {
        const ids = await ordem.idsNaOrdemDoTipo("e1", where, dir);
        expect(ids).toEqual(await comoEra(where, dir));
        expect(ids.every((id) => id.startsWith("e1-"))).toBe(true);
      }
    });

  it("as páginas seguem a ordem, sem repetir nem pular OS", async () => {
    const where = await filtros.whereOrdensDaLista("e1", { periodo: "todos" });
    const paginas = await Promise.all(["1", "2", "3", "4", "5"].map((pagina) => lista.carregarListaOs("e1", { periodo: "todos", sort: "tipo", dir: "asc", por: "25", pagina })));
    expect(paginas.flatMap((p) => p.linhas.map((o: any) => o.id))).toEqual(await comoEra(where, "asc"));
  });
});
