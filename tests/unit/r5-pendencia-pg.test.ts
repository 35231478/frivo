/**
 * R5 "ORÇAMENTO A FAZER" no PostgreSQL real (dados fictícios).
 *
 * 1. O SQL de produção (prisma/sql/2027-04-17_orcamento_pendencia.sql) num schema com as tabelas como estão HOJE,
 *    rodado DUAS vezes: as colunas novas nascem no padrão (nenhuma linha existente muda), a tabela nova nasce vazia,
 *    as chaves estrangeiras existem uma vez só; o arquivo não tem UPDATE/DELETE/enum.
 *
 * 2. O sistema (prisma db push + o mesmo SQL por cima, como em produção):
 *    - concluir a OS de vistoria (tipo marcado Sim) abre a pendência com o prazo em dias úteis e avisa por e-mail quem
 *      faz orçamento (por permissão); uma por OS; tipo sem escolha (mesmo sem exigir equipamento) ou "Não" não abre;
 *    - o técnico marca "Precisa de orçamento" (o contrato do App) numa OS qualquer: a sincronização abre a pendência;
 *    - a OS mostra a pendência (quem vê OS lê; quem faz orçamento age); outra empresa = 404; "painel" só para quem
 *      faz orçamento;
 *    - "Criar orçamento" da pendência: o construtor abre preenchido; salvar liga o orçamento à OS de origem (fora da
 *      lista de OS do orçamento), fecha a pendência e registra no histórico; OS de outro cliente/empresa = 400;
 *    - dispensar com motivo (400 sem motivo, 409 resolvida, 403 sem permissão, 404 outra empresa); não mexe na OS;
 *    - sino e painel contam no prazo e vencidas; a lista de OS filtra; a rotina avisa o vencido uma vez;
 *    - o indicador (concluídas x enviados x aprovados) e o rastro até a OS de execução.
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/r5-pendencia-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";
import { MSG_MOTIVO, FILTRO_ORCAMENTO_A_FAZER, camposDoPedidoDoTecnico } from "@/lib/orcamentos/pendencia";
import { fimDoDiaUtil } from "@/lib/atendimento/prazo";
import { escopoDoSino } from "@/lib/alertas/sino";
import { whereOrdens } from "@/lib/listas/filtros";
import { rotuloDaOs } from "@/lib/os/rotulo";

const URL_PG = process.env.PG_TESTE_URL;
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-04-17_orcamento_pendencia.sql");
vi.setConfig({ testTimeout: 60_000 });

const h = vi.hoisted(() => ({ sessao: null as any, emails: [] as { empresaId: string; para: string; assunto: string; html: string }[] }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => h.sessao) }));
vi.mock("@/lib/email", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/email")>()),
  enviarEmailInterno: vi.fn(async (empresaId: string, para: string, assunto: string, html: string) => { h.emails.push({ empresaId, para, assunto, html }); return { ok: true }; }),
}));

/* ───────── 1. O SQL puro ───────── */
describe.skipIf(!URL_PG)("SQL de produção: orçamento a fazer (PostgreSQL real)", () => {
  const SCHEMA = `teste_r5_pendencia_sql_${process.pid}`;
  const psql = (args: string[]) => execFileSync("psql", [URL_PG!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
  const sql = (q: string) => psql(["-c", q]);
  const rodar = () => psql(["-f", ARQUIVO]);

  beforeAll(() => {
    execFileSync("psql", [URL_PG!, "-v", "ON_ERROR_STOP=1", "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`]);
    sql(`
      CREATE TABLE "usuarios" ("id" TEXT PRIMARY KEY, "nome" TEXT NOT NULL);
      CREATE TABLE "tipos_os" ("id" TEXT PRIMARY KEY, "nome" TEXT NOT NULL, "exige_equipamento" BOOLEAN NOT NULL DEFAULT true);
      CREATE TABLE "configuracoes" ("id" TEXT PRIMARY KEY, "empresa_id" TEXT NOT NULL);
      CREATE TABLE "ordens_servico" ("id" TEXT PRIMARY KEY, "numero" TEXT NOT NULL);
      CREATE TABLE "atividades_os" ("id" TEXT PRIMARY KEY, "ordem_servico_id" TEXT NOT NULL REFERENCES "ordens_servico"("id"), "titulo" TEXT NOT NULL);
      CREATE TABLE "orcamentos" ("id" TEXT PRIMARY KEY, "codigo" TEXT NOT NULL);
      INSERT INTO "usuarios" VALUES ('u1', 'Ana');
      INSERT INTO "tipos_os" VALUES ('tv', 'Vistoria', false), ('tm', 'Manutenção', true);
      INSERT INTO "configuracoes" VALUES ('cf1', 'e1');
      INSERT INTO "ordens_servico" VALUES ('o1', 'OS-1');
      INSERT INTO "atividades_os" VALUES ('a1', 'o1', 'Vistoria inicial');
      INSERT INTO "orcamentos" VALUES ('orc1', 'ORC-1');
    `);
    rodar();
    rodar(); // a segunda vez não muda nada nem duplica
  });
  afterAll(() => { execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`]); });

  it("as linhas existentes ficam no padrão: tipo sem escolha (null = Não pede), prazo 2, nada marcado pelo técnico, orçamento sem OS de origem", () => {
    expect(sql(`SELECT string_agg("id" || '|' || "nome" || '|' || "exige_equipamento" || '|' || COALESCE("pedir_orcamento"::text, 'null'), ',' ORDER BY "id") FROM "tipos_os"`))
      .toBe("tm|Manutenção|true|null,tv|Vistoria|false|null");
    expect(sql(`SELECT "orcamento_pendencia_dias" FROM "configuracoes"`)).toBe("2");
    expect(sql(`SELECT "precisa_orcamento" || '|' || COALESCE("precisa_orcamento_obs", '-') || '|' || COALESCE("precisa_orcamento_em"::text, '-') FROM "atividades_os"`)).toBe("false|-|-");
    expect(sql(`SELECT COALESCE("os_origem_id", '-') FROM "orcamentos"`)).toBe("-");
    expect(sql(`SELECT count(*) FROM "os_pendencias_orcamento"`)).toBe("0");
  });

  it("a tabela nova: um por OS, chaves estrangeiras uma vez só (CASCADE na OS, SET NULL no resto)", () => {
    expect(sql(`SELECT string_agg(conname::text || ':' || confdeltype::text, ',' ORDER BY conname) FROM pg_constraint WHERE contype = 'f' AND conrelid IN ('${SCHEMA}.os_pendencias_orcamento'::regclass, '${SCHEMA}.orcamentos'::regclass)`))
      .toBe("orcamentos_os_origem_id_fkey:n,os_pendencias_orcamento_atividade_id_fkey:n,os_pendencias_orcamento_dispensada_por_id_fkey:n,os_pendencias_orcamento_orcamento_id_fkey:n,os_pendencias_orcamento_ordem_servico_id_fkey:c");
    sql(`INSERT INTO "os_pendencias_orcamento" ("id", "empresa_id", "ordem_servico_id", "origem", "prazo_em", "atualizado_em") VALUES ('p1', 'e1', 'o1', 'CONCLUSAO', now(), now())`);
    expect(() => sql(`INSERT INTO "os_pendencias_orcamento" ("id", "empresa_id", "ordem_servico_id", "origem", "prazo_em", "atualizado_em") VALUES ('p2', 'e1', 'o1', 'TECNICO', now(), now())`)).toThrow();
    expect(sql(`SELECT "situacao" FROM "os_pendencias_orcamento"`)).toBe("ABERTA");
  });

  it("o arquivo é aditivo: nenhum UPDATE, DELETE, DROP nem enum", () => {
    const texto = readFileSync(ARQUIVO, "utf8").split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
    expect(texto).not.toMatch(/^\s*(UPDATE|DELETE)\b/im);
    expect(texto).not.toMatch(/DROP\s+(TABLE|COLUMN|TYPE)/i);
    expect(texto).not.toMatch(/ALTER\s+TYPE|CREATE\s+TYPE/i);
    expect(texto).toMatch(/^BEGIN;/m);
    expect(texto).toMatch(/^COMMIT;/m);
  });
});

/* ───────── 2. O sistema ───────── */
describe.skipIf(!URL_PG)("Orçamento a fazer: conclusão, técnico, OS, orçamento, dispensa, sino e indicador (PostgreSQL real)", () => {
  const SCHEMA = `teste_r5_pendencia_${process.pid}`;
  let prisma: any;
  let srv: typeof import("@/lib/orcamentos/pendencia-server");

  const COMERCIAL = montarPermissoes({ orcamentos: ["visualizar", "criar", "editar"], ordens: ["visualizar"], clientes: ["visualizar"] });
  const SO_VE_OS = montarPermissoes({ ordens: ["visualizar"] });
  const logar = (permissoes: Permissoes = permissoesTotais(), id = "u1", empresaId = "e1", role = "OPERADOR") => {
    h.sessao = { user: { id, name: id, email: `${id}@x.test`, empresaId, role, permissoes, tecnicoId: null } };
  };

  async function chamar(rota: string, metodo: string, params: Record<string, string>, corpo?: unknown, busca = "") {
    const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
    const req = new NextRequest(`http://localhost/api/x${busca}`, {
      method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo),
    });
    const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
    const tipo = res.headers.get("content-type") ?? "";
    return { status: res.status, json: tipo.includes("json") ? await res.json() : null };
  }
  const A = "ordens/[id]/atividades/[atividadeId]";
  const PEND = "ordens/[id]/pendencia-orcamento";
  const pendencia = (os: string) => prisma.osPendenciaOrcamento.findUnique({ where: { ordemServicoId: os } });
  const historico = async (os: string, acao: string) => (await prisma.osHistorico.findMany({ where: { ordemServicoId: os, acao } })).map((x: any) => x.detalhes);

  async function novaOs(tipoOsId: string) {
    logar();
    const r = await chamar("ordens", "POST", {}, { clienteId: "c1", unidadeId: "un1", descricao: "Atendimento de teste", execucao: { tecnicoIds: ["t1"], responsavelId: "t1", tipoOsId } });
    expect(r.status).toBe(201);
    const at = await prisma.atividadeOs.findFirst({ where: { ordemServicoId: r.json.id } });
    return { os: r.json.id as string, at: at.id as string, numero: r.json.numero as string };
  }
  async function concluir(os: string, at: string) {
    logar();
    const r = await chamar(A, "PUT", { id: os, atividadeId: at }, { status: "CONCLUIDA" });
    expect(r.status).toBe(200);
    expect((await prisma.ordemServico.findUnique({ where: { id: os } })).status).toBe("CONCLUIDA");
  }

  let vistoria: { os: string; at: string; numero: string };

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    // como em produção: o SQL roda por cima do que já existe (nada duplica)
    execFileSync("psql", [URL_PG!, "-v", "ON_ERROR_STOP=1", "-q", "-f", ARQUIVO], { env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA} --client_min_messages=warning` }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    srv = await import("@/lib/orcamentos/pendencia-server");

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total (fictícia)", cnpj: "12.345.678/0001-90", email: "e1@x.test" },
      { id: "e2", nome: "Outra (fictícia)", cnpj: "98.765.432/0001-10", email: "e2@x.test" },
    ] });
    await prisma.perfilAcesso.createMany({ data: [
      { id: "pfCom", empresaId: "e1", nome: "Comercial", permissoes: COMERCIAL },
      { id: "pfVe", empresaId: "e1", nome: "Só OS", permissoes: SO_VE_OS },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "u1", empresaId: "e1", nome: "Ana Gestora", email: "ana@x.test", senha: "x", role: "ADMIN" },
      { id: "uVend", empresaId: "e1", nome: "Bia Vendas", email: "bia@x.test", senha: "x", role: "OPERADOR", perfilAcessoId: "pfCom" },
      { id: "uVe", empresaId: "e1", nome: "Caio Leitura", email: "caio@x.test", senha: "x", role: "OPERADOR", perfilAcessoId: "pfVe" },
      { id: "uT", empresaId: "e1", nome: "João Silva", email: "joao@x.test", senha: "x", role: "TECNICO" },
      { id: "uInativo", empresaId: "e1", nome: "Dora Antiga", email: "dora@x.test", senha: "x", role: "ADMIN", ativo: false },
      { id: "u2", empresaId: "e2", nome: "Beto Outra", email: "beto@x.test", senha: "x", role: "ADMIN" },
    ] });
    await prisma.tecnico.create({ data: { id: "t1", empresaId: "e1", nome: "João Silva", cpf: "11122233344", telefone: "11999990000", email: "joao@x.test" } });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Hospital Santa Luzia", cpfCnpj: "11222333000181" },
      { id: "c2", empresaId: "e1", nome: "Padaria Central", cpfCnpj: "11222333000262" },
      { id: "cX", empresaId: "e2", nome: "Cliente da outra", cpfCnpj: "11222333000343" },
    ] });
    await prisma.unidade.create({ data: { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Matriz" } });
    await prisma.equipamento.create({ data: { id: "eqA", empresaId: "e1", unidadeId: "un1", tipo: "AR_CONDICIONADO_SPLIT", marca: "Daikin", modelo: "FTXS", nome: "Split Sala 1" } });
    await prisma.tipoOs.createMany({ data: [
      { id: "tVist", empresaId: "e1", nome: "Vistoria", exigeEquipamento: false, pedirOrcamento: true },
      { id: "tManut", empresaId: "e1", nome: "Manutenção Preventiva" },
      // o caso da revisão: não exige equipamento e ninguém escolheu (o tipo que já existia) = não pede
      { id: "tInst", empresaId: "e1", nome: "Instalação de Ar Condicionado", exigeEquipamento: false },
      { id: "tVistNao", empresaId: "e1", nome: "Vistoria sem orçamento", exigeEquipamento: false, pedirOrcamento: false },
    ] });
    await prisma.tecnico.update({ where: { id: "t1" }, data: { competencias: { connect: [{ id: "tVist" }, { id: "tManut" }, { id: "tInst" }, { id: "tVistNao" }] } } });
    await prisma.ordemServico.create({ data: { id: "osE2", empresaId: "e2", numero: "OS-E2-1", clienteId: "cX", criadoPorId: "u2", descricao: "Da outra empresa" } });
  }, 180_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("o SQL por cima do db push não duplica nada (as chaves e os índices têm os nomes do Prisma)", async () => {
    const fks = await prisma.$queryRawUnsafe(`SELECT count(*)::int AS n FROM pg_constraint WHERE contype = 'f' AND conrelid = '${SCHEMA}.os_pendencias_orcamento'::regclass`);
    expect(fks[0].n).toBe(4);
    const idx = await prisma.$queryRawUnsafe(`SELECT count(*)::int AS n FROM pg_indexes WHERE schemaname = '${SCHEMA}' AND tablename = 'os_pendencias_orcamento'`);
    expect(idx[0].n).toBe(6); // pkey + único da OS + (empresa, situação, prazo) + atividade + orçamento + dispensada por
  });

  it("concluir a vistoria abre a pendência (prazo de 2 dias úteis) e avisa por e-mail quem faz orçamento, por permissão", async () => {
    vistoria = await novaOs("tVist");
    await prisma.atividadeEquipamento.create({ data: { atividadeId: vistoria.at, equipamentoId: "eqA", observacao: "Gabinete trincado" } });
    await prisma.atividadeOs.update({ where: { id: vistoria.at }, data: { observacao: "Cliente quer trocar o split da recepção." } });
    h.emails = [];
    await concluir(vistoria.os, vistoria.at);
    const p = await pendencia(vistoria.os);
    expect(p).toMatchObject({ empresaId: "e1", origem: "CONCLUSAO", situacao: "ABERTA", atividadeId: null });
    expect(p.prazoEm.toISOString()).toBe(fimDoDiaUtil(p.criadoEm, 2, await (await import("@/lib/atendimento/prazo-server")).jornadaDaEmpresa(prisma, "e1")).toISOString());
    // e-mail: a gestora (ADMIN) e a vendedora (Orçamentos › Criar); nunca quem só vê OS, o técnico, o inativo ou a outra empresa
    expect(h.emails.map((e) => e.para).sort()).toEqual(["ana@x.test", "bia@x.test"]);
    expect(h.emails[0].assunto).toBe(`Orçamento a fazer: ${rotuloDaOs(vistoria.numero)} · Hospital Santa Luzia`);
    expect(h.emails[0].html).toContain(`/ordens/${vistoria.os}`);
    expect(p.avisoEm).not.toBeNull();
  });

  it("uma por OS: concluir de novo (ou a sincronização) não abre outra nem repete o e-mail", async () => {
    h.emails = [];
    expect(await srv.pendenciaAoConcluir(vistoria.os, "e1")).toBeNull();
    expect(await srv.abrirPendencia({ empresaId: "e1", osId: vistoria.os, origem: "TECNICO" })).toBeNull();
    expect(await prisma.osPendenciaOrcamento.count({ where: { ordemServicoId: vistoria.os } })).toBe(1);
    expect(h.emails).toHaveLength(0);
  });

  it("só o tipo marcado Sim abre: sem escolha não abre, nem o que não exige equipamento (Instalação); Não e OS cancelada também não", async () => {
    const manut = await novaOs("tManut");
    expect(await srv.pendenciaAoConcluir(manut.os, "e1")).toBeNull();
    h.emails = [];
    const inst = await novaOs("tInst");
    await concluir(inst.os, inst.at);
    expect(await pendencia(inst.os)).toBeNull();
    expect(h.emails).toHaveLength(0); // nem e-mail, nem sino: nada nasceu
    const nao = await novaOs("tVistNao");
    expect(await srv.pendenciaAoConcluir(nao.os, "e1")).toBeNull();
    const cancelada = await novaOs("tVist");
    await prisma.ordemServico.update({ where: { id: cancelada.os }, data: { status: "CANCELADA" } });
    expect(await srv.pendenciaAoConcluir(cancelada.os, "e1")).toBeNull();
    expect(await prisma.osPendenciaOrcamento.count({ where: { ordemServicoId: { in: [manut.os, inst.os, nao.os, cancelada.os] } } })).toBe(0);
  });

  it("o técnico marca “Precisa de orçamento” numa OS de manutenção em andamento: a sincronização abre a pendência", async () => {
    const manut = await novaOs("tManut");
    const { sincronizarStatusOs } = await import("@/lib/os/sincronizar-status");
    await sincronizarStatusOs(manut.os, "e1", "uT");
    expect(await pendencia(manut.os)).toBeNull(); // nada marcado: nada abre
    // o que o App grava (o contrato: camposDoPedidoDoTecnico)
    await prisma.atividadeOs.update({ where: { id: manut.at }, data: camposDoPedidoDoTecnico({ precisaOrcamento: true, precisaOrcamentoObs: "Compressor com ruído, trocar." }) });
    await sincronizarStatusOs(manut.os, "e1", "uT");
    const p = await pendencia(manut.os);
    expect(p).toMatchObject({ origem: "TECNICO", atividadeId: manut.at, situacao: "ABERTA" });
    expect((await prisma.ordemServico.findUnique({ where: { id: manut.os } })).status).not.toBe("CONCLUIDA"); // não trava nem conclui nada

    logar(COMERCIAL, "uVend");
    const g = await chamar(PEND, "GET", { id: manut.os });
    expect(g.status).toBe(200);
    expect(g.json.pendencia).toMatchObject({ estado: "ABERTA", origem: "TECNICO", origemTexto: "Pedido no app por João Silva.", pedidoTecnico: "Compressor com ruído, trocar." });
    expect(g.json.podeAgir).toBe(true);

    // visita de equipe: quem marcou no app não é o responsável; vale o nome de quem marcou (o último, naquela atividade)
    const { titulo } = await prisma.atividadeOs.findUnique({ where: { id: manut.at } });
    const { acaoHistoricoOrcamento, detalheHistoricoOrcamento } = await import("@/lib/tecnico/precisa-orcamento");
    await prisma.osHistorico.create({ data: { ordemServicoId: manut.os, usuarioId: "uVe", acao: acaoHistoricoOrcamento(true), detalhes: detalheHistoricoOrcamento(titulo, { marcado: true, observacao: null }) } });
    const { nome } = await prisma.usuario.findUnique({ where: { id: "uVe" } });
    expect((await chamar(PEND, "GET", { id: manut.os })).json.pendencia.origemTexto).toBe(`Pedido no app por ${nome}.`);
    expect(await srv.quemPediuOrcamento("e2", manut.os, null)).toBeNull(); // outra empresa não lê
  });

  it("a OS mostra a pendência: quem só vê OS lê (sem agir, sem o painel); outra empresa e inexistente = 404", async () => {
    logar(SO_VE_OS, "uVe");
    const g = await chamar(PEND, "GET", { id: vistoria.os });
    expect(g.status).toBe(200);
    expect(g.json.pendencia).toMatchObject({ estado: "ABERTA", origemTexto: "A OS de Vistoria foi concluída e pede orçamento." });
    expect(g.json.podeAgir).toBe(false);
    expect((await chamar(PEND, "GET", { id: vistoria.os }, undefined, "?painel=1")).status).toBe(403);

    logar(permissoesTotais(), "u2", "e2");
    const outra = await chamar(PEND, "GET", { id: vistoria.os });
    const inexistente = await chamar(PEND, "GET", { id: "nao-existe" });
    expect(outra.status).toBe(404);
    expect(outra.json).toEqual(inexistente.json);

    logar(COMERCIAL, "uVend");
    const painel = await chamar(PEND, "GET", { id: vistoria.os }, undefined, "?painel=1");
    expect(painel.status).toBe(200);
    expect(painel.json.atividades[0]).toMatchObject({ tipo: "Vistoria", tecnico: "João Silva", observacao: "Cliente quer trocar o split da recepção." });
    expect(painel.json.atividades[0].equipamentos).toEqual([{ equipamento: expect.stringContaining("Split Sala 1"), observacao: "Gabinete trincado" }]);
    expect(Array.isArray(painel.json.fotos)).toBe(true);
  });

  it("sino, painel e lista de OS contam no prazo; depois do prazo, como vencidas", async () => {
    const agora = new Date();
    const c = await srv.contarOrcamentosAFazer("e1", agora);
    expect(c.orcamentosAFazer).toBe(2);
    expect(c.orcamentosAFazerVencidos).toBe(0);
    const depois = new Date(Date.now() + 15 * 86_400_000);
    expect(await srv.contarOrcamentosAFazer("e1", depois)).toMatchObject({ orcamentosAFazer: 0, orcamentosAFazerVencidos: 2 });
    expect(await srv.contarOrcamentosAFazer("e2", agora)).toMatchObject({ orcamentosAFazer: 0, orcamentosAFazerVencidos: 0 });

    const { contarSino } = await import("@/lib/alertas/sino-server");
    const escopo = escopoDoSino({ permissoes: COMERCIAL, role: "OPERADOR", restrito: false });
    const sino = await contarSino({ empresaId: "e1", usuarioId: "uVend", escopo, filtroTecnico: {}, quem: { id: "uVend", permissoes: COMERCIAL, role: "OPERADOR" } as never, agora });
    expect(sino.orcamentosAFazer).toBe(2);
    expect(sino.total).toBeGreaterThanOrEqual(2); // entra no número do sino
    const semCriar = escopoDoSino({ permissoes: SO_VE_OS, role: "OPERADOR", restrito: false });
    expect((await contarSino({ empresaId: "e1", usuarioId: "uVe", escopo: semCriar, filtroTecnico: {}, agora })).orcamentosAFazer).toBe(0);

    expect(await prisma.ordemServico.count({ where: whereOrdens("e1", { orcamento: FILTRO_ORCAMENTO_A_FAZER, periodo: "todos" }) })).toBe(2);
  });

  it("“Criar orçamento” da pendência: abre preenchido; salvar liga à OS de origem, fecha a pendência e registra", async () => {
    // o catálogo: o que a observação no equipamento ("Gabinete trincado") pede, um genérico e o da outra empresa
    await prisma.servico.createMany({ data: [
      { id: "sGab", empresaId: "e1", nome: "Troca de gabinete", valorPadrao: 300 },
      { id: "sCorr", empresaId: "e1", nome: "Manutenção Corretiva", valorPadrao: 450 },
      { id: "sGabE2", empresaId: "e2", nome: "Troca de gabinete", valorPadrao: 1 },
    ] });
    await prisma.produto.create({ data: { id: "pGab", empresaId: "e1", nome: "Gabinete da evaporadora", valorPadrao: 180 } });
    logar(COMERCIAL, "uVend");
    const dados = await chamar("orcamentos/form-dados", "GET", {}, undefined, `?origemOsId=${vistoria.os}`);
    expect(dados.status).toBe(200);
    expect(dados.json).toMatchObject({ clienteIdInicial: "c1", osOrigem: { id: vistoria.os, numero: vistoria.numero } });
    expect(dados.json.osInicialId).toBeUndefined();
    expect(dados.json.descricaoInicial).toContain("Split Sala 1");
    expect(dados.json.destinatarioInicial.unidadeId).toBe("un1");
    // os itens que a OS pede, do catálogo DESTA empresa, com o motivo; e o nome feito do contexto (sem o tipo da OS)
    expect(dados.json.itensDaOs).toEqual([
      { tipo: "SERVICO", catalogoId: "sGab", equipamentoIds: ["eqA"], nome: "Troca de gabinete", quantidade: 1, valorUnitario: 300, motivo: "Observação no equipamento: “Gabinete trincado”" },
      { tipo: "PRODUTO", catalogoId: "pGab", equipamentoIds: ["eqA"], nome: "Gabinete da evaporadora", quantidade: 1, valorUnitario: 180, motivo: "Observação no equipamento: “Gabinete trincado”" },
    ]);
    expect(dados.json.nomeInicial).toMatch(/^Troca de gabinete \+1 · .*Split Sala 1.* — Hospital Santa Luzia$/);
    // o orçamento comum (sem OS de origem) não traz nada disso
    const comum = await chamar("orcamentos/form-dados", "GET", {}, undefined, "?clienteId=c1");
    expect(comum.json.itensDaOs).toBeUndefined();
    expect(comum.json.nomeInicial).toBeUndefined();
    logar(permissoesTotais(), "u2", "e2");
    expect((await chamar("orcamentos/form-dados", "GET", {}, undefined, `?origemOsId=${vistoria.os}`)).status).toBe(404);

    logar(COMERCIAL, "uVend");
    const item = { descricao: "Troca do split da recepção", quantidade: 1, valorUnitario: 3500 };
    // OS de outro cliente ou de outra empresa: 400
    expect((await chamar("orcamentos", "POST", {}, { clienteId: "c2", osOrigemId: vistoria.os, servicos: [item] })).status).toBe(400);
    expect((await chamar("orcamentos", "POST", {}, { clienteId: "c1", osOrigemId: "osE2", servicos: [item] })).status).toBe(400);
    expect(await prisma.orcamento.count()).toBe(0);

    // outra unidade do mesmo cliente no corpo: o orçamento que nasce da OS fica com a unidade DELA (o local do serviço)
    await prisma.unidade.create({ data: { id: "un2", empresaId: "e1", clienteId: "c1", nome: "Filial" } });
    const r = await chamar("orcamentos", "POST", {}, { clienteId: "c1", osOrigemId: vistoria.os, unidadeId: "un2", servicos: [item], ordensServicoIds: [] });
    expect(r.status).toBe(201);
    const orc = await prisma.orcamento.findUnique({ where: { id: r.json.id }, include: { ordensServico: true } });
    expect(orc.osOrigemId).toBe(vistoria.os);
    expect(orc.ordensServico).toHaveLength(0); // fora da lista de OS: "Gerar OS" no aprovado cria a OS de execução
    expect(orc.unidadeId).toBe("un1");
    const p = await pendencia(vistoria.os);
    expect(p).toMatchObject({ situacao: "ORCADA", orcamentoId: orc.id });
    expect(p.resolvidaEm).not.toBeNull();
    expect(await historico(vistoria.os, "Orçamento feito")).toEqual([`Orçamento ${orc.codigo} criado a partir desta OS. A pendência foi fechada.`]);
    // a OS segue concluída (nada travou)
    expect((await prisma.ordemServico.findUnique({ where: { id: vistoria.os } })).status).toBe("CONCLUIDA");
    // um segundo orçamento da mesma OS não reabre nem duplica
    expect((await chamar("orcamentos", "POST", {}, { clienteId: "c1", osOrigemId: vistoria.os, servicos: [item] })).status).toBe(201);
    expect(await historico(vistoria.os, "Orçamento feito")).toHaveLength(1);
  });

  it("o orçamento da aba Comercial (a OS na lista de OS do orçamento) também fecha a pendência", async () => {
    const v = await novaOs("tVist");
    await concluir(v.os, v.at);
    logar(COMERCIAL, "uVend");
    const r = await chamar("orcamentos", "POST", {}, { clienteId: "c1", ordensServicoIds: [v.os], servicos: [{ descricao: "Limpeza", quantidade: 1, valorUnitario: 200 }] });
    expect(r.status).toBe(201);
    expect(await pendencia(v.os)).toMatchObject({ situacao: "ORCADA", orcamentoId: r.json.id });
  });

  it("dispensar com motivo: quem faz orçamento; sem motivo 400, de novo 409, sem permissão 403, outra empresa 404", async () => {
    const v = await novaOs("tVist");
    await concluir(v.os, v.at);
    logar(SO_VE_OS, "uVe");
    expect((await chamar(PEND, "POST", { id: v.os }, { acao: "dispensar", motivo: "Cliente desistiu" })).status).toBe(403);
    logar(permissoesTotais(), "u2", "e2");
    expect((await chamar(PEND, "POST", { id: v.os }, { acao: "dispensar", motivo: "Cliente desistiu" })).status).toBe(404);
    logar(COMERCIAL, "uVend");
    const curto = await chamar(PEND, "POST", { id: v.os }, { acao: "dispensar", motivo: "ok" });
    expect(curto.status).toBe(400);
    expect(curto.json.erro).toBe(MSG_MOTIVO);
    const sem = await novaOs("tManut");
    logar(COMERCIAL, "uVend");
    expect((await chamar(PEND, "POST", { id: sem.os }, { acao: "dispensar", motivo: "Cliente desistiu" })).status).toBe(404);

    const ok = await chamar(PEND, "POST", { id: v.os }, { acao: "dispensar", motivo: "Cliente desistiu da obra" });
    expect(ok.status).toBe(200);
    expect(ok.json.pendencia).toMatchObject({ estado: "DISPENSADA", dispensaMotivo: "Cliente desistiu da obra", dispensadaPor: "Bia Vendas" });
    expect(await pendencia(v.os)).toMatchObject({ situacao: "DISPENSADA", dispensadaPorId: "uVend" });
    expect(await historico(v.os, "Orçamento dispensado")).toEqual(["Cliente desistiu da obra"]);
    expect((await chamar(PEND, "POST", { id: v.os }, { acao: "dispensar", motivo: "De novo" })).status).toBe(409);
    expect((await prisma.ordemServico.findUnique({ where: { id: v.os } })).status).toBe("CONCLUIDA");
  });

  it("a rotina diária: o aviso de vencida sai uma vez só (quem faz orçamento); a rota exige o segredo", async () => {
    h.emails = [];
    // Um dia depois do prazo mais distante em aberto: "hoje + 10 dias" saía da janela do aviso quando hoje é segunda ou terça
    const { prazoEm } = await prisma.osPendenciaOrcamento.findFirstOrThrow({ where: { empresaId: "e1", situacao: "ABERTA" }, orderBy: { prazoEm: "desc" } });
    const depois = new Date(prazoEm.getTime() + 86_400_000);
    const r1 = await srv.processarAvisosPendencias(depois);
    expect(r1.vencidas).toBe(1); // só a do técnico continua aberta
    expect(h.emails.map((e) => e.para).sort()).toEqual(["ana@x.test", "bia@x.test"]);
    expect(h.emails[0].assunto).toMatch(/^Prazo vencido: orçamento da OS-\d+ · /); // QA-17: sem "OS OS-"
    h.emails = [];
    expect(await srv.processarAvisosPendencias(depois)).toEqual({ novas: 0, vencidas: 0 });
    expect(h.emails).toHaveLength(0);

    const cron = await import("@/app/api/cron/orcamentos-a-fazer/route");
    process.env.CRON_SECRET = "segredo-de-teste";
    expect((await cron.GET(new NextRequest("http://localhost/api/cron/orcamentos-a-fazer"))).status).toBe(401);
    const ok = await cron.GET(new NextRequest("http://localhost/api/cron/orcamentos-a-fazer", { headers: { authorization: "Bearer segredo-de-teste" } }));
    expect(ok.status).toBe(200);
  });

  it("o filtro Vistorias sem orçamento é o mesmo da lista de OS; e o rastro até a OS de execução", async () => {
    const { contarVistoriasSemOrcamento, vistoriasSemOrcamento } = await import("@/lib/orcamentos/vistorias-lista-server");
    const { WHERE_OS_ORCAMENTO_A_FAZER } = await import("@/lib/orcamentos/pendencia");
    const abertas = await prisma.ordemServico.findMany({ where: { empresaId: "e1", ...WHERE_OS_ORCAMENTO_A_FAZER }, select: { id: true, numero: true } });
    expect(abertas.length).toBeGreaterThan(0);
    expect(await contarVistoriasSemOrcamento("e1")).toBe(abertas.length);
    const p = { pagina: 1, porPagina: 50 };
    const lista = await vistoriasSemOrcamento("e1", {}, p);
    expect(lista.linhas.map((l) => l.id).sort()).toEqual(abertas.map((o: any) => o.id).sort());
    expect(lista.linhas[0].cliente).toBeTruthy();
    // Passado o prazo, a linha sai marcada como vencida
    expect((await vistoriasSemOrcamento("e1", {}, p, new Date(Date.now() + 9 * 86_400_000))).linhas.every((l) => l.vencida)).toBe(true);
    // A busca acha pelo número; outra empresa e o escopo de quem não tem OS não veem nada
    expect((await vistoriasSemOrcamento("e1", {}, { ...p, busca: abertas[0].numero })).linhas.map((l) => l.id)).toContain(abertas[0].id);
    expect((await vistoriasSemOrcamento("e1", {}, { ...p, busca: "nada com este nome" })).total).toBe(0);
    expect(await contarVistoriasSemOrcamento("e2")).toBe(0);
    expect(await contarVistoriasSemOrcamento("e1", { id: "nenhuma" })).toBe(0);

    const orc = await prisma.orcamento.findFirst({ where: { osOrigemId: vistoria.os }, orderBy: { criadoEm: "asc" } });
    await prisma.orcamento.update({ where: { id: orc.id }, data: { status: "APROVADO", enviadoEm: new Date() } });
    // aprovado → "Gerar OS" cria a OS de execução (não devolve a vistoria) e a vistoria mostra o rastro
    logar();
    const g = await chamar("orcamentos/[id]/gerar-os", "POST", { id: orc.id }, { execucao: { tecnicoIds: ["t1"], responsavelId: "t1", tipoOsId: "tManut" } });
    expect(g.status).toBe(201);
    expect(g.json.jaExistia).toBe(false);
    const execucao = await prisma.ordemServico.findFirst({ where: { orcamentoOrigemId: orc.id } });
    expect(execucao).not.toBeNull();
    expect(execucao.id).not.toBe(vistoria.os);
    const d = await srv.pendenciaDaOs("e1", vistoria.os);
    expect(d.orcamentos.find((o) => o.id === orc.id)?.osGerada).toEqual({ id: execucao.id, numero: execucao.numero });
  });

  it("configurável: o prazo em Configurações › Orçamentos (1 a 30) e o “pedir orçamento” no cadastro do tipo", async () => {
    logar();
    expect((await chamar("configuracoes", "PUT", {}, { orcamentoPendenciaDias: "31" })).status).toBe(400);
    expect((await chamar("configuracoes", "PUT", {}, { orcamentoPendenciaDias: "5" })).status).toBe(200);
    expect(await srv.diasDaPendencia("e1")).toBe(5);
    expect(await srv.diasDaPendencia("e2")).toBe(2); // sem configuração: o padrão

    expect((await chamar("tipos-os/[id]", "PUT", { id: "tManut" }, { pedirOrcamento: "true" })).status).toBe(200);
    expect((await prisma.tipoOs.findUnique({ where: { id: "tManut" } })).pedirOrcamento).toBe(true);
    const m = await novaOs("tManut");
    const agora = new Date("2027-04-15T13:00:00Z"); // quinta, 10h
    const p = await srv.pendenciaAoConcluir(m.os, "e1", agora);
    expect(p).toMatchObject({ origem: "CONCLUSAO" });
    expect(p!.prazoEm.toISOString()).toBe("2027-04-23T21:00:00.000Z"); // 5 dias úteis: sexta seguinte, 18h (21/04 é feriado nacional)
    expect((await chamar("tipos-os/[id]", "PUT", { id: "tManut" }, { pedirOrcamento: "false" })).status).toBe(200);
    expect((await prisma.tipoOs.findUnique({ where: { id: "tManut" } })).pedirOrcamento).toBe(false);
    // editar outro campo do tipo não mexe na escolha (a coluna vazia dos tipos antigos segue vazia = Não)
    expect((await chamar("tipos-os/[id]", "PUT", { id: "tInst" }, { descricao: "Instalação de split" })).status).toBe(200);
    expect((await prisma.tipoOs.findUnique({ where: { id: "tInst" } })).pedirOrcamento).toBeNull();
    // sem "Configurações › gerenciar": o cadastro do tipo recusa
    logar(COMERCIAL, "uVend");
    expect((await chamar("tipos-os/[id]", "PUT", { id: "tManut" }, { pedirOrcamento: "false" })).status).toBe(403);
  });
});
