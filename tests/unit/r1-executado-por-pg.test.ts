/**
 * R1 "EXECUTADO POR" no PostgreSQL real (dados fictícios):
 *
 * 1. O SQL de produção (prisma/sql/2027-04-12_tecnico_assinatura.sql) num schema com `tecnicos` como está HOJE,
 *    rodado DUAS vezes: as colunas novas nascem vazias (nenhum dado existente muda), a tabela do histórico e os
 *    gatilhos existem uma vez só; trocar a assinatura grava o histórico e o instante; mudar outra coluna, ou gravar
 *    a mesma assinatura, não; remover também entra no histórico; o arquivo não tem UPDATE/DELETE de dados.
 *
 * 2. O sistema inteiro (prisma db push + o mesmo SQL por cima, como em produção):
 *    - a ficha do escritório grava a assinatura (Equipes › gerenciar; sem a permissão, 403; colaborador de outra
 *      empresa, a mesma 404 do inexistente e nada muda); armazenamento desligado: no banco; ligado: a chave;
 *    - CONGELAMENTO: a assinatura do relatório é a da conclusão; trocar depois não muda; concluído antes de existir
 *      assinatura sai sem ela (rubrica); remover vale só para o que for concluído depois;
 *    - dois técnicos, dois blocos (responsável + equipe, sem repetir); a OS junta os técnicos das atividades e deixa
 *      a cancelada de fora; outra empresa não enxerga nada;
 *    - a configuração "Executado por" desligada some do relatório da atividade e do PDF dele (rota pública).
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/r1-executado-por-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais } from "@/lib/permissoes";
import { CONFIG_RELATORIO_PADRAO } from "@/lib/relatorio-os/config";
import { definirArmazenamento } from "@/lib/arquivos/armazenamento";
import { armazenamentoEmMemoria } from "@/lib/arquivos/memoria";
import { textoDoPdf } from "./pmoc-pdf-util";

const URL_PG = process.env.PG_TESTE_URL;
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-04-12_tecnico_assinatura.sql");
vi.setConfig({ testTimeout: 60_000 });

const h = vi.hoisted(() => ({ sessao: null as any }));
// Relatório único (e): o PDF da atividade leva ao da OS; aqui segue conferindo o PDF de uma atividade (o gerador de cada seção)
vi.mock("@/lib/relatorio-os/destino-unico-server", async (orig) => ({ ...(await orig<object>()), destinoDoLinkDaAtividade: async () => null }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => h.sessao) }));

async function assinaturaPng(y = 80): Promise<string> {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="110"><path d="M10 ${y} C 60 10, 90 100, 140 40 S 220 90, 300 30" stroke="#1f2937" stroke-width="5" fill="none"/></svg>`;
  return `data:image/png;base64,${(await sharp(Buffer.from(svg)).png().toBuffer()).toString("base64")}`;
}

/* ───────── 1. O SQL puro ───────── */
describe.skipIf(!URL_PG)("SQL de produção: assinatura do técnico (PostgreSQL real)", () => {
  const SCHEMA = `teste_r1_assinatura_sql_${process.pid}`;
  const psql = (args: string[]) => execFileSync("psql", [URL_PG!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
  const sql = (q: string) => psql(["-c", q]);
  const rodar = () => psql(["-f", ARQUIVO]);

  beforeAll(() => {
    execFileSync("psql", [URL_PG!, "-v", "ON_ERROR_STOP=1", "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`]);
    sql(`
      CREATE TABLE "empresas" ("id" TEXT PRIMARY KEY);
      CREATE TABLE "tecnicos" ("id" TEXT PRIMARY KEY, "empresa_id" TEXT NOT NULL REFERENCES "empresas"("id") ON DELETE CASCADE, "nome" TEXT NOT NULL,
        "crea" TEXT, "atualizado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP);
      INSERT INTO "empresas" VALUES ('e1'), ('e2');
      INSERT INTO "tecnicos" ("id", "empresa_id", "nome", "crea") VALUES ('t1', 'e1', 'Rafael Moura', 'SP-506'), ('t2', 'e2', 'Joana Prado', NULL);
    `);
    rodar();
    rodar(); // a segunda vez não muda nada nem duplica
  });
  afterAll(() => { execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`]); });

  it("colunas novas vazias, histórico vazio, gatilhos uma vez só: nenhum dado existente mudou", () => {
    expect(sql(`SELECT string_agg(column_name || ':' || is_nullable, ',' ORDER BY column_name) FROM information_schema.columns WHERE table_schema = '${SCHEMA}' AND table_name = 'tecnicos' AND column_name LIKE 'assinatura%'`))
      .toBe("assinatura_chave:YES,assinatura_em:YES,assinatura_url:YES");
    expect(sql(`SELECT "id" || '|' || "nome" || '|' || COALESCE("crea", '-') || '|' || COALESCE("assinatura_url", '-') || COALESCE("assinatura_chave", '-') FROM "tecnicos" ORDER BY "id"`))
      .toBe("t1|Rafael Moura|SP-506|--\nt2|Joana Prado|-|--");
    expect(sql(`SELECT count(*) FROM "tecnico_assinaturas"`)).toBe("0");
    expect(sql(`SELECT count(*) FROM pg_trigger WHERE tgrelid = '${SCHEMA}.tecnicos'::regclass AND NOT tgisinternal`)).toBe("2");
    expect(sql(`SELECT count(*) FROM pg_indexes WHERE schemaname = '${SCHEMA}' AND tablename = 'tecnico_assinaturas'`)).toBe("3"); // pkey + (tecnico, criado_em) + empresa
  });

  it("trocar a assinatura grava o histórico com o mesmo instante; outra coluna ou o mesmo valor, não; remover também entra", () => {
    sql(`UPDATE "tecnicos" SET "assinatura_url" = 'data:image/png;base64,UM' WHERE "id" = 't1'`);
    expect(sql(`SELECT count(*) FROM "tecnico_assinaturas" WHERE "tecnico_id" = 't1' AND "empresa_id" = 'e1' AND "url" = 'data:image/png;base64,UM'`)).toBe("1");
    expect(sql(`SELECT (t."assinatura_em" = h."criado_em")::text FROM "tecnicos" t JOIN "tecnico_assinaturas" h ON h."tecnico_id" = t."id" WHERE t."id" = 't1'`)).toBe("true");
    sql(`UPDATE "tecnicos" SET "nome" = 'Rafael Moura da Silva' WHERE "id" = 't1'`);
    sql(`UPDATE "tecnicos" SET "assinatura_url" = 'data:image/png;base64,UM' WHERE "id" = 't1'`);
    expect(sql(`SELECT count(*) FROM "tecnico_assinaturas"`)).toBe("1");
    sql(`UPDATE "tecnicos" SET "assinatura_url" = NULL, "assinatura_chave" = 'e1/assinatura-tecnico/2027/04/ab.png' WHERE "id" = 't1'`);
    sql(`UPDATE "tecnicos" SET "assinatura_url" = NULL, "assinatura_chave" = NULL WHERE "id" = 't1'`);
    expect(sql(`SELECT string_agg(COALESCE("url", '-') || '|' || COALESCE("chave", '-'), ',' ORDER BY "criado_em") FROM "tecnico_assinaturas" WHERE "tecnico_id" = 't1'`))
      .toBe("data:image/png;base64,UM|-,-|e1/assinatura-tecnico/2027/04/ab.png,-|-");
    // o instante do histórico é do banco, em ordem
    expect(sql(`SELECT bool_and("criado_em" IS NOT NULL) FROM "tecnico_assinaturas"`)).toBe("t");
  });

  it("colaborador novo já com assinatura entra no histórico; sem assinatura, não", () => {
    sql(`INSERT INTO "tecnicos" ("id", "empresa_id", "nome", "assinatura_url") VALUES ('t3', 'e2', 'Bruno Teixeira', 'data:image/png;base64,DOIS')`);
    sql(`INSERT INTO "tecnicos" ("id", "empresa_id", "nome") VALUES ('t4', 'e2', 'Sem Assinatura')`);
    expect(sql(`SELECT string_agg("tecnico_id" || '|' || "empresa_id", ',') FROM "tecnico_assinaturas" WHERE "tecnico_id" IN ('t3', 't4')`)).toBe("t3|e2");
    expect(sql(`SELECT ("assinatura_em" IS NOT NULL)::text || ',' || ("assinatura_em" IS NULL)::text FROM "tecnicos" WHERE "id" = 't3'`)).toBe("true,false");
  });

  it("o arquivo é aditivo: nenhum UPDATE, DELETE, DROP de tabela/coluna nem enum", () => {
    const texto = readFileSync(ARQUIVO, "utf8").split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
    expect(texto).not.toMatch(/^\s*(UPDATE|DELETE)\b/im);
    expect(texto).not.toMatch(/DROP\s+(TABLE|COLUMN|TYPE)/i);
    expect(texto).not.toMatch(/ALTER\s+TYPE|CREATE\s+TYPE/i);
    expect(texto).toMatch(/^BEGIN;/m);
    expect(texto).toMatch(/^COMMIT;/m);
  });
});

/* ───────── 2. O sistema ───────── */
describe.skipIf(!URL_PG)("Executado por: ficha, congelamento, relatório e PDF (PostgreSQL real)", () => {
  const SCHEMA = `teste_r1_executado_${process.pid}`;
  let prisma: any;

  async function rota(caminho: string, metodo: string, corpo?: unknown, params: Record<string, string> = {}, url = "https://app.exemplo.com/x") {
    const mod = await import(/* @vite-ignore */ `@/app/${caminho}/route`);
    const req = new NextRequest(url, { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
    const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
    const buf = new Uint8Array(await res.arrayBuffer());
    const texto = Buffer.from(buf).toString("utf8");
    return { status: res.status, bytes: buf, tipo: res.headers.get("content-type"), json: (() => { try { return JSON.parse(texto); } catch { return null; } })(), texto };
  }
  const ADMIN = { id: "uAdmin", name: "Admin", email: "admin@clima.exemplo", empresaId: "e1", empresaNome: "x", role: "ADMIN", permissoes: permissoesTotais(), tecnicoId: null };
  const exec = async () => import("@/lib/relatorio-os/executado-por-server");
  const historico = () => prisma.tecnicoAssinatura.findMany({ where: { tecnicoId: "t1" }, orderBy: { criadoEm: "asc" } });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    // como em produção: o SQL roda por cima do que já existe (as colunas e a tabela vêm do schema; os gatilhos, daqui)
    execFileSync("psql", [URL_PG!, "-v", "ON_ERROR_STOP=1", "-q", "-f", ARQUIVO], { env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA}` }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    definirArmazenamento(null);

    for (const e of ["e1", "e2"]) await prisma.empresa.create({ data: { id: e, nome: `Clima ${e} (fictícia)`, cnpj: `12.345.678/000${e === "e1" ? 1 : 2}-90`, email: `${e}@x.test` } });
    await prisma.usuario.create({ data: { id: "uAdmin", empresaId: "e1", nome: "Admin", email: "admin@clima.exemplo", senha: "x", role: "ADMIN" } });
    await prisma.cargo.create({ data: { id: "cg1", empresaId: "e1", nome: "Técnico de refrigeração" } });
    await prisma.tecnico.createMany({ data: [
      { id: "t1", empresaId: "e1", nome: "Rafael Moura da Silva", cpf: "1", telefone: "1", crea: "SP-506", cargoId: "cg1", especialidades: [] },
      { id: "t2", empresaId: "e1", nome: "Joana Prado Lima", cpf: "2", telefone: "1", especialidades: [] },
      { id: "t3", empresaId: "e1", nome: "Bruno Teixeira", cpf: "3", telefone: "1", especialidades: [] },
      { id: "tX", empresaId: "e2", nome: "Outro Técnico", cpf: "4", telefone: "1", especialidades: [] },
    ] });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Hospital Fictício", cpfCnpj: "44.555.666/0001-77" } });
    await prisma.ordemServico.create({ data: { id: "os1", empresaId: "e1", numero: "OS-901", clienteId: "c1", criadoPorId: "uAdmin", descricao: "Preventiva", status: "CONCLUIDA" } });
    // a0: concluída ANTES de existir qualquer assinatura (ontem)
    await prisma.atividadeOs.create({ data: { id: "a0", empresaId: "e1", ordemServicoId: "os1", titulo: "Visita antiga", status: "CONCLUIDA", tecnicoId: "t1", concluidaEm: new Date(Date.now() - 86_400_000) } });
    h.sessao = { user: ADMIN };
  }, 180_000);
  afterAll(async () => {
    definirArmazenamento(undefined);
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("a ficha: sem a permissão de editar colaborador, 403; de outra empresa, 404 e nada muda; assinatura inválida, 400", async () => {
    const png = await assinaturaPng();
    h.sessao = { user: { ...ADMIN, role: "OPERADOR", permissoes: montarPermissoes({ equipes: ["visualizar"] }) } };
    expect((await rota("api/tecnicos/[id]/assinatura", "PUT", { assinatura: png }, { id: "t1" })).status).toBe(403);
    expect((await rota("api/tecnicos/[id]/assinatura", "DELETE", undefined, { id: "t1" })).status).toBe(403);
    h.sessao = { user: ADMIN };
    const alheio = await rota("api/tecnicos/[id]/assinatura", "PUT", { assinatura: png }, { id: "tX" });
    expect(alheio.status).toBe(404);
    expect((await prisma.tecnico.findUnique({ where: { id: "tX" } })).assinaturaUrl).toBeNull();
    expect((await rota("api/tecnicos/[id]/assinatura", "PUT", { assinatura: "data:image/png;base64,curta" }, { id: "t1" })).status).toBe(400);
    expect(await prisma.tecnicoAssinatura.count()).toBe(0);
  });

  let primeira = "";
  it("grava (armazenamento desligado: no banco), com o instante e o histórico", async () => {
    primeira = await assinaturaPng(80);
    const r = await rota("api/tecnicos/[id]/assinatura", "PUT", { assinatura: primeira }, { id: "t1" });
    expect(r.status, r.texto).toBe(200);
    expect(r.json.assinatura).toBe(primeira);
    const t = await prisma.tecnico.findUnique({ where: { id: "t1" } });
    expect([t.assinaturaUrl === primeira, t.assinaturaChave, !!t.assinaturaEm]).toEqual([true, null, true]);
    const hs = await historico();
    expect(hs).toHaveLength(1);
    expect([hs[0].empresaId, hs[0].url === primeira, hs[0].criadoEm.getTime()]).toEqual(["e1", true, t.assinaturaEm.getTime()]);
  });

  it("dois técnicos, dois blocos; o concluído antes de existir assinatura sai sem ela; o sem assinatura, rubrica", async () => {
    await prisma.atividadeOs.create({ data: {
      id: "a1", empresaId: "e1", ordemServicoId: "os1", titulo: "Preventiva", status: "CONCLUIDA", tecnicoId: "t1", concluidaEm: new Date(Date.now() + 1000),
      tecnicosEquipe: { create: [{ tecnicoId: "t1" }, { tecnicoId: "t2" }] },
    } });
    const { executadoPorDaAtividade } = await exec();
    const a1 = await executadoPorDaAtividade("a1", "e1");
    expect(a1.map((e) => [e.nome, e.funcao, e.registro, !!e.assinatura])).toEqual([
      ["Rafael Moura da Silva", "Técnico de refrigeração", "CREA SP-506", true],
      ["Joana Prado Lima", "Técnico de campo", null, false],
    ]);
    expect(a1[0].assinatura).toBe(primeira);
    const a0 = await executadoPorDaAtividade("a0", "e1");
    expect(a0.map((e) => [e.nome, e.assinatura])).toEqual([["Rafael Moura da Silva", null]]);
  });

  it("CONGELADA: trocar a assinatura depois da conclusão não muda o relatório; o concluído depois usa a nova", async () => {
    await new Promise((r) => setTimeout(r, 1100)); // passa da conclusão da a1
    const nova = await assinaturaPng(20);
    expect((await rota("api/tecnicos/[id]/assinatura", "PUT", { assinatura: nova }, { id: "t1" })).status).toBe(200);
    expect(await historico()).toHaveLength(2);
    const { executadoPorDaAtividade } = await exec();
    expect((await executadoPorDaAtividade("a1", "e1"))[0].assinatura).toBe(primeira);
    await prisma.atividadeOs.create({ data: { id: "a2", empresaId: "e1", ordemServicoId: "os1", titulo: "Corretiva", status: "CONCLUIDA", tecnicoId: "t1", concluidaEm: new Date(Date.now() + 1000) } });
    expect((await executadoPorDaAtividade("a2", "e1"))[0].assinatura).toBe(nova);
  });

  it("o relatório da OS: cada técnico uma vez, a cancelada fica de fora, a data é a conclusão mais recente dele; outra empresa não vê", async () => {
    await prisma.atividadeOs.create({ data: { id: "a3", empresaId: "e1", ordemServicoId: "os1", titulo: "Cancelada", status: "CANCELADA", tecnicoId: "t3" } });
    const { executadoPorDaOs, executadoPorDoToken } = await exec();
    const os = await executadoPorDaOs("os1", "e1");
    expect(os.map((e) => e.tecnicoId)).toEqual(["t1", "t2"]);
    const a2 = await prisma.atividadeOs.findUnique({ where: { id: "a2" } });
    expect(os[0].concluidoEm?.getTime()).toBe(a2.concluidaEm.getTime());
    expect(await executadoPorDaOs("os1", "e2")).toEqual([]);
    await prisma.relatorioOs.create({ data: { id: "rel1", empresaId: "e1", ordemServicoId: "os1", escopo: "GERAL", numero: "REL-1", mesReferencia: 12, anoReferencia: 2026, tokenPublico: "tok-r1-ficticio" } });
    expect((await executadoPorDoToken("tok-r1-ficticio")).map((e) => e.tecnicoId)).toEqual(["t1", "t2"]);
    expect(await executadoPorDoToken("tok-errado")).toEqual([]);
  });

  it("armazenamento LIGADO: a assinatura vai para lá (só a chave no banco e no histórico) e o relatório a lê de volta", async () => {
    const mem = armazenamentoEmMemoria();
    definirArmazenamento(mem);
    try {
      await new Promise((r) => setTimeout(r, 50));
      const terceira = await assinaturaPng(50);
      const r = await rota("api/tecnicos/[id]/assinatura", "PUT", { assinatura: terceira }, { id: "t2" });
      expect(r.status, r.texto).toBe(200);
      const t = await prisma.tecnico.findUnique({ where: { id: "t2" } });
      expect(t.assinaturaUrl).toBeNull();
      expect(t.assinaturaChave).toMatch(/^e1\/assinatura-tecnico\/\d{4}\/\d{2}\/[0-9a-f]{32}\.png$/);
      expect(mem.arquivos.has(t.assinaturaChave)).toBe(true);
      const h2 = await prisma.tecnicoAssinatura.findFirst({ where: { tecnicoId: "t2" } });
      expect([h2.url, h2.chave]).toEqual([null, t.assinaturaChave]);
      await prisma.atividadeOs.create({ data: { id: "a4", empresaId: "e1", ordemServicoId: "os1", titulo: "Visita 4", status: "CONCLUIDA", tecnicoId: "t2", concluidaEm: new Date(Date.now() + 1000) } });
      const { executadoPorDaAtividade } = await exec();
      expect((await executadoPorDaAtividade("a4", "e1"))[0].assinatura).toBe(terceira);
      // a de antes (a1, Joana sem assinatura na época) continua sem
      expect((await executadoPorDaAtividade("a1", "e1"))[1].assinatura).toBeNull();
    } finally { definirArmazenamento(null); }
  });

  it("remover vale só para o que for concluído depois", async () => {
    await new Promise((r) => setTimeout(r, 1100));
    expect((await rota("api/tecnicos/[id]/assinatura", "DELETE", undefined, { id: "t1" }, "https://app.exemplo.com/x")).status).toBe(200);
    const t = await prisma.tecnico.findUnique({ where: { id: "t1" } });
    expect([t.assinaturaUrl, t.assinaturaChave]).toEqual([null, null]);
    const hs = await historico();
    expect(hs.map((x: any) => [x.url ? "url" : null, x.chave])).toEqual([["url", null], ["url", null], [null, null]]);
    await prisma.atividadeOs.create({ data: { id: "a5", empresaId: "e1", ordemServicoId: "os1", titulo: "Visita 5", status: "CONCLUIDA", tecnicoId: "t1", concluidaEm: new Date(Date.now() + 1000) } });
    const { executadoPorDaAtividade } = await exec();
    expect((await executadoPorDaAtividade("a5", "e1"))[0].assinatura).toBeNull();
    expect((await executadoPorDaAtividade("a1", "e1"))[0].assinatura).toBe(primeira);
  });

  it("o PDF público da atividade: o 'Responsável técnico' (R18) com a função e o registro de quem executou; com a seção desligada, só o nome do técnico", async () => {
    const { tokenRelatorio } = await prisma.atividadeOs.findUnique({ where: { id: "a1" }, select: { tokenRelatorio: true } });
    const pdf = () => rota("(publico)/relatorio/atividade/[id]/pdf", "GET", undefined, { id: "a1" }, `https://app.exemplo.com/relatorio/atividade/a1/pdf?t=${tokenRelatorio}`);
    const semFoto = async () => prisma.relatorioOs.updateMany({ where: { empresaId: "e1" }, data: { modeloAplicado: (await import("@prisma/client")).Prisma.DbNull } });
    const ligado = await pdf();
    expect(ligado.status, ligado.texto.slice(0, 200)).toBe(200);
    const t1 = await textoDoPdf(ligado.bytes);
    expect(t1).toContain("RESPONSÁVEL TÉCNICO");
    expect(t1).not.toContain("EXECUTADO POR");
    expect(t1).toContain("Técnico de refrigeração · CREA SP-506");
    // token errado: a mesma 404
    expect((await rota("(publico)/relatorio/atividade/[id]/pdf", "GET", undefined, { id: "a1" }, "https://app.exemplo.com/x?t=errado")).status).toBe(404);

    const cfg = { ...CONFIG_RELATORIO_PADRAO, executadoPor: { ativo: false, cliente: true } };
    expect((await rota("api/configuracoes/impressao-os", "PUT", cfg)).status).toBe(200);
    // O relatório já emitido não muda; o que ainda não guarda a configuração dele segue a da empresa
    expect(await textoDoPdf((await pdf()).bytes)).toContain("Técnico de refrigeração · CREA SP-506");
    await semFoto();
    const t2 = await textoDoPdf((await pdf()).bytes);
    expect(t2).toContain("RESPONSÁVEL TÉCNICO");
    expect(t2).not.toContain("Técnico de refrigeração · CREA SP-506");
    // O antigo "só interno" (ativo, sem cliente): relatório único (21/12), não aparece para ninguém
    expect((await rota("api/configuracoes/impressao-os", "PUT", { ...CONFIG_RELATORIO_PADRAO, executadoPor: { ativo: true, cliente: false } })).status).toBe(200);
    await semFoto();
    const { executadoPorConforme, executadoPorDaAtividade } = await exec();
    expect(await executadoPorConforme("os1", "e1", () => executadoPorDaAtividade("a1", "e1"))).toEqual([]);
    expect((await rota("api/configuracoes/impressao-os", "PUT", CONFIG_RELATORIO_PADRAO)).status).toBe(200);
    await semFoto();
    expect(await executadoPorConforme("os1", "e1", () => executadoPorDaAtividade("a1", "e1"))).toHaveLength(2);
  });
});
