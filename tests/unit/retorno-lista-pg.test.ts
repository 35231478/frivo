/**
 * Retorno programado (PR 4 de 4): a lista "Retornos previstos", com PostgreSQL real.
 *  - os números do topo: em aberto até 30 e até 90 dias (o atrasado conta), confirmados e desistências no ano;
 *  - a lista por mês com o filtro de situação, a busca por cliente ou local, o selo, a última visita e o valor;
 *  - nada de outra empresa.
 *
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/retorno-lista-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { somarDias } from "@/lib/retornos/regras";
import { hojeISO } from "@/lib/pmoc";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_retorno_lista_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

vi.setConfig({ testTimeout: 60_000 });

describe.skipIf(!URL_PG)("Retorno programado: lista Retornos previstos (PostgreSQL real)", () => {
  let prisma: any;
  let servidor: typeof import("@/lib/retornos/lista-server");
  const hoje = hojeISO();
  const dia = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
  const ddmm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    servidor = await import("@/lib/retornos/lista-server");

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Fictício", cnpj: "12.345.678/0001-90", email: "e@x.test" },
      { id: "e2", nome: "Outra Fictícia", cnpj: "98.765.432/0001-10", email: "o@x.test" },
    ] });
    await prisma.usuario.create({ data: { id: "uA", empresaId: "e1", nome: "Ana (fictícia)", email: "ana@exemplo.com", senha: "x" } });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Marina Souza (fictícia)", cpfCnpj: "000.000.001-00" },
      { id: "c3", empresaId: "e1", nome: "Padaria Sol Ltda (fictícia)", nomeFantasia: "Padaria Sol", cpfCnpj: "00.000.000/0003-00" },
      { id: "cOutra", empresaId: "e2", nome: "Cliente de outra (fictício)", cpfCnpj: "00.000.000/0009-00" },
    ] });
    await prisma.unidade.createMany({ data: [
      { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Casa" },
      { id: "un2", empresaId: "e1", clienteId: "c1", nome: "Praia" },
      { id: "unC3", empresaId: "e1", clienteId: "c3", nome: "Loja Centro" },
    ] });
    const eq = (id: string, unidadeId: string) => ({ id, empresaId: "e1", unidadeId, tipo: "AR_CONDICIONADO_SPLIT", marca: "Marca", modelo: "M1", nome: id });
    await prisma.equipamento.createMany({ data: [eq("eqSala", "un1"), eq("eqQuarto", "un1")] });
    // A última visita: na Casa em 08/01; na Praia em 01/03 (a mais recente do cliente)
    const os = (id: string, unidadeId: string, quando: string, status = "CONCLUIDA") => ({
      id, empresaId: "e1", numero: id, clienteId: "c1", unidadeId, criadoPorId: "uA", descricao: "Preventiva", status, dataConclusao: new Date(quando),
    });
    await prisma.ordemServico.createMany({ data: [
      os("OS-1", "un1", "2026-01-08T15:00:00.000Z"), os("OS-2", "un2", "2026-03-01T15:00:00.000Z"),
      os("OS-3", "un1", "2026-06-01T15:00:00.000Z", "CANCELADA"),
    ] });

    const ret = (id: string, empresaId: string, clienteId: string, data: string, extra: Record<string, unknown> = {}) => ({
      id, empresaId, clienteId, dataPrevista: dia(data), criadoPorNome: "Ana", ...extra,
    });
    await prisma.retornoProgramado.createMany({ data: [
      ret("rAtras", "e1", "c1", somarDias(hoje, -3), { valorEstimado: 100 }),
      ret("rCasa", "e1", "c1", somarDias(hoje, 10), { unidadeId: "un1", valorEstimado: 380 }),
      ret("rAdiado", "e1", "c3", somarDias(hoje, 60), { unidadeId: "unC3", situacao: "ADIADO", dataOriginal: dia(somarDias(hoje, 20)), valorEstimado: 200 }),
      ret("rLonge", "e1", "c3", somarDias(hoje, 100), { unidadeId: "unC3" }),
      ret("rConfirmado", "e1", "c1", somarDias(hoje, 5), { situacao: "CONFIRMADO", fechadoEm: new Date(), valorEstimado: 999 }),
      ret("rDesistiu", "e1", "c3", somarDias(hoje, -10), { situacao: "DESISTIU", fechadoEm: new Date() }),
      ret("rDesistiuAntigo", "e1", "c3", "2025-06-01", { situacao: "DESISTIU", fechadoEm: new Date("2025-06-02T12:00:00.000Z") }),
      ret("rOutra", "e2", "cOutra", somarDias(hoje, 2), { valorEstimado: 5000 }),
    ] });
    await prisma.retornoProgramadoEquipamento.createMany({ data: [
      { retornoId: "rCasa", equipamentoId: "eqSala" }, { retornoId: "rCasa", equipamentoId: "eqQuarto" },
    ] });
  }, 240_000);

  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  const ids = (r: Awaited<ReturnType<typeof servidor.retornosPrevistos>>) => r.meses.flatMap((m) => m.linhas.map((l) => l.id));

  it("os números do topo: em aberto até 30 e 90 dias (o atrasado conta), confirmados e desistências no ano", async () => {
    expect(await servidor.resumoRetornos("e1")).toEqual({
      proximos30: { quantidade: 2, valor: 480 },
      proximos90: { quantidade: 3, valor: 680 },
      confirmadosNoAno: 1, desistenciasNoAno: 1,
    });
    expect(await servidor.resumoRetornos("e2")).toMatchObject({ proximos30: { quantidade: 1, valor: 5000 }, confirmadosNoAno: 0 });
  });

  it("A confirmar (padrão): os em aberto pela data, por mês, com o selo, a última visita e o valor", async () => {
    const r = await servidor.retornosPrevistos("e1", "aConfirmar");
    expect(ids(r)).toEqual(["rAtras", "rCasa", "rAdiado", "rLonge"]);
    expect(r.total).toBe(4);
    expect(r.cortada).toBe(false);
    const linha = (id: string) => r.meses.flatMap((m) => m.linhas).find((l) => l.id === id)!;
    expect(linha("rCasa")).toMatchObject({
      cliente: { id: "c1", nome: "Marina Souza (fictícia)" }, local: "Casa", equipamentos: 2, valorEstimado: 380,
      ultimaVisita: "2026-01-08", selo: { texto: "A confirmar", tom: "atencao" }, href: "/retornos/confirmar?id=rCasa",
    });
    // Sem local: a visita mais recente do cliente em qualquer local (a OS cancelada não conta)
    expect(linha("rAtras")).toMatchObject({ local: null, ultimaVisita: "2026-03-01", selo: { texto: "A confirmar" } });
    expect(linha("rAdiado")).toMatchObject({
      cliente: { nome: "Padaria Sol" }, ultimaVisita: null, selo: { texto: `Adiado de ${ddmm(somarDias(hoje, 20))}` }, href: "/clientes/c3",
    });
    expect(linha("rLonge")).toMatchObject({ valorEstimado: null, selo: { texto: "Previsto", tom: "previsto" } });
    // Cada mês soma as suas linhas
    for (const m of r.meses) {
      expect(m.quantidade).toBe(m.linhas.length);
      expect(m.valor).toBe(m.linhas.reduce((s, l) => s + (l.valorEstimado ?? 0), 0));
      expect(m.linhas.every((l) => l.dataPrevista.startsWith(m.mes))).toBe(true);
    }
  });

  it("os outros filtros: confirmados, adiados, desistiu (mais novo primeiro) e todos", async () => {
    expect(ids(await servidor.retornosPrevistos("e1", "confirmados"))).toEqual(["rConfirmado"]);
    expect(ids(await servidor.retornosPrevistos("e1", "adiados"))).toEqual(["rAdiado"]);
    expect(ids(await servidor.retornosPrevistos("e1", "desistiu"))).toEqual(["rDesistiu", "rDesistiuAntigo"]);
    const todos = await servidor.retornosPrevistos("e1", "todos");
    expect(todos.total).toBe(7);
    // Todos: pela data, do mais antigo ao mais longe
    expect(ids(todos)).toEqual(["rDesistiuAntigo", "rDesistiu", "rAtras", "rConfirmado", "rCasa", "rAdiado", "rLonge"]);
    expect(ids(todos)).not.toContain("rOutra");
    expect(todos.meses.flatMap((m) => m.linhas).find((l) => l.id === "rConfirmado")).toMatchObject({ selo: { texto: "Confirmado", tom: "ok" }, href: "/clientes/c1" });
  });

  it("a busca acha pelo nome, pelo nome fantasia e pelo local, sem diferença de maiúscula", async () => {
    expect(ids(await servidor.retornosPrevistos("e1", "aConfirmar", "PADARIA"))).toEqual(["rAdiado", "rLonge"]);
    expect(ids(await servidor.retornosPrevistos("e1", "aConfirmar", "ltda"))).toEqual(["rAdiado", "rLonge"]);
    expect(ids(await servidor.retornosPrevistos("e1", "aConfirmar", "casa"))).toEqual(["rCasa"]);
    expect((await servidor.retornosPrevistos("e1", "todos", "inexistente")).total).toBe(0);
    expect(ids(await servidor.retornosPrevistos("e2", "todos", "marina"))).toEqual([]);
  });

  it("outra empresa só vê o seu", async () => {
    expect(ids(await servidor.retornosPrevistos("e2", "todos"))).toEqual(["rOutra"]);
  });
});
