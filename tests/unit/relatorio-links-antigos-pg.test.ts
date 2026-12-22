/**
 * Relatório único, passo (c) (decisão do Edione de 21/12, uma OS = um relatório): os links antigos abrem o relatório
 * da OS. PostgreSQL real.
 *  - o link da atividade (/relatorio/atividade/<id>?t=) vai para /relatorio/os/<token>#atividade-<id>; token errado,
 *    id trocado, atividade cancelada e OS cancelada ficam na página antiga (a 404 ou o "cancelado" de sempre);
 *  - o relatório antigo da atividade (/relatorio/<token>, escopo ATIVIDADE) vai para o da OS, na seção dela; o geral
 *    pelo endereço antigo vai para o endereço dele; a medição completa (o financeiro) não muda;
 *  - a OS antiga, com atividade concluída e sem o relatório da OS, ganha o dela na hora (um só, mesmo chamado de novo),
 *    e a OS sem nada concluído não ganha nenhum;
 *  - o envio do link da atividade conta na validade do relatório da OS (SEG-12): o link reenviado não abre vencido.
 *
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/frivo_teste npx vitest run tests/unit/relatorio-links-antigos-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_relatorio_links_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const T = (c: string) => c.repeat(43); // token da atividade no formato (43 caracteres base64url)

vi.setConfig({ testTimeout: 60_000 });

describe.skipIf(!URL_PG)("links antigos abrem o relatório da OS (PostgreSQL real)", () => {
  let prisma: any;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));

    await prisma.empresa.create({ data: { id: "e1", nome: "Termofrio Fictícia", cnpj: "12.345.678/0001-90", email: "e@x.test" } });
    await prisma.usuario.create({ data: { id: "u1", empresaId: "e1", nome: "Ana", email: "a@x.test", senha: "x" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Escola Fictícia", cpfCnpj: "11222333000181" } });
    const os = (id: string, numero: string, status = "CONCLUIDA") => ({ id, empresaId: "e1", clienteId: "c1", numero, criadoPorId: "u1", descricao: "Higienização", status, dataConclusao: status === "CONCLUIDA" ? new Date() : null });
    await prisma.ordemServico.createMany({ data: [os("osNova", "OS-5001"), os("osLegado", "OS-5002"), os("osNada", "OS-5003", "EM_ANDAMENTO"), os("osCancelada", "OS-5004", "CANCELADA")] });
    await prisma.atividadeOs.createMany({ data: [
      { id: "atN1", empresaId: "e1", ordemServicoId: "osNova", titulo: "Visita 1", status: "CONCLUIDA", concluidaEm: new Date(), tokenRelatorio: T("a") },
      { id: "atN2", empresaId: "e1", ordemServicoId: "osNova", titulo: "Visita 2", status: "CANCELADA", tokenRelatorio: T("b") },
      { id: "atL1", empresaId: "e1", ordemServicoId: "osLegado", titulo: "Visita 1", status: "CONCLUIDA", concluidaEm: new Date(), tokenRelatorio: T("c") },
      { id: "atZ1", empresaId: "e1", ordemServicoId: "osNada", titulo: "Visita 1", status: "AGENDADA", tokenRelatorio: T("d") },
      { id: "atX1", empresaId: "e1", ordemServicoId: "osCancelada", titulo: "Visita 1", status: "CONCLUIDA", concluidaEm: new Date(), tokenRelatorio: T("e") },
    ] });
    const rel = (numero: string, ordemServicoId: string, escopo: string, tokenPublico: string, atividadeId: string | null = null) =>
      ({ empresaId: "e1", ordemServicoId, numero, escopo, tokenPublico, atividadeId, tipo: "MANUTENCAO", mesReferencia: 12, anoReferencia: 2026, status: "RASCUNHO" });
    await prisma.relatorioOs.createMany({ data: [
      rel("REL-1", "osNova", "GERAL", "tok-geral-nova"),
      rel("REL-2", "osNova", "MEDICAO_COMPLETA", "tok-medicao"),
      // o relatório antigo da atividade (antes do relatório único), sem o da OS
      rel("REL-3", "osLegado", "ATIVIDADE", "tok-antigo-legado", "atL1"),
    ] });
  }, 240_000);

  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  const gerais = (osId: string) => prisma.relatorioOs.findMany({ where: { ordemServicoId: osId, escopo: "GERAL" }, select: { tokenPublico: true } });

  it("o link da atividade vai para o relatório da OS, na seção dela", async () => {
    const { destinoDoLinkDaAtividade } = await import("@/lib/relatorio-os/destino-unico-server");
    expect(await destinoDoLinkDaAtividade("atN1", T("a"))).toBe("/relatorio/os/tok-geral-nova#atividade-atN1");
  });

  it("token errado, id trocado, atividade cancelada e OS cancelada ficam na página antiga", async () => {
    const { destinoDoLinkDaAtividade } = await import("@/lib/relatorio-os/destino-unico-server");
    expect(await destinoDoLinkDaAtividade("atN1", undefined)).toBeNull();
    expect(await destinoDoLinkDaAtividade("atN1", "curto")).toBeNull();
    expect(await destinoDoLinkDaAtividade("atN1", T("z"))).toBeNull();
    expect(await destinoDoLinkDaAtividade("atL1", T("a"))).toBeNull(); // o token de outra atividade
    expect(await destinoDoLinkDaAtividade("atN2", T("b"))).toBeNull(); // cancelada
    expect(await destinoDoLinkDaAtividade("atX1", T("e"))).toBeNull(); // OS cancelada
  });

  it("o relatório antigo vai para o da OS; o geral para o endereço dele; a medição completa fica", async () => {
    const { destinoDoRelatorioAntigo } = await import("@/lib/relatorio-os/destino-unico-server");
    expect(await destinoDoRelatorioAntigo("tok-geral-nova")).toBe("/relatorio/os/tok-geral-nova");
    expect(await destinoDoRelatorioAntigo("tok-geral-nova", { imprimir: true })).toBe("/relatorio/os/tok-geral-nova/imprimir");
    expect(await destinoDoRelatorioAntigo("tok-medicao")).toBeNull();
    expect(await destinoDoRelatorioAntigo("nao-existe")).toBeNull();
  });

  it("OS antiga sem o relatório da OS: ganha o dela na hora, um só; o antigo da atividade continua no banco", async () => {
    const { destinoDoRelatorioAntigo, destinoDoLinkDaAtividade } = await import("@/lib/relatorio-os/destino-unico-server");
    expect(await gerais("osLegado")).toHaveLength(0);
    const destino = await destinoDoRelatorioAntigo("tok-antigo-legado");
    const [geral] = await gerais("osLegado");
    expect(destino).toBe(`/relatorio/os/${geral.tokenPublico}#atividade-atL1`);
    expect(await destinoDoRelatorioAntigo("tok-antigo-legado", { imprimir: true })).toBe(`/relatorio/os/${geral.tokenPublico}/imprimir#atividade-atL1`);
    expect(await destinoDoLinkDaAtividade("atL1", T("c"))).toBe(`/relatorio/os/${geral.tokenPublico}#atividade-atL1`);
    expect(await gerais("osLegado")).toHaveLength(1);
    expect(await prisma.relatorioOs.count({ where: { tokenPublico: "tok-antigo-legado", escopo: "ATIVIDADE" } })).toBe(1);
  });

  it("OS sem nada concluído: o relatório não nasce e o link fica onde está", async () => {
    const { destinoDoLinkDaAtividade, tokenDoRelatorioDaOs } = await import("@/lib/relatorio-os/destino-unico-server");
    expect(await destinoDoLinkDaAtividade("atZ1", T("d"))).toBeNull();
    expect(await tokenDoRelatorioDaOs("osNada", "e1")).toBeNull();
    expect(await gerais("osNada")).toHaveLength(0);
  });

  it("o envio do link da atividade conta na validade do relatório da OS (SEG-12)", async () => {
    const { enviosDoRelatorioOs } = await import("@/lib/publico/validade-server");
    const ontem = new Date(Date.now() - 86_400_000);
    await prisma.relatorioLink.create({ data: { empresaId: "e1", atividadeId: "atN1", codigo: "AB12CD34", criadoEm: ontem } });
    const envios: (Date | null | undefined)[] = await enviosDoRelatorioOs({ criadoEm: new Date("2026-01-01T12:00:00Z"), ordemServicoId: "osNova", empresaId: "e1" });
    expect(envios.some((d) => d?.getTime() === ontem.getTime())).toBe(true);
  });

  it("a entrada do portal: sem o portal liberado ao cliente, nenhuma", async () => {
    const { entradaDoPortalNoLink } = await import("@/lib/relatorio-os/destino-unico-server");
    expect(await entradaDoPortalNoLink("osNova", "e1")).toBeNull();
    expect(await entradaDoPortalNoLink("osNova", "outra-empresa")).toBeNull();
  });
});
