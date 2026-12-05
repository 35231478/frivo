/**
 * R1 — o script de MIGRAÇÃO das fotos do atendimento antigas (scripts/migrar-fotos-atendimento.ts), num PostgreSQL de
 * TESTE (schema descartável do PG_TESTE_URL; nunca outro banco) e com o armazenamento EM MEMÓRIA:
 *  - simulação é o padrão: nada muda no banco nem no armazenamento;
 *  - copiar: os mesmos bytes, conferidos; a url fica; por empresa e com limite; rodar de novo não refaz nada;
 *  - limpar: só esvazia a url conferida (arquivo adulterado fica no banco); a leitura continua igual;
 *  - restaurar: a url volta idêntica e as chaves saem;
 *  - a prévia do plano (docs/migracao-fotos-atendimento.md) roda e conta por empresa.
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/r1-migracao-fotos-pg
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { definirArmazenamento } from "@/lib/arquivos/armazenamento";
import { armazenamentoEmMemoria, type ArmazenamentoMemoria } from "@/lib/arquivos/memoria";
import { dataUrlDe, sha256Hex } from "@/lib/arquivos/chave";

const URL_PG = process.env.PG_TESTE_URL;
const RAIZ = path.resolve(__dirname, "../..");
const SCHEMA = `teste_r1_migracao_${process.pid}`;

describe.skipIf(!URL_PG)("R1: migração das fotos do atendimento antigas (PostgreSQL de teste)", () => {
  let prisma: any;
  let mem: ArmazenamentoMemoria;
  let migrar: typeof import("@/scripts/migrar-fotos-atendimento").migrarFotosAtendimento;
  const URLS: Record<string, string> = {};
  const linhas: string[] = [];
  const log = (s: string) => linhas.push(s);
  const retrato = async () => JSON.stringify(await prisma.fotoAtendimento.findMany({ orderBy: { id: "asc" } }));

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=5`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    ({ migrarFotosAtendimento: migrar } = await import("@/scripts/migrar-fotos-atendimento"));
    // Trava do próprio teste: só o schema descartável deste teste
    expect(process.env.DATABASE_URL).toContain(`schema=${SCHEMA}`);

    const foto = async (w: number, h: number, cor: string, exif = false) => {
      let s = sharp({ create: { width: w, height: h, channels: 3, background: cor } }).jpeg({ quality: 85 });
      if (exif) s = s.withMetadata({ orientation: 6 });
      return dataUrlDe("image/jpeg", new Uint8Array(await s.toBuffer()));
    };
    URLS.emPe = await foto(600, 1000, "#264653");
    URLS.exif = await foto(1000, 600, "#e76f51", true);
    URLS.outra = await foto(800, 600, "#2a9d8f");
    URLS.naoImagem = dataUrlDe("image/png", new TextEncoder().encode("<svg onload=alert(1)>"));

    for (const e of ["e1", "e2"]) {
      await prisma.empresa.create({ data: { id: e, nome: `Empresa ${e}`, nomeFantasia: `Fantasia ${e}`, cnpj: `11.111.111/000${e === "e1" ? 1 : 2}-00`, email: `${e}@x.com` } });
      await prisma.usuario.create({ data: { id: `u-${e}`, empresaId: e, nome: "Ana", email: `ana@${e}.com`, senha: "x" } });
      await prisma.tecnico.create({ data: { id: `t-${e}`, empresaId: e, nome: "João", cpf: e, telefone: "1", email: `joao@${e}.com` } });
      await prisma.cliente.create({ data: { id: `c-${e}`, empresaId: e, nome: "Cliente", cpfCnpj: `1234567800019${e === "e1" ? 1 : 2}` } });
      await prisma.unidade.create({ data: { id: `un-${e}`, empresaId: e, clienteId: `c-${e}`, nome: "Matriz" } });
      await prisma.equipamento.create({ data: { id: `eq-${e}`, empresaId: e, unidadeId: `un-${e}`, tipo: "AR_CONDICIONADO_SPLIT", marca: "M", modelo: "X" } });
      await prisma.ordemServico.create({ data: { id: `os-${e}`, empresaId: e, numero: `OS-${e}`, clienteId: `c-${e}`, unidadeId: `un-${e}`, criadoPorId: `u-${e}`, descricao: "x" } });
      await prisma.atividadeOs.create({ data: { id: `a-${e}`, empresaId: e, ordemServicoId: `os-${e}`, titulo: "x", tecnicoId: `t-${e}`, dataAgendada: new Date() } });
    }
    const linha = (id: string, e: string, url: string) => ({ id, empresaId: e, atividadeId: `a-${e}`, equipamentoId: `eq-${e}`, url });
    await prisma.fotoAtendimento.createMany({ data: [
      linha("f1", "e1", URLS.emPe), linha("f2", "e1", URLS.exif), linha("f3", "e1", URLS.naoImagem), linha("f4", "e2", URLS.outra),
    ] });
  }, 180_000);

  afterAll(async () => {
    definirArmazenamento(undefined);
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("os argumentos: simulação é o padrão; um passo só; números válidos", async () => {
    const { lerArgumentos } = await import("@/scripts/migrar-fotos-atendimento");
    expect(lerArgumentos(["--copiar"])).toMatchObject({ modo: "copiar", aplicar: false, empresas: [] });
    expect(lerArgumentos(["--copiar", "--dry-run", "--empresa", "e1,e2", "--empresa", "e3", "--limite", "5", "--lote", "2"]))
      .toEqual({ modo: "copiar", aplicar: false, empresas: ["e1", "e2", "e3"], limite: 5, lote: 2 });
    expect(lerArgumentos(["--limpar", "--aplicar"])).toMatchObject({ modo: "limpar", aplicar: true });
    expect(() => lerArgumentos([])).toThrow(/um passo/);
    expect(() => lerArgumentos(["--copiar", "--limpar"])).toThrow(/um passo/);
    expect(() => lerArgumentos(["--copiar", "--aplicar", "--dry-run"])).toThrow();
    expect(() => lerArgumentos(["--copiar", "--limite", "0"])).toThrow();
  });

  it("a prévia do plano roda e conta as fotos no banco por empresa", async () => {
    const doc = fs.readFileSync(path.join(RAIZ, "docs/migracao-fotos-atendimento.md"), "utf8");
    const previa = /## Prévia[\s\S]*?```sql\n([\s\S]*?)```/.exec(doc)![1];
    const r = await prisma.$queryRawUnsafe(previa);
    expect(r.map((x: any) => [x.empresa_id, x.empresa, Number(x.fotos_no_banco)])).toEqual([["e1", "Fantasia e1", 3], ["e2", "Fantasia e2", 1]]);
    // e todos os SELECTs do plano rodam (só leitura)
    const selects = [...doc.matchAll(/```sql\n([\s\S]*?)```/g)].map((m) => m[1]);
    expect(selects.length).toBeGreaterThanOrEqual(3);
    for (const q of selects) {
      expect(q.trim()).toMatch(/^SELECT/);
      await prisma.$queryRawUnsafe(q);
    }
  });

  it("simulação (padrão): lê e confere, mas nada muda no banco nem no armazenamento", async () => {
    mem = armazenamentoEmMemoria();
    definirArmazenamento(mem);
    const antes = await retrato();
    const r = await migrar({ modo: "copiar", log });
    expect([r.aplicar, r.vistas, r.feitas, r.puladas, r.falhas]).toEqual([false, 4, 3, 1, 0]);
    expect(await retrato()).toBe(antes);
    expect(mem.arquivos.size).toBe(0);
  });

  it("aplicar com o armazenamento desligado: recusa e nada muda", async () => {
    definirArmazenamento(null);
    const antes = await retrato();
    await expect(migrar({ modo: "copiar", aplicar: true, log })).rejects.toThrow(/desligado/);
    expect(await retrato()).toBe(antes);
    definirArmazenamento(mem);
  });

  it("copiar: por empresa, com limite, retomável; os mesmos bytes, a url fica; rodar de novo não refaz", async () => {
    const r1 = await migrar({ modo: "copiar", aplicar: true, empresas: ["e1"], limite: 1, log });
    expect([r1.vistas, r1.feitas]).toEqual([1, 1]);
    const r2 = await migrar({ modo: "copiar", aplicar: true, empresas: ["e1"], lote: 1, log });
    expect([r2.vistas, r2.feitas, r2.puladas, r2.falhas]).toEqual([2, 1, 1, 0]); // f2 copiada; f3 não é imagem: fica
    const fs1 = await prisma.fotoAtendimento.findMany({ orderBy: { id: "asc" } });
    const [f1, f2, f3, f4] = fs1;
    for (const [f, url] of [[f1, URLS.emPe], [f2, URLS.exif]] as const) {
      expect(f.url).toBe(url); // a url continua no banco
      expect(f.chaveArquivo.startsWith("e1/atendimento-foto/")).toBe(true);
      expect(f.chaveMiniatura.startsWith("e1/atendimento-miniatura/")).toBe(true);
      const bytes = new Uint8Array(Buffer.from(url.split(",")[1], "base64"));
      expect([f.sha256, f.tamanho]).toEqual([sha256Hex(bytes), bytes.length]);
      expect(sha256Hex(mem.arquivos.get(f.chaveArquivo)!.bytes)).toBe(f.sha256);
    }
    expect([f3.chaveArquivo, f4.chaveArquivo]).toEqual([null, null]); // não imagem; outra empresa
    const arquivos = mem.arquivos.size;
    const antes = await retrato();
    const r3 = await migrar({ modo: "copiar", aplicar: true, empresas: ["e1"], log });
    expect([r3.feitas, r3.puladas]).toEqual([0, 1]);
    expect([await retrato(), mem.arquivos.size]).toEqual([antes, arquivos]);
    expect(linhas.join("\n")).not.toContain(URLS.emPe.slice(30, 90)); // o log nunca leva a foto
  });

  it("limpar: simulação não muda; só esvazia a url conferida; arquivo adulterado fica no banco; a leitura segue igual", async () => {
    const antes = await retrato();
    const sim = await migrar({ modo: "limpar", empresas: ["e1"], log });
    expect([sim.feitas, sim.bytes]).toEqual([2, URLS.emPe.length + URLS.exif.length]);
    expect(await retrato()).toBe(antes);

    const f2 = await prisma.fotoAtendimento.findUnique({ where: { id: "f2" } });
    const original = mem.arquivos.get(f2.chaveArquivo)!;
    const adulterado = new Uint8Array(original.bytes);
    adulterado[adulterado.length - 3] ^= 0xff;
    mem.arquivos.set(f2.chaveArquivo, { ...original, bytes: adulterado });
    const r = await migrar({ modo: "limpar", aplicar: true, empresas: ["e1"], log });
    expect([r.feitas, r.falhas]).toEqual([1, 1]);
    expect((await prisma.fotoAtendimento.findUnique({ where: { id: "f1" } })).url).toBe("");
    expect((await prisma.fotoAtendimento.findUnique({ where: { id: "f2" } })).url).toBe(URLS.exif);
    mem.arquivos.set(f2.chaveArquivo, original);

    const r2 = await migrar({ modo: "limpar", aplicar: true, empresas: ["e1"], log }); // retoma: só a que faltou
    expect([r2.vistas, r2.feitas]).toEqual([1, 1]);
    const { conteudoFotoAtendimento } = await import("@/lib/arquivos/foto-atendimento");
    for (const [id, url] of [["f1", URLS.emPe], ["f2", URLS.exif]]) {
      const l = await prisma.fotoAtendimento.findUnique({ where: { id } });
      expect(l.url).toBe("");
      expect(await conteudoFotoAtendimento("e1", l)).toBe(url);
    }
    expect((await prisma.fotoAtendimento.findUnique({ where: { id: "f4" } })).url).toBe(URLS.outra); // outra empresa intacta
  });

  it("restaurar: a url volta idêntica, as chaves saem, os arquivos ficam no armazenamento", async () => {
    const arquivos = mem.arquivos.size;
    const sim = await migrar({ modo: "restaurar", empresas: ["e1"], log });
    expect(sim.feitas).toBe(2);
    expect((await prisma.fotoAtendimento.findUnique({ where: { id: "f1" } })).url).toBe("");
    const r = await migrar({ modo: "restaurar", aplicar: true, empresas: ["e1"], log });
    expect([r.feitas, r.falhas]).toEqual([2, 0]);
    for (const [id, url] of [["f1", URLS.emPe], ["f2", URLS.exif]]) {
      const l = await prisma.fotoAtendimento.findUnique({ where: { id } });
      expect([l.url, l.chaveArquivo, l.chaveMiniatura, l.sha256]).toEqual([url, null, null, null]);
    }
    expect(mem.arquivos.size).toBe(arquivos);
    expect((await migrar({ modo: "restaurar", aplicar: true, empresas: ["e1"], log })).vistas).toBe(0);
  });
});
