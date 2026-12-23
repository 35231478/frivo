/**
 * ARQUIVOS FORA DO BANCO (Fase 1) — as fotos dos chamados que o CLIENTE abre (portal logado e QR público), pelas rotas
 * reais com o Prisma real num PostgreSQL real:
 *  - ligado: cada foto vai ao armazenamento com a empresa do chamado na chave, e a linha nasce sem conteúdo;
 *  - desligado (sem token): grava como hoje e marca para migrar depois;
 *  - falha numa foto: só ela fica no banco (pendente); a outra vai para fora;
 *  - o banco falha depois do envio: nada de OS, nada de linha e nenhum arquivo órfão;
 *  - a foto fora do banco abre pela mesma rota de hoje, igual à do banco.
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/arquivos-chamados-pg
 */
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";
import { definirArmazenamento } from "@/lib/arquivos/armazenamento";
import { armazenamentoEmMemoria } from "@/lib/arquivos/memoria";
import { sha256Hex } from "@/lib/arquivos/chave";
import { JPEG, PNG, dataUrl } from "./arquivos-exemplo";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_arq_chamados_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const portal = vi.hoisted(() => ({ sessao: null as any }));
vi.mock("@/lib/auth-portal", () => ({ getPortalSession: vi.fn(async () => portal.sessao) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<object>()), after: (fn: () => void) => { void fn; } }));
vi.mock("@/lib/push/eventos", async (orig) => ({ ...(await orig<object>()), agendarPush: () => {} }));

vi.setConfig({ testTimeout: 90_000 });
const FOTOS = [
  { nome: "vazamento.png", tipo: "image/png", tamanho: PNG.length, conteudo: dataUrl("image/png", PNG) },
  { nome: "placa.jpg", tipo: "image/jpeg", tamanho: JPEG.length, conteudo: dataUrl("image/jpeg", JPEG) },
];

describe.skipIf(!URL_PG)("Arquivos fora do banco — fotos dos chamados do cliente (PostgreSQL real)", () => {
  let prisma: any;
  let ip = 0;
  const post = async (rota: "portal" | "qr", corpo: Record<string, unknown>) => {
    const req = (u: string) => new NextRequest(u, { method: "POST", headers: { "Content-Type": "application/json", "x-forwarded-for": `10.7.0.${++ip}` }, body: JSON.stringify(corpo) });
    if (rota === "portal") {
      const { POST } = await import("@/app/api/portal/chamados/route");
      return POST(req("http://localhost/api/portal/chamados"));
    }
    const { POST } = await import("@/app/api/qr/[token]/chamado/route");
    return POST(req("http://localhost/api/qr/tok-arq/chamado"), { params: Promise.resolve({ token: "tok-arq" }) });
  };
  // Cada chamado com o seu texto: o mesmo texto em minutos é um reenvio, e não abre outro (caçada do cliente)
  let n = 0;
  const texto = () => `Equipamento pingando na recepção ${++n}`;
  const doPortal = (descricao = texto()) => post("portal", { descricao, urgencia: "NORMAL", fotos: FOTOS });
  const doQr = () => post("qr", { tipo: "CHAMADO", nome: "Visitante", descricao: texto(), fotos: FOTOS });
  const anexosDa = (osId: string) => prisma.osAnexo.findMany({ where: { ordemServicoId: osId }, orderBy: { nome: "desc" } });
  const osDoChamado = async (r: Response) => {
    const j = await r.json();
    expect(r.status, JSON.stringify(j)).toBe(201);
    return j.id ?? (await prisma.ordemServico.findFirst({ where: { chamadoNumero: j.chamadoNumero } })).id;
  };

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=5`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.createMany({ data: [{ id: "e1", nome: "Clima Total", cnpj: "12.345.678/0001-90", email: "e@x.com" }, { id: "e2", nome: "Outra", cnpj: "98.765.432/0001-10", email: "o@x.com" }] });
    await prisma.usuario.createMany({ data: [
      { id: "uGestor", empresaId: "e1", nome: "Gabi", email: "g@x.com", senha: "x", role: "ADMIN" },
      { id: "uB", empresaId: "e2", nome: "Beto", email: "b@x.com", senha: "x", role: "ADMIN" },
    ] });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Hospital Santa Luzia", cpfCnpj: "11222333000181", portalAtivo: true } });
    await prisma.unidade.create({ data: { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Matriz" } });
    await prisma.equipamento.create({ data: { id: "eq1", empresaId: "e1", unidadeId: "un1", tipo: "AR_CONDICIONADO_SPLIT", marca: "Daikin", modelo: "FTX" } });
    await prisma.qrcode.create({ data: { id: "qr1", empresaId: "e1", codigo: "QR-001", equipamentoId: "eq1", tokenPublico: "tok-arq" } });
    await prisma.contatoCliente.create({ data: { id: "k1", empresaId: "e1", clienteId: "c1", nome: "Dra. Paula", email: "paula@hospital.ficticio", principal: true } });
    portal.sessao = { user: { id: "k1", name: "Dra. Paula", clienteId: "c1", clienteNome: "Hospital", empresaId: "e1", permissoes: { verOS: true, abrirChamados: true } } };
  }, 180_000);
  afterEach(() => { definirArmazenamento(undefined); vi.unstubAllEnvs(); });
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it.each(["portal", "qr"] as const)("ligado (%s): as fotos vão para fora, com a empresa na chave, e a linha nasce sem conteúdo", async (rota) => {
    const m = armazenamentoEmMemoria(); definirArmazenamento(m);
    const osId = await osDoChamado(rota === "portal" ? await doPortal() : await doQr());
    const linhas = await anexosDa(osId);
    expect(linhas).toHaveLength(2);
    for (const [l, bytes] of [[linhas[0], PNG], [linhas[1], JPEG]] as const) {
      expect(l.conteudo).toBe("");
      expect(l.arquivoPendente).toBe(false);
      expect(l.chaveArquivo).toMatch(/^e1\/os-anexo\/\d{4}\/\d{2}\/[0-9a-f]{32}\.(png|jpg)$/);
      expect(l.sha256).toBe(sha256Hex(bytes));
      expect(m.arquivos.get(l.chaveArquivo)?.bytes).toEqual(bytes);
    }
    expect(m.arquivos.size).toBe(2);
  });

  it("desligado (sem token): grava como hoje e marca para migrar depois", async () => {
    vi.stubEnv("BLOB_READ_WRITE_TOKEN", "");
    const linhas = await anexosDa(await osDoChamado(await doPortal()));
    expect(linhas.map((l: any) => [l.conteudo, l.chaveArquivo, l.arquivoPendente])).toEqual([
      [FOTOS[0].conteudo, null, true], [FOTOS[1].conteudo, null, true],
    ]);
  });

  it("falha ao enviar uma foto: só ela fica no banco (pendente); a outra vai para fora; nada órfão", async () => {
    const m = armazenamentoEmMemoria(); definirArmazenamento(m);
    m.falhar.add("corromper");
    const linhas = await anexosDa(await osDoChamado(await doPortal()));
    const fora = linhas.filter((l: any) => l.chaveArquivo);
    const banco = linhas.filter((l: any) => !l.chaveArquivo);
    expect([fora.length, banco.length]).toEqual([1, 1]);
    expect(banco[0].arquivoPendente).toBe(true);
    expect(banco[0].conteudo).toMatch(/^data:image\//);
    expect([...m.arquivos.keys()]).toEqual([fora[0].chaveArquivo]);
  });

  it("o banco falha depois do envio: nenhuma OS, nenhuma linha e nenhum arquivo órfão", async () => {
    const m = armazenamentoEmMemoria(); definirArmazenamento(m);
    await prisma.$executeRawUnsafe(`ALTER TABLE ordens_servico ADD CONSTRAINT teste_banco_falha CHECK (descricao IS DISTINCT FROM 'Banco cai') NOT VALID`);
    const antes = await prisma.ordemServico.count();
    try {
      await expect(doPortal("Banco cai")).rejects.toThrow();
    } finally {
      await prisma.$executeRawUnsafe(`ALTER TABLE ordens_servico DROP CONSTRAINT teste_banco_falha`);
    }
    expect(await prisma.ordemServico.count()).toBe(antes);
    expect(m.arquivos.size).toBe(0);
    expect(m.apagadas).toHaveLength(2);
  });

  it("a foto fora do banco abre pela rota de hoje, igual à do banco; para a outra empresa, 404", async () => {
    const m = armazenamentoEmMemoria(); definirArmazenamento(m);
    const osId = await osDoChamado(await doPortal());
    const [png] = await anexosDa(osId);
    const { GET } = await import("@/app/api/ordens/[id]/anexos/[anexoId]/route");
    const abrir = () => GET(new NextRequest(`http://localhost/api/ordens/${osId}/anexos/${png.id}?inline=1`), { params: Promise.resolve({ id: osId, anexoId: png.id }) });
    sessao.atual = { user: { id: "uGestor", name: "Gabi", email: "g@x.com", empresaId: "e1", role: "ADMIN", permissoes: permissoesTotais() } };
    const r = await abrir();
    expect(r.status).toBe(200);
    expect(new Uint8Array(await r.arrayBuffer())).toEqual(PNG);
    expect(r.headers.get("X-Content-Type-Options")).toBe("nosniff");
    sessao.atual = { user: { id: "uB", name: "Beto", email: "b@x.com", empresaId: "e2", role: "ADMIN", permissoes: permissoesTotais() } };
    expect((await abrir()).status).toBe(404);
  });
});
