/**
 * G4 (teste de campo de 18/12, OS-4479): um relatório só por conclusão. PostgreSQL real.
 *  - a OS de UMA atividade gera só o relatório geral (antes: o da atividade e o geral, no mesmo instante);
 *  - o documento da atividade dessa OS mostra o número da OS (relatório único, passo d);
 *  - duas conclusões ao mesmo tempo (trava por OS) não duplicam; chamar de novo não cria nada.
 * Relatório único, passo (b) (decisão do Edione de 21/12, uma OS = um relatório):
 *  - com duas atividades também é um só (o da OS), e cada atividade mostra o número dele;
 *  - ele nasce na primeira atividade concluída, sem esperar a OS (pela sincronização do status), e não antes;
 *  - o relatório antigo de uma atividade (escopo ATIVIDADE, que já existe no banco) continua com o número dele.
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
    await prisma.ordemServico.createMany({ data: [os("osUma", "OS-4479"), os("osDuas", "OS-4480"), os("osCorrida", "OS-4481"),
      // aberta, com o status no manual (a sincronização não mexe no status; só o relatório entra em jogo)
      { ...os("osAberta", "OS-4482"), status: "EM_ANDAMENTO", dataConclusao: null, statusManual: true },
      { ...os("osLegado", "OS-4483") }] });
    await prisma.atividadeOs.createMany({ data: [
      { id: "atUma", empresaId: "e1", ordemServicoId: "osUma", titulo: "Higienização química", status: "CONCLUIDA", resumo: "Higienizamos os 18 aparelhos." },
      { id: "atD1", empresaId: "e1", ordemServicoId: "osDuas", titulo: "Visita 1", status: "CONCLUIDA" },
      { id: "atD2", empresaId: "e1", ordemServicoId: "osDuas", titulo: "Visita 2", status: "CONCLUIDA" },
      { id: "atC", empresaId: "e1", ordemServicoId: "osCorrida", titulo: "Higienização", status: "CONCLUIDA" },
      { id: "atA1", empresaId: "e1", ordemServicoId: "osAberta", titulo: "Visita 1", status: "EM_ANDAMENTO" },
      { id: "atA2", empresaId: "e1", ordemServicoId: "osAberta", titulo: "Visita 2", status: "AGENDADA" },
      { id: "atL1", empresaId: "e1", ordemServicoId: "osLegado", titulo: "Visita 1", status: "CONCLUIDA" },
      { id: "atL2", empresaId: "e1", ordemServicoId: "osLegado", titulo: "Visita 2", status: "CONCLUIDA" },
    ] });
  }, 240_000);

  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  const relatorios = (osId: string) => prisma.relatorioOs.findMany({ where: { ordemServicoId: osId }, orderBy: { criadoEm: "asc" }, select: { escopo: true, atividadeId: true, numero: true } });
  // Relatório único (d): o documento da atividade (o PDF até o passo e) leva o número da OS, nunca o REL-n
  const numeroDaAtividade = async (atividadeId: string) => {
    const { carregarAtividade } = await import("@/lib/relatorio-server");
    const { tokenRelatorio } = await prisma.atividadeOs.findUnique({ where: { id: atividadeId }, select: { tokenRelatorio: true } });
    return (await carregarAtividade(atividadeId, tokenRelatorio, { fotos: "referencia" }))?.numero;
  };

  it("OS de uma atividade: só o relatório geral; o documento da atividade mostra o número da OS", async () => {
    const { gerarRelatoriosDaOs } = await import("@/lib/relatorio-server");
    expect(await gerarRelatoriosDaOs("osUma", "e1")).toEqual({ criados: 1 });
    const rels = await relatorios("osUma");
    expect(rels.map((r: { escopo: string }) => r.escopo)).toEqual(["GERAL"]);
    expect(await numeroDaAtividade("atUma")).toBe("OS-4479");
    // chamar de novo (a OS reabre e conclui) não cria outro
    expect(await gerarRelatoriosDaOs("osUma", "e1")).toEqual({ criados: 0 });
    expect(await relatorios("osUma")).toHaveLength(1);
  });

  it("OS de duas atividades: um relatório só (o da OS); cada atividade mostra o número da OS", async () => {
    const { gerarRelatoriosDaOs } = await import("@/lib/relatorio-server");
    expect(await gerarRelatoriosDaOs("osDuas", "e1")).toEqual({ criados: 1 });
    const rels = await relatorios("osDuas");
    expect(rels.map((r: { escopo: string }) => r.escopo)).toEqual(["GERAL"]);
    expect(await numeroDaAtividade("atD1")).toBe("OS-4480");
    expect(await numeroDaAtividade("atD2")).toBe("OS-4480");
  });

  it("duas conclusões ao mesmo tempo não duplicam (trava por OS)", async () => {
    const { gerarRelatoriosDaOs } = await import("@/lib/relatorio-server");
    const r = await Promise.all([gerarRelatoriosDaOs("osCorrida", "e1"), gerarRelatoriosDaOs("osCorrida", "e1"), gerarRelatoriosDaOs("osCorrida", "e1")]);
    expect(r.map((x) => x.criados).sort()).toEqual([0, 0, 1]);
    expect((await relatorios("osCorrida")).map((x: { escopo: string }) => x.escopo)).toEqual(["GERAL"]);
  });

  it("nasce na primeira atividade concluída, sem esperar a OS, e não antes; o mês é o dessa conclusão", async () => {
    const { sincronizarStatusOs } = await import("@/lib/os/sincronizar-status");
    // nada concluído: não nasce
    expect(await sincronizarStatusOs("osAberta", "e1", "u1")).toBe("EM_ANDAMENTO");
    expect(await relatorios("osAberta")).toEqual([]);
    // a primeira visita conclui (em novembro, em Brasília): nasce o da OS, com a OS ainda aberta
    await prisma.atividadeOs.update({ where: { id: "atA1" }, data: { status: "CONCLUIDA", concluidaEm: new Date("2026-11-30T20:00:00Z") } });
    await sincronizarStatusOs("osAberta", "e1", "u1");
    const r = await prisma.relatorioOs.findMany({ where: { ordemServicoId: "osAberta" }, select: { escopo: true, mesReferencia: true, anoReferencia: true } });
    expect(r).toEqual([{ escopo: "GERAL", mesReferencia: 11, anoReferencia: 2026 }]);
    expect((await prisma.ordemServico.findUnique({ where: { id: "osAberta" } })).status).toBe("EM_ANDAMENTO");
    // a segunda conclui: cresce o mesmo (nenhum registro novo)
    await prisma.atividadeOs.update({ where: { id: "atA2" }, data: { status: "CONCLUIDA", concluidaEm: new Date("2026-12-02T15:00:00Z") } });
    await sincronizarStatusOs("osAberta", "e1", "u1");
    expect(await relatorios("osAberta")).toHaveLength(1);
  });

  it("o relatório antigo de uma atividade (ATIVIDADE, já no banco) não se apaga; o documento mostra o número da OS", async () => {
    const { gerarRelatoriosDaOs } = await import("@/lib/relatorio-server");
    await prisma.relatorioOs.create({ data: { empresaId: "e1", ordemServicoId: "osLegado", atividadeId: "atL1", numero: "REL-ANTIGO", tipo: "MANUTENCAO", escopo: "ATIVIDADE", mesReferencia: 12, anoReferencia: 2026, tokenPublico: crypto.randomUUID() } });
    expect(await gerarRelatoriosDaOs("osLegado", "e1")).toEqual({ criados: 1 }); // o da OS (só ele)
    const rels = await relatorios("osLegado");
    expect(rels.map((r: { escopo: string }) => r.escopo).sort()).toEqual(["ATIVIDADE", "GERAL"]);
    expect(rels.find((r: { escopo: string }) => r.escopo === "ATIVIDADE").numero).toBe("REL-ANTIGO"); // o registro fica como está
    expect(await numeroDaAtividade("atL1")).toBe("OS-4483");
    expect(await numeroDaAtividade("atL2")).toBe("OS-4483");
  });
});
