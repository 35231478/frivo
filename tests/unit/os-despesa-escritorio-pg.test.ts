/**
 * OS igual ao Field: "Adicionar despesa" pelo escritório (pendência 1 de docs/os-field/cliques.md), com a rota real,
 * Prisma real e PostgreSQL real:
 *  - entra "a aprovar", na atividade da OS, em nome do colaborador escolhido; quem lançou fica gravado;
 *  - recusa atividade de outra OS, colaborador inativo, dia no futuro, OS cancelada, o técnico e quem não edita OS;
 *  - segue o caminho da despesa do app: aprovada do bolso vira UMA conta a pagar de reembolso; paga pela empresa
 *    não gera conta (o comportamento de hoje, que só o Edione muda);
 *  - o colaborador vê no app, marcada "do escritório", e não corrige nem exclui.
 *   PG_TESTE_URL="postgresql://..." npx vitest run tests/unit/os-despesa-escritorio-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { PRESETS, montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";
import { chaveHojeBR } from "@/lib/fuso";
import { MSG_DESPESA_DO_ESCRITORIO } from "@/lib/tecnico/despesas";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_os_despesa_escritorio_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
const comoEscritorio = (permissoes: Permissoes = permissoesTotais()) => {
  sessao.atual = { user: { id: "uA", name: "Ana", email: "uA@clima.com", empresaId: "e1", role: "OPERADOR", permissoes, tecnicoId: null } };
};
const comoTecnico = () => {
  sessao.atual = { user: { id: "uT", name: "João", email: "joao@clima.com", empresaId: "e1", role: "TECNICO", permissoes: PRESETS.TECNICO, tecnicoId: "t1" } };
};
async function chamar(rota: string, metodo: string, params: Record<string, string> = {}, corpo?: unknown) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest("http://localhost/api/x", { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json().catch(() => null) };
}
const HOJE = chaveHojeBR();
const FOTO = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
const corpo = (x: Record<string, unknown> = {}) => ({ atividadeId: "aA", tecnicoId: "t1", categoria: "PEDAGIO", valor: 23.4, data: HOJE, pagamento: "PROPRIO", descricao: "Pedágio da ida", foto: FOTO, ...x });
const lancar = (osId: string, c: unknown) => chamar("ordens/[id]/despesas-campo", "POST", { id: osId }, c);

describe.skipIf(!URL_PG)("Adicionar despesa pelo escritório (PostgreSQL real)", () => {
  let prisma: any;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await Promise.all(["ordens/[id]/despesas-campo", "despesas-campo/[id]/aprovar", "tecnico/despesas"].map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Total", cnpj: "12.345.678/0001-90", email: "e@x.com" } });
    await prisma.configuracao.create({ data: { empresaId: "e1", reembolsoConfig: { quando: "NA_APROVACAO" } } });
    await prisma.usuario.createMany({ data: [
      { id: "uT", empresaId: "e1", nome: "João Silva", email: "joao@clima.com", senha: "x", role: "TECNICO" },
      { id: "uA", empresaId: "e1", nome: "Ana Escritório", email: "uA@clima.com", senha: "x" },
    ] });
    await prisma.tecnico.createMany({ data: [
      { id: "t1", empresaId: "e1", nome: "João Silva", cpf: "1", telefone: "1", email: "joao@clima.com" },
      { id: "t2", empresaId: "e1", nome: "Maria Souza", cpf: "2", telefone: "2", email: "maria@clima.com" },
      { id: "t3", empresaId: "e1", nome: "Saiu da empresa", cpf: "3", telefone: "3", email: "saiu@clima.com", ativo: false },
    ] });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Hospital", cpfCnpj: "1" } });
    await prisma.unidade.create({ data: { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Matriz" } });
    const os = (id: string, numero: string, status = "ABERTA") => ({ id, empresaId: "e1", numero, clienteId: "c1", unidadeId: "un1", criadoPorId: "uA", descricao: "Preventiva", status });
    await prisma.ordemServico.createMany({ data: [os("osA", "OS-1"), os("osB", "OS-2"), os("osX", "OS-3", "CANCELADA")] });
    await prisma.atividadeOs.createMany({ data: [
      { id: "aA", empresaId: "e1", ordemServicoId: "osA", titulo: "Preventiva", tecnicoId: "t1", dataAgendada: new Date(), status: "EM_ANDAMENTO" },
      { id: "aB", empresaId: "e1", ordemServicoId: "osB", titulo: "Da outra OS", tecnicoId: "t2", dataAgendada: new Date(), status: "EM_ANDAMENTO" },
      { id: "aX", empresaId: "e1", ordemServicoId: "osX", titulo: "Cancelada", tecnicoId: "t1", dataAgendada: new Date(), status: "CANCELADA" },
    ] });
  }, 180_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("entra a aprovar, na atividade da OS, em nome do colaborador; quem lançou fica gravado", async () => {
    comoEscritorio();
    const r = await lancar("osA", corpo({ tecnicoId: "t2", pagamento: "EMPRESA" }));
    expect(r.status).toBe(201);
    const d = await prisma.despesaCampo.findUnique({ where: { id: r.json.id } });
    expect([d.status, d.tecnicoId, d.usuarioId, d.ordemServicoId, d.atividadeId, d.categoria, Number(d.valor), d.pagamento, d.descricao])
      .toEqual(["PENDENTE", "t2", "uA", "osA", "aA", "PEDAGIO", 23.4, "EMPRESA", "Pedágio da ida"]);
    expect(d.clientId).toMatch(/^escritorio:/);
    expect(await prisma.despesaCampoFoto.count({ where: { despesaId: d.id } })).toBe(1);
    expect(await prisma.contaPagar.count()).toBe(0);
    // Aparece na lista da OS (a mesma do app)
    expect((await chamar("ordens/[id]/despesas-campo", "GET", { id: "osA" })).json.despesas.map((x: any) => x.id)).toContain(r.json.id);
  });

  it("recusa o que não fecha: atividade de outra OS, colaborador inativo, dia no futuro, OS cancelada, falta de campo", async () => {
    comoEscritorio();
    expect(await lancar("osA", corpo({ atividadeId: "aB" }))).toMatchObject({ status: 422, json: { erro: "Escolha uma atividade desta OS." } });
    expect(await lancar("osA", corpo({ tecnicoId: "t3" }))).toMatchObject({ status: 422, json: { erro: "Escolha um colaborador ativo da empresa." } });
    expect(await lancar("osA", corpo({ data: "2099-01-01" }))).toMatchObject({ status: 422, json: { erro: "A data não pode ser no futuro. Informe hoje ou um dia anterior." } });
    expect((await lancar("osX", corpo({ atividadeId: "aX" }))).status).toBe(409);
    expect((await lancar("osA", corpo({ pagamento: undefined }))).status).toBe(400);
    expect((await lancar("osNada", corpo())).status).toBe(404);
    // No escritório, o comprovante é opcional (decisão de 23/12), mesmo com a política "exige foto", que é do app
    await prisma.configuracao.update({ where: { empresaId: "e1" }, data: { reembolsoConfig: { quando: "NA_APROVACAO", exigeFoto: true } } });
    const semFoto = await lancar("osA", corpo({ foto: undefined, valor: 1 }));
    expect(semFoto.status).toBe(201);
    // A lista diz quem tem comprovante (a etiqueta "Sem comprovante")
    const daLista = (await chamar("ordens/[id]/despesas-campo", "GET", { id: "osA" })).json.despesas;
    expect(daLista.find((x: any) => x.id === semFoto.json.id).temFoto).toBe(false);
    expect(daLista.filter((x: any) => x.id !== semFoto.json.id).every((x: any) => x.temFoto)).toBe(true);
    // Observação longa: até 5.000 no escritório
    expect((await lancar("osA", corpo({ descricao: "a".repeat(5001) }))).status).toBe(400);
    const longa = await lancar("osA", corpo({ descricao: "a".repeat(5000), valor: 2 }));
    expect(longa.status).toBe(201);
    await prisma.despesaCampo.delete({ where: { id: longa.json.id } });
    await prisma.despesaCampo.delete({ where: { id: semFoto.json.id } });
    await prisma.configuracao.update({ where: { empresaId: "e1" }, data: { reembolsoConfig: { quando: "NA_APROVACAO" } } });
  });

  it("só o escritório com a permissão de editar OS lança", async () => {
    comoEscritorio(montarPermissoes({ ordens: ["visualizar"] } as never));
    expect((await lancar("osA", corpo())).status).toBe(403);
    comoTecnico();
    expect((await lancar("osA", corpo())).status).toBe(403);
  });

  it("segue o caminho do app: do bolso aprovada vira UMA conta de reembolso; paga pela empresa, a conta já paga na conta escolhida", async () => {
    comoEscritorio();
    await prisma.contaBancaria.createMany({ data: [{ id: "cbA", empresaId: "e1", nome: "Inter PJ (fictício)", tipo: "CORRENTE" }, { id: "cbB", empresaId: "e1", nome: "Caixa (fictício)", tipo: "CAIXINHA" }] });
    const bolso = (await lancar("osA", corpo())).json.id;
    const empresa = (await lancar("osA", corpo({ pagamento: "EMPRESA", valor: 50 }))).json.id;
    // Duas contas e nenhuma escolhida: pede a conta, nada nasce
    expect((await chamar("despesas-campo/[id]/aprovar", "POST", { id: empresa }, {})).status).toBe(422);
    expect(await prisma.contaPagar.count()).toBe(0);
    expect((await chamar("despesas-campo/[id]/aprovar", "POST", { id: empresa }, { contaBancariaId: "cbA" })).status).toBe(200);
    const paga = await prisma.contaPagar.findFirst({ where: { despesaCampo: { id: empresa } } });
    expect([paga.status, paga.contaBancariaId, Number(paga.valorTotal), paga.tecnicoId]).toEqual(["PAGO_TOTAL", "cbA", 50, null]);
    expect((await chamar("despesas-campo/[id]/aprovar", "POST", { id: bolso }, {})).status).toBe(200);
    const contas = await prisma.contaPagar.findMany({ where: { tecnicoId: "t1" } });
    expect(contas).toHaveLength(1);
    expect(Number(contas[0].valorTotal)).toBe(23.4);
    expect((await prisma.despesaCampo.findUnique({ where: { id: bolso } })).reembolsoContaId).toBe(contas[0].id);
  });

  it("o colaborador vê no app, marcada do escritório, e não corrige nem exclui", async () => {
    comoEscritorio();
    const id = (await lancar("osA", corpo({ valor: 9.9 }))).json.id;
    const clientId = (await prisma.despesaCampo.findUnique({ where: { id } })).clientId;
    comoTecnico();
    const minhas = (await chamar("tecnico/despesas", "GET")).json.despesas;
    expect(minhas.find((x: any) => x.id === id)).toMatchObject({ doEscritorio: true, situacao: "PENDENTE" });
    const { editarDespesa, excluirDespesa } = await import("@/lib/execucao/despesas");
    const ator = { empresaId: "e1", usuarioId: "uT", escopo: { restrito: true, tecnicoId: "t1" } };
    expect(await editarDespesa(ator, { clientId, categoria: "PEDAGIO", valor: 1, data: HOJE, pagamento: "PROPRIO" })).toMatchObject({ ok: false, status: 403, erro: MSG_DESPESA_DO_ESCRITORIO });
    expect(await excluirDespesa(ator, clientId)).toMatchObject({ ok: false, status: 403, erro: MSG_DESPESA_DO_ESCRITORIO });
    expect(await prisma.despesaCampo.findUnique({ where: { id } })).not.toBeNull();
  });
  it("VF-19: a busca da lista acha pela OS, pelo colaborador, pela descrição e pela categoria (sem acento também)", async () => {
    const { listarDespesas } = await import("@/lib/execucao/despesas");
    const achar = async (os: string) => (await listarDespesas("e1", { status: "TODAS", os })).length;
    const todas = await prisma.despesaCampo.count({ where: { empresaId: "e1" } });
    const doJoao = await prisma.despesaCampo.count({ where: { empresaId: "e1", tecnicoId: "t1" } });
    expect(todas).toBeGreaterThan(0);
    expect(await achar("OS-1")).toBe(await prisma.despesaCampo.count({ where: { empresaId: "e1", ordemServicoId: "osA" } }));
    expect(await achar("joão")).toBe(doJoao);
    expect(await achar("Maria")).toBe(await prisma.despesaCampo.count({ where: { empresaId: "e1", tecnicoId: "t2" } }));
    expect(await achar("da ida")).toBe(await prisma.despesaCampo.count({ where: { empresaId: "e1", descricao: { contains: "da ida" } } }));
    expect(await achar("pedagio")).toBe(await prisma.despesaCampo.count({ where: { empresaId: "e1", categoria: "PEDAGIO" } }));
    expect(await achar("nada parecido")).toBe(0);
  });

  it("VF-18: a conta de reembolso do colaborador não aparece como fornecedor \"(sem cadastro)\"", async () => {
    const { fornecedorDaConta } = await import("@/lib/financeiro/fornecedor");
    const reembolso = await prisma.contaPagar.findFirst({ where: { empresaId: "e1", tecnicoId: "t1" } });
    expect(reembolso).not.toBeNull();
    expect(fornecedorDaConta(reembolso)).toMatchObject({ id: null, semCadastro: false });
    expect(fornecedorDaConta(reembolso).nome).toBe(reembolso.fornecedor);
  });
  it("VF-20: o Exportar leva o recorte inteiro da tela (sem paginar) e o total bate com a lista", async () => {
    comoEscritorio(montarPermissoes({ financeiro: ["visualizar"] }));
    const get = async (rota: string, q: string) => {
      const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
      return (await mod.GET(new NextRequest(`http://localhost/api/x?${q}`))) as Response;
    };
    const q = "status=TODAS&os=jo%C3%A3o&pagina=2";
    const lista = await (await get("despesas-campo", q)).json();
    const res = await get("despesas-campo/exportar", q);
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Disposition")).toContain("despesas-de-campo.csv");
    const linhas = (await res.text()).replace(/^\uFEFF/, "").split("\n").slice(1).map((l) => l.split(";").map((c) => c.replace(/^"|"$/g, "")));
    expect(lista.despesas).toHaveLength(0); // a lista pagina (a página 2 está vazia); o arquivo não
    expect(lista.total).toBeGreaterThan(0);
    expect(linhas).toHaveLength(lista.total);
    expect(linhas.every((l) => l[1] === "João Silva")).toBe(true);
    const soma = linhas.reduce((t, l) => t + Number(l[6].replace(",", ".")), 0);
    const banco = await prisma.despesaCampo.aggregate({ where: { empresaId: "e1", tecnicoId: "t1" }, _sum: { valor: true } });
    expect(soma).toBeCloseTo(Number(banco._sum.valor), 2);
    // Sem o Financeiro: nada sai
    comoEscritorio(montarPermissoes({}));
    expect((await get("despesas-campo/exportar", q)).status).toBe(403);
  });
});
