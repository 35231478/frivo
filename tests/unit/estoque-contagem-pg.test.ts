/**
 * ESTOQUE-CONTAGEM (parte 1) — a contagem pelo celular, às cegas, com conferência, pelas rotas reais com o Prisma real
 * num PostgreSQL real (schema descartável). Dados fictícios.
 *  - permissões: abrir/conferir/aprovar só com Estoque › Aprovar contagem; contar só quem foi escolhido (Estoque › Contar);
 *  - às cegas: a tela de contar nunca recebe saldo nem custo;
 *  - fila do celular: o mesmo item reenviado não duplica; o atrasado não sobrescreve o mais novo; produto fora da lista entra;
 *  - o saldo do sistema é o do razão NA HORA em que foi contado; a diferença aprovada entra sobre o saldo de agora;
 *  - conferência: só as diferenças, com valor; aprovar item a item e tudo; recontagem; cancelar; outra empresa não vê;
 *  - ES-09: trocar quem conta enquanto aberta.
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/estoque-contagem-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_contagem_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.setConfig({ testTimeout: 60_000 });

const PERM_CONTAR = montarPermissoes({ ordens: ["visualizar"], estoque: ["contar"] });
const PERM_GESTOR = montarPermissoes({ estoque: ["visualizar", "aprovarContagem"] });
const como = (id: string, permissoes: any, empresaId = "e1", role = "OPERADOR") => { sessao.atual = { user: { id, name: id, email: `${id}@ficticio.test`, empresaId, role, permissoes, tecnicoId: null } }; };
const gestor = () => como("u-gestor", PERM_GESTOR);
const contador = () => como("u-conta", PERM_CONTAR);
/** ES-20 (varredura 16/12): a rota GET da lista saiu (sem chamador); a lista é a da tela (listarContagens, com o ator da sessão) */
async function listaDaSessao() {
  const { listarContagens } = await import("@/lib/estoque/contagem-server");
  const u = sessao.atual.user;
  return listarContagens({ empresaId: u.empresaId, usuarioId: u.id, role: u.role, permissoes: u.permissoes });
}

async function chamar(rota: string, metodo: string, params: Record<string, string> = {}, corpo?: unknown, query = "") {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest(`http://localhost/api/x${query}`, { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json().catch(() => null) as any };
}

describe.skipIf(!URL_PG)("Contagem de estoque (PostgreSQL real)", () => {
  let prisma: any;
  const saldo = async (id: string) => Number((await prisma.produto.findUnique({ where: { id } })).saldo);
  const abrir = async (corpo: Record<string, unknown> = {}) => {
    gestor();
    const r = await chamar("estoque/contagens", "POST", {}, { descricao: "Contagem geral", localTipo: "ALMOXARIFADO", responsavelId: "u-conta", ...corpo });
    expect(r.status, JSON.stringify(r.json)).toBe(201);
    return r.json.id as string;
  };
  const contar = (id: string, itens: unknown[]) => { contador(); return chamar("estoque/contagens/[id]/itens", "POST", { id }, { itens }); };

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    expect((await prisma.$queryRawUnsafe("select current_schema() as s"))[0].s).toBe(SCHEMA);
  }, 180_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  beforeEach(async () => {
    for (const t of ["contagemEstoqueItem", "contagemEstoque", "movimentacaoEstoque", "produto", "categoriaProduto", "localEstoque", "veiculo", "usuario", "perfilAcesso", "configuracao", "empresa"]) await prisma[t].deleteMany({});
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Fictícia", cnpj: "12345678000190", email: "e@clima.ficticio" },
      { id: "e2", nome: "Outra Fictícia", cnpj: "98765432000110", email: "o@outra.ficticio" },
    ] });
    // Estes casos são da aprovação por outra pessoa, que é opção nas Configurações (desligada por padrão)
    await prisma.configuracao.create({ data: { empresaId: "e1", aprovarInventario: true } });
    await prisma.perfilAcesso.createMany({ data: [
      { id: "pConta", empresaId: "e1", nome: "Contador", tipo: "PERSONALIZADO", permissoes: PERM_CONTAR },
      { id: "pGestor", empresaId: "e1", nome: "Gestor de estoque", tipo: "PERSONALIZADO", permissoes: PERM_GESTOR },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "u-gestor", empresaId: "e1", nome: "Gina Gestora", email: "gina@ficticio.test", senha: "x", perfilAcessoId: "pGestor" },
      { id: "u-conta", empresaId: "e1", nome: "Caio Contador", email: "caio@ficticio.test", senha: "x", perfilAcessoId: "pConta" },
      { id: "u-outro", empresaId: "e1", nome: "Olga Sem Permissão", email: "olga@ficticio.test", senha: "x", perfilAcessoId: "pGestor" },
      { id: "u-e2", empresaId: "e2", nome: "Da Outra", email: "e2@ficticio.test", senha: "x", role: "ADMIN" },
    ] });
    await prisma.categoriaProduto.createMany({ data: [{ id: "cat-cobre", empresaId: "e1", nome: "Cobre" }, { id: "cat-gas", empresaId: "e1", nome: "Gás" }] });
    await prisma.veiculo.create({ data: { id: "v1", empresaId: "e1", placa: "ABC1D23", modelo: "Furgão", fotos: [] } });
    await prisma.produto.createMany({ data: [
      { id: "p-tubo", empresaId: "e1", codigo: 1, nome: "Tubo de cobre 1/4", unidade: "kg", categoriaProdutoId: "cat-cobre", gtin: "7891234567895" },
      { id: "p-cap", empresaId: "e1", codigo: 2, nome: "Capacitor 35uF", unidade: "un", categoriaProdutoId: "cat-cobre" },
      { id: "p-gas", empresaId: "e1", codigo: 3, nome: "Gás R-410A", unidade: "kg", categoriaProdutoId: "cat-gas" },
      { id: "p-fora", empresaId: "e1", codigo: 4, nome: "Fita aluminizada", unidade: "un", controlaEstoque: false },
      { id: "p-inativo", empresaId: "e1", codigo: 5, nome: "Produto inativo", unidade: "un", ativo: false },
      { id: "p-e2", empresaId: "e2", codigo: 1, nome: "Produto da outra", unidade: "un" },
    ] });
    // Saldos pelo razão: tubo 10 kg a R$ 50,00; capacitor 6 un a R$ 20,00; gás 3 kg (sem custo)
    const { movimentar } = await import("@/lib/estoque/servidor");
    await movimentar({ empresaId: "e1", produtoId: "p-tubo", operacao: "ENTRADA", valor: 10, custoUnitario: 50 });
    await movimentar({ empresaId: "e1", produtoId: "p-cap", operacao: "ENTRADA", valor: 6, custoUnitario: 20 });
    await movimentar({ empresaId: "e1", produtoId: "p-gas", operacao: "INVENTARIO", valor: 3 });
  });

  it("permissões: só quem aprova abre; o escolhido precisa ter Estoque › Contar; sem nenhuma das duas, 403", async () => {
    contador();
    expect((await chamar("estoque/contagens", "POST", {}, { descricao: "Contagem geral", localTipo: "ALMOXARIFADO", responsavelId: "u-conta" })).status).toBe(403);
    gestor();
    const semContar = await chamar("estoque/contagens", "POST", {}, { descricao: "Contagem geral", localTipo: "ALMOXARIFADO", responsavelId: "u-outro" });
    expect(semContar).toMatchObject({ status: 400, json: { campos: { responsavelId: expect.stringMatching(/Estoque › Contar/) } } });
    expect((await chamar("estoque/contagens", "POST", {}, { descricao: "Furgão", localTipo: "VEICULO", responsavelId: "u-conta" })).json.campos).toEqual({ veiculoId: "Escolha o veículo." });
    como("u-x", montarPermissoes({ estoque: ["visualizar"] }));
    expect((await chamar("estoque/contagens", "POST", {}, { descricao: "Contagem geral", localTipo: "ALMOXARIFADO", responsavelId: "u-conta" })).status).toBe(403);
    expect(await prisma.contagemEstoque.count()).toBe(0);
  });

  it("abre com os produtos ativos que controlam estoque (da categoria, se escolhida) e numera por empresa", async () => {
    const id = await abrir();
    expect((await prisma.contagemEstoqueItem.findMany({ where: { contagemId: id }, orderBy: { produtoId: "asc" } })).map((i: any) => i.produtoId)).toEqual(["p-cap", "p-gas", "p-tubo"]);
    // Desligado, contar o veículo trocaria o saldo da empresa inteira: recusa, com o motivo no campo
    const recusa = await chamar("estoque/contagens", "POST", {}, { descricao: "Furgão", localTipo: "VEICULO", veiculoId: "v1", responsavelId: "u-conta" });
    expect([recusa.status, recusa.json.campos]).toEqual([409, { veiculoId: "Contagem de veículo exige Controlar estoque do veículo ligado, em Configurações › Conferência e estoque." }]);
    await prisma.configuracao.upsert({ where: { empresaId: "e1" }, update: { controlarEstoqueVeiculo: true }, create: { empresaId: "e1", controlarEstoqueVeiculo: true } });
    const id2 = await abrir({ localTipo: "VEICULO", veiculoId: "v1", categoriaProdutoId: "cat-gas" });
    expect((await prisma.contagemEstoqueItem.findMany({ where: { contagemId: id2 } })).map((i: any) => i.produtoId)).toEqual(["p-gas"]);
    const lista = await listaDaSessao();
    expect(lista.map((c: any) => [c.numero, c.local, c.categoria])).toEqual([["CNT-2", "Veículo ABC1D23", "Gás"], ["CNT-1", "Almoxarifado", null]]);
  });

  it("às cegas: quem conta não recebe saldo nem custo; outro usuário e outra empresa não veem a contagem", async () => {
    const id = await abrir();
    contador();
    const r = await chamar("estoque/contagens/[id]", "GET", { id }, undefined, "?para=contar");
    expect(r.status).toBe(200);
    const texto = JSON.stringify(r.json);
    expect(texto).not.toMatch(/saldo|custo|valor|diferenca/i);
    expect(r.json.itens.map((i: any) => i.nome)).toEqual(["Capacitor 35uF", "Gás R-410A", "Tubo de cobre 1/4"]);
    // Com o Local no estoque, a lista segue o lugar; no veículo, esse lugar não vale
    await prisma.produto.update({ where: { id: "p-tubo" }, data: { localEstoque: "A2" } }); await prisma.produto.update({ where: { id: "p-gas" }, data: { localEstoque: "A10" } });
    const doLugar = async () => (await chamar("estoque/contagens/[id]", "GET", { id }, undefined, "?para=contar")).json.itens.map((i: any) => [i.nome, i.onde]);
    expect(await doLugar()).toEqual([["Tubo de cobre 1/4", "A2"], ["Gás R-410A", "A10"], ["Capacitor 35uF", null]]);
    await prisma.contagemEstoque.update({ where: { id }, data: { localTipo: "VEICULO", veiculoId: "v1" } });
    expect(await doLugar()).toEqual([["Capacitor 35uF", null], ["Gás R-410A", null], ["Tubo de cobre 1/4", null]]);
    // Quem conta não abre a conferência
    expect((await chamar("estoque/contagens/[id]", "GET", { id }, undefined, "?para=conferir")).status).toBe(404);
    como("u-outro", PERM_CONTAR);
    expect((await chamar("estoque/contagens/[id]", "GET", { id }, undefined, "?para=contar")).status).toBe(404);
    expect(await listaDaSessao()).toEqual([]);
    como("u-e2", permissoesTotais(), "e2", "ADMIN");
    expect((await chamar("estoque/contagens/[id]", "GET", { id }, undefined, "?para=conferir")).status).toBe(404);
    expect((await chamar("estoque/contagens/[id]/itens", "POST", { id }, { itens: [{ produtoId: "p-tubo", quantidade: 1 }] })).status).toBe(404);
  });

  it("a fila do celular: reenviar não duplica; o atrasado não sobrescreve; incluir produto fora da lista; o saldo do sistema é o da hora da contagem", async () => {
    const id = await abrir();
    const t1 = new Date(Date.now() + 1000).toISOString();
    // Depois da abertura, saem 2 kg de tubo ANTES de contar: o sistema na hora da contagem é 8
    const { movimentar } = await import("@/lib/estoque/servidor");
    await movimentar({ empresaId: "e1", produtoId: "p-tubo", operacao: "SAIDA", valor: 2 });
    await new Promise((ok) => setTimeout(ok, 1100));
    const agora = new Date().toISOString();
    expect((await contar(id, [{ produtoId: "p-tubo", quantidade: "7,5", contadoEm: agora }])).status).toBe(200);
    expect((await contar(id, [{ produtoId: "p-tubo", quantidade: 7.5, contadoEm: agora }])).status).toBe(200); // reenvio
    // Um antigo chegando atrasado (contado antes): fica o mais novo
    const atrasado = await contar(id, [{ produtoId: "p-tubo", quantidade: 99, contadoEm: t1 }]);
    expect(atrasado.json.gravados[0]).toMatchObject({ ignorado: true });
    // Incluir: produto que não estava na lista (cadastrado depois da abertura); inativo, de outra empresa e o que não
    // controla estoque, não (anotações 01/12)
    await prisma.produto.create({ data: { id: "p-novo", empresaId: "e1", codigo: 6, nome: "Fita isolante", unidade: "un" } });
    expect((await chamar("estoque/contagens/[id]/itens", "GET", { id }, undefined, "?q=fita")).json.produtos.map((p: any) => p.id)).toEqual(["p-novo"]);
    expect((await chamar("estoque/contagens/[id]/itens", "GET", { id }, undefined, "?q=7891234567895")).json.produtos).toEqual([]); // já está na lista
    expect((await contar(id, [{ produtoId: "p-novo", quantidade: 4 }])).status).toBe(200);
    expect((await contar(id, [{ produtoId: "p-e2", quantidade: 1 }])).status).toBe(400);
    const itens = await prisma.contagemEstoqueItem.findMany({ where: { contagemId: id } });
    expect(itens).toHaveLength(4);
    const tubo = itens.find((i: any) => i.produtoId === "p-tubo");
    expect([Number(tubo.quantidade), Number(tubo.saldoSistema), Number(tubo.custoUnitario), tubo.contadoPorId]).toEqual([7.5, 8, 50, "u-conta"]);
    expect(itens.find((i: any) => i.produtoId === "p-novo")).toMatchObject({ incluido: true });
    expect(await prisma.movimentacaoEstoque.count({ where: { refId: id } })).toBe(0); // contar não mexe no estoque
  });

  it("concluir → conferência só com as diferenças e o valor; aprovar item a item e depois o resto vira AJUSTE de inventário sobre o saldo de agora", async () => {
    const id = await abrir();
    expect((await chamar("estoque/contagens/[id]/concluir", "POST", { id })).status).toBe(404); // o gestor não é quem conta
    contador();
    expect((await chamar("estoque/contagens/[id]/concluir", "POST", { id })).json.erro).toBe("Conte ao menos um produto antes de concluir.");
    await contar(id, [{ produtoId: "p-tubo", quantidade: 7.5 }, { produtoId: "p-cap", quantidade: 8 }]); // gás não contado
    expect((await chamar("estoque/contagens/[id]/concluir", "POST", { id })).status).toBe(200);
    expect((await contar(id, [{ produtoId: "p-gas", quantidade: 1 }])).status).toBe(409); // concluída: não conta mais

    gestor();
    const c = (await chamar("estoque/contagens/[id]", "GET", { id }, undefined, "?para=conferir")).json;
    expect(c.situacao).toBe("CONFERENCIA");
    // Tubo: 7,5 − 10 = −2,5 kg × 50 = −125,00; capacitor: 8 − 6 = +2 × 20 = +40,00
    expect(c.diferencas.map((d: any) => [d.nome, d.saldoSistema, d.quantidade, d.diferenca, d.valor])).toEqual([
      ["Capacitor 35uF", 6, 8, 2, 40], ["Tubo de cobre 1/4", 10, 7.5, -2.5, -125],
    ]);
    expect(c.resumo).toMatchObject({ contados: 2, naoContados: 1, iguais: 0, sobras: 1, faltas: 1, valorSobra: 40, valorFalta: -125, valorLiquido: -85 });
    expect(c.naoContados.map((n: any) => n.nome)).toEqual(["Gás R-410A"]);

    // Entre a contagem e a aprovação entram 5 kg de tubo: o ajuste (−2,5) vale sobre o saldo de agora (15 → 12,5)
    const { movimentar } = await import("@/lib/estoque/servidor");
    await movimentar({ empresaId: "e1", produtoId: "p-tubo", operacao: "ENTRADA", valor: 5 });
    const itemTubo = c.diferencas.find((d: any) => d.nome.startsWith("Tubo")).id;
    const um = await chamar("estoque/contagens/[id]/decidir", "POST", { id }, { aprovar: [itemTubo] });
    expect(um.json).toEqual({ situacao: "CONFERENCIA", aprovados: 1, recontar: 0 });
    expect(await saldo("p-tubo")).toBe(12.5);
    expect((await chamar("estoque/contagens/[id]/decidir", "POST", { id }, { aprovar: [itemTubo] })).status).toBe(409); // já aprovado

    const tudo = await chamar("estoque/contagens/[id]/decidir", "POST", { id }, { aprovar: "todos" });
    expect(tudo.json).toEqual({ situacao: "APROVADA", aprovados: 1, recontar: 0 });
    expect(await saldo("p-cap")).toBe(8);
    expect(await saldo("p-gas")).toBe(3); // não contado: sem ajuste
    const movs = await prisma.movimentacaoEstoque.findMany({ where: { refId: id }, orderBy: { produtoId: "asc" } });
    expect(movs.map((m: any) => [m.produtoId, m.tipo, m.origem, Number(m.quantidade), m.usuarioId])).toEqual([
      ["p-cap", "AJUSTE", "INVENTARIO", 2, "u-gestor"], ["p-tubo", "AJUSTE", "INVENTARIO", -2.5, "u-gestor"],
    ]);
    expect(movs[0].observacao).toBe("Inventário CNT-1 · contou Caio Contador · aprovou Gina Gestora");
    const final = await prisma.contagemEstoque.findUnique({ where: { id } });
    expect(final).toMatchObject({ situacao: "APROVADA", aprovadoPorId: "u-gestor" });
    expect(final.aprovadaEm).toBeInstanceOf(Date);
    // Razão = cache: a conferência de saldos da empresa não acusa nada
    const { conferirSaldos } = await import("@/lib/estoque/servidor");
    expect(await conferirSaldos("e1")).toEqual([]);
    expect((await chamar("estoque/contagens/[id]/cancelar", "POST", { id }, { motivo: "tarde demais" })).status).toBe(409);
  });

  it("recontagem: volta para quem conta só com os itens marcados; recontado, a conferência usa a contagem nova", async () => {
    const id = await abrir();
    await contar(id, [{ produtoId: "p-tubo", quantidade: 4 }, { produtoId: "p-cap", quantidade: 6 }]);
    contador(); await chamar("estoque/contagens/[id]/concluir", "POST", { id });
    gestor();
    const tubo = (await prisma.contagemEstoqueItem.findFirst({ where: { contagemId: id, produtoId: "p-tubo" } })).id;
    const gas = (await prisma.contagemEstoqueItem.findFirst({ where: { contagemId: id, produtoId: "p-gas" } })).id;
    expect((await chamar("estoque/contagens/[id]/decidir", "POST", { id }, { recontar: [tubo, gas] })).json).toEqual({ situacao: "ABERTA", aprovados: 0, recontar: 2 });
    contador();
    const tela = (await chamar("estoque/contagens/[id]", "GET", { id }, undefined, "?para=contar")).json;
    expect(tela.recontagem).toBe(true);
    expect(tela.itens.map((i: any) => [i.nome, i.recontar, i.quantidade])).toEqual([["Gás R-410A", true, null], ["Tubo de cobre 1/4", true, null]]);
    await contar(id, [{ produtoId: "p-tubo", quantidade: 10 }, { produtoId: "p-gas", quantidade: 2 }]);
    await chamar("estoque/contagens/[id]/concluir", "POST", { id });
    gestor();
    const c = (await chamar("estoque/contagens/[id]", "GET", { id }, undefined, "?para=conferir")).json;
    expect(c.diferencas.map((d: any) => [d.nome, d.diferenca, d.valor, d.recontagens])).toEqual([["Gás R-410A", -1, null, 1]]);
    expect(c.resumo).toMatchObject({ contados: 3, iguais: 2, semCusto: 1 });
  });

  it("cancelar antes de aprovar (motivo obrigatório): nada vai ao estoque e quem conta não grava mais", async () => {
    const id = await abrir();
    await contar(id, [{ produtoId: "p-tubo", quantidade: 1 }]);
    gestor();
    expect((await chamar("estoque/contagens/[id]/cancelar", "POST", { id }, { motivo: "" })).status).toBe(400);
    expect((await chamar("estoque/contagens/[id]/cancelar", "POST", { id }, { motivo: "Contagem errada" })).status).toBe(200);
    expect(await prisma.contagemEstoque.findUnique({ where: { id } })).toMatchObject({ situacao: "CANCELADA", canceladoPorId: "u-gestor", cancelamentoMotivo: "Contagem errada" });
    expect((await contar(id, [{ produtoId: "p-tubo", quantidade: 2 }])).json.erro).toBe("O inventário foi cancelado.");
    expect(await saldo("p-tubo")).toBe(10);
  });

  it("anotações 01/12: excluir só a contagem sem nada contado; com item contado, 409 (cancelar); outra empresa e quem só conta, 404", async () => {
    const vazia = await abrir();
    contador();
    expect((await chamar("estoque/contagens/[id]", "DELETE", { id: vazia })).status).toBe(404);
    como("u-e2", permissoesTotais(), "e2", "ADMIN");
    expect((await chamar("estoque/contagens/[id]", "DELETE", { id: vazia })).status).toBe(404);
    gestor();
    expect((await chamar("estoque/contagens/[id]", "DELETE", { id: vazia })).status).toBe(200);
    expect(await prisma.contagemEstoque.findUnique({ where: { id: vazia } })).toBeNull();
    expect(await prisma.contagemEstoqueItem.count({ where: { contagemId: vazia } })).toBe(0);

    const contada = await abrir();
    await contar(contada, [{ produtoId: "p-cap", quantidade: 6 }]);
    gestor();
    const r = await chamar("estoque/contagens/[id]", "DELETE", { id: contada });
    expect(r.status).toBe(409);
    expect(r.json.erro).toMatch(/Cancelar inventário/);
    expect(await prisma.contagemEstoque.count({ where: { id: contada } })).toBe(1);
  });

  it("anotações 01/12: cancelar direto da lista (ainda ABERTA, nada contado) pede o motivo e é só de quem aprova", async () => {
    const id = await abrir();
    contador();
    expect((await chamar("estoque/contagens/[id]/cancelar", "POST", { id }, { motivo: "Abri errado" })).status).not.toBe(200);
    gestor();
    expect((await chamar("estoque/contagens/[id]/cancelar", "POST", { id }, { motivo: "Abri errado" })).status).toBe(200);
    expect(await prisma.contagemEstoque.findUnique({ where: { id } })).toMatchObject({ situacao: "CANCELADA", cancelamentoMotivo: "Abri errado" });
    // Cancelada não se exclui (fica no histórico)
    expect((await chamar("estoque/contagens/[id]", "DELETE", { id })).status).toBe(409);
  });

  it("ES-09: trocar quem conta só com a contagem aberta, só quem aprova, só para quem tem Contar, só na empresa da sessão", async () => {
    await prisma.usuario.create({ data: { id: "u-conta2", empresaId: "e1", nome: "Bia Contadora", email: "bia@ficticio.test", senha: "x", perfilAcessoId: "pConta" } });
    const id = await abrir();
    await contar(id, [{ produtoId: "p-tubo", quantidade: 9 }]);
    const trocar = (responsavelId: unknown) => chamar("estoque/contagens/[id]", "PATCH", { id }, { responsavelId });
    // Quem só conta não troca (nem a dele); outra empresa não acha
    contador();
    expect((await trocar("u-conta2")).status).toBe(404);
    como("u-e2", permissoesTotais(), "e2", "ADMIN");
    expect((await trocar("u-conta2")).status).toBe(404);
    gestor();
    // Sem Estoque › Contar, de outra empresa ou vazio: recusa no campo
    expect(await trocar("u-outro")).toMatchObject({ status: 400, json: { campos: { responsavelId: expect.stringMatching(/Estoque › Contar/) } } });
    expect((await trocar("u-e2")).status).toBe(400);
    expect((await trocar("")).json.campos).toEqual({ responsavelId: "Escolha quem vai contar." });
    expect((await prisma.contagemEstoque.findUnique({ where: { id } })).responsavelId).toBe("u-conta");

    const r = await trocar("u-conta2");
    expect(r).toMatchObject({ status: 200, json: { ok: true, responsavelId: "u-conta2", responsavel: "Bia Contadora" } });
    expect((await prisma.contagemEstoque.findUnique({ where: { id } })).responsavelId).toBe("u-conta2");
    // O que já foi contado fica; quem saiu não conta mais; quem entrou continua
    expect(Number((await prisma.contagemEstoqueItem.findFirst({ where: { contagemId: id, produtoId: "p-tubo" } })).quantidade)).toBe(9);
    expect((await contar(id, [{ produtoId: "p-cap", quantidade: 6 }])).status).toBe(404);
    como("u-conta2", PERM_CONTAR);
    expect((await chamar("estoque/contagens/[id]/itens", "POST", { id }, { itens: [{ produtoId: "p-cap", quantidade: 6 }] })).status).toBe(200);
    expect((await chamar("estoque/contagens/[id]/concluir", "POST", { id })).status).toBe(200);
    // Em conferência (ou encerrada) não troca mais
    gestor();
    expect(await trocar("u-conta")).toMatchObject({ status: 409, json: { erro: "Só o inventário em andamento troca quem conta." } });
    expect((await prisma.contagemEstoque.findUnique({ where: { id } })).responsavelId).toBe("u-conta2");
  });

  it("anotações 01/12: produto que não controla estoque não aparece para incluir nem entra pela fila do celular", async () => {
    const id = await abrir();
    contador();
    const busca = await chamar("estoque/contagens/[id]/itens", "GET", { id }, undefined, "?q=Fita");
    expect(busca.status).toBe(200);
    expect(busca.json.produtos).toEqual([]);
    const r = await contar(id, [{ produtoId: "p-fora", quantidade: 3 }]);
    expect(r.status).toBe(400);
    expect(r.json.erro).toMatch(/não controla estoque/);
    expect(await prisma.contagemEstoqueItem.count({ where: { contagemId: id, produtoId: "p-fora" } })).toBe(0);
  });

  it("CT-3: a diferença vale pelo custo médio (o da lista do estoque), não pelo último custo de compra", async () => {
    // Capacitor: 6 un a R$ 20,00 e depois 4 un a R$ 30,00 → médio (6×20 + 4×30) ÷ 10 = R$ 24,00; último = R$ 30,00
    const { movimentar } = await import("@/lib/estoque/servidor");
    await movimentar({ empresaId: "e1", produtoId: "p-cap", operacao: "ENTRADA", valor: 4, custoUnitario: 30 });
    const id = await abrir();
    await contar(id, [{ produtoId: "p-cap", quantidade: 8 }]);
    expect((await chamar("estoque/contagens/[id]/concluir", "POST", { id })).status).toBe(200);
    gestor();
    const c = (await chamar("estoque/contagens/[id]", "GET", { id }, undefined, "?para=conferir")).json;
    expect(c.diferencas.map((d: any) => [d.nome, d.diferenca, d.valor])).toEqual([["Capacitor 35uF", -2, -48]]);
    expect(Number((await prisma.contagemEstoqueItem.findFirst({ where: { contagemId: id, produtoId: "p-cap" } })).custoUnitario)).toBe(24);
  });
});
