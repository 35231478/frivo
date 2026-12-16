/**
 * Ficha da OS, parte 5b: a fila A FATURAR (lib/os/a-faturar-server), Prisma real, PostgreSQL real. Uma regra só para
 * o contador de Pendências, o sino, o filtro da lista de OS e o filtro rápido:
 *  - entra a OS concluída a partir de `conferencia_desde`, com algo a cobrar e sem medição viva (a cancelada não conta);
 *  - com a conferência ligada e "Faturar espera", só a conferida (modo TODAS) ou fora da fila A conferir (modo DESTAQUE);
 *    com "Faturar espera" desligado, todas;
 *  - o valor: itens executados e adicionais a cobrar; a OS sem item executado conta com zero;
 *  - só quem fatura vê (Financeiro › Medições e faturamento); no sino, fora do número.
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/os-a-faturar-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { montarPermissoes, permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_os_a_faturar_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000 });
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));

const H = 3_600_000;
const AGORA = new Date();
const DESDE = new Date(AGORA.getTime() - 10 * 24 * H);
const ADMIN = { id: "uA", role: "ADMIN", permissoes: permissoesTotais() };
const SO_VE = { id: "uV", role: "OPERADOR", permissoes: montarPermissoes({ ordens: ["visualizar"] }) };
const FATURA = { id: "uF", role: "OPERADOR", permissoes: montarPermissoes({ ordens: ["visualizar"], financeiro: ["visualizar", "medicoes"] }) };

describe.skipIf(!URL_PG)("parte 5b: a fila A faturar (PostgreSQL real)", () => {
  let prisma: any;
  let fila: typeof import("@/lib/os/a-faturar-server");

  const config = (o: Record<string, unknown>) => prisma.configuracao.update({ where: { empresaId: "e1" }, data: o });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    fila = await import("@/lib/os/a-faturar-server");

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Refrigeração Teste (fictícia)", cnpj: "45.723.174/0001-10", email: "e1@ficticio.test" },
      { id: "e2", nome: "Outra (fictícia)", cnpj: "11.222.333/0001-81", email: "e2@ficticio.test" },
    ] });
    // a conferência como vem de fábrica (ligada, TODAS, Faturar espera), valendo há dez dias
    await prisma.configuracao.createMany({ data: [
      { empresaId: "e1", conferirMateriais: true, conferenciaQuais: "TODAS", faturarEsperaConferencia: true, conferenciaDesde: DESDE },
      { empresaId: "e2", conferirMateriais: true, conferenciaQuais: "TODAS", faturarEsperaConferencia: true, conferenciaDesde: DESDE },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana", email: "ua@ficticio.test", senha: "x", role: "ADMIN" },
      { id: "uV", empresaId: "e1", nome: "Vera", email: "uv@ficticio.test", senha: "x" },
      { id: "uF", empresaId: "e1", nome: "Flávia", email: "uf@ficticio.test", senha: "x" },
    ] });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Cliente Teste A", cpfCnpj: "1" },
      { id: "c2", empresaId: "e2", nome: "Cliente Teste B", cpfCnpj: "2" },
    ] });
    const conferida = new Date(AGORA.getTime() - 12 * H);
    const os = (id: string, numero: number, diasAtras: number, o: Record<string, unknown> = {}) => ({
      id, empresaId: "e1", numero: `OS-${numero}`, clienteId: "c1", criadoPorId: "uA", descricao: "Teste",
      status: "CONCLUIDA", dataConclusao: new Date(AGORA.getTime() - diasAtras * 24 * H), materiaisConferidosEm: conferida, ...o,
    });
    await prisma.ordemServico.createMany({ data: [
      os("osA", 1, 5), // conferida, item executado 300: a faturar
      os("osB", 2, 4, { materiaisConferidosEm: null }), // a conferir: ainda não está a faturar
      os("osC", 3, 3), // já numa medição viva
      os("osD", 4, 2), // a medição dela foi cancelada: volta a faturar
      os("osE", 5, 20), // concluída antes da etapa valer: fora da fila
      os("osF", 6, 1), // nada a cobrar
      os("osG", 7, 1, { status: "ABERTA", dataConclusao: null }), // não concluída
      os("osH", 8, 1.5), // item ainda não marcado como executado: entra com valor zero
      os("osK", 9, 1, { materiaisConferidosEm: null }), // material lançado, a conferir
      { ...os("osZ", 10, 2), empresaId: "e2", clienteId: "c2" }, // outra empresa
    ] });
    const item = (osId: string, valor: number, executado = true) => ({
      ordemServicoId: osId, descricao: "Limpeza", quantidade: 1, valorUnitario: valor, valorTotal: valor, executado,
    });
    await prisma.osItemOrcamento.createMany({ data: [
      item("osA", 300), item("osB", 200), item("osC", 100), item("osD", 80), item("osE", 70), item("osG", 60),
      item("osH", 500, false), item("osK", 40), item("osZ", 90),
    ] });
    await prisma.atividadeOs.createMany({ data: [
      { id: "aC", empresaId: "e1", ordemServicoId: "osC", titulo: "Atividade", status: "CONCLUIDA" },
      { id: "aD", empresaId: "e1", ordemServicoId: "osD", titulo: "Atividade", status: "CONCLUIDA" },
      { id: "aK", empresaId: "e1", ordemServicoId: "osK", titulo: "Atividade", status: "CONCLUIDA" },
    ] });
    // adicionais: um a cobrar (soma) na osD, um a avaliar (não soma) na osA
    await prisma.servicoAdicional.createMany({ data: [
      { empresaId: "e1", ordemServicoId: "osD", atividadeId: "aD", descricao: "Troca de capacitor", statusCobranca: "COBRAR", valor: 50 },
      { empresaId: "e1", ordemServicoId: "osD", atividadeId: "aD", descricao: "Sem preço", statusCobranca: "COBRAR", valor: null },
      { empresaId: "e1", ordemServicoId: "osC", atividadeId: "aC", descricao: "Ainda a avaliar", statusCobranca: "A_AVALIAR", valor: 999 },
    ] });
    await prisma.atividadeMaterial.create({ data: {
      empresaId: "e1", ordemServicoId: "osK", atividadeId: "aK", descricao: "Fita PVC", unidade: "un", quantidade: 2, clientId: randomUUID(), criadoPorId: "uA",
    } });
    await prisma.medicao.createMany({ data: [
      { id: "mViva", empresaId: "e1", clienteId: "c1", numero: "2027-0001", tokenPublico: "tok-viva", avulsa: true, status: "AGUARDANDO_APROVACAO" },
      { id: "mCanc", empresaId: "e1", clienteId: "c1", numero: "2027-0002", tokenPublico: "tok-canc", avulsa: true, status: "CANCELADA" },
    ] });
    await prisma.medicaoItem.createMany({ data: [
      { medicaoId: "mViva", ordemServicoId: "osC", descricao: "OS-3", valorUnitario: 100, valorTotal: 100 },
      { medicaoId: "mCanc", ordemServicoId: "osD", descricao: "OS-4", valorUnitario: 80, valorTotal: 80 },
    ] });
  }, 180_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("padrão de fábrica (conferência ligada, TODAS, Faturar espera): as conferidas, sem medição viva, desde a data", async () => {
    expect(await fila.idsAFaturar("e1", ADMIN)).toEqual(["osA", "osD", "osH"]);
    // osA 300 + osD 80 e o adicional a cobrar 50 (o sem preço e o a avaliar não somam) + osH 0 (nada executado)
    expect(await fila.contarAFaturar("e1", ADMIN)).toEqual({ osAFaturar: 3, osAFaturarTotal: 430, osAFaturarOsId: null });
    expect(await fila.idsAFaturar("e2", ADMIN)).toEqual(["osZ"]);
  });

  it("a OS conferida agora entra; a faturada sai; uma só vem com o id", async () => {
    await prisma.ordemServico.update({ where: { id: "osB" }, data: { materiaisConferidosEm: AGORA } });
    expect(await fila.idsAFaturar("e1", ADMIN)).toEqual(["osA", "osB", "osD", "osH"]);
    await prisma.ordemServico.update({ where: { id: "osB" }, data: { materiaisConferidosEm: null } });
    expect(await fila.contarAFaturar("e2", ADMIN)).toEqual({ osAFaturar: 1, osAFaturarTotal: 90, osAFaturarOsId: "osZ" });
  });

  it("modo DESTAQUE: sai só a que está na fila A conferir (o material lançado); \"Faturar espera\" desligado: todas", async () => {
    try {
      await config({ conferenciaQuais: "DESTAQUE" });
      expect(await fila.idsAFaturar("e1", ADMIN)).toEqual(["osA", "osB", "osD", "osH"]);
      await config({ conferenciaQuais: "TODAS", faturarEsperaConferencia: false });
      expect(await fila.idsAFaturar("e1", ADMIN)).toEqual(["osA", "osB", "osD", "osH", "osK"]);
      await config({ faturarEsperaConferencia: true, conferirMateriais: false });
      expect(await fila.idsAFaturar("e1", ADMIN)).toEqual(["osA", "osB", "osD", "osH", "osK"]);
    } finally {
      await config({ conferenciaQuais: "TODAS", faturarEsperaConferencia: true, conferirMateriais: true });
    }
  });

  it("Pendências e o sino: só quem fatura, com o valor; no sino, fora do número", async () => {
    const servidor = await import("@/lib/alertas/sino-server");
    const sino = await import("@/lib/alertas/sino");
    const { painelDePendencias } = await import("@/lib/alertas/pendencias");
    const contar = (q: typeof ADMIN, painel: boolean) => servidor.contarSino({
      empresaId: "e1", usuarioId: q.id, escopo: sino.escopoDoSino({ permissoes: q.permissoes, role: q.role, restrito: false }),
      filtroTecnico: {}, quem: q, agora: AGORA, painel,
    });
    const painel = await contar(FATURA, true);
    expect(painel).toMatchObject({ osAFaturar: 3, osAFaturarTotal: 430, osAFaturarOsId: null });
    const item = painelDePendencias(painel as never, sino.escopoDoSino({ permissoes: FATURA.permissoes, role: FATURA.role, restrito: false }))
      .flatMap((a) => a.itens).find((i) => i.id === "osAFaturar");
    expect(item).toMatchObject({ rotulo: "OS a faturar", valor: 3, href: "/ordens?faturar=os&periodo=todos" });
    expect(item?.detalhe).toMatch(/^R\$\s?430,00$/);
    // o sino recebe a fila também, mas o número dele não muda por ela
    const doSino = await contar(FATURA, false);
    expect(doSino).toMatchObject({ osAFaturar: 3 });
    const { totalDoSino } = await import("@/lib/alertas/lidos");
    expect(doSino.total).toBe(totalDoSino({ ...doSino, osAFaturar: 0, osAFaturarTotal: 0 }));
    // quem não fatura não recebe nada
    expect(await contar(SO_VE, true)).toMatchObject({ osAFaturar: 0, osAFaturarTotal: 0 });
  });

  it("a lista de OS: o filtro ?faturar=os e o filtro rápido (só para quem fatura)", async () => {
    const filtros = await import("@/lib/listas/filtros-server");
    const lista = await import("@/lib/os/lista-server");
    const where = await filtros.whereOrdensDaLista("e1", { faturar: "os", periodo: "todos" }, AGORA, ADMIN);
    expect((await prisma.ordemServico.findMany({ where, select: { id: true }, orderBy: { id: "asc" } })).map((o: { id: string }) => o.id)).toEqual(["osA", "osD", "osH"]);
    expect((await lista.carregarListaOs("e1", { periodo: "todos" }, AGORA, FATURA)).osAFaturar).toBe(3);
    expect((await lista.carregarListaOs("e1", { periodo: "todos" }, AGORA, SO_VE)).osAFaturar).toBeNull();
  });

  it("os outros dois caminhos do faturamento (medição completa e orçamento de origem) e o \"ver só os próprios\"", async () => {
    const ids = () => fila.idsAFaturar("e1", ADMIN);
    // documento integrado: o relatório de MEDIÇÃO COMPLETA numa medição viva tira a osA; com a medição cancelada, volta
    try {
      await prisma.relatorioOs.create({ data: {
        id: "rA", empresaId: "e1", ordemServicoId: "osA", numero: "R-1", escopo: "MEDICAO_COMPLETA",
        mesReferencia: 1, anoReferencia: 2027, tokenPublico: "tok-rA", medicaoId: "mViva",
      } });
      expect(await ids()).toEqual(["osD", "osH"]);
      await prisma.relatorioOs.update({ where: { id: "rA" }, data: { medicaoId: "mCanc" } });
      expect(await ids()).toEqual(["osA", "osD", "osH"]);
    } finally {
      await prisma.relatorioOs.deleteMany({ where: { id: "rA" } });
    }
    // o orçamento de origem já faturado direto (item da medição pelo orçamento) tira a osD
    try {
      await prisma.orcamento.create({ data: { id: "oD", empresaId: "e1", codigo: "ORC-1", nome: "Orçamento", clienteId: "c1", criadoPorId: "uA", tokenPublico: "tok-oD" } });
      await prisma.ordemServico.update({ where: { id: "osD" }, data: { orcamentoOrigemId: "oD" } });
      expect(await ids()).toEqual(["osA", "osD", "osH"]);
      await prisma.medicaoItem.create({ data: { id: "miO", medicaoId: "mViva", orcamentoId: "oD", descricao: "Orçamento", valorUnitario: 80, valorTotal: 80 } });
      expect(await ids()).toEqual(["osA", "osH"]);
    } finally {
      await prisma.medicaoItem.deleteMany({ where: { id: "miO" } });
      await prisma.ordemServico.update({ where: { id: "osD" }, data: { orcamentoOrigemId: null } });
      await prisma.orcamento.deleteMany({ where: { id: "oD" } });
    }
    // "ver só os próprios" em OS: quem fatura só vê a fila das OS dele (aqui, a que ele vendeu)
    const PROPRIOS = { id: "uF", role: "OPERADOR", permissoes: montarPermissoes({ ordens: ["visualizar", "verSoProprios"], financeiro: ["visualizar", "medicoes"] }) };
    try {
      await prisma.ordemServico.update({ where: { id: "osH" }, data: { vendedorId: "uF" } });
      expect(await fila.idsAFaturar("e1", PROPRIOS)).toEqual(["osH"]);
      expect(await fila.contarAFaturar("e1", PROPRIOS)).toEqual({ osAFaturar: 1, osAFaturarTotal: 0, osAFaturarOsId: "osH" });
      expect(await ids()).toEqual(["osA", "osD", "osH"]);
    } finally {
      await prisma.ordemServico.update({ where: { id: "osH" }, data: { vendedorId: null } });
    }
  });
});
