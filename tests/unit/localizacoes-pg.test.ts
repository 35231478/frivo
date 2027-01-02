/**
 * Clientes › Localizações pelas rotas de verdade, em PostgreSQL real: a ficha (vínculos pelo perfil), os anexos, o
 * histórico de e para, o local principal que não se inativa, as planilhas, a equipe do Frivo IA e o SQL do lote (duas
 * vezes, igual ao Prisma). De outra empresa: 404. Pula sem PG_TESTE_URL.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais, permissoesVazias, type Permissoes } from "@/lib/permissoes";
import { definirArmazenamento } from "@/lib/arquivos/armazenamento";
import { armazenamentoEmMemoria } from "@/lib/arquivos/memoria";
import { HTML, PDF } from "./arquivos-exemplo";
import { semTravar } from "./helpers/sem-travar";

const URL_PG = process.env.PG_TESTE_URL;
vi.setConfig({ testTimeout: 60_000, hookTimeout: 180_000 });
const RAIZ = path.resolve(__dirname, "../..");
const SCHEMA = `teste_localizacoes_${process.pid}`;
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-07-06_localizacoes_anexos_historico.sql");
const prismaBin = path.join(RAIZ, "node_modules/.bin/prisma");
const h = vi.hoisted(() => ({ sessao: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => h.sessao) }));

const logar = (empresaId = "e1", permissoes: Permissoes = permissoesTotais()) => {
  const id = empresaId === "e1" ? "u1" : "u2";
  h.sessao = { user: { id, name: empresaId === "e1" ? "Ana" : "Beto", email: `${id}@x.test`, empresaId, role: "OPERADOR", permissoes, tecnicoId: null } };
};
const so = (...ps: [string, string][]): Permissoes => ps.reduce((o, [m, a]) => ({ ...o, [m]: { ...(o as any)[m], [a]: true } }), permissoesVazias() as any);
const psql = (args: string[]) => execFileSync("psql", [URL_PG!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
  env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
}).trim();
const ps = (o: Record<string, string>) => ({ params: Promise.resolve(o) }) as any;
const req = (url: string, metodo = "GET", corpo?: unknown) => new NextRequest(`http://localhost${url}`, { method: metodo, ...(corpo !== undefined && { body: JSON.stringify(corpo) }) });

describe.skipIf(!URL_PG)("Localizações (PostgreSQL real)", () => {
  let prisma: any, url: string;
  const historico = async (id: string) => (await (await import("@/app/api/unidades/[id]/alteracoes/route")).GET(req("/x"), ps({ id })))!.json();
  const local = () => import("@/app/api/unidades/[id]/route");
  const enviar = async (id: string, a: { bytes: Uint8Array; nome: string; tipo: string }) => {
    const f = new FormData();
    f.append("arquivo", new File([new Uint8Array(a.bytes)], a.nome, { type: a.tipo }));
    const r = (await (await import("@/app/api/unidades/[id]/anexos/route")).POST(new NextRequest("http://localhost/x", { method: "POST", body: f }), ps({ id })))!;
    return { status: r.status, json: await r.json() };
  };

  beforeAll(async () => {
    url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=5`;
    execFileSync(prismaBin, ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.createMany({ data: [{ id: "e1", nome: "Clima", cnpj: "1", email: "a@x.test" }, { id: "e2", nome: "Outra", cnpj: "2", email: "b@x.test" }] });
    await prisma.usuario.createMany({ data: [{ id: "u1", empresaId: "e1", nome: "Ana", email: "ana@x.test", senha: "x" }, { id: "u2", empresaId: "e2", nome: "Beto", email: "beto@x.test", senha: "x" }] });
    await prisma.cliente.createMany({ data: [{ id: "c1", empresaId: "e1", nome: "Padaria", cpfCnpj: "11" }, { id: "c2", empresaId: "e2", nome: "Hotel", cpfCnpj: "22" }] });
    await prisma.contatoCliente.create({ data: { id: "ct1", empresaId: "e1", clienteId: "c1", nome: "Rita" } });
    await prisma.unidade.createMany({ data: [
      { id: "l1", empresaId: "e1", clienteId: "c1", nome: "Matriz", principal: true, cnpj: "11.222.333/0001-81" },
      { id: "l2", empresaId: "e1", clienteId: "c1", nome: "Depósito", telefone: "1130000000" },
      { id: "lx", empresaId: "e2", clienteId: "c2", nome: "Recepção", principal: true },
    ] });
    await prisma.equipamento.createMany({ data: ["l1", "l2"].map((unidadeId, i) => ({ id: `eq${i + 1}`, empresaId: "e1", unidadeId, tipo: "AR_CONDICIONADO_SPLIT", marca: "LG", modelo: `M${i + 1}` })) });
    const os = (id: string, unidadeId: string) => ({ id, empresaId: "e1", numero: id, clienteId: "c1", unidadeId, criadoPorId: "u1", descricao: "x", status: "EM_ANDAMENTO" });
    await prisma.ordemServico.createMany({ data: [os("os1", "l1"), os("os2", "l2")] });
    await prisma.tecnico.createMany({ data: ["Bia", "Caio"].map((nome, i) => ({ id: `t${i + 1}`, empresaId: "e1", nome, cpf: `${i}`, telefone: "1", email: `${nome}@x.test` })) });
    const agora = new Date();
    await prisma.atividadeOs.createMany({ data: [
      { id: "a1", empresaId: "e1", ordemServicoId: "os1", titulo: "A", status: "EM_ANDAMENTO", tecnicoId: "t1", dataAgendada: agora, iniciadaEm: agora },
      { id: "a2", empresaId: "e1", ordemServicoId: "os2", titulo: "B", status: "CONCLUIDA", tecnicoId: "t2", dataAgendada: agora, iniciadaEm: agora, concluidaEm: agora },
    ] });
  });
  beforeEach(() => { logar(); definirArmazenamento(armazenamentoEmMemoria()); });
  afterAll(async () => {
    definirArmazenamento(undefined);
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("a lista abre das mais novas para as mais antigas, e a logo do cliente vem pelo endereço, só na tela", async () => {
    const { carregarLocalizacoes } = await import("@/lib/localizacoes/lista-server");
    await prisma.unidade.update({ where: { id: "l1" }, data: { criadoEm: new Date("2026-01-01T12:00:00Z") } });
    await prisma.unidade.update({ where: { id: "l2" }, data: { criadoEm: new Date("2026-02-01T12:00:00Z") } });
    const nomes = async (sp: Record<string, string> = {}) => (await carregarLocalizacoes("e1", sp)).linhas.map((l) => l.nome);
    expect(await nomes()).toEqual(["Depósito", "Matriz"]);
    expect(await nomes({ ordem: "criadoEm", dir: "asc" })).toEqual(["Matriz", "Depósito"]);
    expect((await carregarLocalizacoes("e1", {})).linhas[0].clienteLogo).toBeNull();
    await prisma.cliente.update({ where: { id: "c1" }, data: { logo: "data:image/png;base64,AAAA" } });
    expect((await carregarLocalizacoes("e1", {})).linhas[0].clienteLogo).toMatch(/^\/api\/clientes\/c1\/logo\?v=\d+$/);
    expect((await carregarLocalizacoes("e1", {}, { tudo: true })).linhas[0].clienteLogo).toBeNull();
  });

  it("a ficha: os vínculos que o perfil vê; de outra empresa, nada", async () => {
    const { carregarLocal } = await import("@/lib/localizacoes/ficha-server");
    const tudo = { equipamentos: true, contratos: true, pmoc: true, projetos: true };
    const d = (await carregarLocal("e1", "l1", tudo))!;
    expect(d.vinculos.map((g) => [g.id, g.total])).toEqual([["equipamentos", 1], ["contratos", 0], ["pmoc", 0], ["projetos", 0]]);
    expect(d.vinculos[0].itens[0].href).toBe("/equipamentos/eq1");
    expect(d.contatos.map((c) => c.nome)).toEqual(["Rita"]);
    expect(d.contatos[0]).not.toHaveProperty("senha");
    expect((await carregarLocal("e1", "l1", { ...tudo, equipamentos: false }))!.vinculos.map((g) => g.id)).toEqual(["contratos", "pmoc", "projetos"]);
    expect(await carregarLocal("e1", "lx", tudo)).toBeNull();
  });

  it("o histórico guarda quem criou, mudou, tornou principal, inativou e reativou", async () => {
    const criado = await (await import("@/app/api/unidades/route")).POST(req("/x", "POST", { clienteId: "c1", nome: "Loja 2" }));
    expect(criado.status).toBe(201);
    const { id } = await criado.json();
    const { PUT, PATCH, DELETE } = await local();
    expect((await PUT(req("/x", "PUT", { clienteId: "c1", nome: "Loja 2", telefone: "1144440000", contatoResponsavelId: "ct1" }), ps({ id }))).status).toBe(200);
    // Salvar sem mudar nada não gera registro
    await PUT(req("/x", "PUT", { clienteId: "c1", nome: "Loja 2", telefone: "1144440000", contatoResponsavelId: "ct1" }), ps({ id }));
    expect((await DELETE(req("/x", "DELETE"), ps({ id }))).status).toBe(200);
    expect((await PATCH(req("/x", "PATCH", { ativo: true }), ps({ id }))).status).toBe(200);
    const { registros } = await historico(id);
    expect(registros.map((r: any) => [r.acao, r.quem])).toEqual([["DESARQUIVADO", "Ana"], ["ARQUIVADO", "Ana"], ["ATUALIZADO", "Ana"], ["CRIADO", "Ana"]]);
    const mudou = registros[2].alteracoes.map((a: any) => [a.rotulo, a.de, a.para]);
    expect(mudou).toEqual(expect.arrayContaining([["Telefone", null, "1144440000"], ["Contato responsável", null, "Rita"]]));
    await PUT(req("/x", "PUT", { _marcarPrincipal: true }), ps({ id }));
    expect((await historico(id)).registros[0].alteracoes).toEqual([{ campo: "principal", rotulo: "Local principal", de: "Não", para: "Sim" }]);
    await PUT(req("/x", "PUT", { _marcarPrincipal: true }), ps({ id: "l1" }));
    // O local de antes do histórico mostra a criação, sem autor
    expect((await historico("l2")).registros).toMatchObject([{ acao: "CRIADO", quem: null }]);
    // O histórico e os anexos são do cadastro: não impedem excluir o local nem o cliente sem uso
    const { previaExcluirLocal, excluirLocal } = await import("@/lib/clientes/excluir-local");
    expect(await previaExcluirLocal(id, "e1")).toMatchObject({ podeExcluir: true });
    logar("e2");
    expect(await historico(id)).toEqual({ erro: "Local não encontrado. Atualize a página." });
    expect(await excluirLocal(id, "e1")).toEqual({ ok: true });
    expect(await prisma.unidadeAlteracao.count({ where: { unidadeId: id } })).toBe(0);
  });

  it("o local principal não é inativado", async () => {
    const r = await (await local()).DELETE(req("/x", "DELETE"), ps({ id: "l1" }));
    expect(r.status).toBe(409);
    expect((await prisma.unidade.findUnique({ where: { id: "l1" } })).ativo).toBe(true);
  });

  it("anexos: envia, lista, baixa, exclui e recupera; sem permissão, 403; de outra empresa, 404", async () => {
    const pdf = { bytes: PDF, nome: "planta.pdf", tipo: "application/pdf" };
    const a = await enviar("l1", pdf);
    expect(a.status).toBe(201);
    expect((await enviar("l1", pdf)).json).toMatchObject({ id: a.json.id, repetido: true });
    expect((await enviar("l1", { bytes: HTML, nome: "x.html", tipo: "text/html" })).status).toBe(400);
    expect(await prisma.unidadeAnexo.findUnique({ where: { id: a.json.id } })).toMatchObject({ conteudo: "", arquivoPendente: false, criadoPorId: "u1" });
    const item = await import("@/app/api/unidades/[id]/anexos/[anexoId]/route");
    const baixar = () => item.GET(req("/x"), ps({ id: "l1", anexoId: a.json.id }));
    expect(new Uint8Array(await (await baixar())!.arrayBuffer())).toEqual(new Uint8Array(PDF));
    logar("e2");
    expect((await baixar())!.status).toBe(404);
    expect((await enviar("l1", pdf)).status).toBe(404);
    logar("e1", so(["clientes", "visualizar"]));
    expect((await enviar("l1", pdf)).status).toBe(403);
    expect((await item.DELETE(req("/x", "DELETE"), ps({ id: "l1", anexoId: a.json.id })))!.status).toBe(403);
    logar();
    expect((await item.DELETE(req("/x", "DELETE"), ps({ id: "l1", anexoId: a.json.id })))!.status).toBe(200);
    const excluidos = await import("@/app/api/anexos-excluidos/route");
    const q = "/api/anexos-excluidos?origem=UNIDADE&dono=l1";
    expect(await (await excluidos.GET(req(q))).json()).toMatchObject([{ id: a.json.id, nome: "planta.pdf" }]);
    logar("e2");
    expect((await excluidos.GET(req(q))).status).toBe(404);
    logar();
    expect((await excluidos.POST(req(q, "POST", { id: a.json.id }))).status).toBe(200);
    expect((await baixar())!.status).toBe(200);
  });

  it("atendimento: só as atividades do local aberto", async () => {
    const { GET } = await import("@/app/api/clientes/[id]/atendimentos/route");
    const ids = async (q: string) => (await (await GET(new Request(`http://localhost/x${q}`), ps({ id: "c1" }))).json()).atividades.map((a: any) => a.id).sort();
    expect(await ids("")).toEqual(["a1", "a2"]);
    expect(await ids("?unidade=l2")).toEqual(["a2"]);
  });

  it("filtros: um ou mais clientes e cidades, só da empresa, com a mesma cidade escrita de dois jeitos numa opção só", async () => {
    const { carregarLocalizacoes, opcoesDasLocalizacoes } = await import("@/lib/localizacoes/lista-server");
    await prisma.cliente.create({ data: { id: "cF", empresaId: "e1", nome: "Farol", cpfCnpj: "77" } });
    await prisma.unidade.createMany({ data: [["f1", "Recife"], ["f2", "RECIFE"], ["f3", "Olinda"]].map(([id, cidade]) => ({ id, empresaId: "e1", clienteId: "cF", nome: `Filial ${id}`, cidade })) });
    const ids = async (sp: Record<string, string>) => (await carregarLocalizacoes("e1", sp)).linhas.map((l) => l.id).sort();
    expect(await ids({ cliente: "cF" })).toEqual(["f1", "f2", "f3"]);
    expect(await ids({ cidade: "Recife" })).toEqual(["f1", "f2"]);
    expect(await ids({ cidade: "Recife,Olinda", q: "f3" })).toEqual(["f3"]);
    expect((await ids({ cliente: "cF,c1" })).length).toBe((await ids({ cliente: "c1" })).length + 3);
    expect(await ids({ cliente: "c2" })).toEqual([]); // de outra empresa
    const o = await opcoesDasLocalizacoes("e1");
    expect(o.clientes.map((c) => c.value)).toContain("cF");
    expect(o.clientes.map((c) => c.value)).not.toContain("c2");
    expect(o.cidades.filter((c) => c.value.toLowerCase() === "recife")).toHaveLength(1);
    await prisma.unidade.deleteMany({ where: { clienteId: "cF" } });
    await prisma.cliente.delete({ where: { id: "cF" } });
  });
  it("planilhas: com a permissão de exportar; sem ela, 403", async () => {
    const { GET } = await import("@/app/api/unidades/exportar/route");
    const viagens = (await import("@/app/api/veiculos/viagens/exportar/route")).GET;
    const r = await GET(req("/api/unidades/exportar?q=matriz"));
    expect(r.status).toBe(200);
    const bytes = Buffer.from(await r.arrayBuffer());
    expect(bytes.subarray(0, 2).toString()).toBe("PK");
    expect((await viagens(req("/api/veiculos/viagens/exportar"))).status).toBe(200);
    logar("e1", so(["clientes", "visualizar"], ["veiculos", "visualizar"], ["ordens", "visualizar"]));
    expect((await GET(req("/api/unidades/exportar"))).status).toBe(403);
    expect((await viagens(req("/api/veiculos/viagens/exportar"))).status).toBe(403);
    expect(await prisma.empresaEvento.count({ where: { empresaId: "e1", detalhe: { contains: "Localizações" } } })).toBe(1);
  });

  it("Frivo IA: quem está disponível, quem mais concluiu e as OS sem técnico", async () => {
    const { executarFerramenta } = await import("@/lib/ia/ferramentas");
    const ctx = { empresaId: "e1", usuarioId: "u1", permissoes: permissoesTotais(), role: "ADMIN" };
    const r: any = await executarFerramenta("equipe_hoje", {}, ctx);
    expect(r.ok).toBe(true);
    expect(r.dados).toMatchObject({ equipe: 2, emAtendimento: [{ nome: "Bia", cliente: "Padaria" }], concluidasNoMes: [{ nome: "Caio", atividades: 1 }], quantidade: 1 });
    expect(r.dados.itens.map((i: any) => i.rotulo)).toEqual(["Caio"]);
    await prisma.ordemServico.create({ data: { id: "os3", empresaId: "e1", numero: "OS-3", clienteId: "c1", criadoPorId: "u1", descricao: "x", status: "ABERTA" } });
    const sem: any = await executarFerramenta("listar_os", { semTecnico: true }, ctx);
    expect(sem.dados.os.map((o: any) => o.numero)).toEqual(["OS-3"]);
  });

  // Por último: tira e recria as tabelas
  it("sem o SQL, a ficha abre sem anexos e o cadastro grava; com ele (2 vezes), o banco é o que o Prisma espera", async () => {
    psql(["-c", "DROP TABLE unidade_anexos, unidade_alteracoes"]);
    await prisma.$disconnect();
    const { carregarLocal } = await import("@/lib/localizacoes/ficha-server");
    expect((await carregarLocal("e1", "l1", { equipamentos: false, contratos: false, pmoc: false, projetos: false }))!.anexos).toBeNull();
    expect((await (await local()).PUT(req("/x", "PUT", { clienteId: "c1", nome: "Depósito B" }), ps({ id: "l2" }))).status).toBe(200);
    expect((await historico("l2")).registros).toHaveLength(1);
    // Excluir o local e conferir o histórico do cliente não dependem das tabelas novas
    await prisma.unidade.create({ data: { id: "l9", empresaId: "e1", clienteId: "c1", nome: "Provisório" } });
    expect(await (await import("@/lib/clientes/excluir-local")).excluirLocal("l9", "e1")).toEqual({ ok: true });
    expect([...await (await import("@/lib/clientes/exclusao-server")).historicoDosClientes("e1", ["c1"])]).toHaveLength(1);
    await prisma.cliente.create({ data: { id: "c9", empresaId: "e1", nome: "Sem uso", unidades: { create: { id: "l10", empresaId: "e1", nome: "Matriz", principal: true } } } });
    expect(await (await import("@/lib/clientes/exclusao-server")).excluirCliente("e1", "c9")).toMatchObject({ ok: true });
    // Nem desfazer a importação
    await prisma.unidade.create({ data: { id: "l11", empresaId: "e1", clienteId: "c1", nome: "Importado" } });
    await prisma.importacaoLote.create({ data: { id: "lote1", empresaId: "e1", entidade: "unidades", arquivo: "x.csv", criados: 1, itens: { create: { empresaId: "e1", entidade: "unidades", registroId: "l11", acao: "CRIADO", linha: 2 } } } });
    await (await import("@/lib/importacao/lotes")).desfazerLote("lote1", { empresaId: "e1", usuarioId: "u1", pode: () => true } as any);
    expect(await prisma.unidade.count({ where: { id: "l11" } })).toBe(0);
    psql(["-f", ARQUIVO]); psql(["-f", ARQUIVO]);
    const falta = await semTravar(prismaBin, ["migrate", "diff", "--from-url", url, "--to-schema-datamodel", "prisma/schema.prisma", "--script"], { cwd: RAIZ });
    expect(falta).not.toMatch(/unidade_anexos|unidade_alteracoes/);
  });
});
