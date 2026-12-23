/**
 * R1 (teste de campo 05/12) — LINK LEVE: a página pública não leva as fotos dentro do HTML; cada foto vem pela rota de
 * foto do próprio link, protegida pelo mesmo token. Prisma real num PostgreSQL real (schema descartável):
 *  - rota: token errado, sem token, foto de outra atividade, de outra OS ou de outra empresa, ref inválida: a MESMA 404;
 *  - mini (~320 px) menor que a cheia (800 px, a de impressão); foto EM PÉ continua em pé; EXIF de rotação aplicado e
 *    retirado; cabeçalhos: cache privado e imutável, sem referrer, fora dos buscadores;
 *  - todas as origens com ref: fotos do atendimento, do formulário, das fotos do serviço (anexo), dos adicionais;
 *  - foto no armazenamento (chave): a miniatura sai de lá;
 *  - a página (atividade e OS): nenhum data URL de foto no HTML, só os endereços da rota.
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/r1-pagina-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import sharp from "sharp";
import { NextRequest } from "next/server";
import { renderToStaticMarkup } from "react-dom/server";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_r1_pagina_pg_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

// Relatório único (c): o link da atividade leva ao relatório da OS (tests/unit/relatorio-links-antigos-pg). Aqui se
// confere o documento da atividade, que continua sendo o do PDF até o passo (e) e a página quando não há para onde ir
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => null) })); // quem abre o link não está logado
vi.mock("@/lib/relatorio-os/destino-unico-server", async (orig) => ({ ...(await orig<object>()), destinoDoLinkDaAtividade: async () => null }));
vi.mock("next/navigation", () => ({
  notFound: () => { throw new Error("NEXT_NOT_FOUND"); },
  redirect: (u: string) => { throw new Error(`REDIRECT ${u}`); },
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {} }),
}));

/** Foto de celular fictícia: ruído (não comprime fácil) no tamanho pedido; `exif` grava a orientação */
async function jpeg(w: number, h: number, op: { orientacao?: number } = {}) {
  const ruido = Buffer.alloc(w * h * 3);
  for (let i = 0; i < ruido.length; i++) ruido[i] = (i * 2654435761) >>> 24;
  let s = sharp(ruido, { raw: { width: w, height: h, channels: 3 } }).jpeg({ quality: 90 });
  if (op.orientacao) s = s.withMetadata({ orientation: op.orientacao });
  return new Uint8Array(await s.toBuffer());
}
const dataUrl = (b: Uint8Array) => `data:image/jpeg;base64,${Buffer.from(b).toString("base64")}`;

describe.skipIf(!URL_PG)("R1: fotos do link pela rota (PostgreSQL real)", () => {
  let prisma: any;
  let memoria: any;
  const tk: Record<string, string> = {};
  const fotos: Record<string, Uint8Array> = {};

  const rotaAtividade = async (id: string, ref: string, q: string) => {
    const { GET } = await import("@/app/(publico)/relatorio/atividade/[id]/foto/[ref]/route");
    return GET(new NextRequest(`http://frivo.test/relatorio/atividade/${id}/foto/${ref}?${q}`), { params: Promise.resolve({ id, ref }) });
  };
  const rotaOs = async (token: string, ref: string, tam = "mini") => {
    const { GET } = await import("@/app/(publico)/relatorio/os/[token]/foto/[ref]/route");
    return GET(new NextRequest(`http://frivo.test/relatorio/os/${token}/foto/${ref}?tam=${tam}`), { params: Promise.resolve({ token, ref }) });
  };
  const rotaRel = async (token: string, ref: string) => {
    const { GET } = await import("@/app/(publico)/relatorio/[token]/foto/[ref]/route");
    return GET(new NextRequest(`http://frivo.test/relatorio/${token}/foto/${ref}?tam=mini`), { params: Promise.resolve({ token, ref }) });
  };
  const imagem = async (r: Response) => { const b = Buffer.from(await r.arrayBuffer()); return { b, meta: await sharp(b).metadata() }; };

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    const { armazenamentoEmMemoria } = await import("@/lib/arquivos/memoria");
    const { definirArmazenamento } = await import("@/lib/arquivos/armazenamento");
    memoria = armazenamentoEmMemoria();
    definirArmazenamento(memoria);

    fotos.emPe = await jpeg(1200, 1800);
    fotos.exif = await jpeg(1800, 1200, { orientacao: 6 }); // gravada deitada; o celular manda girar 90°: em pé
    fotos.outra = await jpeg(900, 600);

    for (const [e, cnpj] of [["e1", "11.111.111/0001-11"], ["e2", "22.222.222/0001-22"]]) {
      await prisma.empresa.create({ data: { id: e, nome: e === "e1" ? "Clima Total" : "Gelo Norte", cnpj, email: `${e}@x.com` } });
      await prisma.usuario.create({ data: { id: `u-${e}`, empresaId: e, nome: "Ana", email: `ana@${e}.com`, senha: "x" } });
    }
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Shopping Norte", cpfCnpj: "33.333.333/0001-33" } });
    await prisma.cliente.create({ data: { id: "c2", empresaId: "e2", nome: "Hospital Sul", cpfCnpj: "44.444.444/0001-44" } });
    await prisma.unidade.create({ data: { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Loja 12" } });
    await prisma.unidade.create({ data: { id: "un2", empresaId: "e2", clienteId: "c2", nome: "UTI" } });
    await prisma.equipamento.create({ data: { id: "eq1", empresaId: "e1", unidadeId: "un1", tipo: "AR_CONDICIONADO_SPLIT", marca: "Daikin", modelo: "FTX", nome: "Split recepção" } });
    await prisma.equipamento.create({ data: { id: "eq2", empresaId: "e2", unidadeId: "un2", tipo: "AR_CONDICIONADO_SPLIT", marca: "LG", modelo: "Dual" } });
    await prisma.ordemServico.create({ data: { id: "os1", empresaId: "e1", numero: "OS-1", clienteId: "c1", criadoPorId: "u-e1", descricao: "Preventiva", status: "CONCLUIDA" } });
    await prisma.ordemServico.create({ data: { id: "os2", empresaId: "e2", numero: "OS-1", clienteId: "c2", criadoPorId: "u-e2", descricao: "Corretiva" } });
    for (const [id, os, emp] of [["a1", "os1", "e1"], ["a2", "os1", "e1"], ["b1", "os2", "e2"]]) {
      const a = await prisma.atividadeOs.create({ data: { id, ordemServicoId: os, empresaId: emp, titulo: `Atividade ${id}`, status: "CONCLUIDA" } });
      tk[id] = a.tokenRelatorio;
    }
    await prisma.atividadeEquipamento.create({ data: { atividadeId: "a1", equipamentoId: "eq1", feito: true } });
    await prisma.atividadeEquipamento.create({ data: { atividadeId: "a2", equipamentoId: "eq1", feito: true } });
    await prisma.atividadeEquipamento.create({ data: { atividadeId: "b1", equipamentoId: "eq2", feito: true } });
    await prisma.fotoAtendimento.createMany({ data: [
      { id: "fpe", empresaId: "e1", atividadeId: "a1", equipamentoId: "eq1", url: dataUrl(fotos.emPe), momento: "ANTES" },
      { id: "fex", empresaId: "e1", atividadeId: "a1", equipamentoId: "eq1", url: dataUrl(fotos.exif), momento: "DEPOIS", legenda: "Serpentina limpa" },
      { id: "fa2", empresaId: "e1", atividadeId: "a2", equipamentoId: "eq1", url: dataUrl(fotos.outra), momento: "ANTES" },
      { id: "fb1", empresaId: "e2", atividadeId: "b1", equipamentoId: "eq2", url: dataUrl(fotos.outra), momento: "ANTES" },
    ] });
    // A foto que já mora no armazenamento (com a miniatura pronta)
    const { guardarFotoAtendimento } = await import("@/lib/arquivos/foto-atendimento");
    const g = await guardarFotoAtendimento("e1", fotos.emPe);
    await prisma.fotoAtendimento.create({ data: { id: "fch", empresaId: "e1", atividadeId: "a1", equipamentoId: "eq1", ...g!.campos } });
    // As outras origens: formulário da atividade, foto do serviço (anexo tirado no app) e adicional
    await prisma.formularioTemplate.create({ data: { id: "fm1", empresaId: "e1", nome: "Visita" } });
    await prisma.formularioCampo.create({ data: { id: "cp1", formularioId: "fm1", label: "Foto da fachada", tipo: "FOTO" } });
    await prisma.atividadeResposta.create({ data: { id: "ra1", atividadeId: "a1", campoId: "cp1", formularioId: "fm1", arquivoUrl: dataUrl(fotos.outra) } });
    // Fotos do chat: a posta no relatório (conversa principal) e uma de outra conversa (nunca vai para o cliente)
    const fotoChat = (id: string, canal: string, noRelatorio: boolean) => prisma.osComentario.create({ data: {
      id: `m-${id}`, empresaId: "e1", ordemServicoId: "os1", atividadeId: "a1", usuarioId: "u-e1", autorNome: "Ana", origem: "APP", texto: "Dreno", canal,
      foto: { create: { id, empresaId: "e1", tipo: "image/jpeg", tamanho: fotos.outra.length, conteudo: dataUrl(fotos.outra), miniatura: dataUrl(fotos.outra), noRelatorio } },
    } });
    await fotoChat("cf1", "PRINCIPAL", true);
    await fotoChat("cf2", "PRINCIPAL", false);
    await fotoChat("cf3", "SETOR", true);
    // A foto geral marcada para o relatório (ax1) entra; a não marcada (ax2, o carro no estacionamento) não (REL-4453)
    await prisma.osAnexo.create({ data: { id: "ax1", ordemServicoId: "os1", atividadeId: "a1", nome: "quadro.jpg", tipo: "image/jpeg", tamanho: fotos.outra.length, conteudo: dataUrl(fotos.outra), legenda: "Quadro elétrico", noRelatorio: true } });
    await prisma.osAnexo.create({ data: { id: "ax2", ordemServicoId: "os1", atividadeId: "a1", nome: "carro.jpg", tipo: "image/jpeg", tamanho: fotos.outra.length, conteudo: dataUrl(fotos.outra), legenda: "Veículo no estacionamento" } });
    await prisma.servicoAdicional.create({ data: { id: "sa1", empresaId: "e1", ordemServicoId: "os1", atividadeId: "a1", descricao: "Troca do capacitor", fotos: { create: { id: "saf1", empresaId: "e1", url: dataUrl(fotos.outra) } } } });
    await prisma.relatorioOs.create({ data: { id: "r1", empresaId: "e1", ordemServicoId: "os1", numero: "REL-1", mesReferencia: 12, anoReferencia: 2026, tokenPublico: "tok-relatorio-os1-0001", escopo: "GERAL" } });
    await prisma.relatorioOs.create({ data: { id: "r2", empresaId: "e2", ordemServicoId: "os2", numero: "REL-1", mesReferencia: 12, anoReferencia: 2026, tokenPublico: "tok-relatorio-os2-0001", escopo: "GERAL" } });
    await Promise.all([
      import("@/app/(publico)/relatorio/atividade/[id]/foto/[ref]/route"), import("@/app/(publico)/relatorio/os/[token]/foto/[ref]/route"),
      import("@/app/(publico)/relatorio/[token]/foto/[ref]/route"), import("@/app/(publico)/relatorio/atividade/[id]/page"), import("@/app/(publico)/relatorio/os/[token]/page"),
    ]);
  }, 240_000);

  afterAll(async () => {
    const { definirArmazenamento } = await import("@/lib/arquivos/armazenamento");
    definirArmazenamento(undefined);
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("token certo: mini e cheia em JPEG, mini menor; cabeçalhos de link (privado, imutável, sem referrer, noindex)", async () => {
    const mini = await rotaAtividade("a1", "fa.fpe", `t=${tk.a1}&tam=mini`);
    const cheia = await rotaAtividade("a1", "fa.fpe", `t=${tk.a1}&tam=cheia`);
    expect([mini.status, cheia.status]).toEqual([200, 200]);
    for (const r of [mini, cheia]) {
      expect(r.headers.get("Content-Type")).toBe("image/jpeg");
      expect(r.headers.get("Cache-Control")).toMatch(/^private, max-age=\d{7,}, immutable$/);
      expect(r.headers.get("Referrer-Policy")).toBe("no-referrer");
      expect(r.headers.get("X-Robots-Tag")).toContain("noindex");
    }
    const [m, c] = [await imagem(mini), await imagem(cheia)];
    expect(m.b.length).toBeLessThan(c.b.length);
    expect(Math.max(m.meta.width!, m.meta.height!)).toBeLessThanOrEqual(320);
    expect(Math.max(c.meta.width!, c.meta.height!)).toBeLessThanOrEqual(800);
    expect(c.b.length).toBeLessThan(fotos.emPe.length);
  });

  it("foto EM PÉ continua em pé; EXIF de rotação aplicado (e retirado da saída)", async () => {
    for (const tam of ["mini", "cheia"]) {
      const pe = await imagem(await rotaAtividade("a1", "fa.fpe", `t=${tk.a1}&tam=${tam}`));
      expect(pe.meta.height!).toBeGreaterThan(pe.meta.width!);
      const ex = await imagem(await rotaAtividade("a1", "fa.fex", `t=${tk.a1}&tam=${tam}`));
      expect(ex.meta.height!).toBeGreaterThan(ex.meta.width!); // gravada 1800x1200 com orientação 6: sai em pé
      expect(ex.meta.orientation ?? 1).toBe(1);
      expect(ex.meta.exif).toBeUndefined();
    }
  });

  it("sem token, token errado, token de outra atividade: a MESMA 404 (sem imagem)", async () => {
    const respostas = [
      await rotaAtividade("a1", "fa.fpe", "tam=mini"),
      await rotaAtividade("a1", "fa.fpe", `t=${"x".repeat(43)}&tam=mini`),
      await rotaAtividade("a1", "fa.fpe", `t=${tk.a2}&tam=mini`),
      await rotaAtividade("zz", "fa.fpe", `t=${tk.a1}&tam=mini`),
      await rotaOs("tok-que-nao-existe-00", "fa.fpe"),
    ];
    for (const r of respostas) {
      expect(r.status).toBe(404);
      expect(r.headers.get("Content-Type")).not.toContain("image");
      expect(await r.text()).toBe("Registro não encontrado. Atualize a página.");
    }
  });

  it("foto de OUTRA atividade (mesma OS), de outra empresa, ou ref inválida: 404", async () => {
    expect((await rotaAtividade("a1", "fa.fa2", `t=${tk.a1}&tam=mini`)).status).toBe(404);
    expect((await rotaAtividade("a1", "fa.fb1", `t=${tk.a1}&tam=mini`)).status).toBe(404);
    expect((await rotaAtividade("b1", "fa.fpe", `t=${tk.b1}&tam=mini`)).status).toBe(404);
    for (const ref of ["xx.fpe", "fa.", "fa.f..pe", "fa"]) expect((await rotaAtividade("a1", ref, `t=${tk.a1}&tam=mini`)).status).toBe(404);
    // a origem certa com o id de outra origem também não
    expect((await rotaAtividade("a1", "sa.fpe", `t=${tk.a1}&tam=mini`)).status).toBe(404);
  });

  it("link da OS: as fotos de todas as atividades da OS; de outra empresa, 404", async () => {
    expect((await rotaOs("tok-relatorio-os1-0001", "fa.fa2")).status).toBe(200);
    expect((await rotaOs("tok-relatorio-os1-0001", "fa.fpe", "cheia")).status).toBe(200);
    expect((await rotaOs("tok-relatorio-os1-0001", "fa.fb1")).status).toBe(404);
    expect((await rotaOs("tok-relatorio-os2-0001", "fa.fpe")).status).toBe(404);
    expect((await rotaRel("tok-relatorio-os1-0001", "fa.fpe")).status).toBe(200);
    expect((await rotaRel("tok-relatorio-os2-0001", "fa.fpe")).status).toBe(404);
  });

  it("as outras origens também têm ref: formulário, foto do serviço (anexo), adicional", async () => {
    for (const ref of ["ra.ra1", "ax.ax1", "sa.saf1", "cf.cf1"]) {
      const r = await rotaAtividade("a1", ref, `t=${tk.a1}&tam=mini`);
      expect([ref, r.status, r.headers.get("Content-Type")]).toEqual([ref, 200, "image/jpeg"]);
      expect((await rotaAtividade("b1", ref, `t=${tk.b1}&tam=mini`)).status).toBe(404);
    }
    // a foto geral que não foi marcada para o relatório não abre pelo link; tirada do relatório também não
    expect((await rotaAtividade("a1", "ax.ax2", `t=${tk.a1}&tam=mini`)).status).toBe(404);
    await prisma.servicoAdicionalFoto.update({ where: { id: "saf1" }, data: { noRelatorio: false } });
    expect((await rotaAtividade("a1", "sa.saf1", `t=${tk.a1}&tam=mini`)).status).toBe(404);
    await prisma.servicoAdicionalFoto.update({ where: { id: "saf1" }, data: { noRelatorio: null } });
  });

  it("foto do chat: só a posta no relatório e da conversa principal; fora do relatório ou de outra conversa, 404", async () => {
    expect((await rotaOs("tok-relatorio-os1-0001", "cf.cf1")).status).toBe(200);
    for (const ref of ["cf.cf2", "cf.cf3"]) {
      expect((await rotaAtividade("a1", ref, `t=${tk.a1}&tam=mini`)).status, ref).toBe(404);
      expect((await rotaOs("tok-relatorio-os1-0001", ref)).status, ref).toBe(404);
    }
  });

  it("foto do chat: a miniatura do link sai da miniatura do chat, sem ler a foto inteira; sem ela, da inteira", async () => {
    const original = await prisma.osComentarioFoto.findUnique({ where: { id: "cf1" }, select: { conteudo: true, miniatura: true } });
    // A foto inteira ilegível: a miniatura sai (veio da do chat); a cheia não abre
    await prisma.osComentarioFoto.update({ where: { id: "cf1" }, data: { conteudo: "data:image/jpeg;base64,AAAA" } });
    const mini = await rotaAtividade("a1", "cf.cf1", `t=${tk.a1}&tam=mini`);
    expect(mini.status).toBe(200);
    expect(mini.headers.get("content-type")).toBe("image/jpeg");
    expect((await rotaAtividade("a1", "cf.cf1", `t=${tk.a1}&tam=cheia`)).status).toBe(404);
    // Sem miniatura no banco: a miniatura sai da foto inteira, como antes
    await prisma.osComentarioFoto.update({ where: { id: "cf1" }, data: { conteudo: original.conteudo, miniatura: "" } });
    expect((await rotaAtividade("a1", "cf.cf1", `t=${tk.a1}&tam=mini`)).status).toBe(200);
    await prisma.osComentarioFoto.update({ where: { id: "cf1" }, data: original });
  });

  it("foto no armazenamento: a miniatura sai de lá (a pronta, sem refazer)", async () => {
    const linha = await prisma.fotoAtendimento.findUnique({ where: { id: "fch" } });
    expect(linha.url).toBe("");
    const pronta = memoria.arquivos.get(linha.chaveMiniatura).bytes as Uint8Array;
    const r = await rotaAtividade("a1", "fa.fch", `t=${tk.a1}&tam=mini`);
    expect(r.status).toBe(200);
    expect(Buffer.from(await r.arrayBuffer()).equals(Buffer.from(pronta))).toBe(true);
    const cheia = await imagem(await rotaAtividade("a1", "fa.fch", `t=${tk.a1}&tam=cheia`));
    expect(Math.max(cheia.meta.width!, cheia.meta.height!)).toBe(800);
  });

  it("a página da atividade: nenhum data URL de foto no HTML; cada foto aponta para a rota com o token", async () => {
    const { default: Pagina } = await import("@/app/(publico)/relatorio/atividade/[id]/page");
    const html = renderToStaticMarkup(await Pagina({ params: Promise.resolve({ id: "a1" }), searchParams: Promise.resolve({ t: tk.a1 }) }));
    expect(html).not.toContain("data:image/jpeg");
    for (const f of Object.values(fotos)) expect(html).not.toContain(Buffer.from(f).toString("base64").slice(100, 160));
    for (const ref of ["fa.fpe", "fa.fex", "fa.fch", "ra.ra1", "ax.ax1", "sa.saf1"]) {
      expect(html).toContain(`/relatorio/atividade/a1/foto/${ref}?t=${tk.a1}&amp;tam=mini`);
    }
    expect(html).not.toContain("fa.fa2"); // a foto da outra atividade não está nesta página
    expect(html.length).toBeLessThan(200_000);
  });

  it("a página da OS (link do cliente): nenhum data URL de foto; as fotos pela rota do link", async () => {
    const { default: Pagina } = await import("@/app/(publico)/relatorio/os/[token]/page");
    const html = renderToStaticMarkup(await Pagina({ params: Promise.resolve({ token: "tok-relatorio-os1-0001" }) }));
    expect(html).not.toContain("data:image/jpeg");
    expect(html).toContain("/relatorio/os/tok-relatorio-os1-0001/foto/fa.fpe?tam=mini");
    expect(html).toContain("/relatorio/os/tok-relatorio-os1-0001/foto/fa.fa2?tam=mini");
  });

  it("o PDF e a versão do escritório continuam com a carga completa (a url de sempre)", async () => {
    const { carregarAtividade } = await import("@/lib/relatorio-server");
    const completo = await carregarAtividade("a1", tk.a1);
    const leve = await carregarAtividade("a1", tk.a1, { fotos: "referencia" });
    const f = (d: any, ref: string) => d.equipamentos[0].fotos.find((x: any) => x.ref === ref);
    expect(f(completo, "fa:fpe").url).toBe(dataUrl(fotos.emPe));
    expect(f(completo, "fa:fch").url).toMatch(/^data:image\/jpeg;base64,/); // resolvida do armazenamento
    expect(f(leve, "fa:fpe").url).toBe("");
    expect(leve!.adicionais[0].fotos[0]).toMatchObject({ url: "", ref: "sa:saf1" });
    expect(leve!.fotosServico.concat(leve!.equipamentos[0].fotos).some((x: any) => x.ref === "ax:ax1")).toBe(true);
  });
});
