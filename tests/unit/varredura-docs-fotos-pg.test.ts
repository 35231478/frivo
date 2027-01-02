/**
 * Varredura de documentos (PR 7b) — fotos por referência e os relatórios da medição. Prisma real num PostgreSQL real:
 *  - DOC-23: a página do aceite e a impressão interna da OS não levam as fotos no HTML; cada uma vem pela rota de foto
 *    dela (aceite: pelo token; interna: pela sessão, com a permissão e a empresa dela). Outra empresa: a mesma 404;
 *  - DOC-40: o relatório da medição traz os blocos dos equipamentos (checklist e fotos de antes e depois);
 *  - DOC-42: a impressão da medição tem as mesmas seções da página;
 *  - DOC-44: as fotos da medição vêm pela rota do link de cada relatório (miniatura na tela, cheia na impressão).
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/varredura-docs-fotos-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import sharp from "sharp";
import { NextRequest } from "next/server";
import { renderToStaticMarkup } from "react-dom/server";
import { permissoesTotais, permissoesVazias } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_varredura_docs_fotos_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("@/lib/auth-portal", () => ({ getPortalSession: vi.fn(async () => null) }));
vi.mock("next/navigation", () => ({
  notFound: () => { throw new Error("NEXT_NOT_FOUND"); },
  redirect: (u: string) => { throw new Error(`REDIRECT ${u}`); },
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {} }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}));

const logar = (empresaId: string | null, permissoes = permissoesTotais()) => {
  sessao.atual = empresaId ? { user: { id: `u-${empresaId}`, name: "Ana", email: `ana@${empresaId}.com`, empresaId, role: "OPERADOR", permissoes, tecnicoId: null } } : null;
};

async function jpeg(w: number, h: number) {
  const ruido = Buffer.alloc(w * h * 3);
  for (let i = 0; i < ruido.length; i++) ruido[i] = (i * 2654435761) >>> 24;
  return new Uint8Array(await sharp(ruido, { raw: { width: w, height: h, channels: 3 } }).jpeg({ quality: 90 }).toBuffer());
}
const dataUrl = (b: Uint8Array) => `data:image/jpeg;base64,${Buffer.from(b).toString("base64")}`;

describe.skipIf(!URL_PG)("Varredura PR 7b: fotos por referência e relatórios da medição (PostgreSQL real)", () => {
  let prisma: any;
  let foto: Uint8Array;
  const TK_ACEITE = "tok-aceite-os1-000000000001";
  const TK_REL = "tok-rel-medicao-os1-0001";
  const TK_MED = "tok-medicao-e1-000000001";

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    foto = await jpeg(1200, 900);

    for (const [e, cnpj] of [["e1", "11.111.111/0001-11"], ["e2", "22.222.222/0001-22"]]) {
      await prisma.empresa.create({ data: { id: e, nome: e === "e1" ? "Clima Total" : "Gelo Norte", cnpj, email: `${e}@x.com` } });
      await prisma.usuario.create({ data: { id: `u-${e}`, empresaId: e, nome: "Ana", email: `ana@${e}.com`, senha: "x" } });
      await prisma.cliente.create({ data: { id: `c-${e}`, empresaId: e, nome: `Cliente ${e}`, cpfCnpj: e === "e1" ? "33.333.333/0001-33" : "44.444.444/0001-44" } });
      await prisma.unidade.create({ data: { id: `un-${e}`, empresaId: e, clienteId: `c-${e}`, nome: "Matriz" } });
      await prisma.equipamento.create({ data: { id: `eq-${e}`, empresaId: e, unidadeId: `un-${e}`, tipo: "AR_CONDICIONADO_SPLIT", marca: "Daikin", modelo: "FTX", nome: "Split recepção" } });
      await prisma.ordemServico.create({ data: { id: `os-${e}`, empresaId: e, numero: "OS-1", clienteId: `c-${e}`, unidadeId: `un-${e}`, criadoPorId: `u-${e}`, descricao: "Preventiva", status: "CONCLUIDA", dataConclusao: new Date() } });
      await prisma.atividadeOs.create({ data: { id: `a-${e}`, ordemServicoId: `os-${e}`, empresaId: e, titulo: "Preventiva", status: "CONCLUIDA" } });
      await prisma.atividadeEquipamento.create({ data: { atividadeId: `a-${e}`, equipamentoId: `eq-${e}`, feito: true } });
      await prisma.fotoAtendimento.create({ data: { id: `f-${e}`, empresaId: e, atividadeId: `a-${e}`, equipamentoId: `eq-${e}`, url: dataUrl(foto), momento: "ANTES" } });
    }
    await prisma.osAceite.create({ data: { empresaId: "e1", ordemServicoId: "os-e1", token: TK_ACEITE } });
    await prisma.medicao.create({ data: { id: "m1", empresaId: "e1", clienteId: "c-e1", numero: "MED-1", tokenPublico: TK_MED, status: "AGUARDANDO_APROVACAO", valorTotal: 100, valorLiquido: 100 } });
    await prisma.relatorioOs.create({ data: { id: "r1", empresaId: "e1", ordemServicoId: "os-e1", medicaoId: "m1", numero: "REL-1", mesReferencia: 12, anoReferencia: 2026, tokenPublico: TK_REL, escopo: "MEDICAO_COMPLETA" } });
    await Promise.all([
      import("@/app/(publico)/relatorio/aceite/[token]/foto/[ref]/route"), import("@/app/api/ordens/[id]/relatorio-foto/[ref]/route"),
      import("@/app/(publico)/relatorio/aceite/[token]/page"), import("@/app/(publico)/medicao/[token]/page"), import("@/app/(publico)/medicao/[token]/imprimir/page"),
    ]);
  }, 240_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  const rotaAceite = async (token: string, ref: string) => {
    const { GET } = await import("@/app/(publico)/relatorio/aceite/[token]/foto/[ref]/route");
    return GET(new NextRequest(`http://frivo.test/relatorio/aceite/${token}/foto/${ref}?tam=mini`), { params: Promise.resolve({ token, ref }) });
  };
  const rotaInterna = async (id: string, ref: string) => {
    const { GET } = await import("@/app/api/ordens/[id]/relatorio-foto/[ref]/route");
    return GET(new NextRequest(`http://frivo.test/api/ordens/${id}/relatorio-foto/${ref}?tam=cheia`), { params: Promise.resolve({ id, ref }) });
  };

  it("DOC-23: a rota do aceite serve só foto da OS do aceite; token errado e foto de outra empresa, a mesma 404", async () => {
    const ok = await rotaAceite(TK_ACEITE, "fa.f-e1");
    expect(ok.status).toBe(200);
    expect(ok.headers.get("Content-Type")).toBe("image/jpeg");
    expect((await rotaAceite(TK_ACEITE, "fa.f-e2")).status).toBe(404);
    expect((await rotaAceite("token-que-nao-existe", "fa.f-e1")).status).toBe(404);
  });

  it("DOC-23: a página do aceite não leva a foto no HTML; aponta para a rota do aceite", async () => {
    const { default: Pagina } = await import("@/app/(publico)/relatorio/aceite/[token]/page");
    const html = renderToStaticMarkup(await Pagina({ params: Promise.resolve({ token: TK_ACEITE }) }));
    expect(html).not.toContain("data:image/jpeg");
    expect(html).toContain(`/relatorio/aceite/${TK_ACEITE}/foto/fa.f-e1?tam=mini`);
  });

  it("DOC-23: a rota interna pede a sessão e a permissão, e só lê foto da OS na empresa da sessão", async () => {
    logar(null);
    expect((await rotaInterna("os-e1", "fa.f-e1")).status).toBe(401);
    logar("e1", permissoesVazias());
    expect((await rotaInterna("os-e1", "fa.f-e1")).status).toBe(403);
    logar("e1");
    expect((await rotaInterna("os-e1", "fa.f-e1")).status).toBe(200);
    expect((await rotaInterna("os-e1", "fa.f-e2")).status).toBe(404); // foto de outra OS (e de outra empresa)
    logar("e2");
    expect((await rotaInterna("os-e1", "fa.f-e1")).status).toBe(404); // a OS de outra empresa não existe para a sessão
  });

  it("DOC-40/44: o relatório da medição traz os blocos dos equipamentos com as fotos pela rota do link", async () => {
    const { relatoriosDaMedicao } = await import("@/lib/medicao-relatorios-server");
    const tela = await relatoriosDaMedicao({ id: "m1", empresaId: "e1", contratoId: null });
    const fotos = tela.consolidado!.blocos!.flatMap((b: any) => b.fotos);
    expect(fotos.map((f: any) => f.url)).toEqual([`/relatorio/${TK_REL}/foto/fa.f-e1?tam=mini`]);
    const impressao = await relatoriosDaMedicao({ id: "m1", empresaId: "e1", contratoId: null }, true);
    expect(impressao.consolidado!.blocos!.flatMap((b: any) => b.fotos)[0].url).toBe(`/relatorio/${TK_REL}/foto/fa.f-e1?tam=cheia`);
    // A medição de outra empresa não acha o relatório de e1, mesmo com o id da medição
    expect((await relatoriosDaMedicao({ id: "m1", empresaId: "e2", contratoId: null })).consolidado).toBeNull();
  });

  it("DOC-42: a página e a impressão da medição têm as mesmas seções, sem foto dentro do HTML", async () => {
    const { default: Pagina } = await import("@/app/(publico)/medicao/[token]/page");
    const { default: Imprimir } = await import("@/app/(publico)/medicao/[token]/imprimir/page");
    const tela = renderToStaticMarkup(await Pagina({ params: Promise.resolve({ token: TK_MED }) }));
    const pdf = renderToStaticMarkup(await Imprimir({ params: Promise.resolve({ token: TK_MED }) }));
    const secoes = (h: string) => [...h.matchAll(/data-relatorio-medicao="([^"]+)"/g)].map((m) => m[1]);
    expect(secoes(tela)).toEqual(["consolidado"]);
    expect(secoes(pdf)).toEqual(secoes(tela));
    for (const h of [tela, pdf]) {
      expect(h).not.toContain("data:image/jpeg");
      expect(h).toContain("Split recepção"); // o bloco do equipamento (DOC-40)
    }
    expect(tela).toContain(`/relatorio/${TK_REL}/foto/fa.f-e1?tam=mini`);
    expect(pdf).toContain(`/relatorio/${TK_REL}/foto/fa.f-e1?tam=cheia`);
  });
});
