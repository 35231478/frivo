/**
 * Teste de campo 05/12, PR R1 — o PDF do relatório da atividade com a rota real, Prisma real e PostgreSQL real:
 *  - o SQL de produção (prisma/sql/2027-04-12_relatorio_pdfs.sql) rodado DUAS vezes: tabela, índices, FK em cascata;
 *  - a visita grande (99 fotos em 11 equipamentos, com foto em pé e com EXIF de rotação):
 *      · armazenamento LIGADO (simulado): o PDF é gravado (chave "relatorio-pdf" da empresa), vai pelo endereço
 *        assinado (passa do limite de resposta), traz TODAS as fotos e todo equipamento com foto, < 10 MB; o segundo
 *        pedido reaproveita (nada novo gravado); mudou o conteúdo, gera outro e apaga o anterior (nenhum órfão);
 *      · armazenamento DESLIGADO: vai direto na resposta, dentro do limite, com a divisão justa e o aviso no topo;
 *  - o PDF pequeno vai nos bytes, baixando com o nome do relatório; `imprimir=1` abre no leitor (inline);
 *  - falha ao gravar: entrega direta, nada órfão; dois pedidos ao mesmo tempo: fica um arquivo só;
 *  - token: sem o token certo, 404 (inclusive o token de outra empresa); a chave do arquivo é da empresa da atividade;
 *  - `?imprimir=1` na página leva ao mesmo PDF.
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/r1-pdf-pg
 */
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { definirArmazenamento } from "@/lib/arquivos/armazenamento";
import { armazenamentoEmMemoria, type ArmazenamentoMemoria } from "@/lib/arquivos/memoria";
import { comoDataUrl, fotoFicticia, imagensDoPdf, pecasPorPagina } from "./r1-pdf-util";
import { textoDoPdf } from "./pmoc-pdf-util";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_r1_pdf_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO_SQL = path.join(RAIZ, "prisma/sql/2027-04-12_relatorio_pdfs.sql");
vi.setConfig({ testTimeout: 180_000 });

const NOMES = Array.from({ length: 11 }, (_, i) => `Split sala ${i + 1}`);

async function pdf(id: string, token: string | null, extra = "") {
  const mod = await import("@/app/(publico)/relatorio/atividade/[id]/pdf/route");
  const url = `http://localhost/relatorio/atividade/${id}/pdf${token == null ? "" : `?t=${encodeURIComponent(token)}`}${extra}`;
  return mod.GET(new NextRequest(url), { params: Promise.resolve({ id }) });
}

/** Por equipamento, quantas imagens e quantas sob cada faixa (antes/depois) */
async function fotosPorEquipamento(bytes: Uint8Array) {
  const conta = new Map<string, { total: number; antes: number; depois: number }>();
  let atual: string | null = null, faixa: string | null = null;
  for (const pag of await pecasPorPagina(bytes)) {
    for (const p of pag.slice(0, -3)) {
      if ("texto" in p) {
        if (NOMES.includes(p.texto)) { atual = p.texto; faixa = null; conta.set(atual, { total: 0, antes: 0, depois: 0 }); }
        else if (/^\d+\. /.test(p.texto)) atual = null;
        else if (["Antes do serviço", "Depois do serviço", "Outras fotos"].includes(p.texto)) faixa = p.texto;
      } else if (atual) {
        const c = conta.get(atual)!;
        c.total++;
        if (faixa === "Antes do serviço") c.antes++;
        if (faixa === "Depois do serviço") c.depois++;
      }
    }
  }
  return conta;
}

describe.skipIf(!URL_PG)("SQL de produção: relatorio_pdfs (PostgreSQL real)", () => {
  const SCH = `${SCHEMA}_sql`;
  const psql = (args: string[]) => execFileSync("psql", [URL_PG!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${SCH} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
  const sql = (q: string) => psql(["-c", q]);
  beforeAll(() => {
    execFileSync("psql", [URL_PG!, "-v", "ON_ERROR_STOP=1", "-q", "-c", `DROP SCHEMA IF EXISTS ${SCH} CASCADE; CREATE SCHEMA ${SCH};`]);
    sql(`CREATE TABLE "atividades_os" ("id" TEXT PRIMARY KEY, "titulo" TEXT NOT NULL); INSERT INTO "atividades_os" VALUES ('a1', 'Preventiva'), ('a2', 'Corretiva');`);
    psql(["-f", ARQUIVO_SQL]);
    sql(`INSERT INTO "relatorio_pdfs" ("id", "empresa_id", "atividade_id", "chave_arquivo", "versao", "tamanho", "atualizado_em") VALUES ('p1', 'e1', 'a1', 'e1/relatorio-pdf/2027/04/x.pdf', 'v1', 10, now())`);
    psql(["-f", ARQUIVO_SQL]); // 2ª rodada: nada muda, nada duplica
  });
  afterAll(() => { execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCH} CASCADE;`]); });

  it("cria a tabela (colunas, único por atividade, índices, FK em cascata) e rodar de novo não muda nada", () => {
    expect(sql(`SELECT string_agg(column_name || ':' || is_nullable, ',' ORDER BY ordinal_position) FROM information_schema.columns WHERE table_schema = '${SCH}' AND table_name = 'relatorio_pdfs'`))
      .toBe("id:NO,empresa_id:NO,atividade_id:NO,chave_arquivo:NO,versao:NO,tamanho:NO,criado_em:NO,atualizado_em:NO");
    expect(sql(`SELECT string_agg(indexname, ',' ORDER BY indexname) FROM pg_indexes WHERE schemaname = '${SCH}' AND tablename = 'relatorio_pdfs'`))
      .toBe("relatorio_pdfs_atividade_id_key,relatorio_pdfs_chave_arquivo_idx,relatorio_pdfs_empresa_id_idx,relatorio_pdfs_pkey");
    expect(sql(`SELECT count(*) FROM pg_constraint WHERE conrelid = '${SCH}.relatorio_pdfs'::regclass AND contype = 'f'`)).toBe("1");
    expect(sql(`SELECT count(*) FROM "relatorio_pdfs"`)).toBe("1");
    expect(() => sql(`INSERT INTO "relatorio_pdfs" ("id", "empresa_id", "atividade_id", "chave_arquivo", "versao", "tamanho", "atualizado_em") VALUES ('p2', 'e1', 'a1', 'k', 'v', 1, now())`)).toThrow();
    expect(() => sql(`INSERT INTO "relatorio_pdfs" ("id", "empresa_id", "atividade_id", "chave_arquivo", "versao", "tamanho", "atualizado_em") VALUES ('p3', 'e1', 'zz', 'k', 'v', 1, now())`)).toThrow();
    // as linhas que já existiam não mudam; apagar a atividade apaga a linha do PDF dela
    expect(sql(`SELECT count(*) FROM "atividades_os"`)).toBe("2");
    sql(`DELETE FROM "atividades_os" WHERE "id" = 'a1'`);
    expect(sql(`SELECT count(*) FROM "relatorio_pdfs"`)).toBe("0");
  });
});

describe.skipIf(!URL_PG)("rota do PDF da atividade (PostgreSQL real)", () => {
  let prisma: any;
  let m: ArmazenamentoMemoria;
  let LIMITE_REPASSAR_BYTES = 0; // de lib/arquivos/servidor (importado depois do DATABASE_URL do schema de teste)
  const token = async (id: string) => (await prisma.atividadeOs.findUnique({ where: { id }, select: { tokenRelatorio: true } })).tokenRelatorio as string;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    ({ LIMITE_REPASSAR_BYTES } = await import("@/lib/arquivos/servidor"));
    await import("@/app/(publico)/relatorio/atividade/[id]/pdf/route");

    const p = await Promise.all([1, 2, 3, 4].map((s) => fotoFicticia(1600, 1200, s * 13).then((b) => comoDataUrl(b))));
    const retrato = comoDataUrl(await fotoFicticia(1200, 1600, 5));
    const exif = comoDataUrl(await fotoFicticia(1600, 1200, 8, { orientacao: 6 }));

    for (const e of ["e1", "e2"]) {
      await prisma.empresa.create({ data: { id: e, nome: `Clima ${e}`, cnpj: e === "e1" ? "12.345.678/0001-90" : "98.765.432/0001-10", email: `${e}@x.com` } });
      await prisma.configuracao.create({ data: { empresaId: e } });
      await prisma.usuario.create({ data: { id: `u${e}`, empresaId: e, nome: "Ana", email: `ana@${e}.com`, senha: "x" } });
      await prisma.tecnico.create({ data: { id: `t${e}`, empresaId: e, nome: "Rafael Moura", cpf: e, telefone: "1", email: `rafael@${e}.com` } });
      await prisma.cliente.create({ data: { id: `c${e}`, empresaId: e, nome: "Clínica Exemplo", cpfCnpj: `1234567800019${e === "e1" ? 1 : 2}` } });
      await prisma.unidade.create({ data: { id: `un${e}`, empresaId: e, clienteId: `c${e}`, nome: "Matriz" } });
      await prisma.ordemServico.create({ data: { id: `os${e}`, empresaId: e, numero: "OS-4471", clienteId: `c${e}`, unidadeId: `un${e}`, criadoPorId: `u${e}`, descricao: "Preventiva", status: "CONCLUIDA" } });
    }
    const eq = (id: string, e: string, nome: string) => ({ id, empresaId: e, unidadeId: `un${e}`, tipo: "AR_CONDICIONADO_SPLIT", marca: "Daikin", modelo: "FTXS", nome });
    await prisma.equipamento.createMany({ data: [...NOMES.map((n, i) => eq(`q${i}`, "e1", n)), eq("qB", "e2", "Split da outra"), eq("qP", "e1", "Split pequeno")] });
    await prisma.atividadeOs.createMany({ data: [
      { id: "a1", empresaId: "e1", ordemServicoId: "ose1", titulo: "Preventiva mensal", tecnicoId: "te1", status: "CONCLUIDA" },
      { id: "aP", empresaId: "e1", ordemServicoId: "ose1", titulo: "Visita curta", tecnicoId: "te1", status: "CONCLUIDA" },
      { id: "b1", empresaId: "e2", ordemServicoId: "ose2", titulo: "Preventiva da outra", tecnicoId: "te2", status: "CONCLUIDA" },
    ] });
    await prisma.atividadeEquipamento.createMany({ data: [
      ...NOMES.map((_, i) => ({ atividadeId: "a1", equipamentoId: `q${i}`, feito: true, feitoEm: new Date() })),
      { atividadeId: "aP", equipamentoId: "qP", feito: true, feitoEm: new Date() },
      { atividadeId: "b1", equipamentoId: "qB", feito: true, feitoEm: new Date() },
    ] });
    // 99 fotos: por equipamento 4 de antes (uma em pé), 4 de depois (uma com EXIF de rotação) e 1 sem momento
    const fotos = NOMES.flatMap((_, i) => [
      ...[0, 1, 2].map((k) => ({ url: p[(i + k) % 4], momento: "ANTES" })), { url: retrato, momento: "ANTES" },
      ...[0, 1, 2].map((k) => ({ url: p[(i + k + 1) % 4], momento: "DEPOIS" })), { url: exif, momento: "DEPOIS" },
      { url: p[i % 4], momento: null, legenda: "Dreno desobstruído" },
    ].map((f, k) => ({ id: `f${i}_${k}`, empresaId: "e1", atividadeId: "a1", equipamentoId: `q${i}`, criadoEm: new Date(Date.UTC(2026, 11, 5, 12, i, k)), ...f })));
    for (let i = 0; i < fotos.length; i += 20) await prisma.fotoAtendimento.createMany({ data: fotos.slice(i, i + 20) });
    await prisma.fotoAtendimento.createMany({ data: [
      { id: "fP1", empresaId: "e1", atividadeId: "aP", equipamentoId: "qP", url: p[0], momento: "ANTES" },
      { id: "fP2", empresaId: "e1", atividadeId: "aP", equipamentoId: "qP", url: retrato, momento: "DEPOIS" },
      { id: "fB1", empresaId: "e2", atividadeId: "b1", equipamentoId: "qB", url: p[1], momento: "ANTES" },
    ] });
  }, 300_000);
  afterEach(() => definirArmazenamento(undefined));
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`]);
  });

  it("sem o token certo, 404 (sem token, token errado, token de outra empresa), com o armazenamento ligado ou não", async () => {
    for (const a of [null, armazenamentoEmMemoria()]) {
      definirArmazenamento(a);
      expect((await pdf("a1", null)).status).toBe(404);
      expect((await pdf("a1", "x".repeat(43))).status).toBe(404);
      expect((await pdf("a1", await token("b1"))).status).toBe(404);
      expect((await pdf("b1", await token("a1"))).status).toBe(404);
    }
    expect(await prisma.relatorioPdf.count()).toBe(0);
  });

  it("armazenamento DESLIGADO: direto na resposta, dentro do limite, divisão justa e o aviso no topo", async () => {
    definirArmazenamento(null);
    const res = await pdf("a1", await token("a1"));
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/pdf");
    expect(res.headers.get("content-disposition")).toBe(`attachment; filename="relatorio.pdf"; filename*=UTF-8''${encodeURIComponent("Relatório RELATÓRIO - OS-4471.pdf")}`);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    const bytes = new Uint8Array(await res.arrayBuffer());
    expect(bytes.length).toBeLessThanOrEqual(LIMITE_REPASSAR_BYTES);
    const imgs = await imagensDoPdf(bytes);
    expect(imgs.length).toBeLessThan(99);
    const conta = await fotosPorEquipamento(bytes);
    expect([...conta.keys()]).toEqual(NOMES);
    for (const [n, c] of conta) { expect(c.antes, n).toBeGreaterThanOrEqual(1); expect(c.depois, n).toBeGreaterThanOrEqual(1); }
    const primeira = (await pecasPorPagina(bytes))[0].flatMap((p) => ("texto" in p ? [p.texto] : []));
    expect(primeira.indexOf(`${99 - imgs.length} fotos ficaram de fora deste PDF.`)).toBeGreaterThanOrEqual(0);
    expect(primeira).toContain(`O PDF traz ${imgs.length} de 99. Todas as fotos estão no link do relatório.`);
    expect(await prisma.relatorioPdf.count()).toBe(0);
    // imprimir=1: o mesmo PDF, aberto no leitor
    const imp = await pdf("aP", await token("aP"), "&imprimir=1");
    expect(imp.headers.get("content-disposition")).toMatch(/^inline; /);
  });

  it("armazenamento LIGADO: grava, vai pelo endereço assinado com TODAS as fotos, reaproveita e troca quando o conteúdo muda", async () => {
    m = armazenamentoEmMemoria(); definirArmazenamento(m);
    const t = await token("a1");
    const r1 = await pdf("a1", t);
    expect(r1.status).toBe(302);
    expect(r1.headers.get("cache-control")).toBe("private, no-store");
    const chave1 = [...m.arquivos.keys()].find((k) => k.includes("/relatorio-pdf/"))!;
    expect(chave1).toMatch(/^e1\/relatorio-pdf\/\d{4}\/\d{2}\/[0-9a-f]{32}\.pdf$/);
    expect(m.arquivos.get(chave1)!.mime).toBe("application/pdf");
    const bytes = m.abrirEndereco(r1.headers.get("location")!)!;
    expect(bytes.length).toBeGreaterThan(LIMITE_REPASSAR_BYTES);
    expect(bytes.length).toBeLessThan(10 * 1024 * 1024);
    const imgs = await imagensDoPdf(bytes);
    expect(imgs).toHaveLength(99);
    expect(imgs.filter((i) => i.altura > i.largura)).toHaveLength(22); // em pé + EXIF de rotação, por equipamento
    for (const [n, c] of await fotosPorEquipamento(bytes)) expect(c, n).toEqual({ total: 9, antes: 4, depois: 4 });
    expect(await textoDoPdf(bytes)).not.toContain("ficaram de fora");
    const linha = await prisma.relatorioPdf.findUnique({ where: { atividadeId: "a1" } });
    expect(linha).toMatchObject({ empresaId: "e1", chaveArquivo: chave1, tamanho: bytes.length });
    expect(linha.versao).toMatch(/^[0-9a-f]{64}$/);

    // 2º pedido, nada mudou: o mesmo arquivo (nada gravado de novo)
    const r2 = await pdf("a1", t);
    expect(r2.status).toBe(302);
    expect(m.abrirEndereco(r2.headers.get("location")!)).toEqual(bytes);
    expect([...m.arquivos.keys()].filter((k) => k.includes("/relatorio-pdf/"))).toEqual([chave1]);

    // mudou o conteúdo (a legenda de uma foto): gera outro, troca a chave e apaga o anterior
    await prisma.fotoAtendimento.update({ where: { id: "f0_8" }, data: { legenda: "Dreno limpo e testado" } });
    const r3 = await pdf("a1", t);
    expect(r3.status).toBe(302);
    const pdfs = [...m.arquivos.keys()].filter((k) => k.includes("/relatorio-pdf/"));
    expect(pdfs).toHaveLength(1);
    expect(pdfs[0]).not.toBe(chave1);
    expect(m.apagadas).toContain(chave1);
    expect(await textoDoPdf(m.abrirEndereco(r3.headers.get("location")!)!)).toContain("Dreno limpo e testado");
    expect((await prisma.relatorioPdf.findUnique({ where: { atividadeId: "a1" } })).chaveArquivo).toBe(pdfs[0]);
  });

  it("PDF pequeno: vai nos bytes, baixando com o nome; fica guardado e é reaproveitado; imprimir=1 abre inline", async () => {
    m = armazenamentoEmMemoria(); definirArmazenamento(m);
    const t = await token("aP");
    const r = await pdf("aP", t);
    expect(r.status).toBe(200);
    expect(r.headers.get("content-disposition")).toMatch(/^attachment; filename="relatorio.pdf"; filename\*=UTF-8''/);
    const bytes = new Uint8Array(await r.arrayBuffer());
    expect(await imagensDoPdf(bytes)).toHaveLength(2);
    const chave = (await prisma.relatorioPdf.findUnique({ where: { atividadeId: "aP" } })).chaveArquivo;
    expect(m.arquivos.get(chave)!.bytes).toEqual(bytes);
    const imp = await pdf("aP", t, "&imprimir=1");
    expect(imp.headers.get("content-disposition")).toMatch(/^inline; /);
    expect(new Uint8Array(await imp.arrayBuffer())).toEqual(bytes);
    expect(m.arquivos.size).toBe(1);
  });

  it("multiempresa: a chave do PDF é da empresa da atividade; a linha de uma empresa não serve a outra", async () => {
    m = armazenamentoEmMemoria(); definirArmazenamento(m);
    const r = await pdf("b1", await token("b1"));
    expect(r.status).toBe(200);
    const linha = await prisma.relatorioPdf.findUnique({ where: { atividadeId: "b1" } });
    expect(linha.empresaId).toBe("e2");
    expect(linha.chaveArquivo.startsWith("e2/relatorio-pdf/")).toBe(true);
    expect(await textoDoPdf(new Uint8Array(await r.arrayBuffer()))).toContain("Clima e2");
  });

  it("falha ao gravar: entrega direta e nada órfão; dois pedidos ao mesmo tempo: fica um arquivo só", async () => {
    await prisma.relatorioPdf.deleteMany({ where: { atividadeId: "aP" } });
    m = armazenamentoEmMemoria(); definirArmazenamento(m);
    m.falhar.add("gravar");
    const r = await pdf("aP", await token("aP"));
    expect(r.status).toBe(200);
    expect(await imagensDoPdf(new Uint8Array(await r.arrayBuffer()))).toHaveLength(2);
    expect(m.arquivos.size).toBe(0);
    expect(await prisma.relatorioPdf.count({ where: { atividadeId: "aP" } })).toBe(0);

    const t = await token("aP");
    const [x, y] = await Promise.all([pdf("aP", t), pdf("aP", t)]);
    expect([x.status, y.status]).toEqual([200, 200]);
    const linha = await prisma.relatorioPdf.findUnique({ where: { atividadeId: "aP" } });
    expect([...m.arquivos.keys()]).toEqual([linha.chaveArquivo]);
  });

  it("?imprimir=1 na página do link leva ao mesmo PDF (no leitor)", async () => {
    const { default: Pagina } = await import("@/app/(publico)/relatorio/atividade/[id]/page");
    const t = await token("aP");
    const erro = await Pagina({ params: Promise.resolve({ id: "aP" }), searchParams: Promise.resolve({ t, imprimir: "1" }) }).then(() => null, (e: unknown) => e as { digest?: string });
    expect(erro?.digest).toContain(`/relatorio/atividade/aP/pdf?t=${encodeURIComponent(t)}&imprimir=1`);
  });
});
