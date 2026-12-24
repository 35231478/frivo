/**
 * Relatório único, passo (e) (plano aprovado pelo Edione em 21/12, linha 4): o PDF do servidor passa a ser o da OS, um
 * só. Rota real, Prisma real, PostgreSQL real:
 *  - o SQL de produção (prisma/sql/2027-06-24_relatorio_os_pdfs.sql) rodado DUAS vezes: tabela, índices, FK em cascata;
 *  - /relatorio/os/<token>/pdf: cada atividade concluída é uma seção, com o número dela na OS ("Atividade 2 de 3"); a
 *    que não concluiu fica de fora; o aceite e a verificação (o código do link da OS) saem uma vez, no fim; baixa como
 *    "Relatório OS-….pdf";
 *  - o link antigo do PDF da atividade leva ao PDF da OS (com as etapas do botão);
 *  - armazenamento ligado: guarda uma vez, o segundo pedido reaproveita; outra atividade concluiu, gera outro e apaga o
 *    anterior; sem a tabela (antes do SQL rodar), sai gerado na hora, sem guardar;
 *  - token errado, o relatório da medição completa: 404; OS cancelada: 410; outra empresa: só o dela.
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/frivo_teste npx vitest run tests/unit/relatorio-pdf-unico-pg
 */
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { definirArmazenamento } from "@/lib/arquivos/armazenamento";
import { armazenamentoEmMemoria } from "@/lib/arquivos/memoria";
import { codigoVerificacao } from "@/lib/relatorio-atividade-link";
import { comoDataUrl, fotoFicticia, imagensDoPdf } from "./r1-pdf-util";
import { textoDoPdf } from "./pmoc-pdf-util";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_pdf_unico_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO_SQL = path.join(RAIZ, "prisma/sql/2027-06-24_relatorio_os_pdfs.sql");
vi.setConfig({ testTimeout: 180_000 });

describe.skipIf(!URL_PG)("SQL de produção: relatorio_os_pdfs (PostgreSQL real)", () => {
  const SCH = `${SCHEMA}_sql`;
  const psql = (args: string[]) => execFileSync("psql", [URL_PG!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${SCH} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
  const sql = (q: string) => psql(["-c", q]);
  const linha = (id: string, rel: string) => `INSERT INTO "relatorio_os_pdfs" ("id", "empresa_id", "relatorio_id", "chave_arquivo", "versao", "tamanho", "atualizado_em") VALUES ('${id}', 'e1', '${rel}', 'k', 'v', 1, now())`;
  beforeAll(() => {
    execFileSync("psql", [URL_PG!, "-v", "ON_ERROR_STOP=1", "-q", "-c", `DROP SCHEMA IF EXISTS ${SCH} CASCADE; CREATE SCHEMA ${SCH};`]);
    sql(`CREATE TABLE "relatorios_os" ("id" TEXT PRIMARY KEY, "numero" TEXT NOT NULL); INSERT INTO "relatorios_os" VALUES ('r1', 'REL-1'), ('r2', 'REL-2');`);
    psql(["-f", ARQUIVO_SQL]);
    sql(linha("p1", "r1"));
    psql(["-f", ARQUIVO_SQL]); // 2ª rodada: nada muda, nada duplica
  });
  afterAll(() => { execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCH} CASCADE;`]); });

  it("cria a tabela (um por relatório, índices, FK em cascata), rodar de novo não muda nada, e a tabela de antes fica", () => {
    expect(sql(`SELECT string_agg(column_name || ':' || is_nullable, ',' ORDER BY ordinal_position) FROM information_schema.columns WHERE table_schema = '${SCH}' AND table_name = 'relatorio_os_pdfs'`))
      .toBe("id:NO,empresa_id:NO,relatorio_id:NO,chave_arquivo:NO,versao:NO,tamanho:NO,criado_em:NO,atualizado_em:NO");
    expect(sql(`SELECT string_agg(indexname, ',' ORDER BY indexname) FROM pg_indexes WHERE schemaname = '${SCH}' AND tablename = 'relatorio_os_pdfs'`))
      .toBe("relatorio_os_pdfs_chave_arquivo_idx,relatorio_os_pdfs_empresa_id_idx,relatorio_os_pdfs_pkey,relatorio_os_pdfs_relatorio_id_key");
    expect(sql(`SELECT count(*) FROM pg_constraint WHERE conrelid = '${SCH}.relatorio_os_pdfs'::regclass AND contype = 'f'`)).toBe("1");
    expect(sql(`SELECT count(*) FROM "relatorio_os_pdfs"`)).toBe("1");
    expect(() => sql(linha("p2", "r1"))).toThrow(); // um por relatório
    expect(() => sql(linha("p3", "zz"))).toThrow(); // só de relatório que existe
    expect(sql(`SELECT string_agg(column_name, ',' ORDER BY ordinal_position) FROM information_schema.columns WHERE table_schema = '${SCH}' AND table_name = 'relatorios_os'`)).toBe("id,numero");
    sql(`DELETE FROM "relatorios_os" WHERE "id" = 'r1'`);
    expect(sql(`SELECT count(*) FROM "relatorio_os_pdfs"`)).toBe("0");
  });
});

describe.skipIf(!URL_PG)("o PDF do relatório da OS, um só (PostgreSQL real)", () => {
  let prisma: any;
  const tokenDaAtividade = async (id: string) => (await prisma.atividadeOs.findUnique({ where: { id }, select: { tokenRelatorio: true } })).tokenRelatorio as string;
  const tokenDaOs = async (osId: string) => (await prisma.relatorioOs.findFirst({ where: { ordemServicoId: osId, escopo: "GERAL" }, select: { tokenPublico: true } })).tokenPublico as string;

  async function pdfOs(token: string, extra = "") {
    const mod = await import("@/app/(publico)/relatorio/os/[token]/pdf/route");
    return mod.GET(new NextRequest(`http://localhost/relatorio/os/${token}/pdf${extra}`), { params: Promise.resolve({ token }) });
  }
  async function pdfAtividade(id: string, t: string, extra = "") {
    const mod = await import("@/app/(publico)/relatorio/atividade/[id]/pdf/route");
    return mod.GET(new NextRequest(`http://localhost/relatorio/atividade/${id}/pdf?t=${t}${extra}`), { params: Promise.resolve({ id }) });
  }
  const texto = async (r: Response) => textoDoPdf(new Uint8Array(await r.arrayBuffer()));

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    const foto = comoDataUrl(await fotoFicticia(1200, 900, 7));

    for (const e of ["e1", "e2"]) {
      await prisma.empresa.create({ data: { id: e, nome: e === "e1" ? "Polar Clima" : "Outra Refrigeração", cnpj: e === "e1" ? "12.345.678/0001-90" : "98.765.432/0001-10", email: `${e}@x.com` } });
      await prisma.configuracao.create({ data: { empresaId: e } });
      await prisma.usuario.create({ data: { id: `u${e}`, empresaId: e, nome: "Ana", email: `ana@${e}.com`, senha: "x" } });
      await prisma.tecnico.create({ data: { id: `t${e}`, empresaId: e, nome: "Rafael Moura", cpf: e, telefone: "1", email: `rafael@${e}.com` } });
      await prisma.cliente.create({ data: { id: `c${e}`, empresaId: e, nome: "Colégio Exemplo", cpfCnpj: `1234567800019${e === "e1" ? 1 : 2}` } });
      await prisma.unidade.create({ data: { id: `un${e}`, empresaId: e, clienteId: `c${e}`, nome: "Bloco A" } });
    }
    await prisma.ordemServico.createMany({ data: [
      { id: "os1", empresaId: "e1", numero: "OS-1287", clienteId: "ce1", unidadeId: "une1", criadoPorId: "ue1", descricao: "Higienização", status: "EM_ANDAMENTO" },
      { id: "os2", empresaId: "e2", numero: "OS-1287", clienteId: "ce2", unidadeId: "une2", criadoPorId: "ue2", descricao: "Preventiva", status: "CONCLUIDA" },
      { id: "osX", empresaId: "e1", numero: "OS-1300", clienteId: "ce1", unidadeId: "une1", criadoPorId: "ue1", descricao: "Cancelada", status: "EM_ANDAMENTO" },
    ] });
    const eq = (id: string, e: string, nome: string) => ({ id, empresaId: e, unidadeId: `un${e}`, tipo: "AR_CONDICIONADO_SPLIT", marca: "Daikin", modelo: "FTXS", nome });
    await prisma.equipamento.createMany({ data: [eq("q1", "e1", "Split sala 1"), eq("q2", "e1", "Split sala 2"), eq("qB", "e2", "Split da outra")] });
    const dia = (d: number) => new Date(Date.UTC(2026, 11, d, 13));
    await prisma.atividadeOs.createMany({ data: [
      { id: "a1", empresaId: "e1", ordemServicoId: "os1", titulo: "Coordenação", tecnicoId: "te1", status: "CONCLUIDA", criadoEm: dia(18), concluidaEm: dia(19) },
      { id: "a2", empresaId: "e1", ordemServicoId: "os1", titulo: "Higienização química", tecnicoId: "te1", status: "CONCLUIDA", criadoEm: dia(19), concluidaEm: dia(20) },
      { id: "a3", empresaId: "e1", ordemServicoId: "os1", titulo: "Retorno de vistoria", tecnicoId: "te1", status: "AGENDADA", criadoEm: dia(20) },
      { id: "b1", empresaId: "e2", ordemServicoId: "os2", titulo: "Preventiva da outra", tecnicoId: "te2", status: "CONCLUIDA", criadoEm: dia(18), concluidaEm: dia(19) },
      { id: "x1", empresaId: "e1", ordemServicoId: "osX", titulo: "Visita da cancelada", tecnicoId: "te1", status: "CONCLUIDA", criadoEm: dia(18), concluidaEm: dia(19) },
    ] });
    await prisma.atividadeEquipamento.createMany({ data: [
      { atividadeId: "a1", equipamentoId: "q1", feito: true, feitoEm: dia(19) },
      { atividadeId: "a2", equipamentoId: "q2", feito: true, feitoEm: dia(20) },
      { atividadeId: "b1", equipamentoId: "qB", feito: true, feitoEm: dia(19) },
    ] });
    await prisma.fotoAtendimento.createMany({ data: [
      { id: "f1", empresaId: "e1", atividadeId: "a1", equipamentoId: "q1", url: foto, momento: "ANTES" },
      { id: "f2", empresaId: "e1", atividadeId: "a2", equipamentoId: "q2", url: foto, momento: "DEPOIS" },
    ] });
    const { gerarRelatoriosDaOs } = await import("@/lib/relatorio-server");
    for (const [os, e] of [["os1", "e1"], ["os2", "e2"], ["osX", "e1"]]) await gerarRelatoriosDaOs(os, e);
    await prisma.ordemServico.update({ where: { id: "osX" }, data: { status: "CANCELADA" } });
    await prisma.relatorioOs.create({ data: { empresaId: "e1", ordemServicoId: "os1", numero: "REL-MED", tipo: "MANUTENCAO", escopo: "MEDICAO_COMPLETA", mesReferencia: 12, anoReferencia: 2026, tokenPublico: "tok-med" } });
  }, 300_000);
  afterEach(() => definirArmazenamento(undefined));
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`]);
  });

  it("uma seção por atividade concluída, com o número dela na OS; o fecho e o código do link da OS uma vez, no fim", async () => {
    const token = await tokenDaOs("os1");
    const r = await pdfOs(token);
    expect(r.status).toBe(200);
    expect(r.headers.get("content-type")).toBe("application/pdf");
    expect(decodeURIComponent(r.headers.get("content-disposition")!)).toContain("attachment; filename=\"relatorio.pdf\"; filename*=UTF-8''Relatório OS-1287.pdf");
    const t = await texto(r);
    expect(t).toContain("Atividade 1 de 3 · Coordenação");
    expect(t).toContain("Atividade 2 de 3 · Higienização química");
    expect(t).not.toContain("Atividade 3 de 3");
    expect(t).not.toContain("Retorno de vistoria");
    for (const nome of ["Split sala 1", "Split sala 2"]) expect(t).toContain(nome);
    expect(t.split("Confira o original").length - 1).toBe(1);
    expect(t).toContain(`Código de verificação ${codigoVerificacao(token)}`);
    expect(t).not.toContain("REL-");
    // imprimir: o mesmo PDF, aberto no leitor
    expect((await pdfOs(token, "?imprimir=1")).headers.get("content-disposition")).toMatch(/^inline;/);
  });

  it("o link antigo do PDF da atividade leva ao PDF da OS, com as etapas do botão", async () => {
    const token = await tokenDaOs("os1");
    for (const a of ["a1", "a2"]) {
      const r = await pdfAtividade(a, await tokenDaAtividade(a), "&etapa=estado");
      expect(r.status).toBe(307);
      expect(r.headers.get("location")).toBe(`http://localhost/relatorio/os/${token}/pdf?etapa=estado`);
    }
    // a que ainda não concluiu também vai ao da OS (como a página dela, desde o passo c): a seção entra quando concluir
    expect((await pdfAtividade("a3", await tokenDaAtividade("a3"))).headers.get("location")).toBe(`http://localhost/relatorio/os/${token}/pdf`);
  });

  it("guarda uma vez; o segundo pedido reaproveita; outra atividade concluiu, gera outro e apaga o anterior", async () => {
    const m = armazenamentoEmMemoria();
    definirArmazenamento(m);
    const token = await tokenDaOs("os1");
    expect(await (await pdfOs(token, "?etapa=estado")).json()).toEqual({ guardado: false });
    expect(await (await pdfOs(token, "?etapa=preparar")).json()).toEqual({ pronto: true });
    expect(await (await pdfOs(token, "?etapa=estado")).json()).toEqual({ guardado: true });
    const rel = await prisma.relatorioOs.findFirst({ where: { ordemServicoId: "os1", escopo: "GERAL" } });
    const primeira = await prisma.relatorioOsPdf.findUnique({ where: { relatorioId: rel.id } });
    expect(primeira.chaveArquivo.startsWith("e1/relatorio-pdf/")).toBe(true);
    expect((await pdfOs(token)).status).toBe(200);
    expect([...m.arquivos.keys()]).toEqual([primeira.chaveArquivo]); // nada novo gravado

    await prisma.atividadeOs.update({ where: { id: "a3" }, data: { status: "CONCLUIDA", concluidaEm: new Date(Date.UTC(2026, 11, 21, 13)) } });
    expect(await (await pdfOs(token, "?etapa=estado")).json()).toEqual({ guardado: false });
    const t = await texto(await pdfOs(token));
    expect(t).toContain("Atividade 3 de 3 · Retorno de vistoria");
    const segunda = await prisma.relatorioOsPdf.findUnique({ where: { relatorioId: rel.id } });
    expect(segunda.chaveArquivo).not.toBe(primeira.chaveArquivo);
    expect([...m.arquivos.keys()]).toEqual([segunda.chaveArquivo]); // o anterior apagado, nenhum órfão
    await prisma.atividadeOs.update({ where: { id: "a3" }, data: { status: "AGENDADA", concluidaEm: null } });
  });

  it("sem a tabela (antes do SQL rodar): sai gerado na hora, sem guardar nada", async () => {
    const m = armazenamentoEmMemoria();
    definirArmazenamento(m);
    await prisma.$executeRawUnsafe(`ALTER TABLE "relatorio_os_pdfs" RENAME TO "relatorio_os_pdfs_fora"`);
    try {
      const token = await tokenDaOs("os1");
      expect(await (await pdfOs(token, "?etapa=estado")).json()).toEqual({ guardado: false });
      expect(await (await pdfOs(token, "?etapa=preparar")).json()).toEqual({ pronto: true });
      const r = await pdfOs(token);
      expect(r.status).toBe(200);
      expect(await texto(r)).toContain("Atividade 2 de 3 · Higienização química");
      expect([...m.arquivos.keys()]).toEqual([]);
    } finally {
      await prisma.$executeRawUnsafe(`ALTER TABLE "relatorio_os_pdfs_fora" RENAME TO "relatorio_os_pdfs"`);
    }
  });

  it("a descrição, a observação da OS e o formulário da atividade (com a foto dele) saem no PDF; o Privado e o de outra empresa, não", async () => {
    const token = await tokenDaOs("os1"), bytes = async () => new Uint8Array(await (await pdfOs(token)).arrayBuffer());
    const antes = (await imagensDoPdf(await bytes())).length;
    const foto = comoDataUrl(await fotoFicticia(800, 600, 11));
    for (const [id, e, nome] of [["fPub", "e1", "Levantamento"], ["fPriv", "e1", "Conferência interna"], ["fOutra", "e2", "Ficha da outra"]])
      await prisma.formularioTemplate.create({ data: { id, empresaId: e, nome, campos: { create: [{ id: `${id}T`, label: `Campo ${nome}`, tipo: "TEXTO_CURTO", ordem: 0 }, { id: `${id}F`, label: `Foto ${nome}`, tipo: "FOTO", ordem: 1 }] } } });
    await prisma.atividadeResposta.createMany({ data: [
      { atividadeId: "a2", formularioId: "fPub", campoId: "fPubT", resposta: "180 m² de área" }, { atividadeId: "a2", formularioId: "fPub", campoId: "fPubF", arquivoUrl: foto },
      { atividadeId: "a2", formularioId: "fPriv", campoId: "fPrivT", resposta: "margem de 30%" }, { atividadeId: "b1", formularioId: "fOutra", campoId: "fOutraT", resposta: "dado da outra" },
    ] });
    await prisma.osFormularioEstado.create({ data: { empresaId: "e1", ordemServicoId: "os1", chave: "fat:a2:fPriv", privado: true } });
    await prisma.ordemServico.update({ where: { id: "os1" }, data: { observacoes: "Acesso pela portaria 2." } });
    const b = await bytes(), t = await textoDoPdf(b);
    for (const s of ["Descrição do serviço", "Formulário da atividade", "Campo Levantamento", "180 m² de área", "Acesso pela portaria 2."]) expect(t).toContain(s);
    expect(t.indexOf("180 m² de área")).toBeGreaterThan(t.indexOf("Atividade 2 de 3"));
    for (const s of ["Conferência interna", "margem de 30%", "dado da outra"]) expect(t).not.toContain(s);
    expect((await imagensDoPdf(b)).length).toBe(antes + 1);
  });

  it("token errado e o relatório da medição completa: 404; OS cancelada: 410; outra empresa: só o dela", async () => {
    expect((await pdfOs("x".repeat(36))).status).toBe(404);
    expect((await pdfOs("tok-med")).status).toBe(404);
    expect((await pdfOs(await tokenDaOs("osX"))).status).toBe(410);
    const t = await texto(await pdfOs(await tokenDaOs("os2")));
    expect(t).toContain("Outra Refrigeração");
    expect(t).toContain("Preventiva da outra");
    expect(t).not.toContain("Polar Clima");
    expect(t).not.toContain("Coordenação");
  });
});
