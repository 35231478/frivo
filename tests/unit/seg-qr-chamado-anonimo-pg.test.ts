/**
 * SEG-13 (varredura de segurança), num PostgreSQL real: o chamado anônimo do QR não vira chamado de um contato real.
 *  - sem login, digitar o e-mail de um contato ativo do cliente não liga o chamado a ele (contatoOrigemId fica vazio);
 *    o chamado guarda o nome e o contato digitados;
 *  - por isso o chamado não entra no portal desse contato (o que só abre chamados vê "os que ele abriu");
 *  - o contato logado no portal continua ligado ao chamado, como hoje.
 *
 *   PG_TESTE_URL="postgresql://..." npx vitest run tests/unit/seg-qr-chamado-anonimo-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_seg_qr_anon_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessaoPortal = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth-portal", () => ({ getPortalSession: vi.fn(async () => sessaoPortal.atual) }));

// Os avisos de depois da resposta (push do chamado novo) precisam terminar antes de o fim do teste apagar o schema: apagar o
// schema com um aviso ainda no banco dá deadlock no PostgreSQL (o mesmo de seg-qr-limites-pg)
const depoisDaResposta = vi.hoisted(() => [] as Promise<unknown>[]);
vi.mock("next/server", async (original) => ({
  ...(await original<typeof import("next/server")>()),
  after: (fn: () => Promise<unknown>) => { depoisDaResposta.push(fn()); },
}));

vi.setConfig({ testTimeout: 60_000 });

describe.skipIf(!URL_PG)("SEG-13: chamado anônimo do QR não é atribuído a um contato real (PostgreSQL real)", () => {
  let prisma: any;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));

    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Total", cnpj: "12.345.678/0001-90", email: "e@x.com" } });
    await prisma.usuario.create({ data: { id: "u1", empresaId: "e1", nome: "Gestor", email: "g@x.com", senha: "hash", role: "ADMIN" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Hospital", cpfCnpj: "11.111.111/0001-11", portalAtivo: true } });
    await prisma.unidade.create({ data: { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Matriz" } });
    await prisma.equipamento.create({ data: { id: "eq1", empresaId: "e1", unidadeId: "un1", tipo: "AR_CONDICIONADO_SPLIT", marca: "Daikin", modelo: "FTX" } });
    await prisma.qrcode.create({ data: { id: "qr1", empresaId: "e1", codigo: "QR-001", equipamentoId: "eq1", tokenPublico: "tok-seg13" } });
    await prisma.contatoCliente.create({ data: { id: "ct1", empresaId: "e1", clienteId: "c1", nome: "Maria", email: "maria@hospital.com", whatsapp: "62999990000", ativo: true } });
  }, 240_000);

  afterAll(async () => {
    await Promise.allSettled(depoisDaResposta);
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  const chamar = async (corpo: unknown, ip: string) => {
    const { POST } = await import("@/app/api/qr/[token]/chamado/route");
    const res = await POST(
      new NextRequest("http://localhost/api/qr/tok-seg13/chamado", {
        method: "POST", headers: { "Content-Type": "application/json", "x-forwarded-for": ip }, body: JSON.stringify(corpo),
      }),
      { params: Promise.resolve({ token: "tok-seg13" }) },
    );
    return { status: res.status, json: await res.json() };
  };
  const osDo = (r: { json: { chamadoNumero: string } }) =>
    prisma.ordemServico.findFirst({ where: { chamadoNumero: r.json.chamadoNumero }, include: { contatoOrigem: { select: { email: true, whatsapp: true } } } });

  it("sem login, o e-mail de um contato real não liga o chamado a ele; fica o nome e o contato digitados", async () => {
    const r = await chamar({ tipo: "CHAMADO", nome: "Fulano", email: "MARIA@hospital.com", descricao: "Equipamento pingando muito na recepção" }, "10.2.0.1");
    expect(r.status).toBe(201);
    const os = await osDo(r);
    expect(os.contatoOrigemId).toBeNull();
    // Sem o contato ligado, os avisos da execução não vão para o e-mail e o WhatsApp da Maria por causa deste chamado
    expect(os.contatoOrigem).toBeNull();
    expect(os.solicitanteNome).toBe("Fulano");
    expect(os.solicitanteContato).toBe("MARIA@hospital.com");
    expect(os.canalAbertura).toBe("QR_CODE");
  });

  it("o chamado anônimo não aparece no portal da contato que só abre chamados (vê os que ela abriu)", async () => {
    const { escopoDasOs } = await import("@/lib/portal-server");
    const maria = { id: "ct1", empresaId: "e1", clienteId: "c1", papel: null, locais: [], permissoes: { abrirChamados: true } } as any;
    const r = await chamar({ tipo: "CHAMADO", nome: "Maria", email: "maria@hospital.com", descricao: "Chamado em nome de outra pessoa" }, "10.2.0.2");
    expect(r.status).toBe(201);
    const visiveis = await prisma.ordemServico.findMany({ where: { empresaId: "e1", clienteId: "c1", ...escopoDasOs(maria) }, select: { chamadoNumero: true } });
    expect(visiveis.map((o: any) => o.chamadoNumero)).not.toContain(r.json.chamadoNumero);
  });

  it("o contato logado no portal continua ligado ao chamado (como hoje)", async () => {
    sessaoPortal.atual = { user: { id: "ct1", empresaId: "e1", clienteId: "c1", permissoes: { abrirChamados: true } } };
    try {
      const r = await chamar({ tipo: "CHAMADO", nome: "Maria", descricao: "Equipamento pingando muito na recepção" }, "10.2.0.3");
      expect(r.status).toBe(201);
      expect((await osDo(r)).contatoOrigemId).toBe("ct1");
    } finally { sessaoPortal.atual = null; }
  });
});
