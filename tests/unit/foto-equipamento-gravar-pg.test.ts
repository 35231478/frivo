/**
 * FOTO DO EQUIPAMENTO — a gravação (lib/arquivos/foto-equipamento-gravar) e as telas que leem, com as ROTAS reais, o
 * Prisma real num PostgreSQL real (schema descartável) e o armazenamento EM MEMÓRIA (a interface do Vercel Blob).
 * Prova:
 *  - reduzir: foto de celular (12 MP) sai JPEG com lado maior ≤ 800 px e ~60 KB, girada pelo EXIF e sem metadados;
 *    PNG transparente não vira preto; o que o servidor não abre entra como veio;
 *  - LIGADO: o cadastro grava "arquivo:<chave da empresa>"; o arquivo é o JPEG reduzido; DESLIGADO: data URL (reduzida)
 *    no banco, como sempre;
 *  - EDITAR E SALVAR com os DOIS formatos na lista: o que já estava fica exatamente igual (nada convertido por baixo),
 *    a foto nova entra, reordenar funciona; "arquivo:" de OUTRO equipamento é recusado; banco falhou → o arquivo
 *    enviado sai (sem órfão);
 *  - as rotas: escritório (?f= acha a foto mesmo reordenada; ?i= a posição) e portal (só equipamento do cliente da
 *    sessão, com a permissão); outra empresa: 404;
 *  - o perfil, o formulário e o portal montam o <img> certo para cada formato.
 *
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/foto-equipamento-gravar-pg
 */
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import sharp from "sharp";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";
import { definirArmazenamento } from "@/lib/arquivos/armazenamento";
import { armazenamentoEmMemoria, type ArmazenamentoMemoria } from "@/lib/arquivos/memoria";
import { chaveDaFoto, formatoDaFoto, idDaFotoArquivo, ROTA_FOTO, srcDaFoto } from "@/lib/arquivos/foto-equipamento-ref";
import { ALVO_BYTES_FOTO, LADO_MAX_FOTO, reduzirFoto } from "@/lib/arquivos/foto-reduzir";
import { HEIC, HTML, PNG, dataUrl } from "./arquivos-exemplo";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_foto_equip_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any, portal: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("@/lib/auth-portal", () => ({ getPortalSession: vi.fn(async () => sessao.portal) }));

const comoAdmin = (empresaId = "e1") => {
  sessao.atual = { user: { id: "uA", name: "Ana", email: "ana@x.com", empresaId, role: "ADMIN", permissoes: permissoesTotais(), tecnicoId: null } };
};
const comoPortal = (clienteId = "c1", permissoes: Record<string, boolean> = { verEquipamentos: true }) => {
  sessao.portal = { user: { id: "ct1", empresaId: "e1", clienteId, permissoes, trocarSenha: false } };
};

/** Uma "foto de celular": 4000×3000 com textura (pesada como uma de verdade) */
async function fotoDeCelular(o: { largura?: number; altura?: number; orientacao?: number } = {}) {
  const largura = o.largura ?? 4000, altura = o.altura ?? 3000;
  const bruto = Buffer.alloc(largura * altura * 3);
  for (let i = 0; i < bruto.length; i++) bruto[i] = (i * 7 + ((i / 3 / largura) | 0) * 13) % 256;
  let img = sharp(bruto, { raw: { width: largura, height: altura, channels: 3 } }).jpeg({ quality: 92 });
  if (o.orientacao) img = img.withMetadata({ orientation: o.orientacao });
  return new Uint8Array(await img.toBuffer());
}

async function chamar(rota: string, metodo: string, params: Record<string, string> = {}, corpo?: unknown, query = "") {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest(`http://localhost/api/x${query}`, {
    method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo),
  });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  const tipo = res.headers.get("content-type") ?? "";
  return { status: res.status, tipo, json: tipo.includes("json") ? await res.json() : null, bytes: tipo.startsWith("image/") ? new Uint8Array(await res.arrayBuffer()) : null };
}

const EQ = { unidadeId: "un1", tipo: "AR_CONDICIONADO_SPLIT", marca: "Daikin", modelo: "FTX" };

describe("reduzir para identificação (sem banco)", () => {
  it("12 MP de celular → JPEG, lado maior ≤ 800 px, ~60 KB", async () => {
    const original = await fotoDeCelular();
    expect(original.length).toBeGreaterThan(1_000_000);
    const r = (await reduzirFoto(original))!;
    const meta = await sharp(r).metadata();
    expect(meta.format).toBe("jpeg");
    expect(Math.max(meta.width!, meta.height!)).toBeLessThanOrEqual(LADO_MAX_FOTO);
    expect(r.length).toBeLessThanOrEqual(ALVO_BYTES_FOTO * 1.5);
  });
  it("aplica a orientação do celular e não leva os metadados (EXIF/GPS)", async () => {
    const deitada = await fotoDeCelular({ largura: 1600, altura: 800, orientacao: 6 });
    const r = (await reduzirFoto(deitada))!;
    const meta = await sharp(r).metadata();
    expect([meta.width, meta.height]).toEqual([400, 800]); // girada: em pé
    expect(meta.exif).toBeUndefined();
    expect(meta.orientation).toBeUndefined();
  });
  it("PNG transparente vira fundo branco; foto pequena não é aumentada", async () => {
    const png = await sharp({ create: { width: 120, height: 90, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).png().toBuffer();
    const r = (await reduzirFoto(new Uint8Array(png)))!;
    const meta = await sharp(r).metadata();
    expect([meta.width, meta.height]).toEqual([120, 90]);
    const { data } = await sharp(r).raw().toBuffer({ resolveWithObject: true });
    expect(data[0]).toBeGreaterThan(240);
  });
  it("o que o servidor não abre (HEIC, corrompida) → null (quem chama guarda como veio)", async () => {
    expect(await reduzirFoto(HEIC)).toBeNull();
    expect(await reduzirFoto(PNG)).toBeNull();
  });
});

describe.skipIf(!URL_PG)("foto do equipamento: gravar fora do banco e ler dos dois formatos (PostgreSQL real)", () => {
  let prisma: any;
  let m: ArmazenamentoMemoria;
  let CELULAR: string;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Teste", cnpj: "12.345.678/0001-90", email: "e@x.com" },
      { id: "e2", nome: "Outra", cnpj: "98.765.432/0001-10", email: "o@x.com" },
    ] });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Hospital Fictício", cpfCnpj: "11.111.111/0001-11" },
      { id: "c2", empresaId: "e1", nome: "Escola Fictícia", cpfCnpj: "22.222.222/0001-22" },
    ] });
    await prisma.unidade.createMany({ data: [
      { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Matriz" },
      { id: "un2", empresaId: "e1", clienteId: "c2", nome: "Sede" },
    ] });
    await prisma.usuario.create({ data: { id: "uA", empresaId: "e1", nome: "Ana", email: "ana@x.com", senha: "x", role: "ADMIN" } });
    CELULAR = dataUrl("image/jpeg", await fotoDeCelular({ largura: 2000, altura: 1500 }));
  }, 240_000);

  afterEach(() => definirArmazenamento(undefined));
  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  const ligar = () => { m = armazenamentoEmMemoria(); definirArmazenamento(m); return m; };

  it("LIGADO: o cadastro grava arquivo:<chave da empresa>, com o JPEG reduzido no armazenamento", async () => {
    ligar(); comoAdmin();
    const r = await chamar("equipamentos", "POST", {}, { ...EQ, fotos: [CELULAR] });
    expect(r.status).toBe(201);
    const eq = await prisma.equipamento.findUnique({ where: { id: r.json.id } });
    expect(eq.fotos).toHaveLength(1);
    expect(formatoDaFoto(eq.fotos[0])).toBe("arquivo");
    const chave = chaveDaFoto(eq.fotos[0])!;
    expect(chave).toMatch(/^e1\/equipamento-foto\/\d{4}\/\d{2}\/[0-9a-f]{32}\.jpg$/);
    const guardado = m.arquivos.get(chave)!;
    expect(guardado.mime).toBe("image/jpeg");
    expect(guardado.bytes.length).toBeLessThanOrEqual(ALVO_BYTES_FOTO * 1.5);
    expect(Math.max(...(await sharp(guardado.bytes).metadata().then((x) => [x.width!, x.height!])))).toBeLessThanOrEqual(800);
    // A foto pela rota do escritório, pelo id e pela posição: os mesmos bytes
    const porId = await chamar("equipamentos/[id]/foto", "GET", { id: eq.id }, undefined, `?f=${idDaFotoArquivo(eq.fotos[0])}`);
    expect(porId.status).toBe(200);
    expect(porId.tipo).toBe("image/jpeg");
    expect(porId.bytes).toEqual(guardado.bytes);
    expect((await chamar("equipamentos/[id]/foto", "GET", { id: eq.id })).bytes).toEqual(guardado.bytes);
  });

  it("DESLIGADO (sem token): data URL no banco, como sempre — já reduzida", async () => {
    definirArmazenamento(null); comoAdmin();
    const r = await chamar("equipamentos", "POST", {}, { ...EQ, fotos: [CELULAR] });
    expect(r.status).toBe(201);
    const eq = await prisma.equipamento.findUnique({ where: { id: r.json.id } });
    expect(eq.fotos[0].startsWith("data:image/jpeg;base64,")).toBe(true);
    expect(eq.fotos[0].length).toBeLessThan(CELULAR.length / 3);
    expect((await chamar("equipamentos/[id]/foto", "GET", { id: eq.id })).status).toBe(200);
  });

  it("EDITAR E SALVAR com os dois formatos: o que estava fica igual, a nova entra, reordenar funciona", async () => {
    ligar(); comoAdmin();
    const antiga = dataUrl("image/png", PNG); // foto de antes desta leva (data URL no banco)
    const criado = await chamar("equipamentos", "POST", {}, { ...EQ, fotos: [CELULAR] });
    await prisma.equipamento.update({ where: { id: criado.json.id }, data: { fotos: { push: antiga } } });
    const antes = (await prisma.equipamento.findUnique({ where: { id: criado.json.id } })).fotos as string[];
    expect(antes.map(formatoDaFoto)).toEqual(["arquivo", "data-url"]);

    // 1) salvar sem mexer nas fotos (o formulário devolve a lista como recebeu)
    const igual = await chamar("equipamentos/[id]", "PUT", { id: criado.json.id }, { ...EQ, modelo: "FTX-2", fotos: antes });
    expect(igual.status).toBe(200);
    expect((await prisma.equipamento.findUnique({ where: { id: criado.json.id } })).fotos).toEqual(antes);
    const arquivosAntes = m.arquivos.size;

    // 2) reordenar (a antiga vira capa) e acrescentar uma nova
    const nova = dataUrl("image/jpeg", await fotoDeCelular({ largura: 1200, altura: 900 }));
    const r = await chamar("equipamentos/[id]", "PUT", { id: criado.json.id }, { ...EQ, fotos: [antiga, antes[0], nova] });
    expect(r.status).toBe(200);
    const depois = (await prisma.equipamento.findUnique({ where: { id: criado.json.id } })).fotos as string[];
    expect(depois[0]).toBe(antiga); // a data URL antiga ficou EXATAMENTE igual
    expect(depois[1]).toBe(antes[0]); // a referência também
    expect(formatoDaFoto(depois[2])).toBe("arquivo");
    expect(m.arquivos.size).toBe(arquivosAntes + 1);
    // A rota acha a foto pelo id, mesmo fora da posição de antes
    const f = await chamar("equipamentos/[id]/foto", "GET", { id: criado.json.id }, undefined, `?f=${idDaFotoArquivo(antes[0])}`);
    expect(f.bytes).toEqual(m.arquivos.get(chaveDaFoto(antes[0])!)!.bytes);
    expect((await chamar("equipamentos/[id]/foto", "GET", { id: criado.json.id })).tipo).toBe("image/png"); // capa = a antiga

    // 3) tirar todas
    expect((await chamar("equipamentos/[id]", "PUT", { id: criado.json.id }, { ...EQ, fotos: [] })).status).toBe(200);
    expect((await prisma.equipamento.findUnique({ where: { id: criado.json.id } })).fotos).toEqual([]);
  });

  it("arquivo: de OUTRO equipamento é recusado; HTML disfarçado também; nada é gravado", async () => {
    ligar(); comoAdmin();
    const a = await chamar("equipamentos", "POST", {}, { ...EQ, fotos: [CELULAR] });
    const b = await chamar("equipamentos", "POST", {}, { ...EQ, fotos: [] });
    const doA = (await prisma.equipamento.findUnique({ where: { id: a.json.id } })).fotos[0];
    const r = await chamar("equipamentos/[id]", "PUT", { id: b.json.id }, { ...EQ, fotos: [doA] });
    expect(r.status).toBe(400);
    expect(r.json.erro).toContain("não é deste equipamento");
    const tamanho = m.arquivos.size;
    const html = await chamar("equipamentos/[id]", "PUT", { id: b.json.id }, { ...EQ, fotos: [CELULAR, dataUrl("image/png", HTML)] });
    expect(html.status).toBe(400);
    expect(m.arquivos.size).toBe(tamanho); // a 1ª (boa) foi enviada e, com o erro da 2ª, apagada
    expect((await prisma.equipamento.findUnique({ where: { id: b.json.id } })).fotos).toEqual([]);
  });

  it("o banco falhou depois do envio: o arquivo enviado (nunca referenciado) sai do armazenamento", async () => {
    ligar();
    const { prepararFotosEquipamento } = await import("@/lib/arquivos/foto-equipamento-gravar");
    const { criarComArquivo } = await import("@/lib/arquivos/servidor");
    const p = await prepararFotosEquipamento("e1", [CELULAR]);
    if (!p.ok) throw new Error(p.erro);
    expect(m.arquivos.has(p.guardados[0].chave)).toBe(true);
    await expect(criarComArquivo(p.guardados, async () => { throw new Error("banco fora"); })).rejects.toThrow("banco fora");
    expect(m.arquivos.has(p.guardados[0].chave)).toBe(false);
    // Já referenciado por um equipamento: nunca é apagado por aqui
    const q = await prepararFotosEquipamento("e1", [CELULAR]);
    if (!q.ok) throw new Error(q.erro);
    await prisma.equipamento.create({ data: { empresaId: "e1", unidadeId: "un1", tipo: "AR_CONDICIONADO_SPLIT", marca: "X", modelo: "Y", fotos: q.fotos } });
    const { apagarNuncaReferenciado } = await import("@/lib/arquivos/servidor");
    expect(await apagarNuncaReferenciado(q.guardados[0].chave)).toBe(false);
    expect(m.arquivos.has(q.guardados[0].chave)).toBe(true);
  });

  it("outra empresa: a rota do escritório não serve a foto (404)", async () => {
    ligar(); comoAdmin();
    const a = await chamar("equipamentos", "POST", {}, { ...EQ, fotos: [CELULAR] });
    const ref = (await prisma.equipamento.findUnique({ where: { id: a.json.id } })).fotos[0];
    comoAdmin("e2");
    expect((await chamar("equipamentos/[id]/foto", "GET", { id: a.json.id }, undefined, `?f=${idDaFotoArquivo(ref)}`)).status).toBe(404);
    expect((await chamar("equipamentos/[id]/foto", "GET", { id: a.json.id })).status).toBe(404);
  });

  it("portal: só o equipamento do cliente da sessão, com a permissão; os dois formatos", async () => {
    ligar(); comoAdmin();
    const a = await chamar("equipamentos", "POST", {}, { ...EQ, fotos: [CELULAR] });
    await prisma.equipamento.update({ where: { id: a.json.id }, data: { fotos: { push: dataUrl("image/png", PNG) } } });
    const fotos = (await prisma.equipamento.findUnique({ where: { id: a.json.id } })).fotos as string[];
    comoPortal("c1");
    const ok = await chamar("portal/equipamentos/[id]/foto", "GET", { id: a.json.id }, undefined, `?f=${idDaFotoArquivo(fotos[0])}`);
    expect(ok.status).toBe(200);
    expect(ok.tipo).toBe("image/jpeg");
    expect((await chamar("portal/equipamentos/[id]/foto", "GET", { id: a.json.id }, undefined, "?i=1")).tipo).toBe("image/png");
    comoPortal("c2");
    expect((await chamar("portal/equipamentos/[id]/foto", "GET", { id: a.json.id })).status).toBe(404);
    comoPortal("c1", { verOS: true });
    expect((await chamar("portal/equipamentos/[id]/foto", "GET", { id: a.json.id })).status).toBe(403);
    sessao.portal = null;
    expect((await chamar("portal/equipamentos/[id]/foto", "GET", { id: a.json.id })).status).toBe(401);
  });

  it("as telas montam o <img> certo: data URL direto, arquivo pela rota do público", async () => {
    const ref = `arquivo:e1/equipamento-foto/2027/04/${"c".repeat(32)}.jpg`;
    expect(srcDaFoto(ref, ROTA_FOTO.escritorio("eq1"))).toBe(`/api/equipamentos/eq1/foto?f=${"c".repeat(32)}`);
    expect(srcDaFoto(ref, ROTA_FOTO.portal("eq1"))).toBe(`/api/portal/equipamentos/eq1/foto?f=${"c".repeat(32)}`);
    const { renderToStaticMarkup } = await import("react-dom/server");
    const { GaleriaImagens } = await import("@/components/ui/galeria-imagens");
    const React = await import("react");
    const antiga = dataUrl("image/png", PNG);
    const html = renderToStaticMarkup(React.createElement(GaleriaImagens, { fotos: [ref, antiga], onChange: () => {}, srcDe: (v: string) => srcDaFoto(v, ROTA_FOTO.escritorio("eq1")) }));
    expect(html).toContain(`src="/api/equipamentos/eq1/foto?f=${"c".repeat(32)}"`);
    expect(html).toContain(`src="${antiga}"`);
    expect(html).not.toContain('src="arquivo:');
  });
});
