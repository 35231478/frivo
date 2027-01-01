/**
 * FOTOS FORA DO BANCO (b) — a IA da descrição do orçamento lê do banco só as fotos que vai usar (no máximo 4), com o
 * Prisma real num PostgreSQL real (schema descartável) e o log das consultas. Antes, as 20 candidatas (8 anexos e 12
 * fotos do atendimento) vinham inteiras do banco a cada clique em "Gerar descrição". Dados fictícios.
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/fotos-fora-do-banco-ia-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import { PNG, JPEG, dataUrl } from "./arquivos-exemplo";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_fotos_ia_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const IMG = dataUrl("image/png", PNG);
const FOTO = dataUrl("image/jpeg", JPEG);

describe.skipIf(!URL_PG)("Fotos fora do banco (b) — a IA lê só as fotos que usa (PostgreSQL real)", () => {
  let prisma: PrismaClient;
  const consultas: string[] = [];
  /**
   * Quantas fotos inteiras saíram do banco, por tabela. Cada leitura tem de ser de UMA linha (filtrada pelo id): uma
   * lista que traga o conteúdo (como antes: 8 anexos e 12 fotos numa consulta) conta como "lista".
   */
  const leituras = () => {
    // só leitura (SELECT): o log do Prisma chega assíncrono, e o INSERT ... RETURNING do preparo (que devolve a coluna)
    // pode chegar depois de zerar a contagem, com a máquina carregada; ele não é foto lida
    const de = (tabela: string, coluna: string) => consultas.filter((q) => /^\s*SELECT\b/i.test(q) && q.includes(`"${tabela}"."${coluna}"`));
    const umaLinha = (tabela: string) => (q: string) => q.includes(`"${tabela}"."id" = $`);
    const anexos = de("os_anexos", "conteudo"), fotos = de("fotos_atendimento", "url");
    return {
      anexos: anexos.length, fotos: fotos.length,
      lista: [...anexos.filter((q) => !umaLinha("os_anexos")(q)), ...fotos.filter((q) => !umaLinha("fotos_atendimento")(q))].length,
    };
  };

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    // O tipo afirmado evita que o tsc compare o cliente inteiro: uma linha assim chegou a criar 1,9 milhão de tipos
    prisma = new PrismaClient({ datasources: { db: { url } }, log: [{ emit: "event", level: "query" }] }) as unknown as PrismaClient;
    prisma.$on("query" as never, (e: { query: string }) => { consultas.push(e.query); });
    (globalThis as any).prisma = prisma;
    expect((await import("@/lib/prisma")).prisma === prisma).toBe(true);

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total (fictícia)", cnpj: "12.345.678/0001-90", email: "contato@clima.test" },
      { id: "e2", nome: "Outra Empresa (fictícia)", cnpj: "98.765.432/0001-10", email: "contato@outra.test" },
    ] });
    await prisma.usuario.create({ data: { id: "uA", empresaId: "e1", nome: "Ana (fictícia)", email: "ana@clima.test", senha: "x" } });
    await prisma.tecnico.create({ data: { id: "t1", empresaId: "e1", nome: "João (fictício)", cpf: "1", telefone: "1" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Hospital (fictício)", cpfCnpj: "1" } });
    await prisma.unidade.create({ data: { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Matriz" } });
    await prisma.equipamento.create({ data: { id: "eqA", empresaId: "e1", unidadeId: "un1", tipo: "AR_CONDICIONADO_SPLIT", marca: "Marca (fictícia)", modelo: "M1", nome: "Split Recepção" } });
    for (const os of ["os1", "os2"]) {
      await prisma.ordemServico.create({ data: { id: os, empresaId: "e1", numero: os.toUpperCase(), clienteId: "c1", unidadeId: "un1", criadoPorId: "uA", descricao: "Preventiva (fictícia)" } });
      await prisma.atividadeOs.create({ data: { id: `a-${os}`, empresaId: "e1", ordemServicoId: os, titulo: "Preventiva mensal", tecnicoId: "t1", status: "EM_ANDAMENTO" } });
      await prisma.atividadeEquipamento.create({ data: { atividadeId: `a-${os}`, equipamentoId: "eqA", feito: true } });
    }
    // os1: 8 anexos de imagem e 12 fotos do atendimento; os2: só as 12 fotos do atendimento
    const base = Date.UTC(2027, 0, 5, 12);
    for (let n = 1; n <= 8; n++) {
      await prisma.osAnexo.create({ data: { ordemServicoId: "os1", atividadeId: "a-os1", nome: `foto${n}.png`, tipo: "image/png", tamanho: PNG.length, conteudo: IMG, legenda: `Anexo ${n}`, criadoEm: new Date(base + n * 60_000) } });
    }
    for (const os of ["os1", "os2"]) {
      for (let n = 1; n <= 12; n++) {
        await prisma.fotoAtendimento.create({ data: { empresaId: "e1", atividadeId: `a-${os}`, equipamentoId: "eqA", url: FOTO, momento: "DEPOIS", criadoEm: new Date(base + n * 60_000) } });
      }
    }
  }, 180_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  /** O log do Prisma chega assíncrono: espera ele parar de crescer antes de zerar ou de contar */
  const assentar = async () => {
    let antes = -1;
    while (antes !== consultas.length) { antes = consultas.length; await new Promise((r) => setTimeout(r, 25)); }
  };

  beforeEach(async () => { await assentar(); consultas.length = 0; });

  it("com anexos: as 4 mais recentes entram, e só elas são lidas do banco (antes: 8 anexos e 12 fotos)", async () => {
    const { contextoDaOs } = await import("@/lib/ia/descricao-orcamento");
    const ctx = (await contextoDaOs("os1", "e1"))!;
    expect(ctx.fotos.map((f) => f.legenda)).toEqual([8, 7, 6, 5].map((n) => `Geral da OS — Anexo ${n}`));
    expect(ctx.fotos.every((f) => f.mediaType === "image/png" && f.base64 === Buffer.from(PNG).toString("base64"))).toBe(true);
    await assentar();
    expect(leituras()).toEqual({ anexos: 4, fotos: 0, lista: 0 });
  });

  it("só fotos do atendimento: entram 4 e só 4 são lidas do banco (antes: 12)", async () => {
    const { contextoDaOs } = await import("@/lib/ia/descricao-orcamento");
    const ctx = (await contextoDaOs("os2", "e1"))!;
    expect(ctx.fotos).toHaveLength(4);
    expect(ctx.fotos.map((f) => [f.mediaType, f.legenda.endsWith(" — depois do serviço")])).toEqual(Array(4).fill(["image/jpeg", true]));
    await assentar();
    expect(leituras()).toEqual({ anexos: 0, fotos: 4, lista: 0 });
  });

  it("outra empresa: nada da OS, nenhuma foto lida", async () => {
    const { contextoDaOs } = await import("@/lib/ia/descricao-orcamento");
    expect(await contextoDaOs("os1", "e2")).toBeNull();
    await assentar();
    expect(leituras()).toEqual({ anexos: 0, fotos: 0, lista: 0 });
  });
});
