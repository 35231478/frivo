/**
 * A logo do cliente na lista de PMOC, com PostgreSQL real: a lista não carrega a imagem (só descobre quem tem) e aponta
 * para /api/clientes/[id]/logo, que entrega a imagem a quem vê clientes, só da própria empresa. Dados fictícios.
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/pmoc-lista-logo-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { URL_PG, bancoDeTeste, logarComo } from "../util/modulos-pg";
import { montarPermissoes } from "@/lib/permissoes";

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.setConfig({ testTimeout: 90_000 });

const PONTO = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
const LOGO = `data:image/png;base64,${PONTO}`;

/** Todas as logoUrl entregues na árvore da página, e se a imagem inteira aparece em algum lugar dela */
function logosDa(arvore: unknown) {
  const logos: (string | null)[] = [];
  let imagem = false;
  const vistos = new Set<unknown>();
  const andar = (v: unknown) => {
    if (typeof v === "string") { if (v.startsWith("data:image/")) imagem = true; return; }
    if (!v || typeof v !== "object" || vistos.has(v)) return;
    vistos.add(v);
    for (const [k, x] of Object.entries(v)) { if (k === "logoUrl") logos.push(x as string | null); andar(x); }
  };
  andar(arvore);
  return { logos, imagem };
}

describe.skipIf(!URL_PG)("PMOC: a logo do cliente na lista (PostgreSQL real)", () => {
  const banco = bancoDeTeste("teste_pmoc_logo");
  let prisma: any;
  let endereco = "";

  const lista = async () => {
    const { default: Pagina } = await import("@/app/(dashboard)/pmoc/page");
    return logosDa(await Pagina({ searchParams: Promise.resolve({ ordem: "nome" }) } as any));
  };
  const imagem = async (id: string) => {
    const { GET } = await import("@/app/api/clientes/[id]/logo/route");
    return GET(new Request("http://localhost/x") as any, { params: Promise.resolve({ id }) });
  };

  beforeAll(async () => {
    prisma = await banco.subir();
    for (const e of ["e1", "e2"]) {
      const n = e.slice(1);
      await prisma.empresa.create({ data: { id: e, nome: `Clima Teste ${n}`, cnpj: `1111111100011${n}`, email: `${e}@ficticio.test` } });
      await prisma.configuracao.create({ data: { empresaId: e } });
    }
    const plano = async (empresaId: string, id: string, logo: string | null) => {
      const c = await prisma.cliente.create({ data: { id: `c${id}`, empresaId, nome: `Cliente ${id}`, cpfCnpj: `1122233300018${id}`, logo } });
      await prisma.unidade.create({ data: { id: `un${id}`, empresaId, clienteId: c.id, nome: "Sede" } });
      await prisma.pmoc.create({ data: { empresaId, clienteId: c.id, unidadeId: `un${id}`, nome: `PMOC ${id}`, dataInicio: new Date("2026-01-01T00:00:00Z"), dataExpiracao: new Date("2027-12-31T00:00:00Z") } });
      return c;
    };
    const comLogo = await plano("e1", "1", LOGO);
    await plano("e1", "2", null);
    await plano("e1", "3", "data:image/heic;base64,AAAA"); // o navegador não abre: iniciais
    await plano("e2", "4", LOGO);
    endereco = `/api/clientes/c1/logo?v=${comLogo.atualizadoEm.getTime()}`;
  }, 180_000);
  afterAll(() => banco.descer());

  it("a lista entrega só o endereço da logo de quem tem, nunca a imagem", async () => {
    logarComo(sessao);
    expect(await lista()).toEqual({ logos: [endereco, null, null], imagem: false });
  });
  it("a rota entrega a imagem; sem logo ou de outra empresa, não encontrada", async () => {
    logarComo(sessao);
    const r = await imagem("c1");
    expect([r.status, r.headers.get("content-type")]).toEqual([200, "image/png"]);
    expect(Buffer.from(await r.arrayBuffer()).toString("base64")).toBe(PONTO);
    expect((await imagem("c2")).status).toBe(404);
    expect((await imagem("c4")).status).toBe(404);
  });
  it("Enviar ao cliente: a lista mostra o mesmo destino do plano aberto (contato marcado, principal, cadastro e plano de vários locais)", async () => {
    const { alvoDoPlano, destinoDoCliente, destinosDosPlanos } = await import("@/lib/pmoc-documento-server");
    await prisma.cliente.update({ where: { id: "c3" }, data: { email: "cadastro@ficticio.test", celular: "62900000003" } });
    await prisma.unidade.create({ data: { id: "un1b", empresaId: "e1", clienteId: "c1", nome: "Filial" } });
    await prisma.contatoCliente.create({ data: { id: "k1", empresaId: "e1", clienteId: "c1", nome: "Ana", email: "ana@ficticio.test", principal: true } });
    await prisma.contatoCliente.create({ data: { id: "k2", empresaId: "e1", clienteId: "c1", nome: "Bruno", email: "bruno@ficticio.test", papelPortal: "LOCAL", locaisPortal: { create: { empresaId: "e1", unidadeId: "un1" } } } });
    await prisma.contatoCliente.create({ data: { id: "k3", empresaId: "e1", clienteId: "c2", nome: "Caio", email: "caio@ficticio.test", whatsapp: "62900000002", principal: true } });
    await prisma.comunicacaoPreferencia.create({ data: { empresaId: "e1", clienteId: "c1", contatoId: "k2", tipo: "ORDENS", canal: "EMAIL" } });
    const eq = await prisma.equipamento.create({ data: { empresaId: "e1", unidadeId: "un1b", tipo: "AR_CONDICIONADO_SPLIT", marca: "Marca", modelo: "M1" } });
    const comparar = async () => {
      const planos = await prisma.pmoc.findMany({ where: { empresaId: "e1" }, orderBy: { nome: "asc" }, select: { id: true, clienteId: true, unidadeId: true, equipamentos: { select: { equipamento: { select: { unidadeId: true } } } } } });
      const lote = await destinosDosPlanos(planos, "e1");
      const aberto = await Promise.all(planos.map(async (p: any) => destinoDoCliente(p.clienteId, "e1", await alvoDoPlano(p))));
      expect(planos.map((p: any) => lote.get(p.id))).toEqual(aberto);
      return aberto.map((d) => d.email);
    };
    expect(await comparar()).toEqual(["bruno@ficticio.test", "caio@ficticio.test", "cadastro@ficticio.test"]);
    // Com equipamento de outro local, o documento é do cliente inteiro: o usuário de um local não recebe
    const p1 = await prisma.pmoc.findFirst({ where: { clienteId: "c1" }, select: { id: true } });
    await prisma.pmocEquipamento.create({ data: { pmocId: p1.id, equipamentoId: eq.id } });
    expect(await comparar()).toEqual(["ana@ficticio.test", "caio@ficticio.test", "cadastro@ficticio.test"]);
  });
  it("quem vê PMOC e não vê clientes fica com as iniciais, sem imagem quebrada", async () => {
    logarComo(sessao, { id: "u9", role: "OPERADOR", permissoes: montarPermissoes({ pmoc: ["visualizar"] }) });
    expect((await imagem("c1")).status).toBe(403);
    expect(await lista()).toEqual({ logos: [null, null, null], imagem: false });
  });
});
