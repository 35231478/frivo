/**
 * VARREDURA DE PERMISSÃO — o portal do cliente nas rotas de 23/12: relatório mensal do PMOC, vídeo do chamado, a tela
 * Documentos e a página da etiqueta. O contato da empresa B não alcança o plano nem o chamado da A; sem a permissão do
 * contato, recusa; e a etiqueta da A não mostra a quem é da B o atalho da equipe.
 */
import { existsSync } from "node:fs";
import path from "node:path";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { URL_PG } from "../util/modulos-pg";
import { bancoComDuasEmpresas, daEmpresa, entrar } from "../util/varredura-pg";

const sessao = vi.hoisted(() => ({ atual: null as any, portal: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("@/lib/auth-portal", () => ({ getPortalSession: vi.fn(async () => sessao.portal) }));
vi.mock("@/lib/portal-server", async (orig) => ({ ...(await orig<object>()), requirePortalSession: vi.fn(async () => sessao.portal) }));
vi.mock("next/navigation", async (real) => ({ ...(await real<object>()), redirect: (u: string) => { throw new Error(`redirect ${u}`); }, notFound: () => { throw new Error("404"); } }));

const a = (m: string) => daEmpresa("a", m);
const banco = bancoComDuasEmpresas("teste_varr_portal");
const tem = (f: string) => existsSync(path.resolve(__dirname, "../../app", f));
const contato = (k: "a" | "b", permissoes: Record<string, boolean>) => ({ user: {
  id: daEmpresa(k, "ContatoCliente"), name: "Contato", empresaId: daEmpresa(k, "Empresa"), clienteId: daEmpresa(k, "Cliente"), clienteNome: "Cliente", permissoes, papel: null, locais: [], trocarSenha: false,
} });
const tudo = { verDocumentos: true, verOS: true, abrirChamados: true };
async function chamar(rota: string, metodo: string, id: string, busca = "", corpo?: Uint8Array) {
  const mod: any = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const r: Response = await mod[metodo](new NextRequest(`http://localhost/x${busca}`, { method: metodo, ...(corpo && { body: corpo as BodyInit }) }), { params: Promise.resolve({ id }) });
  return { status: r.status, texto: Buffer.from(await r.arrayBuffer()).toString("latin1") };
}
const texto = (raiz: unknown) => { const v0 = new WeakSet<object>(); return JSON.stringify(raiz, (k, v) => { if (k === "_owner" || k === "_store" || typeof v === "bigint") return undefined; if (v && typeof v === "object") { if (v0.has(v)) return undefined; v0.add(v); } return v; }) ?? ""; };

describe.skipIf(!URL_PG)("varredura: portal do cliente", () => {
  beforeAll(async () => {
    await banco.subir();
    const dia = (d: string) => new Date(`${d}T00:00:00.000Z`);
    for (const k of ["a", "b"] as const) await banco.prisma.pmoc.update({ where: { id: daEmpresa(k, "Pmoc") }, data: { status: "PUBLICADO", ativo: true, clienteId: daEmpresa(k, "Cliente"), dataInicio: dia("2026-06-01"), dataExpiracao: dia("2027-05-31") } });
  }, 180_000);
  afterAll(() => banco.descer());

  it.runIf(tem("api/portal/pmocs/[id]/relatorio-mensal/route.ts"))("relatório mensal: outra empresa não encontra; sem Ver documentos, recusa; o contato do plano baixa", async () => {
    const R = "portal/pmocs/[id]/relatorio-mensal", mes = "?mes=2026-11";
    sessao.portal = null;
    expect((await chamar(R, "GET", a("Pmoc"), mes)).status).toBe(401);
    sessao.portal = contato("b", tudo);
    expect((await chamar(R, "GET", a("Pmoc"), mes)).status).toBe(404);
    sessao.portal = contato("a", { verOS: true });
    expect((await chamar(R, "GET", a("Pmoc"), mes)).status).toBe(403);
    sessao.portal = contato("a", tudo);
    const r = await chamar(R, "GET", a("Pmoc"), mes);
    expect(r.status, r.texto.slice(0, 200)).toBe(200);
    expect(r.texto.startsWith("%PDF")).toBe(true);
  }, 60_000);

  it.runIf(tem("api/portal/chamados/[id]/video/route.ts"))("vídeo do chamado: outra empresa não encontra; sem permissão, recusa; nada é gravado", async () => {
    const R = "portal/chamados/[id]/video", busca = "?envio=varredura-123456&parte=0&partes=1&nome=v.mp4";
    const quantos = () => banco.prisma.osAnexo.count();
    const antes = await quantos();
    for (const [s, esperado] of [[null, 401], [contato("b", tudo), 404], [contato("a", {}), 403]] as const) {
      sessao.portal = s;
      expect((await chamar(R, "POST", a("OrdemServico"), busca, new Uint8Array([0, 0, 0, 24]))).status).toBe(esperado);
    }
    expect(await quantos()).toBe(antes);
  });

  it("tela Documentos: só o cliente da sessão", async () => {
    const { default: Pagina } = await import("@/app/(portal)/portal/(protegido)/documentos/page");
    sessao.portal = contato("b", tudo);
    const b = texto(await Pagina({ searchParams: Promise.resolve({}) }));
    expect(b).toContain("CANARIO_B");
    expect(b).not.toMatch(/CANARIO_A|cana0/);
    sessao.portal = contato("a", { verOS: true });
    expect(texto(await Pagina({ searchParams: Promise.resolve({}) }))).not.toMatch(/CANARIO_A/);
  }, 60_000);

  it("etiqueta: o atalho da equipe só aparece para a empresa dela, com acesso a equipamentos", async () => {
    const { default: Pagina } = await import("@/app/(publico)/qr/[token]/page");
    const { tokenPublico: token, equipamentoId } = await banco.prisma.qrcode.update({ where: { id: a("Qrcode") }, data: { ativo: true, canceladoEm: null }, select: { tokenPublico: true, equipamentoId: true } });
    const atalho = `/equipamentos/${equipamentoId}?aba=atendimentos`;
    const abrir = async () => texto(await Pagina({ params: Promise.resolve({ token }) }));
    sessao.portal = null;
    sessao.atual = null; expect(await abrir()).not.toContain(atalho);
    entrar(sessao, "b", "administrador"); expect(await abrir()).not.toContain(atalho);
    entrar(sessao, "a", "semNada"); expect(await abrir()).not.toContain(atalho);
    entrar(sessao, "a", "administrador"); expect(await abrir()).toContain(atalho);
    await expect(Pagina({ params: Promise.resolve({ token: "nao-existe" }) })).rejects.toThrow("404");
  }, 60_000);
});
