/**
 * PMOC — o laudo da qualidade do ar no documento do plano, com o Prisma real num PostgreSQL real (schema descartável).
 * O local do plano e os locais dos equipamentos cobertos; de cada um, o laudo ATUAL (a coleta mais recente, só os ativos);
 * o local sem laudo aparece dizendo isso; a antecedência do aviso vem das Configurações do PMOC. Dados fictícios.
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/pmoc-laudo-documento-pg
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { textoDoPdf } from "./pmoc-pdf-util";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_pmoc_laudo_doc_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const AGORA = new Date("2027-03-15T15:00:00.000Z");

describe.skipIf(!URL_PG)("PMOC: o laudo da qualidade do ar no documento (PostgreSQL real)", () => {
  let prisma: any;
  let documento: typeof import("@/lib/pmoc-documento-server");
  let montar: typeof import("@/lib/pmoc-documento");
  let pdf: typeof import("@/lib/pmoc-documento-pdf");

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=5`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    documento = await import("@/lib/pmoc-documento-server");
    montar = await import("@/lib/pmoc-documento");
    pdf = await import("@/lib/pmoc-documento-pdf");

    await prisma.empresa.create({ data: { id: "e1", nome: "Ventura Climatização (fictícia)", cnpj: "04.252.011/0001-10", email: "e@x.exemplo" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Clínica Boa Saúde (fictícia)", cpfCnpj: "11222333000181" } });
    await prisma.unidade.createMany({ data: [
      { id: "u1", empresaId: "e1", clienteId: "c1", nome: "Sede Centro" }, { id: "u2", empresaId: "e1", clienteId: "c1", nome: "Anexo Norte" },
      { id: "u3", empresaId: "e1", clienteId: "c1", nome: "Galpão (fora do plano)" },
    ] });
    const eq = (id: string, unidadeId: string, extra: Record<string, unknown> = {}) => ({ id, empresaId: "e1", unidadeId, tipo: "AR_CONDICIONADO_SPLIT", marca: "LG", modelo: "S4", nome: `Split ${id}`, ...extra });
    await prisma.equipamento.createMany({ data: [eq("q1", "u1"), eq("q2", "u2"), eq("q3", "u3", { ativo: false })] });
    await prisma.pmoc.create({ data: {
      id: "p1", empresaId: "e1", clienteId: "c1", unidadeId: "u1", nome: "PMOC 2027 — Clínica", status: "PUBLICADO",
      dataInicio: new Date("2026-11-12T00:00:00Z"), dataExpiracao: new Date("2027-11-11T00:00:00Z"),
      equipamentos: { create: [{ equipamentoId: "q1" }, { equipamentoId: "q2" }, { equipamentoId: "q3" }] },
    } });
    await prisma.pmocConfiguracao.create({ data: { empresaId: "e1", diasAvisoLaudo: 15 } });
    const laudo = (unidadeId: string, dataColeta: string, validade: string, extra: Record<string, unknown> = {}) => ({
      empresaId: "e1", unidadeId, dataColeta: new Date(`${dataColeta}T00:00:00Z`), validade: new Date(`${validade}T00:00:00Z`), laboratorio: "Lab Ar Puro (fictício)",
      resultado: "CONFORME", arquivoNome: "laudo.pdf", arquivoTipo: "application/pdf", arquivoTamanho: 10, ...extra,
    });
    await prisma.laudoQualidadeAr.createMany({ data: [
      laudo("u1", "2026-06-10", "2026-12-10", { laboratorio: "Lab Antigo (fictício)" }),             // o anterior: não entra
      laudo("u1", "2026-12-10", "2027-03-25", { resultado: "NAO_CONFORME", observacao: "Fungos na sala 2" }), // o atual da Sede
      laudo("u1", "2027-02-01", "2027-08-01", { ativo: false, laboratorio: "Excluído (fictício)" }), // excluído: não conta
      laudo("u3", "2027-01-10", "2027-07-10", { laboratorio: "Do galpão (fictício)" }),             // local só de equipamento inativo: fora
    ] });
  }, 180_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("o local do plano primeiro, depois o dos equipamentos cobertos; o laudo atual de cada um, com a antecedência da empresa", async () => {
    const c = (await documento.carregarDocumento({ id: "p1", empresaId: "e1" }, AGORA))!;
    expect(c.dados.diasAvisoLaudo).toBe(15);
    expect(c.dados.laudos).toEqual([
      { local: "Sede Centro", unidadeId: "u1", laudo: { dataColeta: "2026-12-10", laboratorio: "Lab Ar Puro (fictício)", validade: "2027-03-25", resultado: "NAO_CONFORME", observacao: "Fungos na sala 2" } },
      { local: "Anexo Norte", unidadeId: "u2", laudo: null },
    ]);
    const m = montar.montarDocumento(c.dados);
    expect(m.laudos.map((l) => [l.local, l.coleta, l.resultado, l.situacao])).toEqual([
      ["Sede Centro", "10/12/2026", "Não conforme", "Vencendo · vence em 10 dias"], // 10 dias ≤ 15 da empresa
      ["Anexo Norte", "—", "—", "Nenhum laudo registrado"],
    ]);
    const texto = await textoDoPdf((await pdf.gerarPdfDocumento(m)).bytes);
    for (const t of ["7. Qualidade do ar interior", "Sede Centro", "Fungos na sala 2", "Anexo Norte", "Nenhum laudo registrado"]) expect(texto.replace(/\n/g, " "), t).toContain(t);
    for (const t of ["Lab Antigo", "Excluído", "Do galpão", "Galpão (fora do plano)"]) expect(texto, t).not.toContain(t);
  });

  it("o local do plano entra mesmo sem equipamento coberto nele (e vem primeiro)", async () => {
    await prisma.pmoc.create({ data: {
      id: "p2", empresaId: "e1", clienteId: "c1", unidadeId: "u2", nome: "PMOC Anexo", status: "PUBLICADO",
      dataInicio: new Date("2026-11-12T00:00:00Z"), dataExpiracao: new Date("2027-11-11T00:00:00Z"), equipamentos: { create: [{ equipamentoId: "q1" }] },
    } });
    const c = (await documento.carregarDocumento({ id: "p2", empresaId: "e1" }, AGORA))!;
    expect(c.dados.laudos!.map((l) => [l.local, l.laudo?.validade ?? null])).toEqual([["Anexo Norte", null], ["Sede Centro", "2027-03-25"]]);
  });

  it("sem a configuração da empresa, a antecedência padrão (30 dias)", async () => {
    await prisma.pmocConfiguracao.deleteMany({});
    const c = (await documento.carregarDocumento({ id: "p1", empresaId: "e1" }, AGORA))!;
    expect(c.dados.diasAvisoLaudo).toBe(30);
  });
});
