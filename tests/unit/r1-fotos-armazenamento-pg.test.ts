/**
 * R1 (teste de campo 05/12) — FOTOS DO ATENDIMENTO fora do banco, num PostgreSQL REAL:
 *  1. o SQL de produção (prisma/sql/2027-04-12_fotos_atendimento_arquivo.sql) rodado DUAS vezes sobre a tabela como
 *     está hoje, COM dados: só acrescenta, não muda nenhuma linha, e o resultado é o que o Prisma espera;
 *  2. com o Prisma real e o armazenamento em memória: a foto gravada pelo caminho novo (guardar + criarComArquivo, o
 *     que a sessão do App liga em `adicionarFoto`) e a foto antiga no banco dão o MESMO conteúdo em todos os leitores:
 *     a rota da foto, o relatório da atividade (link/PDF), o relatório da OS, o diário da obra, a cópia para a
 *     proposta e a IA; chave de outra empresa nunca sai; o arquivo referenciado nunca é apagado.
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/r1-fotos-armazenamento-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";
import { definirArmazenamento } from "@/lib/arquivos/armazenamento";
import { armazenamentoEmMemoria, type ArmazenamentoMemoria } from "@/lib/arquivos/memoria";
import { dataUrlDe, sha256Hex } from "@/lib/arquivos/chave";

const URL_PG = process.env.PG_TESTE_URL;
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-04-12_fotos_atendimento_arquivo.sql");
const ANTES = `teste_r1_fa_antes_${process.pid}`;
const ATUAL = `teste_r1_fa_${process.pid}`;
vi.setConfig({ testTimeout: 60_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const logar = (empresaId = "e1") => {
  sessao.atual = { user: { id: `u-${empresaId}`, name: "Ana", email: `ana@${empresaId}.com`, empresaId, role: "OPERADOR", permissoes: permissoesTotais(), tecnicoId: null } };
};

function psql(args: string[], schema: string) {
  return execFileSync("psql", [URL_PG!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${schema} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string, schema = ANTES) => psql(["-c", q], schema);
const colunas = (s: string) => sql(`SELECT column_name || ' ' || data_type || ' ' || is_nullable || ' ' || coalesce(column_default, '-')
  FROM information_schema.columns WHERE table_schema = '${s}' AND table_name = 'fotos_atendimento' ORDER BY column_name`, s);
const indices = (s: string) => sql(`SELECT replace(indexdef, '${s}.', '') FROM pg_indexes WHERE schemaname = '${s}' AND tablename = 'fotos_atendimento' ORDER BY indexname`, s);
const chaves = (s: string) => sql(`SELECT conname || ' ' || replace(pg_get_constraintdef(c.oid), '${s}.', '') FROM pg_constraint c
  JOIN pg_namespace n ON n.oid = c.connamespace WHERE n.nspname = '${s}' AND conrelid = '${s}.fotos_atendimento'::regclass ORDER BY conname`, s);
const urlDo = (schema: string) => `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${schema}&connection_limit=10`;
const push = (arquivo: string, schema: string) =>
  execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", arquivo], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: urlDo(schema) }, stdio: "pipe" });

/** O schema.prisma de antes: o atual sem as colunas novas de FotoAtendimento (só dentro do model dele) */
function schemaDeAntes(): string {
  const linhas = fs.readFileSync(path.join(RAIZ, "prisma/schema.prisma"), "utf8").split("\n");
  let dentro = false;
  const antes = linhas.filter((l) => {
    if (/^model FotoAtendimento \{/.test(l)) dentro = true;
    else if (dentro && /^\}/.test(l)) dentro = false;
    return !(dentro && /^\s+(chaveArquivo|chaveMiniatura|sha256|tamanho|arquivoPendente)\s|@@index\(\[chaveArquivo\]\)/.test(l));
  }).join("\n");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "schema-r1-fa-"));
  fs.writeFileSync(path.join(dir, "schema.prisma"), antes);
  return path.join(dir, "schema.prisma");
}

describe.skipIf(!URL_PG)("R1: fotos do atendimento fora do banco (PostgreSQL real)", () => {
  let prisma: any;
  let mem: ArmazenamentoMemoria;
  let FOTO: Uint8Array;
  let URL_FOTO: string;
  let ANTES_LINHA: string;
  const ids = { banco: "faBanco", fora: "", trocada: "faTrocada" };

  beforeAll(async () => {
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${ANTES} CASCADE;`, "-c", `DROP SCHEMA IF EXISTS ${ATUAL} CASCADE;`], { stdio: "pipe" });
    push(schemaDeAntes(), ANTES);
    expect(colunas(ANTES)).not.toMatch(/chave_arquivo/);
    // Uma foto que já existe (como na produção), com o conteúdo no banco
    sql(`SET session_replication_role = replica;
      INSERT INTO "fotos_atendimento" ("id", "empresa_id", "atividade_id", "equipamento_id", "url", "momento", "client_id") VALUES ('fa1', 'e1', 'a1', 'eq1', 'data:image/jpeg;base64,/9j/AAA', 'ANTES', 'cli-1');`);
    ANTES_LINHA = sql(`SELECT row_to_json(x)::text FROM "fotos_atendimento" x ORDER BY id`);
    psql(["-f", ARQUIVO], ANTES);
    psql(["-f", ARQUIVO], ANTES); // 2ª vez: idempotente
    push("prisma/schema.prisma", ATUAL);

    process.env.DATABASE_URL = urlDo(ATUAL);
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await import("@/app/api/fotos-atendimento/[id]/route");
    FOTO = new Uint8Array(await sharp({ create: { width: 600, height: 1000, channels: 3, background: "#2a9d8f" } }).jpeg({ quality: 85 }).toBuffer());
    URL_FOTO = dataUrlDe("image/jpeg", FOTO);

    for (const e of ["e1", "e2"]) {
      await prisma.empresa.create({ data: { id: e, nome: `Empresa ${e}`, cnpj: `00.000.000/000${e === "e1" ? 1 : 2}-00`, email: `${e}@x.com` } });
      await prisma.usuario.create({ data: { id: `u-${e}`, empresaId: e, nome: "Ana", email: `ana@${e}.com`, senha: "x" } });
    }
    await prisma.tecnico.create({ data: { id: "t1", empresaId: "e1", nome: "João", cpf: "1", telefone: "1", email: "joao@x.com" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Cliente Fictício", cpfCnpj: "12345678000199" } });
    await prisma.unidade.create({ data: { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Matriz" } });
    await prisma.equipamento.create({ data: { id: "eq1", empresaId: "e1", unidadeId: "un1", tipo: "AR_CONDICIONADO_SPLIT", marca: "Marca", modelo: "M1", nome: "Split sala" } });
    await prisma.ordemServico.create({ data: { id: "os1", empresaId: "e1", numero: "OS-9001", clienteId: "c1", unidadeId: "un1", criadoPorId: "u-e1", descricao: "Preventiva", status: "CONCLUIDA" } });
    await prisma.atividadeOs.create({ data: { id: "a1", empresaId: "e1", ordemServicoId: "os1", titulo: "Preventiva", tecnicoId: "t1", dataAgendada: new Date(), status: "CONCLUIDA" } });
    await prisma.atividadeEquipamento.create({ data: { atividadeId: "a1", equipamentoId: "eq1", feito: true, feitoEm: new Date() } });

    // A antiga, no banco (como todas são hoje)
    const base = { empresaId: "e1", atividadeId: "a1", equipamentoId: "eq1", criadoPorId: "u-e1" };
    await prisma.fotoAtendimento.create({ data: { ...base, id: ids.banco, momento: "ANTES", url: URL_FOTO, criadoEm: new Date(Date.now() - 3000) } });
    // A nova, pelo caminho que `adicionarFoto` vai usar
    mem = armazenamentoEmMemoria();
    definirArmazenamento(mem);
    const { guardarFotoAtendimento } = await import("@/lib/arquivos/foto-atendimento");
    const { criarComArquivo } = await import("@/lib/arquivos/servidor");
    const g = (await guardarFotoAtendimento("e1", FOTO))!;
    const f = await criarComArquivo<{ id: string }>(g.guardados, () => prisma.fotoAtendimento.create({ data: { ...base, momento: "DEPOIS", ...g.campos, criadoEm: new Date(Date.now() - 2000) }, select: { id: true } }));
    ids.fora = f.id;
    // Uma linha da e1 adulterada para apontar para um arquivo da e2: nunca pode sair
    const daOutra = (await guardarFotoAtendimento("e2", FOTO))!;
    await prisma.fotoAtendimento.create({ data: { ...base, id: ids.trocada, ...daOutra.campos, criadoEm: new Date(Date.now() - 1000) } });
  }, 240_000);

  afterAll(async () => {
    definirArmazenamento(undefined);
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${ANTES} CASCADE;`, "-c", `DROP SCHEMA IF EXISTS ${ATUAL} CASCADE;`], { stdio: "pipe" });
  });

  describe("o SQL de produção", () => {
    it("a tabela fica IDÊNTICA à do Prisma: colunas, tipos, padrões, índices e chaves", () => {
      expect(colunas(ANTES)).toBe(colunas(ATUAL));
      expect(indices(ANTES)).toBe(indices(ATUAL));
      expect(chaves(ANTES)).toBe(chaves(ATUAL));
      expect(colunas(ANTES)).toMatch(/chave_arquivo text YES -/);
      expect(colunas(ANTES)).toMatch(/arquivo_pendente boolean NO false/);
      expect(colunas(ANTES)).toMatch(/url text NO -/); // a regra de hoje nem muda
    });

    it("rodado duas vezes, nenhuma linha que já existia muda: a foto segue no banco, colunas novas nulas e não pendente", () => {
      const depois = JSON.parse(sql(`SELECT row_to_json(x)::text FROM "fotos_atendimento" x ORDER BY id`));
      const { chave_arquivo, chave_miniatura, sha256, tamanho, arquivo_pendente, ...resto } = depois;
      expect(resto).toEqual(JSON.parse(ANTES_LINHA));
      expect([chave_arquivo, chave_miniatura, sha256, tamanho, arquivo_pendente]).toEqual([null, null, null, null, false]);
    });

    it("o arquivo só acrescenta: BEGIN/COMMIT, nada de DROP, DELETE, UPDATE, ALTER COLUMN, NOT NULL sem padrão", () => {
      const corpo = fs.readFileSync(ARQUIVO, "utf8").split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
      expect(corpo).toMatch(/^\s*BEGIN;/m);
      expect(corpo).toMatch(/^\s*COMMIT;/m);
      expect(corpo).not.toMatch(/\b(DROP|DELETE|UPDATE|TRUNCATE|RENAME|GRANT|REVOKE|ALTER COLUMN|ALTER TYPE)\b/i);
      for (const l of corpo.split("\n").filter((x) => /ADD COLUMN|CREATE INDEX/.test(x))) {
        expect(l).toMatch(/IF NOT EXISTS/);
        if (/NOT NULL/.test(l)) expect(l).toMatch(/DEFAULT/);
      }
    });
  });

  describe("gravação e leitura (Prisma real, armazenamento em memória)", () => {
    it("a linha nova: chave da empresa, url vazia, sha conferido; o arquivo é o mesmo da foto", async () => {
      const l = await prisma.fotoAtendimento.findUnique({ where: { id: ids.fora } });
      expect(l).toMatchObject({ url: "", arquivoPendente: false, sha256: sha256Hex(FOTO), tamanho: FOTO.length });
      expect(l.chaveArquivo.startsWith("e1/atendimento-foto/")).toBe(true);
      expect(l.chaveMiniatura.startsWith("e1/atendimento-miniatura/")).toBe(true);
      expect(sha256Hex(mem.arquivos.get(l.chaveArquivo)!.bytes)).toBe(sha256Hex(FOTO));
    });

    it("a rota da foto: os mesmos bytes do banco e do armazenamento; outra empresa e chave adulterada, 404", async () => {
      const { GET } = await import("@/app/api/fotos-atendimento/[id]/route");
      const pedir = (id: string, q = "") => GET(new NextRequest(`http://localhost/api/fotos-atendimento/${id}${q}`), { params: Promise.resolve({ id }) });
      logar("e1");
      for (const id of [ids.banco, ids.fora]) {
        const r = await pedir(id);
        expect([r.status, r.headers.get("Content-Type")]).toEqual([200, "image/jpeg"]);
        expect(sha256Hex(new Uint8Array(await r.arrayBuffer()))).toBe(sha256Hex(FOTO));
        const mini = await pedir(id, "?tam=mini");
        expect(mini.status).toBe(200);
        expect(Number(mini.headers.get("Content-Length"))).toBeLessThan(FOTO.length);
      }
      expect((await pedir(ids.trocada)).status).toBe(404);
      logar("e2");
      expect((await pedir(ids.fora)).status).toBe(404);
      expect((await pedir(ids.banco)).status).toBe(404);
    });

    it("o relatório da atividade (link e PDF) e o da OS: a mesma imagem para as duas; a adulterada fica de fora", async () => {
      const { carregarAtividade } = await import("@/lib/relatorio-server");
      const token = (await prisma.atividadeOs.findUnique({ where: { id: "a1" }, select: { tokenRelatorio: true } })).tokenRelatorio;
      const d = (await carregarAtividade("a1", token))!;
      const fotos = d.equipamentos.flatMap((b: any) => b.fotos).filter((f: any) => f.ref?.startsWith("fa:"));
      expect(fotos.map((f: any) => [f.ref, f.url])).toEqual([[`fa:${ids.banco}`, URL_FOTO], [`fa:${ids.fora}`, URL_FOTO]]);
      const { relatorioInterno } = await import("@/lib/relatorio-os/dados");
      const r = (await relatorioInterno("os1", "e1"))!;
      const daOs = r.dados.equipamentos.flatMap((b) => b.fotos).filter((f) => f.ref?.startsWith("fa:"));
      expect(daOs.map((f) => [f.ref, f.url])).toEqual([[`fa:${ids.banco}`, URL_FOTO], [`fa:${ids.fora}`, URL_FOTO]]);
    });

    it("fotos fora do banco (b): a foto do serviço adicional no armazenamento sai no relatório (PDF e link) e na cópia para a proposta", async () => {
      const { guardarFotoAtendimento } = await import("@/lib/arquivos/foto-atendimento");
      const s = await prisma.servicoAdicional.create({ data: { empresaId: "e1", ordemServicoId: "os1", atividadeId: "a1", descricao: "Troca do controle" }, select: { id: true } });
      const g = (await guardarFotoAtendimento("e1", FOTO))!;
      const daOutra = (await guardarFotoAtendimento("e2", FOTO))!;
      const fora = await prisma.servicoAdicionalFoto.create({ data: { empresaId: "e1", servicoId: s.id, ...g.campos }, select: { id: true } });
      const trocada = await prisma.servicoAdicionalFoto.create({ data: { empresaId: "e1", servicoId: s.id, ...daOutra.campos }, select: { id: true } });
      try {
        const { carregarAtividade } = await import("@/lib/relatorio-server");
        const token = (await prisma.atividadeOs.findUnique({ where: { id: "a1" }, select: { tokenRelatorio: true } })).tokenRelatorio;
        const d = (await carregarAtividade("a1", token))!;
        const fotos = d.adicionais.flatMap((a: any) => a.fotos);
        // a adulterada (chave da e2) fica de fora; a da e1 volta como a mesma imagem
        expect(fotos.map((f: any) => [f.ref, f.url])).toEqual([[`sa:${fora.id}`, URL_FOTO]]);
        // o link do relatório: a miniatura já pronta no armazenamento, sem ler a foto inteira
        const { fonteDaFoto } = await import("@/lib/relatorio-os/foto-servir");
        const escopo = { empresaId: "e1", ordemServicoId: "os1", atividadeId: "a1" };
        const mini = await fonteDaFoto(`sa:${fora.id}`, escopo, "mini");
        expect(mini).toMatchObject({ ok: true, miniaturaPronta: true });
        expect(await fonteDaFoto(`sa:${trocada.id}`, escopo, "mini")).toMatchObject({ ok: false });
        // a cópia para a proposta lê do armazenamento
        const { fotoDaOsParaCopiar } = await import("@/lib/orcamentos/anexos-server");
        expect((await fotoDaOsParaCopiar("e1", ["os1"], "ADICIONAL", fora.id))?.conteudo).toBe(URL_FOTO);
        expect(await fotoDaOsParaCopiar("e1", ["os1"], "ADICIONAL", trocada.id)).toBeNull();
      } finally {
        await prisma.servicoAdicional.delete({ where: { id: s.id } });
      }
    });

    it("o diário da obra (PDF), a cópia para a proposta e a IA: o mesmo conteúdo; outra empresa não lê", async () => {
      const { imagemFotoDiario } = await import("@/lib/projetos/diario-server");
      expect(await imagemFotoDiario("e1", ids.banco)).toBe(URL_FOTO);
      expect(await imagemFotoDiario("e1", ids.fora)).toBe(URL_FOTO);
      expect(await imagemFotoDiario("e1", ids.trocada)).toBeNull();
      expect(await imagemFotoDiario("e2", ids.fora)).toBeNull();

      const { fotoDaOsParaCopiar } = await import("@/lib/orcamentos/anexos-server");
      const copia = async (id: string, e = "e1") => (await fotoDaOsParaCopiar(e, ["os1"], "EXECUCAO", id))?.conteudo ?? null;
      expect(await copia(ids.banco)).toBe(URL_FOTO);
      expect(await copia(ids.fora)).toBe(URL_FOTO);
      expect(await copia(ids.trocada)).toBeNull();
      expect(await copia(ids.fora, "e2")).toBeNull();

      const { contextoDaOs } = await import("@/lib/ia/descricao-orcamento");
      const ctx = (await contextoDaOs("os1", "e1"))!;
      const b64 = Buffer.from(FOTO).toString("base64");
      expect(ctx.fotos.map((f) => f.base64 === b64)).toEqual([true, true]); // a adulterada fica de fora
    });

    it("armazenamento fora do ar: a do banco continua; a de fora sai do relatório (sem quebrar) e a rota diz 503", async () => {
      definirArmazenamento(null);
      try {
        const { relatorioInterno } = await import("@/lib/relatorio-os/dados");
        const r = (await relatorioInterno("os1", "e1"))!;
        expect(r.dados.equipamentos.flatMap((b) => b.fotos).filter((f) => f.ref?.startsWith("fa:")).map((f) => f.ref)).toEqual([`fa:${ids.banco}`]);
        const { GET } = await import("@/app/api/fotos-atendimento/[id]/route");
        logar("e1");
        expect((await GET(new NextRequest("http://localhost/x"), { params: Promise.resolve({ id: ids.fora }) })).status).toBe(503);
      } finally {
        definirArmazenamento(mem);
      }
    });

    it("o arquivo e a miniatura referenciados nunca são apagados; o que nenhuma linha referencia, sim", async () => {
      const { apagarNuncaReferenciado, guardar } = await import("@/lib/arquivos/servidor");
      const l = await prisma.fotoAtendimento.findUnique({ where: { id: ids.fora } });
      expect(await apagarNuncaReferenciado(l.chaveArquivo)).toBe(false);
      expect(await apagarNuncaReferenciado(l.chaveMiniatura)).toBe(false);
      expect(mem.arquivos.has(l.chaveArquivo) && mem.arquivos.has(l.chaveMiniatura)).toBe(true);
      const solto = await guardar("e1", "atendimento-foto", FOTO, "image/jpeg");
      expect(solto.ok && (await apagarNuncaReferenciado(solto.chave))).toBe(true);
    });

    it("a criação falhou depois do envio: a foto e a miniatura enviadas são apagadas (nada órfão)", async () => {
      const { guardarFotoAtendimento } = await import("@/lib/arquivos/foto-atendimento");
      const { criarComArquivo } = await import("@/lib/arquivos/servidor");
      const g = (await guardarFotoAtendimento("e1", FOTO))!;
      await expect(criarComArquivo(g.guardados, () => prisma.fotoAtendimento.create({ data: { empresaId: "e1", atividadeId: "nao-existe", equipamentoId: "eq1", ...g.campos } }))).rejects.toThrow();
      for (const x of g.guardados) expect(mem.arquivos.has(x.chave)).toBe(false);
    });
  });
});
