/**
 * Linha 732, telas irmãs: os números da faixa de cima da lista (Equipamentos, Equipes, Veículos, Colaboradores e Obras)
 * seguem a pesquisa, e cada um é o que a lista mostra ao clicar nele. PostgreSQL real; pulado sem PG_TESTE_URL.
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/teste_qa" npx vitest run tests/unit/faixas-acompanham-pesquisa-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { isValidElement, type ReactElement } from "react";
import { hojeDiaCivil } from "@/lib/fuso";
import { permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `t_faixas_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000 });

vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => ({ user: { id: "u1", empresaId: "e1", role: "ADMIN", empresaNome: "Clima Fictícia", permissoes: permissoesTotais() } })) }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => { throw new Error(`REDIRECT ${url}`); }, notFound: () => { throw new Error("NOT_FOUND"); },
  useRouter: () => ({ push: () => {}, refresh: () => {} }), usePathname: () => "/", useSearchParams: () => new URLSearchParams(),
}));

/** As props do primeiro elemento da página que tem a prop pedida */
function comProp(no: unknown, prop: string): Record<string, any> | null {
  if (Array.isArray(no)) { for (const x of no) { const p = comProp(x, prop); if (p) return p; } return null; }
  if (!isValidElement(no)) return null;
  const props = (no as ReactElement<Record<string, any>>).props;
  if (prop in props) return props;
  for (const v of Object.values(props)) { const p = typeof v === "object" ? comProp(v, prop) : null; if (p) return p; }
  return null;
}

describe.skipIf(!URL_PG)("a faixa da lista acompanha a pesquisa (PostgreSQL real)", () => {
  let prisma: any;
  const abrir = async (Pagina: (p: any) => Promise<unknown>, sp: Record<string, string>) => Pagina({ searchParams: Promise.resolve(sp) });
  const ontem = hojeDiaCivil(new Date(), -1); // o dia de Brasília: das 21h à meia-noite, "24 h atrás" no servidor ainda é hoje

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Fictícia", cnpj: "1", email: "e@ficticio.test" } });
    await prisma.configuracao.create({ data: { empresaId: "e1" } });
    await prisma.usuario.create({ data: { id: "u1", empresaId: "e1", nome: "Ana", email: "ana@ficticio.test", senha: "x", role: "ADMIN" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Hotel Exemplo", cpfCnpj: "11111111000111" } });
    await prisma.unidade.create({ data: { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Matriz" } });
    await prisma.equipamento.createMany({ data: [
      { id: "eq1", empresaId: "e1", unidadeId: "un1", nome: "Split da recepção", tipo: "AR_CONDICIONADO_SPLIT", marca: "Marca A", modelo: "A1", garantiaAte: ontem },
      { id: "eq2", empresaId: "e1", unidadeId: "un1", nome: "Chiller do subsolo", tipo: "CHILLER", marca: "Marca B", modelo: "B1", garantiaAte: ontem },
    ] });
    await prisma.equipe.createMany({ data: [{ id: "q1", empresaId: "e1", nome: "Instalação" }, { id: "q2", empresaId: "e1", nome: "Manutenção" }, { id: "q3", empresaId: "e1", nome: "Obras antigas", status: "INATIVA" }] });
    await prisma.veiculo.createMany({ data: [
      { id: "v1", empresaId: "e1", placa: "ABC1D23", modelo: "Fiorino", status: "ATIVO" }, { id: "v2", empresaId: "e1", placa: "XYZ9K88", modelo: "Kangoo", status: "MANUTENCAO" },
    ] });
    await prisma.tecnico.createMany({ data: [
      { id: "t1", empresaId: "e1", nome: "Márcio Exemplo", cpf: "1", telefone: "1" }, { id: "t2", empresaId: "e1", nome: "Rita Exemplo", cpf: "2", telefone: "2" },
      { id: "t3", empresaId: "e1", nome: "Paulo Exemplo", cpf: "3", telefone: "3", ativo: false },
    ] });
    const obra = (id: string, titulo: string) => prisma.projeto.create({ data: { id, empresaId: "e1", clienteId: "c1", numero: id.toUpperCase(), titulo, situacao: "EM_EXECUCAO", dataFim: ontem, criadoPorId: "u1" } });
    await obra("p1", "Retrofit do lobby");
    await obra("p2", "Casa de máquinas");
  }, 180_000);
  afterAll(async () => {
    if (!prisma) return;
    await prisma.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma.$disconnect();
  });

  it("Equipamentos", async () => {
    const { default: P } = await import("@/app/(dashboard)/equipamentos/page");
    const resumo = async (sp: Record<string, string>) => comProp(await abrir(P, sp), "resumo")!.resumo;
    expect(await resumo({})).toMatchObject({ ativos: 2, vencidas: 2, semQr: 2 });
    expect(await resumo({ q: "chiller" })).toMatchObject({ ativos: 1, vencidas: 1, semQr: 1 });
    // O filtro do próprio chip não muda o número dele
    expect(await resumo({ q: "chiller", garantia: "vencendo" })).toMatchObject({ ativos: 1, vencidas: 1 });
  });

  it("Equipes", async () => {
    const { default: P } = await import("@/app/(dashboard)/equipes/page");
    const resumo = async (sp: Record<string, string>) => comProp(await abrir(P, sp), "resumo")!.resumo;
    expect(await resumo({})).toEqual({ ativas: 2, inativas: 1 });
    expect(await resumo({ q: "insta" })).toEqual({ ativas: 1, inativas: 0 });
    expect(await resumo({ q: "antigas" })).toEqual({ ativas: 0, inativas: 1 });
  });

  it("Veículos", async () => {
    const { default: P } = await import("@/app/(dashboard)/veiculos/page");
    const resumo = async (sp: Record<string, string>) => comProp(await abrir(P, sp), "resumo")!.resumo;
    expect(await resumo({})).toMatchObject({ ativos: 2, disponiveis: 1, manutencao: 1 });
    expect(await resumo({ q: "kangoo" })).toMatchObject({ ativos: 1, disponiveis: 0, manutencao: 1 });
  });

  it("Colaboradores, com a pesquisa sem acento", async () => {
    const { default: P } = await import("@/app/(dashboard)/colaboradores/page");
    const resumo = async (sp: Record<string, string>) => comProp(await abrir(P, sp), "resumo")!.resumo;
    expect(await resumo({})).toMatchObject({ ativos: 2, inativos: 1, semEquipe: 2 });
    expect(await resumo({ q: "marcio" })).toMatchObject({ ativos: 1, inativos: 0, semEquipe: 1 });
  });

  it("Obras", async () => {
    const { default: P } = await import("@/app/(dashboard)/projetos/page");
    const faixa = async (sp: Record<string, string>) => { const p = comProp(await abrir(P, sp), "comAlerta"); return p && [p.atrasadas, p.comAlerta]; };
    expect(await faixa({})).toEqual([2, 2]);
    expect(await faixa({ busca: "lobby" })).toEqual([1, 1]);
    expect(await faixa({ busca: "lobby", alerta: "1" })).toEqual([1, 1]);
  });
});
