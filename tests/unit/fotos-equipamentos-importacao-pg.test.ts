/**
 * Importação "Fotos dos equipamentos" (Implantação) com as ROTAS reais, o Prisma real num PostgreSQL real (schema
 * descartável) e o armazenamento em memória. O download é trocado por um falso (o baixador de verdade, com a proteção
 * contra SSRF, tem o teste dele: baixar-imagem.test.ts). Prova:
 *  - prévia: achados / não achados / repetidos / link com erro, sem gravar nada;
 *  - gravar EM LOTES: o lote da Implantação nasce na 1ª chamada e recebe as outras; a foto nova vira a 1ª e a antiga
 *    continua; duas fotos do mesmo equipamento entram na ordem da planilha; só a empresa da sessão; `atualizado_em`
 *    não muda; reenviar o mesmo lote não duplica; link com erro vai para o resultado;
 *  - LIGADO: "arquivo:<chave da empresa>"; DESLIGADO: data URL no banco (e o desfazer acha pelo md5);
 *  - desfazer: tira só as fotos do lote (a que alguém pôs depois e a antiga ficam, na ordem);
 *  - permissão (Equipamentos › Editar) e módulo desligado.
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/fotos-equipamentos-importacao-pg
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import sharp from "sharp";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";
import { gerarCsv } from "@/lib/folha/planilha";
import { definirArmazenamento } from "@/lib/arquivos/armazenamento";
import { armazenamentoEmMemoria } from "@/lib/arquivos/memoria";
import { formatoDaFoto } from "@/lib/arquivos/foto-equipamento-ref";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_import_fotos_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
// O "site" das fotos: cada link devolve uma imagem diferente (cor pelo número); /erro.jpg falha como um 404
const imagens = vi.hoisted(() => new Map<string, Uint8Array>());
vi.mock("@/lib/arquivos/baixar-imagem", async (original) => ({
  ...(await original<typeof import("@/lib/arquivos/baixar-imagem")>()),
  baixarImagem: vi.fn(async (link: string) => {
    const b = imagens.get(link);
    return b ? { ok: true, bytes: b, tipo: "image/jpeg", url: link } : { ok: false, erro: "o link respondeu 404" };
  }),
}));
vi.setConfig({ testTimeout: 90_000 });

const logar = (permissoes: Permissoes = permissoesTotais(), empresaId = "e1") => {
  sessao.atual = { user: { id: "u1", name: "Zé", email: "ze@x.com", empresaId, role: "OPERADOR", permissoes } };
};
const L = (n: number | string) => `https://fotos.exemplo.com.br/${n}.jpg`;
const csv = (linhas: string[][]) => new File([gerarCsv(linhas)], "fotos.csv", { type: "text/csv" });
const ANTIGA = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

async function importar(arquivo: File, etapa: "previa" | "gravar", linhas?: number[], loteId?: string) {
  const fd = new FormData();
  fd.append("arquivo", arquivo);
  fd.append("etapa", etapa);
  if (linhas) fd.append("linhas", JSON.stringify(linhas));
  if (loteId) fd.append("loteId", loteId);
  const mod = await import("@/app/api/importacao/fotos-equipamentos/route");
  const res: Response = await mod.POST(new NextRequest("http://localhost/api/importacao/fotos-equipamentos", { method: "POST", body: fd }));
  return { status: res.status, json: (await res.json().catch(() => null)) as any };
}
async function previaDesfazer(id: string) {
  const mod = await import("@/app/api/importacao/lotes/[id]/route");
  const res: Response = await mod.GET(new Request(`http://localhost/api/importacao/lotes/${id}`), { params: Promise.resolve({ id }) });
  return { status: res.status, json: (await res.json().catch(() => null)) as any };
}
async function desfazer(id: string) {
  const mod = await import("@/app/api/importacao/lotes/[id]/desfazer/route");
  const res: Response = await mod.POST(new Request(`http://localhost/api/importacao/lotes/${id}/desfazer`, { method: "POST" }), { params: Promise.resolve({ id }) });
  return { status: res.status, json: (await res.json().catch(() => null)) as any };
}

describe.skipIf(!URL_PG)("importação de fotos dos equipamentos (PostgreSQL real)", () => {
  let prisma: any;
  let esquecerModulos: (e?: string) => void;
  const fotos = async (id: string): Promise<string[]> => (await prisma.equipamento.findUnique({ where: { id }, select: { fotos: true } })).fotos;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    ({ esquecerModulos } = await import("@/lib/modulos/servidor"));
    await Promise.all([import("@/app/api/importacao/fotos-equipamentos/route"), import("@/app/api/importacao/lotes/[id]/route"), import("@/app/api/importacao/lotes/[id]/desfazer/route")]);
    for (let n = 1; n <= 9; n++)
      imagens.set(L(n), new Uint8Array(await sharp({ create: { width: 1200, height: 900, channels: 3, background: { r: n * 25, g: 255 - n * 20, b: 90 } } }).jpeg().toBuffer()));
  }, 180_000);
  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });
  afterEach(() => definirArmazenamento(undefined));
  beforeEach(async () => {
    for (const m of ["importacaoLote", "equipamento", "unidade", "cliente", "empresaModulo", "usuario", "empresa"]) await prisma[m].deleteMany({});
    esquecerModulos();
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Teste", cnpj: "12.345.678/0001-90", email: "e@x.com" },
      { id: "e2", nome: "Outra", cnpj: "98.765.432/0001-10", email: "o@x.com" },
    ] });
    await prisma.usuario.create({ data: { id: "u1", empresaId: "e1", nome: "Zé", email: "ze@x.com", senha: "x", role: "OPERADOR" } });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Hospital Fictício", cpfCnpj: "11.111.111/0001-11" },
      { id: "c9", empresaId: "e2", nome: "Cliente da Outra", cpfCnpj: "33.333.333/0001-33" },
    ] });
    await prisma.unidade.createMany({ data: [{ id: "un1", empresaId: "e1", clienteId: "c1", nome: "Matriz" }, { id: "un9", empresaId: "e2", clienteId: "c9", nome: "Sede" }] });
    const ontem = new Date(Date.now() - 86_400_000);
    await prisma.equipamento.createMany({ data: [
      { id: "eqA", empresaId: "e1", unidadeId: "un1", tipo: "AR_CONDICIONADO_SPLIT", marca: "Daikin", modelo: "FTX", numeroSerie: "LGX-0001", fotos: [ANTIGA], atualizadoEm: ontem },
      { id: "eqB", empresaId: "e1", unidadeId: "un1", tipo: "AR_CONDICIONADO_SPLIT", marca: "LG", modelo: "S4", patrimonio: "PAT 77" },
      { id: "eqZ", empresaId: "e2", unidadeId: "un9", tipo: "AR_CONDICIONADO_SPLIT", marca: "LG", modelo: "S4", numeroSerie: "LGX-0001" }, // mesma série, OUTRA empresa
    ] });
  });

  const PLANILHA = () => csv([
    ["numero_serie", "patrimonio", "url_foto"],
    ["lgx 0001", "", L(1)],   // 2: eqA (normalizada)
    ["LGX-0001", "", L(2)],   // 3: eqA, 2ª foto
    ["", "pat-77", L(3)],     // 4: eqB pelo patrimônio
    ["LGX-0001", "", L(1)],   // 5: repetida
    ["NAO-TEM", "", L(4)],    // 6: não achado
    ["LGX-0001", "", "http://fotos.exemplo.com.br/x.jpg"], // 7: link com erro (forma)
    ["", "PAT77", L("erro")], // 8: achado, mas o download falha
  ]);

  it("prévia: as situações, sem gravar nada", async () => {
    logar();
    const r = await importar(PLANILHA(), "previa");
    expect(r.status).toBe(200);
    expect(r.json.analise.resumo).toEqual({ total: 7, achado: 4, nao_achado: 1, repetido: 1, link_erro: 1, sem_espaco: 0 });
    expect(r.json.analise.linhas.filter((l: any) => l.situacao === "achado").map((l: any) => `${l.linha}:${l.equipamentoId}`)).toEqual(["2:eqA", "3:eqA", "4:eqB", "8:eqB"]);
    expect(await fotos("eqA")).toEqual([ANTIGA]);
    expect(await prisma.importacaoLote.count()).toBe(0);
  });

  it("LIGADO: grava em lotes num só lote da Implantação; a nova vira a capa e a antiga fica; só a empresa da sessão; desfazer tira só as do lote", async () => {
    const m = armazenamentoEmMemoria(); definirArmazenamento(m);
    logar();
    const antes = (await prisma.equipamento.findUnique({ where: { id: "eqA" } })).atualizadoEm;
    const g1 = await importar(PLANILHA(), "gravar", [2, 4]);
    expect(g1.status).toBe(200);
    expect(g1.json.resultados).toEqual([{ linha: 2, ok: true }, { linha: 4, ok: true }]);
    const loteId = g1.json.loteId;
    expect(loteId).toBeTruthy();
    const g2 = await importar(PLANILHA(), "gravar", [3, 5, 8], loteId);
    expect(g2.json.loteId).toBe(loteId);
    expect(g2.json.resultados).toEqual([
      { linha: 3, ok: true },
      { linha: 5, ok: false, erro: expect.stringContaining("linha 2") },
      { linha: 8, ok: false, erro: "link com erro: o link respondeu 404" },
    ]);

    const a = await fotos("eqA");
    expect(a).toHaveLength(3);
    expect(a.slice(0, 2).map(formatoDaFoto)).toEqual(["arquivo", "arquivo"]);
    expect(a[0]).toMatch(/^arquivo:e1\/equipamento-foto\//);
    expect(a[2]).toBe(ANTIGA); // a antiga continua, depois das novas (na ordem da planilha)
    // a foto guardada é a reduzida (≤ 800 px)
    const meta = await sharp(Buffer.from((await m.ler(a[0].slice("arquivo:".length)))!)).metadata();
    expect(Math.max(meta.width!, meta.height!)).toBeLessThanOrEqual(800);
    expect((await fotos("eqB")).map(formatoDaFoto)).toEqual(["arquivo"]);
    expect(await fotos("eqZ")).toEqual([]); // a outra empresa, com a mesma série, não foi tocada
    expect((await prisma.equipamento.findUnique({ where: { id: "eqA" } })).atualizadoEm).toEqual(antes);
    expect(await prisma.importacaoLote.findMany({ select: { entidade: true, criados: true, comErro: true } })).toEqual([{ entidade: "fotosEquipamentos", criados: 3, comErro: 2 }]);

    // Reenviar o mesmo lote (rede caiu na resposta): não duplica, conta como feito
    const g3 = await importar(PLANILHA(), "gravar", [2, 3], loteId);
    expect(g3.json.resultados).toEqual([{ linha: 2, ok: true }, { linha: 3, ok: true }]);
    expect(await fotos("eqA")).toEqual(a);
    // A prévia de uma nova importação já vê como repetidas
    expect((await importar(PLANILHA(), "previa")).json.analise.resumo).toMatchObject({ achado: 1, repetido: 4 });

    // Alguém põe uma foto à mão depois; o desfazer tira só as 3 do lote
    await prisma.equipamento.update({ where: { id: "eqA" }, data: { fotos: ["data:image/png;base64,AAAA", ...a] } });
    const p = await previaDesfazer(loteId);
    expect(p.status).toBe(200);
    expect(p.json.apagar.map((i: any) => i.linha)).toEqual([2, 3, 4]);
    expect(p.json.nota).toMatch(/só as fotos que esta importação pôs/);
    const d = await desfazer(loteId);
    expect(d.json).toMatchObject({ ok: true, apagados: 3, ficam: [] });
    expect(await fotos("eqA")).toEqual(["data:image/png;base64,AAAA", ANTIGA]);
    expect(await fotos("eqB")).toEqual([]);
    // Desfeito: o lote não recebe mais nada
    expect((await importar(PLANILHA(), "gravar", [2], loteId)).json.erro).toMatch(/desfeita/);
  });

  it("DESLIGADO: a foto (reduzida) fica no banco como data URL, e o desfazer acha pelo md5", async () => {
    logar();
    const g = await importar(PLANILHA(), "gravar", [2, 3]);
    const a = await fotos("eqA");
    expect(a.map(formatoDaFoto)).toEqual(["data-url", "data-url", "data-url"]);
    expect(a[0]).toMatch(/^data:image\/jpeg;base64,/);
    expect(a[0].length).toBeLessThan(120_000);
    expect(a[2]).toBe(ANTIGA);
    expect((await desfazer(g.json.loteId)).json.apagados).toBe(2);
    expect(await fotos("eqA")).toEqual([ANTIGA]);
  });

  it("no máximo 5 fotos: o que não cabe não entra e a antiga nunca sai", async () => {
    logar();
    await prisma.equipamento.update({ where: { id: "eqA" }, data: { fotos: [ANTIGA, ANTIGA + "A", ANTIGA + "B", ANTIGA + "C"] } });
    const planilha = csv([["numero_serie", "url_foto"], ["LGX-0001", L(6)], ["LGX-0001", L(7)]]);
    expect((await importar(planilha, "previa")).json.analise.resumo).toMatchObject({ achado: 1, sem_espaco: 1 });
    const g = await importar(planilha, "gravar", [2, 3]);
    expect(g.json.resultados).toEqual([{ linha: 2, ok: true }, { linha: 3, ok: false, erro: expect.stringContaining("5 fotos") }]);
    expect((await fotos("eqA")).slice(1)).toEqual([ANTIGA, ANTIGA + "A", ANTIGA + "B", ANTIGA + "C"]);
  });

  it("pedido inválido: linhas fora do limite → 400", async () => {
    logar();
    expect((await importar(PLANILHA(), "gravar", [])).status).toBe(400);
    expect((await importar(PLANILHA(), "gravar", [2, 3, 4, 5, 6, 7, 8])).status).toBe(400);
    expect((await importar(PLANILHA(), "gravar", [2], "lote-que-nao-existe")).json.erro).toMatch(/não encontrada/);
  });

  it("permissão: Equipamentos › Editar; módulo desligado; desfazer sem editar equipamentos: a foto fica", async () => {
    logar(montarPermissoes({ equipamentos: ["visualizar"] }));
    expect((await importar(PLANILHA(), "previa")).status).toBe(403);
    logar(montarPermissoes({ equipamentos: ["visualizar", "editar"] }));
    expect((await importar(PLANILHA(), "previa")).status).toBe(200);
    const g = await importar(PLANILHA(), "gravar", [2]);
    // quem configura a empresa mas não edita equipamentos não tira a foto
    logar(montarPermissoes({ configuracoes: ["gerenciar"], equipamentos: ["visualizar"] }));
    const p = await previaDesfazer(g.json.loteId);
    expect(p.json.apagar).toEqual([]);
    expect(p.json.ficam[0].motivos).toEqual(["você não tem permissão para editar equipamentos"]);
    await prisma.empresaModulo.create({ data: { empresaId: "e1", modulo: "equipamentos", ativo: false } }); esquecerModulos();
    logar();
    expect((await importar(PLANILHA(), "previa")).status).toBe(403);
  });

  it("app do colaborador: não importa nem baixa o modelo, mesmo com Editar equipamentos; o escritório segue", async () => {
    const permissoes = montarPermissoes({ ordens: ["visualizar"], equipamentos: ["visualizar", "editar"] });
    const { GET } = await import("@/app/api/importacao/fotos-equipamentos/modelo/route");
    const modelo = async () => (await GET(new NextRequest("http://localhost/x"))).status;
    logar(permissoes);
    expect([(await importar(PLANILHA(), "previa")).status, await modelo()]).toEqual([200, 200]);
    sessao.atual.user.role = "TECNICO";
    expect([(await importar(PLANILHA(), "previa")).status, await modelo()]).toEqual([403, 403]);
  });
});
