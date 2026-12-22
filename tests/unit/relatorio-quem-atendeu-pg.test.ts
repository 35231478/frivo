/**
 * "Quem atendeu" no relatório da atividade (anotação 07/12), com as rotas reais, Prisma real e PostgreSQL real (dados
 * fictícios):
 *  - a foto de perfil do cadastro, o nome e a função de cada técnico PRESENTE (o ausente não sai), o responsável
 *    primeiro; sem foto, as iniciais; a linha "Equipe" de nomes sai do lugar;
 *  - a foto pela rota do link: só de técnico desta atividade e desta empresa; token errado, a mesma 404; a foto tirada
 *    com o celular deitado (EXIF) sai em pé;
 *  - o PDF com os mesmos nomes e a equipe; a seção "Foto de quem atendeu" desligada tira as fotos e deixa os nomes;
 *  - o "Quem atendeu" sai mesmo com o "Executado por" desligado;
 *  - 17/12: a foto da equipe ao lado do nome dela, na página (pela rota do link, só da equipe desta atividade) e no PDF.
 *   PG_TESTE_URL=postgresql://ci:ci@localhost:5432/ci npx vitest run tests/unit/relatorio-quem-atendeu-pg
 */
import { beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { renderToStaticMarkup } from "react-dom/server";
import sharp from "sharp";
import { permissoesVazias } from "@/lib/permissoes";
import { textoDoPdf } from "./pmoc-pdf-util";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_quem_atendeu_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
// Relatório único (c): o link da atividade leva ao relatório da OS (tests/unit/relatorio-links-antigos-pg). Aqui se
// confere o documento da atividade, que continua sendo o do PDF até o passo (e) e a página quando não há para onde ir
vi.mock("@/lib/relatorio-os/destino-unico-server", async (orig) => ({ ...(await orig<object>()), destinoDoLinkDaAtividade: async () => null }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/navigation", () => ({
  notFound: () => { throw new Error("NEXT_NOT_FOUND"); },
  redirect: (u: string) => { throw new Error(`REDIRECT ${u}`); },
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {} }),
}));

describe.skipIf(!URL_PG)("Quem atendeu: foto, nome e função de quem esteve na visita (PostgreSQL real)", () => {
  let prisma: any;
  const tk: Record<string, string> = {};

  const html = async (id: string) => {
    const { default: Pagina } = await import("@/app/(publico)/relatorio/atividade/[id]/page");
    return renderToStaticMarkup(await Pagina({ params: Promise.resolve({ id }), searchParams: Promise.resolve({ t: tk[id] }) })).replace(/<!-- -->/g, "");
  };
  const pdf = async (id: string) => {
    const { GET } = await import("@/app/(publico)/relatorio/atividade/[id]/pdf/route");
    const r = await GET(new NextRequest(`http://frivo.test/relatorio/atividade/${id}/pdf?t=${tk[id]}`), { params: Promise.resolve({ id }) });
    return textoDoPdf(new Uint8Array(await r.arrayBuffer()));
  };
  const foto = async (id: string, tecnicoId: string, token = tk[id]) => {
    const { GET } = await import("@/app/(publico)/relatorio/atividade/[id]/foto/[ref]/route");
    return GET(new NextRequest(`http://frivo.test/relatorio/atividade/${id}/foto/tc.${tecnicoId}?t=${token}&tam=mini`), { params: Promise.resolve({ id, ref: `tc.${tecnicoId}` }) });
  };
  const fotoRef = async (id: string, ref: string, token = tk[id]) => {
    const { GET } = await import("@/app/(publico)/relatorio/atividade/[id]/foto/[ref]/route");
    return GET(new NextRequest(`http://frivo.test/relatorio/atividade/${id}/foto/${ref}?t=${token}&tam=mini`), { params: Promise.resolve({ id, ref }) });
  };
  /** Quantas imagens o PDF desenha (todas as páginas) */
  const imagensDoPdf = async (id: string) => {
    const { GET } = await import("@/app/(publico)/relatorio/atividade/[id]/pdf/route");
    const { PDFDocument, PDFDict, PDFName } = await import("pdf-lib");
    const r = await GET(new NextRequest(`http://frivo.test/relatorio/atividade/${id}/pdf?t=${tk[id]}`), { params: Promise.resolve({ id }) });
    const doc = await PDFDocument.load(new Uint8Array(await r.arrayBuffer()));
    return doc.getPages().reduce((n, pg) => {
      const x = pg.node.Resources()?.lookup(PDFName.of("XObject"));
      return n + (x instanceof PDFDict ? x.keys().length : 0);
    }, 0);
  };
  const impressao = async (corpo: Record<string, unknown>) => {
    sessao.atual = { user: { id: "u-e1", name: "Ana", email: "a@x.com", empresaId: "e1", role: "ADMIN", permissoes: permissoesVazias() } };
    const { PUT } = await import("@/app/api/configuracoes/impressao-os/route");
    const { CONFIG_RELATORIO_PADRAO } = await import("@/lib/relatorio-os/config");
    const r = await PUT(new NextRequest("http://frivo.test/api/configuracoes/impressao-os", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...CONFIG_RELATORIO_PADRAO, ...corpo }) }));
    return r.status;
  };
  const dataUrl = (b: Buffer) => `data:image/jpeg;base64,${b.toString("base64")}`;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));

    for (const e of ["e1", "e2"]) {
      await prisma.empresa.create({ data: { id: e, nome: e === "e1" ? "Clima Exemplo" : "Gelo Norte", cnpj: e === "e1" ? "11.111.111/0001-11" : "22.222.222/0001-22", email: `${e}@x.com` } });
      await prisma.usuario.create({ data: { id: `u-${e}`, empresaId: e, nome: "Ana", email: `ana@${e}.com`, senha: "x" } });
      await prisma.configuracao.create({ data: { empresaId: e } });
    }
    const cargo = await prisma.cargo.create({ data: { empresaId: "e1", nome: "Técnico de refrigeração" } });
    // A foto "em pé" (300 x 400) gravada deitada, com a orientação do celular no EXIF
    const emPe = await sharp({ create: { width: 300, height: 400, channels: 3, background: "#7a9cb0" } }).jpeg().toBuffer();
    const deitada = await sharp(emPe).rotate(-90).jpeg().withMetadata({ orientation: 6 }).toBuffer();
    const quadrada = await sharp({ create: { width: 200, height: 200, channels: 3, background: "#b07a7a" } }).jpeg().toBuffer();
    const tec = (id: string, nome: string, extra: Record<string, unknown> = {}, e = "e1") =>
      prisma.tecnico.create({ data: { id, empresaId: e, nome, cpf: id, telefone: "1", email: `${id}@x.com`, ...extra } });
    await tec("t1", "Rafael Moura", { avatar: dataUrl(deitada), cargoId: cargo.id });
    await tec("t2", "Diego Santos", { avatar: dataUrl(quadrada) });
    await tec("t3", "Paulo Alves");
    await tec("t4", "Ausente Silva", { avatar: dataUrl(quadrada) });
    await tec("tOutra", "Outra Empresa", { avatar: dataUrl(quadrada) }, "e2");
    await prisma.equipe.create({ data: { id: "eq1", empresaId: "e1", nome: "Norte", liderId: "t1" } });
    // 17/12: a foto da equipe; a Sul (sem atividade aqui) e a de outra empresa também têm, e não abrem pelo link da a1
    await prisma.$executeRawUnsafe(`UPDATE equipes SET foto = $1 WHERE id = 'eq1'`, dataUrl(quadrada));
    await prisma.equipe.create({ data: { id: "eq2", empresaId: "e1", nome: "Sul", liderId: "t2" } });
    await prisma.$executeRawUnsafe(`UPDATE equipes SET foto = $1 WHERE id = 'eq2'`, dataUrl(quadrada));
    await prisma.equipe.create({ data: { id: "eqOutra", empresaId: "e2", nome: "Gelo", liderId: "tOutra" } });
    await prisma.$executeRawUnsafe(`UPDATE equipes SET foto = $1 WHERE id = 'eqOutra'`, dataUrl(quadrada));
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Escola Exemplo", cpfCnpj: "33.333.333/0001-33" } });
    await prisma.ordemServico.create({ data: { id: "os1", empresaId: "e1", numero: "OS-1", clienteId: "c1", criadoPorId: "u-e1", descricao: "x", status: "CONCLUIDA" } });
    await prisma.ordemServico.create({ data: { id: "os2", empresaId: "e1", numero: "OS-2", clienteId: "c1", criadoPorId: "u-e1", descricao: "x", status: "CONCLUIDA" } });
    const atividade = async (id: string, osId: string, extra: Record<string, unknown> = {}) => {
      const a = await prisma.atividadeOs.create({ data: {
        id, ordemServicoId: osId, empresaId: "e1", titulo: "Preventiva", tecnicoId: "t1", status: "CONCLUIDA",
        iniciadaEm: new Date("2026-12-04T11:12:00Z"), concluidaEm: new Date("2026-12-04T18:31:00Z"), ...extra,
      } });
      tk[id] = a.tokenRelatorio;
    };
    // a1: equipe Norte com Rafael (responsável), Diego, Paulo e o Ausente Silva, que o app informou que não foi
    await atividade("a1", "os1", { equipeId: "eq1", presentesEm: new Date("2026-12-04T11:00:00Z") });
    await prisma.atividadeTecnico.createMany({ data: ["t2", "t3", "t4"].map((tecnicoId) => ({ atividadeId: "a1", tecnicoId })) });
    await prisma.atividadePresente.createMany({ data: ["t1", "t2", "t3"].map((tecnicoId) => ({ atividadeId: "a1", tecnicoId })) });
    // a2: só o Rafael (sem equipe), noutra OS
    await atividade("a2", "os2");
  });

  it("a página mostra a foto, o nome e a função de quem esteve, o responsável primeiro; sem foto, as iniciais", async () => {
    const h = await html("a1");
    const bloco = h.slice(h.indexOf("data-quem-atendeu"), h.indexOf("</ul>", h.indexOf("data-quem-atendeu")));
    expect(bloco).toContain("Equipe Norte");
    const nomes = [...bloco.matchAll(/data-pessoa-nome="?[^>]*>([^<]+)</g)].map((m) => m[1]);
    expect(nomes).toEqual(["Rafael Moura", "Diego Santos", "Paulo Alves"]);
    expect(bloco).not.toContain("Ausente Silva");
    expect(bloco).toContain("Técnico de refrigeração · responsável");
    // a foto pela rota do link (com o token); o Paulo, sem foto, sai com as iniciais
    expect(bloco).toContain(`/relatorio/atividade/a1/foto/tc.t1?t=${tk.a1}&amp;tam=mini`);
    expect(bloco).toContain("/foto/tc.t2?");
    expect(bloco).not.toContain("/foto/tc.t3?");
    expect(bloco).toMatch(/>PA</);
    // a linha "Equipe" de nomes não repete o bloco
    expect(h).not.toContain('data-execucao="equipe"');
  });

  it("a foto sai só pela rota do link certo, de técnico desta atividade, em pé", async () => {
    const r = await foto("a1", "t1");
    expect(r.status).toBe(200);
    expect(r.headers.get("Content-Type")).toBe("image/jpeg");
    const meta = await sharp(Buffer.from(await r.arrayBuffer())).metadata();
    expect(meta.height!).toBeGreaterThan(meta.width!); // a foto deitada (EXIF) sai em pé
    expect((await foto("a1", "t2")).status).toBe(200);
    // sem foto, de outra empresa, de fora desta atividade (o Diego não está na a2) ou com o token errado: a mesma 404
    expect((await foto("a1", "t3")).status).toBe(404);
    expect((await foto("a1", "tOutra")).status).toBe(404);
    expect((await foto("a2", "t2")).status).toBe(404);
    expect((await foto("a1", "t1", tk.a2)).status).toBe(404);
  });

  it("17/12: a foto da equipe ao lado do nome, pela rota do link e só da equipe desta atividade", async () => {
    const h = await html("a1");
    const rotulo = h.slice(h.indexOf("data-equipe-nome"), h.indexOf("</p>", h.indexOf("data-equipe-nome")));
    expect(rotulo).toContain("data-foto-equipe-relatorio");
    expect(rotulo).toContain(`/relatorio/atividade/a1/foto/tm.eq1?t=${tk.a1}&amp;tam=mini`);
    expect(rotulo).toContain("Equipe Norte");
    expect(h).not.toContain("data:image"); // a foto não vai dentro do HTML
    expect((await fotoRef("a1", "tm.eq1")).status).toBe(200);
    // outra equipe da empresa, equipe de outra empresa, token de outra atividade: a mesma 404
    expect((await fotoRef("a1", "tm.eq2")).status).toBe(404);
    expect((await fotoRef("a1", "tm.eqOutra")).status).toBe(404);
    expect((await fotoRef("a1", "tm.eq1", tk.a2)).status).toBe(404);
    // sem equipe na atividade, nada de foto de equipe
    expect(await html("a2")).not.toContain("data-foto-equipe-relatorio");
  });

  it("17/12: o PDF desenha a foto da equipe; sem a foto no cadastro, uma imagem a menos", async () => {
    const { fotoDaEquipeParaPdf } = await import("@/lib/relatorio-os/quem-atendeu-server");
    expect(await fotoDaEquipeParaPdf("e1", "eq1")).toMatch(/^data:image\/png;base64,/);
    expect(await fotoDaEquipeParaPdf("e1", "eqOutra")).toBeNull(); // de outra empresa
    const comFoto = await imagensDoPdf("a1");
    await prisma.$executeRawUnsafe(`UPDATE equipes SET foto = NULL WHERE id = 'eq1'`);
    try {
      expect(await imagensDoPdf("a1")).toBe(comFoto - 1);
      expect(await pdf("a1")).toContain("Equipe Norte");
    } finally {
      await prisma.$executeRawUnsafe(`UPDATE equipes SET foto = $1 WHERE id = 'eq1'`, dataUrl(await sharp({ create: { width: 200, height: 200, channels: 3, background: "#b07a7a" } }).jpeg().toBuffer()));
    }
  });

  it("sem equipe, o rótulo é Quem atendeu e o técnico sozinho não leva 'responsável'", async () => {
    const h = await html("a2");
    const bloco = h.slice(h.indexOf("data-quem-atendeu"));
    expect(bloco).toContain("Quem atendeu");
    expect(bloco).toContain("Rafael Moura");
    expect(bloco.slice(0, bloco.indexOf("</ul>"))).not.toContain("responsável");
  });

  it("o PDF leva a equipe e as mesmas pessoas (o ausente não)", async () => {
    const t = await pdf("a1");
    expect(t).toContain("Equipe Norte");
    for (const n of ["Rafael Moura", "Diego Santos", "Paulo Alves"]) expect(t).toContain(n);
    // a função longa quebra em duas linhas, sem reticências
    expect(t.replace(/\s+/g, " ")).toContain("Técnico de refrigeração · responsável");
    expect(t).not.toContain("Ausente Silva");
  });

  it("com a seção 'Foto de quem atendeu' desligada, só os nomes; com o 'Executado por' desligado, o bloco continua", async () => {
    expect(await impressao({ fotoQuemAtendeu: { ativo: false, cliente: false }, executadoPor: { ativo: false, cliente: false } })).toBe(200);
    const h = await html("a1");
    const bloco = h.slice(h.indexOf("data-quem-atendeu"), h.indexOf("</ul>", h.indexOf("data-quem-atendeu")));
    expect(bloco).toContain("Rafael Moura");
    expect(bloco).not.toContain("/foto/tc.");
    expect(bloco).not.toMatch(/>PA</);
    expect(await pdf("a1")).toContain("Diego Santos");
    expect(await impressao({})).toBe(200);
  });

  it("17/12: sem CPF ou CNPJ de verdade, o documento do cliente some (nada de \"CNPJ 0\"), na página e no PDF", async () => {
    const contar = (t: string) => (t.match(/CNPJ/g) ?? []).length;
    // Com o CNPJ: a capa do PDF leva o da empresa e o do cliente; a página, a linha do documento
    const comDoc = await pdf("a1");
    expect(comDoc).toContain("33.333.333/0001-33");
    expect(contar(comDoc)).toBe(2);
    expect(await html("a1")).toContain("data-documento-cliente");
    for (const lixo of ["0", "", "123"]) {
      await prisma.cliente.update({ where: { id: "c1" }, data: { cpfCnpj: lixo } });
      try {
        const t = await pdf("a1");
        expect(t).not.toContain("CPF/CNPJ");
        // só o CNPJ da empresa, no cabeçalho
        expect(contar(t)).toBe(1);
        expect(t).toContain("11.111.111/0001-11");
        expect(await html("a1")).not.toContain("data-documento-cliente");
      } finally {
        await prisma.cliente.update({ where: { id: "c1" }, data: { cpfCnpj: "33.333.333/0001-33" } });
      }
    }
  });

});
