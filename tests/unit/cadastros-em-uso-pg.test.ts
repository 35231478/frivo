/**
 * O cadastro DEPOIS de em uso, com as rotas reais e um PostgreSQL real:
 *  - inativo some dos seletores e continua aparecendo, marcado, no registro que já o usa (`manter=`), só da empresa;
 *  - a obra e a etapa com vínculo inativo salvam sem trocar nada; escolha nova de inativo é recusada, no campo;
 *  - o aviso de inativar conta OS, contrato, obra e PMOC (dizia "não está em uso" para o que só estava na OS);
 *  - o local sem uso se exclui; em uso, diz onde e manda inativar; o principal não se exclui;
 *  - renomear e mudar o preço não mexe no que já foi feito;
 *  - a seleção exportada e importada de volta não duplica.
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/cadastros-em-uso-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais } from "@/lib/permissoes";
import { gerarXlsx } from "@/lib/folha/planilha";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_em_uso_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));

async function chamar(rota: string, metodo: string, params: Record<string, string> = {}, op: { query?: string; corpo?: unknown } = {}) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest(`http://localhost/api/x${op.query ? `?${op.query}` : ""}`, { method: metodo, ...(op.corpo !== undefined && { body: JSON.stringify(op.corpo), headers: { "Content-Type": "application/json" } }) } as never);
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: (await res.json().catch(() => null)) as any };
}
const quem = { usuarioId: "uA", nome: "Ana", usuarioNome: "Ana" } as any;

describe.skipIf(!URL_PG)("cadastros depois de em uso (PostgreSQL real)", () => {
  let prisma: any;
  const e1 = { empresaId: "e1" };

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total", cnpj: "12.345.678/0001-90", email: "e@x.com" }, { id: "e2", nome: "Outra", cnpj: "98.765.432/0001-10", email: "o@x.com" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "uA", ...e1, nome: "Ana Souza", email: "ana@x.com", senha: "x" }, { id: "uSaiu", ...e1, nome: "Davi Rocha", email: "davi@x.com", senha: "x", ativo: false }, { id: "uSaiu2", ...e1, nome: "Lia Reis", email: "lia@x.com", senha: "x", ativo: false },
    ] });
    await prisma.cliente.createMany({ data: [{ id: "c1", ...e1, nome: "Academia" }, { id: "cX", empresaId: "e2", nome: "De outra" }] });
    await prisma.unidade.createMany({ data: [
      { id: "lPrinc", ...e1, clienteId: "c1", nome: "Matriz", principal: true }, { id: "lVelho", ...e1, clienteId: "c1", nome: "Filial Norte", ativo: false },
      { id: "lVelho2", ...e1, clienteId: "c1", nome: "Filial Sul", ativo: false }, { id: "lLivre", ...e1, clienteId: "c1", nome: "Galpão" }, { id: "lPlanilha", ...e1, clienteId: "c1", nome: "Depósito" },
      { id: "lOutra", empresaId: "e2", clienteId: "cX", nome: "Da outra", ativo: false },
    ] });
    const tec = { ...e1, telefone: "(62) 90000-0000", tipo: "TECNICO_CAMPO", tipoEquipe: "CAMPO" };
    await prisma.tecnico.createMany({ data: [
      { id: "tBom", ...tec, nome: "Rita", cpf: "529.982.247-25" }, { id: "tVelho", ...tec, nome: "Bruno", cpf: "168.995.350-09", ativo: false }, { id: "tVelho2", ...tec, nome: "Caio", cpf: "935.411.347-80", ativo: false },
    ] });
    await prisma.equipe.createMany({ data: [{ id: "eqBoa", ...e1, nome: "Sul" }, { id: "eqVelha", ...e1, nome: "Norte", status: "INATIVA" }, { id: "eqVelha2", ...e1, nome: "Leste", status: "INATIVA" }] });
    await prisma.tipoOs.createMany({ data: [{ id: "toBom", ...e1, nome: "Instalação" }, { id: "toVelho", ...e1, nome: "Vistoria", ativo: false }, { id: "toVelho2", ...e1, nome: "Garantia", ativo: false }] });
    await prisma.equipamento.createMany({ data: [
      { id: "qBom", ...e1, unidadeId: "lPrinc", nome: "Split sala", tipo: "AR_CONDICIONADO_SPLIT", marca: "LG", modelo: "S4" }, { id: "qVelho", ...e1, unidadeId: "lPrinc", nome: "Cassete", tipo: "CASSETE", marca: "LG", modelo: "K", ativo: false },
    ] });
    await prisma.produto.createMany({ data: [{ id: "pOs", ...e1, codigo: 1, nome: "Filtro G4", unidade: "un", valorPadrao: 45 }, { id: "pLivre", ...e1, codigo: 2, nome: "Gás R410A", unidade: "kg", valorPadrao: 90, ativo: false }] });
    await prisma.servico.create({ data: { id: "sCt", ...e1, codigo: "L1", nome: "Limpeza", unidade: "un", valorPadrao: 300 } });
    await prisma.categoriaFinanceira.create({ data: { id: "cat", ...e1, nome: "Receita de contrato", tipo: "RECEITA" } });
    await prisma.contaBancaria.create({ data: { id: "cb", ...e1, nome: "Conta reserva" } });
    await prisma.ordemServico.create({ data: {
      id: "os1", ...e1, numero: "OS-1", clienteId: "c1", unidadeId: "lPrinc", criadoPorId: "uA", equipamentoId: "qBom", descricao: "x", status: "ABERTA", prioridade: "NORMAL",
      itensOrcamento: { create: [{ produtoId: "pOs", descricao: "Filtro G4", quantidade: 2, valorUnitario: 45, valorTotal: 90, tipo: "PRODUTO" }] },
    } });
    await prisma.contrato.create({ data: {
      id: "ct1", ...e1, clienteId: "c1", numero: "CT-1", tipo: "MANUTENCAO_PREVENTIVA", status: "ATIVO", periodicidade: "MENSAL", valorMensal: 300, dataInicio: new Date("2026-12-01"), categoriaId: "cat", contaBancariaId: "cb",
      itens: { create: [{ servicoId: "sCt", descricao: "Limpeza", quantidade: 1, valorUnitario: 300 }] }, unidades: { create: [{ unidadeId: "lVelho" }] },
    } });
    await prisma.projeto.create({ data: {
      id: "ob1", ...e1, numero: "OBR-1", titulo: "Obra", clienteId: "c1", unidadeId: "lVelho", responsavelId: "uSaiu", situacao: "EM_EXECUCAO",
      etapas: { create: [{ id: "et1", ...e1, ordem: 1, nome: "Tubulação", peso: 50, tecnicoId: "tVelho", tipoOsId: "toVelho" }, { id: "et2", ...e1, ordem: 2, nome: "Elétrica", peso: 50, equipeId: "eqVelha" }] },
    } });
    sessao.atual = { user: { id: "uA", name: "Ana Souza", email: "ana@x.com", empresaId: "e1", role: "ADMIN", permissoes: permissoesTotais(), tecnicoId: null } };
  }, 240_000);

  afterAll(async () => {
    if (!URL_PG) return;
    await prisma.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma.$disconnect();
  });

  it("as listas dos seletores: só ativos; com manter=, também o que o registro já usa, com ativo falso, nunca de outra empresa", async () => {
    const casos: [string, string, string, string, string][] = [
      ["unidades", "clienteId=c1", "lVelho", "lVelho2", "lOutra"], ["tecnicos", "", "tVelho", "tVelho2", "tX"], ["equipamentos", "clienteId=c1", "qVelho", "-", "-"],
    ];
    for (const [rota, q, velho, outroVelho, deFora] of casos) {
      const lista = (r: any) => (Array.isArray(r.json) ? r.json : r.json.dados ?? r.json.itens) as { id: string; ativo?: boolean }[];
      const sem = lista(await chamar(rota, "GET", {}, { query: q }));
      expect(sem.some((x) => x.id === velho), rota).toBe(false);
      const com = lista(await chamar(rota, "GET", {}, { query: `${q}&manter=${velho},${deFora}` }));
      expect(com.find((x) => x.id === velho)?.ativo, rota).toBe(false);
      expect(com.map((x) => x.id).filter((id) => id === outroVelho || id === deFora)).toEqual([]);
      expect(com.length, rota).toBe(sem.length + 1);
    }
    const d = await chamar("orcamentos/destinatario", "GET", {}, { query: "clienteId=c1&manter=lVelho" });
    expect(d.json.unidades.find((u: any) => u.id === "lVelho")).toMatchObject({ nome: "Filial Norte", ativo: false });
    expect(d.json.unidades.some((u: any) => u.id === "lVelho2")).toBe(false);
  });

  it("obra: as opções trazem os inativos que ela usa, marcados, e nenhuma equipe inativa além deles", async () => {
    const { opcoesDoProjeto } = await import("@/lib/projetos/servidor");
    const o = await opcoesDoProjeto("e1", "ob1");
    const resumo = (l: { id: string; ativo?: boolean }[]) => l.map((x) => `${x.id}:${x.ativo}`).sort();
    expect(resumo(o.equipes)).toEqual(["eqBoa:true", "eqVelha:false"]);
    expect(resumo(o.tecnicos)).toEqual(["tBom:true", "tVelho:false"]);
    expect(resumo(o.tiposOs)).toEqual(["toBom:true", "toVelho:false"]);
    expect(resumo(o.usuarios)).toEqual(["uA:true", "uSaiu:false"]);
    expect(resumo((await opcoesDoProjeto("e1")).equipes)).toEqual(["eqBoa:true"]);
  });

  it("obra e etapa com vínculo inativo: salvar sem trocar é aceito; escolher outro inativo é recusado no campo", async () => {
    const { criarEtapa, editarEtapa, editarProjeto } = await import("@/lib/projetos/servidor");
    const obra = { titulo: "Obra renomeada", descricao: null, clienteId: "c1", unidadeId: "lVelho", responsavelId: "uSaiu", dataInicio: null, dataFim: null, valorFechado: null };
    expect((await editarProjeto("e1", "ob1", obra, quem)).mudou).toBe(true);
    await expect(editarProjeto("e1", "ob1", { ...obra, responsavelId: "uSaiu2" }, quem)).rejects.toMatchObject({ message: "O responsável está inativo." });
    await expect(editarProjeto("e1", "ob1", { ...obra, unidadeId: "lVelho2" }, quem)).rejects.toMatchObject({ message: "O local está inativo." });
    const et = { nome: "Tubulação frigorígena", descricao: null, peso: 50, dataInicio: null, dataFim: null, tecnicoId: "tVelho", equipeId: null, tipoOsId: "toVelho", quantidadePrevista: null, unidadeQuantidade: null, frequenciaOs: "UNICA" as const, valor: null, avancoManual: null, avancoManualMotivo: null };
    await editarEtapa("e1", "ob1", "et1", et, quem);
    expect(await prisma.projetoEtapa.findUnique({ where: { id: "et1" }, select: { nome: true, tecnicoId: true, tipoOsId: true } })).toEqual({ nome: "Tubulação frigorígena", tecnicoId: "tVelho", tipoOsId: "toVelho" });
    await expect(editarEtapa("e1", "ob1", "et1", { ...et, tecnicoId: "tVelho2" }, quem)).rejects.toMatchObject({ message: "O técnico está inativo." });
    await expect(editarEtapa("e1", "ob1", "et1", { ...et, tecnicoId: null, equipeId: "eqVelha2" }, quem)).rejects.toMatchObject({ message: "A equipe está inativa." });
    await expect(editarEtapa("e1", "ob1", "et1", { ...et, tipoOsId: "toVelho2" }, quem)).rejects.toMatchObject({ message: "O tipo de OS está inativo." });
    await expect(criarEtapa("e1", "ob1", et, quem)).rejects.toMatchObject({ message: "O técnico está inativo." });
  });

  it("PMOC e item do cronograma com quem executa inativo: salvar sem trocar é aceito; escolher inativo ou trocar o tipo de OS, não", async () => {
    const { validarExecutorDoPlano } = await import("@/lib/pmoc-executor-server");
    const { validarExecutorDoItem } = await import("@/lib/pmoc-cronograma-rotas");
    await prisma.pmoc.create({ data: { id: "pm1", empresaId: "e1", nome: "Plano", clienteId: "c1", unidadeId: "lVelho", dataInicio: new Date("2026-12-01"), dataExpiracao: new Date("2027-11-30"), tecnicoPadraoId: "tVelho" } });
    await expect(validarExecutorDoPlano("e1", "pm1", { tecnicoPadraoId: "tVelho", equipePadraoId: null })).resolves.toBeUndefined();
    await expect(validarExecutorDoPlano("e1", "pm1", { tecnicoPadraoId: "tVelho2", equipePadraoId: null })).rejects.toMatchObject({ message: "Técnico inválido ou inativo. Escolha outro." });
    await expect(validarExecutorDoPlano("e1", null, { tecnicoPadraoId: "tVelho", equipePadraoId: null })).rejects.toMatchObject({ message: "Técnico inválido ou inativo. Escolha outro." });
    // O item: com o técnico dele, com a equipe dele e com "O do plano"
    const item = (x: object) => ({ tipoOsId: "toBom", tecnicoId: null, equipeId: null, ...x }) as never;
    const plano = { tecnicoPadraoId: "tVelho", equipePadraoId: null } as never;
    const gravado = (tecnicoId: string | null, equipeId: string | null) => ({ tecnicoId, equipeId, tipoOsId: "toBom" });
    expect(await validarExecutorDoItem("e1", item({ tecnicoId: "tVelho" }), plano, gravado("tVelho", null))).toBeNull();
    expect(await validarExecutorDoItem("e1", item({ equipeId: "eqVelha" }), plano, gravado(null, "eqVelha"))).toBeNull();
    expect(await validarExecutorDoItem("e1", item({}), plano, gravado(null, null))).toBeNull();
    expect((await validarExecutorDoItem("e1", item({ equipeId: "eqVelha2" }), plano, gravado(null, "eqVelha")))?.status).toBe(400);
    expect((await validarExecutorDoItem("e1", item({ tecnicoId: "tVelho", tipoOsId: "toVelho" }), plano, gravado("tVelho", null)))?.status).toBe(400);
    expect((await validarExecutorDoItem("e1", item({ tecnicoId: "tVelho" }), plano))?.status).toBe(400);
    await prisma.pmoc.delete({ where: { id: "pm1" } });
  });

  it("gerar OS da obra com quem executa inativo continua recusado", async () => {
    const { gerarOs } = await import("@/lib/projetos/os-server");
    const etapa = (x: object) => ({ etapas: [{ id: "et2", frequenciaOs: "UNICA" as const, tipoOsId: null, tecnicoId: null, equipeId: null, ...x }], incluiSabado: false, incluiDomingo: false, confirmar: false });
    await expect(gerarOs("ob1", { empresaId: "e1", ...quem }, etapa({ equipeId: "eqVelha" }))).rejects.toMatchObject({ message: "A equipe está inativa." });
    await expect(gerarOs("ob1", { empresaId: "e1", ...quem }, etapa({ tecnicoId: "tVelho" }))).rejects.toMatchObject({ message: "O técnico está inativo." });
  });

  it("o aviso de inativar conta a OS, o contrato, a obra e o equipamento em OS aberta", async () => {
    const impacto = async (entidade: string, id: string) => (await chamar("cadastros/[entidade]/[id]/impacto", "GET", { entidade, id })).json;
    expect((await impacto("produtos", "pOs")).avisos[0]).toBe("Em uso: 1 OS.");
    expect((await impacto("produtos", "pLivre")).avisos).toEqual(["Não está em uso em nenhum registro."]);
    expect((await impacto("servicos", "sCt")).avisos[0]).toBe("Em uso: 1 contrato.");
    expect((await impacto("categorias-financeiras", "cat")).avisos[0]).toBe("Em uso: 1 contrato.");
    expect((await impacto("tipos-os", "toVelho")).avisos[0]).toBe("Em uso: 1 obra.");
    expect((await impacto("contas-bancarias", "cb")).avisos).toEqual(["É a conta de recebimento de 1 contrato: segue com ela até a troca."]);
    expect((await chamar("equipamentos/[id]/impacto", "GET", { id: "qBom" })).json.avisos).toEqual(["Está em 1 OS em aberto (OS-1)."]);
    expect((await chamar("tecnicos/[id]/impacto", "GET", { id: "tVelho" })).json.avisos.join(" ")).toContain("Executa etapas da obra OBR-1");
    expect((await chamar("equipes/[id]/impacto", "GET", { id: "eqVelha" })).json.avisos.join(" ")).toContain("Executa etapas da obra OBR-1");
  });

  it("local: em uso diz onde e manda inativar; o principal e o de outra empresa não; sem uso sai de vez", async () => {
    const rota = "unidades/[id]/excluir";
    expect((await chamar(rota, "POST", { id: "lPrinc" })).json.erro).toBe("Este é o local principal. Torne outro local o principal antes de excluir.");
    const usado = await chamar(rota, "GET", { id: "lVelho" });
    expect(usado.json).toEqual({ podeExcluir: false, motivo: "Em uso: 1 contrato e 1 obra.", podeInativar: false });
    await prisma.contratoRecorrenciaLocal.create({ data: { ...e1, contratoId: "ct1", unidadeId: "lLivre" } });
    const r = await chamar(rota, "POST", { id: "lLivre" });
    expect([r.status, r.json.erro]).toEqual([409, "Em uso: 1 recorrência de contrato. Para tirar o local das novas escolhas, inative."]);
    await prisma.contratoRecorrenciaLocal.deleteMany({});
    expect((await chamar(rota, "POST", { id: "lOutra" })).status).toBe(404);
    const total = sessao.atual;
    sessao.atual = { user: { ...total.user, role: "OPERADOR", permissoes: montarPermissoes({ clientes: ["visualizar", "editar"] } as any) } };
    expect((await chamar(rota, "POST", { id: "lLivre" })).status).toBe(403);
    sessao.atual = total;
    expect((await chamar(rota, "POST", { id: "lLivre" })).json).toEqual({ ok: true });
    expect(await prisma.unidade.count({ where: { id: "lLivre" } })).toBe(0);
  });

  it("renomear e mudar o preço não mexe na OS nem no contrato que já existem", async () => {
    const antes = await Promise.all([prisma.osItemOrcamento.findMany({}), prisma.contratoItem.findMany({})]);
    expect((await chamar("cadastros/[entidade]/[id]", "PATCH", { entidade: "produtos", id: "pOs" }, { corpo: { nome: "Filtro G4 plissado", valorPadrao: 99 } })).status).toBe(200);
    expect((await chamar("cadastros/[entidade]/[id]", "PATCH", { entidade: "servicos", id: "sCt" }, { corpo: { nome: "Limpeza química", valorPadrao: 999 } })).status).toBe(200);
    expect(await Promise.all([prisma.osItemOrcamento.findMany({}), prisma.contratoItem.findMany({})])).toEqual(antes);
  });

  it("a seleção exportada e importada de volta não duplica nem reativa", async () => {
    const { linhasCadastro } = await import("@/lib/cadastros/servidor");
    const mod = await import("@/app/api/importacao/[entidade]/route");
    for (const [entidade, modelo, ids] of [["produtos", "produto", ["pOs", "pLivre"]], ["servicos", "servico", ["sCt"]]] as const) {
      const antes = await prisma[modelo].findMany({ where: e1, orderBy: { id: "asc" }, select: { id: true, nome: true, valorPadrao: true, ativo: true } });
      const t = await linhasCadastro(entidade, [...ids], "e1");
      const fd = new FormData();
      fd.append("arquivo", new File([new Uint8Array(gerarXlsx([{ nome: "P", linhas: t }]))], "x.xlsx")); fd.append("etapa", "confirmar");
      const r = await (await mod.POST(new NextRequest("http://localhost/api/x", { method: "POST", body: fd }), { params: Promise.resolve({ entidade }) })).json() as any;
      // Nenhuma linha mudou: ficam todas de fora (#1383) e nada é gravado
      expect(r).toEqual({ erro: "Nada para importar: tudo já está no Frivo." });
      expect(await prisma[modelo].findMany({ where: e1, orderBy: { id: "asc" }, select: { id: true, nome: true, valorPadrao: true, ativo: true } })).toEqual(antes);
    }
  });
});
