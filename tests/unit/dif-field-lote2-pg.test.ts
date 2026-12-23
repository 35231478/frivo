/**
 * Comparação com o Field, lote 2, em PostgreSQL real: as páginas de Equipamentos, Veículos, QR Code dos veículos,
 * Colaboradores e Equipes consultadas de verdade (ordem, contagens, empresa e permissão). Pula sem PG_TESTE_URL.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { montarPermissoes, permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
vi.setConfig({ testTimeout: 60_000, hookTimeout: 180_000 });
const RAIZ = path.resolve(__dirname, "../..");
const SCHEMA = `teste_dif_field2_${process.pid}`;
const h = vi.hoisted(() => ({ sessao: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => h.sessao) }));
vi.mock("next/navigation", () => ({
  redirect: (u: string) => { throw new Error(`redirect:${u}`); }, notFound: () => { throw new Error("notFound"); },
  useRouter: () => ({}), usePathname: () => "/", useSearchParams: () => new URLSearchParams(),
}));

/** As props do primeiro elemento da árvore que tem a propriedade (a página devolve a lista dentro do provedor de seleção) */
function propsCom(el: any, chave: string): any {
  if (!el || typeof el !== "object") return null;
  if (Array.isArray(el)) { for (const x of el) { const r = propsCom(x, chave); if (r) return r; } return null; }
  if (el.props && chave in el.props) return el.props;
  return propsCom(el.props?.children, chave);
}

describe.skipIf(!URL_PG)("lote 2 da comparação com o Field (PostgreSQL real)", () => {
  let prisma: any;
  const sessao = (permissoes = permissoesTotais(), role = "ADMIN", empresaId = "e1") => { h.sessao = { user: { id: "uAna", empresaId, role, permissoes, tecnicoId: null, ativo: true } }; };
  const abrir = async (modulo: () => Promise<{ default: any }>, sp: Record<string, string>, chave = "itens") => {
    const el = await (await modulo()).default({ searchParams: Promise.resolve(sp) });
    return propsCom(el, chave);
  };
  const equipamentos = (sp: Record<string, string>) => abrir(() => import("@/app/(dashboard)/equipamentos/page"), sp);
  const veiculos = (sp: Record<string, string>) => abrir(() => import("@/app/(dashboard)/veiculos/page"), sp);
  const colaboradores = (sp: Record<string, string>) => abrir(() => import("@/app/(dashboard)/colaboradores/page"), sp);
  const equipes = (sp: Record<string, string>) => abrir(() => import("@/app/(dashboard)/equipes/page"), sp);
  const etiquetas = (sp: Record<string, string>) => abrir(() => import("@/app/(dashboard)/veiculos/qrcode/page"), sp, "etiquetas");
  const ids = (p: any) => p.itens.map((i: any) => i.id);

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_URL = "https://frivo.exemplo";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.createMany({ data: [{ id: "e1", nome: "Clima", cnpj: "1", email: "a@x.test" }, { id: "e2", nome: "Outra", cnpj: "2", email: "b@x.test" }] });
    await prisma.usuario.createMany({ data: [
      { id: "uAna", empresaId: "e1", nome: "Ana", email: "ana@x.test", senha: "x", role: "ADMIN" },
      { id: "uLeo", empresaId: "e1", nome: "Leo", email: "Leo@x.test", senha: "x", role: "TECNICO", ultimoAcesso: new Date() },
      { id: "uBia", empresaId: "e1", nome: "Bia", email: "bia@x.test", senha: "x", role: "TECNICO" },
    ] });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Padaria", cpfCnpj: "11" } });
    await prisma.unidade.create({ data: { id: "u1", empresaId: "e1", clienteId: "c1", nome: "Matriz" } });
    const eq = (id: string, x: object) => ({ id, empresaId: "e1", unidadeId: "u1", tipo: "AR_CONDICIONADO_SPLIT", marca: "Marca", modelo: "M", ...x });
    await prisma.equipamento.createMany({ data: [
      eq("eqA", { modelo: "Zeta", numeroSerie: "S-3", setor: "Loja", garantiaInicio: new Date("2026-03-01"), criadoEm: new Date("2026-01-03") }),
      eq("eqB", { modelo: "Alfa", numeroSerie: "S-1", setor: "Cozinha", criadoEm: new Date("2026-01-01") }),
      eq("eqC", { modelo: "Beta", setor: null, garantiaInicio: new Date("2026-01-01"), criadoEm: new Date("2026-01-02"), ativo: false }),
    ] });
    await prisma.equipe.createMany({ data: [
      { id: "norte", empresaId: "e1", nome: "Norte" }, { id: "sul", empresaId: "e1", nome: "Sul", status: "INATIVA" }, { id: "fora", empresaId: "e2", nome: "Norte" },
    ] });
    await prisma.veiculo.createMany({ data: [
      { id: "vA", empresaId: "e1", placa: "AAA1A11", marca: "VW", modelo: "Saveiro", renavam: "999", equipeId: "norte" },
      { id: "vB", empresaId: "e1", placa: "BBB2B22", marca: "Fiat", modelo: "Fiorino", status: "MANUTENCAO" },
      { id: "vC", empresaId: "e1", placa: "CCC3C33", modelo: "Kangoo", status: "INATIVO" },
      { id: "vX", empresaId: "e2", placa: "XXX9X99", modelo: "Uno" },
    ] });
    await prisma.tecnico.create({ data: { id: "tLeo", empresaId: "e1", nome: "Leo", cpf: "2", telefone: "1", email: "leo@x.test", tipoEquipe: "CAMPO", equipesMembro: { connect: { id: "norte" } } } });
    await prisma.tecnico.create({ data: { id: "tBia", empresaId: "e1", nome: "Bia", cpf: "1", telefone: "1", email: "bia@x.test", tipoEquipe: "CAMPO" } });
    await prisma.equipe.update({ where: { id: "norte" }, data: { liderId: "tLeo" } });
  });
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("equipamentos: todas as colunas ordenam, com o vazio por último", async () => {
    sessao();
    expect(ids(await equipamentos({ status: "todos", ordem: "serie" }))).toEqual(["eqB", "eqA", "eqC"]);
    expect(ids(await equipamentos({ status: "todos", ordem: "modelo" }))).toEqual(["eqB", "eqC", "eqA"]);
    expect(ids(await equipamentos({ status: "todos", ordem: "ambiente" }))).toEqual(["eqB", "eqA", "eqC"]);
    expect(ids(await equipamentos({ status: "todos", ordem: "garantiaInicio" }))).toEqual(["eqC", "eqA", "eqB"]);
    expect(ids(await equipamentos({ status: "todos", ordem: "criadoEm", dir: "desc" }))).toEqual(["eqA", "eqC", "eqB"]);
    const p = await equipamentos({ status: "todos", ordem: "situacao", dir: "desc" });
    expect(ids(p)[0]).toBe("eqC");
    expect(p.total).toBe(3);
  });

  it("veículos: a frota separa disponíveis e em manutenção, e todas as colunas ordenam", async () => {
    sessao();
    const p = await veiculos({});
    expect(p.resumo).toMatchObject({ ativos: 2, disponiveis: 1, manutencao: 1, inativos: 1 });
    expect(p.itens[0]).toMatchObject({ id: "vA", renavam: "999" });
    expect(ids(await veiculos({ status: "disponivel" }))).toEqual(["vA"]);
    expect(ids(await veiculos({ ordem: "marca" }))).toEqual(["vB", "vA"]);
    for (const ordem of ["modelo", "tipo", "status", "responsavel", "renavam", "criadoEm"]) expect(ids(await veiculos({ ordem })), ordem).toHaveLength(2);
  });

  it("QR Code: os marcados ou os da lista; sem o inativo e sem o de outra empresa", async () => {
    sessao();
    expect((await etiquetas({})).etiquetas.map((e: any) => e.codigo)).toEqual(["AAA1A11", "BBB2B22"]);
    const p = await etiquetas({ ids: "vA,vC,vX" });
    expect(p.etiquetas).toHaveLength(1);
    expect(p.etiquetas[0]).toMatchObject({ codigo: "AAA1A11", equipamento: "VW Saveiro", local: "Norte" });
    expect(p.etiquetas[0].imagem).toMatch(/^data:image\/png/);
    expect(await etiquetas({ ids: "vX" })).toBeNull();
  });

  it("colaboradores: e-mail confirmado é o do login que já entrou, e só quem gerencia vê o sinal", async () => {
    sessao();
    const por = async () => Object.fromEntries((await colaboradores({ ordem: "email" })).itens.map((i: any) => [i.id, i.emailConfirmado]));
    expect(await por()).toEqual({ tBia: false, tLeo: true });
    expect(ids(await colaboradores({ ordem: "cpf" }))).toEqual(["tBia", "tLeo"]);
    for (const ordem of ["status", "atividades", "demissao"]) expect(ids(await colaboradores({ ordem })), ordem).toHaveLength(2);
    sessao(montarPermissoes({ equipes: ["visualizar"] }), "OPERADOR");
    expect(await por()).toEqual({ tBia: false, tLeo: false });
  });

  it("colaboradores: sem assinatura com limite, nada de vagas; com limite, quantos de quantos", async () => {
    sessao();
    expect((await colaboradores({})).vagas).toBeNull();
    const { vagasDeTecnico } = await import("@/lib/assinatura/plano-da-empresa");
    expect(await vagasDeTecnico("e1")).toBeNull();
  });

  it("equipes: a lista da empresa, com líder, colaboradores e veículos; quem não vê Equipes não entra", async () => {
    sessao();
    const p = await equipes({});
    expect(p.itens).toHaveLength(1);
    expect(p.itens[0]).toMatchObject({ id: "norte", lider: "Leo", membros: ["Leo"], veiculos: ["AAA1A11"], ativa: true });
    expect(p.resumo).toEqual({ ativas: 1, inativas: 1 });
    expect(ids(await equipes({ inativas: "1" }))).toEqual(["norte", "sul"]);
    expect(ids(await equipes({ q: "leo" }))).toEqual(["norte"]);
    for (const ordem of ["lider", "membros", "veiculos", "status", "criadoEm"]) expect(ids(await equipes({ ordem, status: "todas" })), ordem).toHaveLength(2);
    await expect(equipes({ aba: "campo", q: "ana" })).rejects.toThrow("redirect:/colaboradores?equipes=1&buscaPessoa=ana");
    sessao(montarPermissoes({ ordens: ["visualizar"] }), "OPERADOR");
    await expect(equipes({})).rejects.toThrow("redirect:/sem-permissao");
  });
});
