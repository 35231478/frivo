/**
 * G4 (teste de campo de 18/12, OS-4479): um relatório só por conclusão. PostgreSQL real.
 *  - a OS de UMA atividade gera só o relatório geral (antes: o da atividade e o geral, no mesmo instante);
 *  - o relatório da atividade dessa OS mostra o número do geral;
 *  - com duas atividades, segue um por atividade e o geral;
 *  - duas conclusões ao mesmo tempo (trava por OS) não duplicam; chamar de novo não cria nada.
 *
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/frivo_teste npx vitest run tests/unit/relatorio-um-por-conclusao-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_relatorio_um_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

vi.setConfig({ testTimeout: 60_000 });

describe.skipIf(!URL_PG)("um relatório só por conclusão (PostgreSQL real)", () => {
  let prisma: any;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await import("@/lib/relatorio-server");

    await prisma.empresa.create({ data: { id: "e1", nome: "Termofrio Fictícia", cnpj: "12.345.678/0001-90", email: "e@x.test" } });
    await prisma.usuario.create({ data: { id: "u1", empresaId: "e1", nome: "Ana", email: "a@x.test", senha: "x" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Escola Fictícia", cpfCnpj: "11222333000181" } });
    await prisma.unidade.create({ data: { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Bloco A" } });
    const os = (id: string, numero: string) => ({ id, empresaId: "e1", clienteId: "c1", unidadeId: "un1", numero, criadoPorId: "u1", descricao: "Higienização", status: "CONCLUIDA", dataConclusao: new Date("2026-12-18T18:50:00Z") });
    await prisma.ordemServico.createMany({ data: [os("osUma", "OS-4479"), os("osDuas", "OS-4480"), os("osCorrida", "OS-4481")] });
    await prisma.atividadeOs.createMany({ data: [
      { id: "atUma", empresaId: "e1", ordemServicoId: "osUma", titulo: "Higienização química", status: "CONCLUIDA", resumo: "Higienizamos os 18 aparelhos." },
      { id: "atD1", empresaId: "e1", ordemServicoId: "osDuas", titulo: "Visita 1", status: "CONCLUIDA" },
      { id: "atD2", empresaId: "e1", ordemServicoId: "osDuas", titulo: "Visita 2", status: "CONCLUIDA" },
      { id: "atC", empresaId: "e1", ordemServicoId: "osCorrida", titulo: "Higienização", status: "CONCLUIDA" },
    ] });
  }, 240_000);

  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  const relatorios = (osId: string) => prisma.relatorioOs.findMany({ where: { ordemServicoId: osId }, orderBy: { criadoEm: "asc" }, select: { escopo: true, atividadeId: true, numero: true } });

  it("OS de uma atividade: só o relatório geral; o relatório da atividade mostra o número dele", async () => {
    const { gerarRelatoriosDaOs, numeroDoRelatorioDaAtividade } = await import("@/lib/relatorio-server");
    expect(await gerarRelatoriosDaOs("osUma", "e1")).toEqual({ criados: 1 });
    const rels = await relatorios("osUma");
    expect(rels.map((r: { escopo: string }) => r.escopo)).toEqual(["GERAL"]);
    const daAtividade = await numeroDoRelatorioDaAtividade("e1", "osUma", "atUma");
    expect(daAtividade?.numero).toBe(rels[0].numero);
    // chamar de novo (a OS reabre e conclui) não cria outro
    expect(await gerarRelatoriosDaOs("osUma", "e1")).toEqual({ criados: 0 });
    expect(await relatorios("osUma")).toHaveLength(1);
  });

  it("OS de duas atividades: um por atividade e o geral, cada atividade com o seu número", async () => {
    const { gerarRelatoriosDaOs, numeroDoRelatorioDaAtividade } = await import("@/lib/relatorio-server");
    expect(await gerarRelatoriosDaOs("osDuas", "e1")).toEqual({ criados: 3 });
    const rels = await relatorios("osDuas");
    expect(rels.map((r: { escopo: string }) => r.escopo).sort()).toEqual(["ATIVIDADE", "ATIVIDADE", "GERAL"]);
    const de = (id: string) => rels.find((r: { atividadeId: string | null }) => r.atividadeId === id).numero;
    expect((await numeroDoRelatorioDaAtividade("e1", "osDuas", "atD1"))?.numero).toBe(de("atD1"));
    expect((await numeroDoRelatorioDaAtividade("e1", "osDuas", "atD2"))?.numero).toBe(de("atD2"));
  });

  it("duas conclusões ao mesmo tempo não duplicam (trava por OS)", async () => {
    const { gerarRelatoriosDaOs } = await import("@/lib/relatorio-server");
    const r = await Promise.all([gerarRelatoriosDaOs("osCorrida", "e1"), gerarRelatoriosDaOs("osCorrida", "e1"), gerarRelatoriosDaOs("osCorrida", "e1")]);
    expect(r.map((x) => x.criados).sort()).toEqual([0, 0, 1]);
    expect((await relatorios("osCorrida")).map((x: { escopo: string }) => x.escopo)).toEqual(["GERAL"]);
  });

  it("a regra: com uma atividade nenhuma ganha relatório próprio; com duas, só as concluídas sem relatório", async () => {
    const { relatoriosDeAtividadeAGerar } = await import("@/lib/relatorio-server");
    expect(relatoriosDeAtividadeAGerar([{ id: "a", status: "CONCLUIDA" }], [])).toEqual([]);
    expect(relatoriosDeAtividadeAGerar(
      [{ id: "a", status: "CONCLUIDA" }, { id: "b", status: "CONCLUIDA" }, { id: "c", status: "EM_ANDAMENTO" }],
      [{ escopo: "ATIVIDADE", atividadeId: "a" }],
    ).map((x) => x.id)).toEqual(["b"]);
  });
});
