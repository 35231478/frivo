/**
 * Projetos / obras (O-6, PR C) — os alertas da obra num lugar só, com Prisma e PostgreSQL reais. A atrasada, a pendência
 * vencida, a garantia a vencer e o material faltando vêm do banco; a medição (a emitir, aguardando) e o custo acima do
 * orçado vêm das funções que já têm teste próprio (projetos-medicoes-contas-pg, projetos-orcado-realizado-pg) e aqui são
 * substituídas para conferir a junção, a ordem e o filtro de quem vê custo. Dados fictícios.
 *
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/projetos-alertas-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_projetos_alertas_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

vi.mock("@/lib/projetos/medicao-pendencias-server", () => ({
  pendenciasDasMedicoes: vi.fn(async (empresaId: string) => (empresaId === "e1" ? { aEmitir: ["pM"], aguardando: [{ projetoId: "pM", medicaoId: "m1", dias: 9 }] } : { aEmitir: [], aguardando: [] })),
}));
vi.mock("@/lib/projetos/orcado-realizado-server", () => ({
  obrasComCustoAcima: vi.fn(async (empresaId: string) => (empresaId === "e1" ? [{ projetoId: "pC", capitulos: [{ id: "k1" }, { id: "k2" }] }] : [])),
}));

const AGORA = new Date("2027-03-10T15:00:00.000Z"); // 10/03/2027, Brasília
const dia = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

describe.skipIf(!URL_PG)("Projetos O-6, PR C — os alertas das obras (PostgreSQL real)", () => {
  let prisma: any;
  let srv: typeof import("@/lib/projetos/alertas-server");

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=5`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    srv = await import("@/lib/projetos/alertas-server");
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Ventura (fictícia)", cnpj: "04.252.011/0001-10", email: "e@x.exemplo" },
      { id: "e2", nome: "Outra (fictícia)", cnpj: "98.765.432/0001-10", email: "o@x.exemplo" },
      { id: "e3", nome: "Sem obra (fictícia)", cnpj: "11.444.777/0001-61", email: "s@x.exemplo" },
    ] });
    await prisma.cliente.createMany({ data: [{ id: "c1", empresaId: "e1", nome: "Condomínio Aurora (fictício)", cpfCnpj: "11222333000181" }, { id: "c2", empresaId: "e2", nome: "Outro (fictício)", cpfCnpj: "11222333000181" }] });
    const obra = (id: string, numero: string, extra: Record<string, unknown> = {}, empresaId = "e1") => prisma.projeto.create({ data: { id, empresaId, numero, titulo: `Obra ${numero} (fictícia)`, clienteId: empresaId === "e1" ? "c1" : "c2", situacao: "EM_EXECUCAO", ...extra } });
    await obra("pA", "OBR-1", { dataInicio: dia("2027-01-01"), dataFim: dia("2027-03-05") }); // atrasada 5 dias
    await obra("pOk", "OBR-2", { dataInicio: dia("2027-01-01"), dataFim: dia("2027-12-31") }); // sem alerta
    await obra("pM", "OBR-3", { dataFim: dia("2027-12-31"), planoRecebimento: "MEDICAO" }); // medição (substituída)
    await obra("pC", "OBR-4", { dataFim: dia("2027-12-31") }); // custo (substituído)
    await obra("pP", "OBR-5", { dataFim: dia("2027-12-31") }); // pendência vencida
    await obra("pG", "OBR-6", { situacao: "ENTREGUE", dataEntrega: dia("2026-04-05"), garantiaMeses: 12 }); // garantia até 05/04/2027 (26 dias)
    await obra("pG2", "OBR-7", { situacao: "ENTREGUE", dataEntrega: dia("2026-06-01"), garantiaMeses: 12 }); // até 01/06/2027: fora dos 30 dias
    await obra("pX", "OBR-8", { dataInicio: dia("2027-01-01"), dataFim: dia("2027-02-01"), ativo: false }); // inativa: nada
    await obra("pMat", "OBR-9", { dataInicio: dia("2027-03-01"), dataFim: dia("2027-12-31") }); // material para a etapa da semana
    await obra("pE2", "OBR-1", { dataFim: dia("2027-01-01") }, "e2"); // outra empresa, atrasada
    await prisma.projetoPendencia.createMany({ data: [
      { empresaId: "e1", projetoId: "pP", descricao: "Rejunte (fictício)", prazo: dia("2027-03-09"), criadoPorNome: "Gabriela" },
      { empresaId: "e1", projetoId: "pP", descricao: "Grelha torta (fictícia)", prazo: dia("2027-03-01"), criadoPorNome: "Gabriela" },
      { empresaId: "e1", projetoId: "pP", descricao: "No prazo (fictícia)", prazo: dia("2027-03-20"), criadoPorNome: "Gabriela" },
      { empresaId: "e1", projetoId: "pOk", descricao: "Resolvida (fictícia)", prazo: dia("2027-03-01"), situacao: "RESOLVIDA", criadoPorNome: "Gabriela" },
    ] });
    // Material: a etapa começa em 3 dias (dentro da semana) e prevê 10 un de um produto sem saldo; a outra, em 20 dias
    await prisma.produto.createMany({ data: [{ id: "pr1", empresaId: "e1", nome: "Suporte de condensadora (fictício)", unidade: "un", controlaEstoque: true, saldo: 0 }] });
    const e1 = await prisma.projetoEtapa.create({ data: { empresaId: "e1", projetoId: "pMat", ordem: 1, nome: "Instalação", dataInicio: dia("2027-03-13") } });
    const e2 = await prisma.projetoEtapa.create({ data: { empresaId: "e1", projetoId: "pOk", ordem: 1, nome: "Mais tarde", dataInicio: dia("2027-03-30") } });
    for (const [projetoId, etapaId] of [["pMat", e1.id], ["pOk", e2.id]]) {
      const cap = await prisma.projetoCapitulo.create({ data: { empresaId: "e1", projetoId, planilha: "CUSTO", ordem: 1, nome: "Materiais", grupo: "MATERIAL" } });
      await prisma.projetoItem.create({ data: { empresaId: "e1", projetoId, capituloId: cap.id, planilha: "CUSTO", ordem: 1, descricao: "Suporte", unidade: "un", quantidade: 10, valorUnitario: 50, produtoId: "pr1", etapaId } });
    }
  }, 180_000);
  afterAll(async () => { await prisma?.$disconnect(); execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" }); });

  const texto = (m: Map<string, { tipo: string; detalhe: string | null }[]>) => Object.fromEntries([...m].map(([id, l]) => [id, l.map((a) => (a.detalhe ? `${a.tipo} ${a.detalhe}` : a.tipo))]));

  it("cada alerta na obra certa, na ordem; o custo só para quem vê custo; inativa e outra empresa fora", async () => {
    expect(texto(await srv.alertasDasObras("e1", { verCusto: true }, AGORA))).toEqual({
      pA: ["ATRASADA 5 dias"],
      pM: ["MEDICAO_EMITIR", "MEDICAO_AGUARDANDO 9 dias"],
      pMat: ["MATERIAL 1 item"],
      pC: ["CUSTO 2 capítulos"],
      pP: ["PENDENCIA 2 pendências"],
      pG: ["GARANTIA até 05/04/2027"],
    });
    const sem = await srv.alertasDasObras("e1", { verCusto: false }, AGORA);
    expect(sem.has("pC")).toBe(false);
    expect(texto(await srv.alertasDasObras("e2", { verCusto: true }, AGORA))).toEqual({ pE2: ["ATRASADA 68 dias"] });
  });

  it("a tela inicial: em andamento, com alerta, atrasadas e as primeiras (a atrasada antes); sem obra, o bloco não existe", async () => {
    const r = await srv.resumoDasObras("e1", { verCusto: true }, AGORA);
    expect(r).toMatchObject({ temObra: true, emAndamento: 6, comAlerta: 6, atrasadas: 1 });
    expect(r.obras.map((o) => o.numero)).toEqual(["OBR-1", "OBR-3", "OBR-4", "OBR-5", "OBR-6"]);
    expect((await srv.resumoDasObras("e3", { verCusto: true }, AGORA)).temObra).toBe(false);
  });
});
