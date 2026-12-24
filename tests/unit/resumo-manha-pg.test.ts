/**
 * Frivo IA, Fase 9: o RESUMO DA MANHÃ no SERVIDOR (Prisma real, PostgreSQL real; o schema é descartável). Dados
 * fictícios. Nenhuma mensagem real sai: a entrega é a falsa do teste ou a padrão em modo simulado (NODE_ENV=test).
 *  - sai para quem ligou, já passou da hora escolhida e ainda não recebeu hoje; técnico e quem desligou, não;
 *  - os números são os da empresa da pessoa; sem o financeiro, nenhum valor;
 *  - um por pessoa e dia: rodar de novo não repete; falha fica gravada com o motivo;
 *  - a entrega padrão, nos testes, grava SIMULADO e não chama rede nenhuma;
 *  - a tela (Meu perfil): a prévia, os canais da empresa, o celular do WhatsApp e o técnico recusado;
 *  - o SQL aditivo roda de novo sem erro; a rotina sem o segredo do cron é recusada.
 *   PG_TESTE_URL="postgresql://postgres@localhost:5432/postgres" npx vitest run tests/unit/resumo-manha-pg --maxWorkers=1
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, PRESETS, permissoesTotais, type Permissoes } from "@/lib/permissoes";
import { MAX_LINHAS, montarResumo } from "@/lib/ia/resumo-manha";
import type { Entregador } from "@/lib/ia/resumo-manha-server";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_resumo_manha_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const como = (id: string, role: string, permissoes: unknown, empresaId = "e1") => { sessao.atual = { user: { id, name: id, email: `${id}@ficticio.test`, empresaId, role, permissoes } }; };

/** 22/12/2026, às 7h30 de Brasília (10h30 UTC) */
const AGORA = new Date("2026-12-22T10:30:00Z");
const hora = (h: number) => new Date(Date.UTC(2026, 11, 22, h + 3, 30));

describe.skipIf(!URL_PG)("Resumo da manhã (PostgreSQL real)", () => {
  let prisma: any;
  let srv: typeof import("@/lib/ia/resumo-manha-server");
  const entregues: { usuario: string; canal: string; telefone: string | null; linhas: string[]; variaveis: string[] }[] = [];
  const falsa: Entregador = async ({ pessoa, canal, telefone, resumo }) => {
    entregues.push({ usuario: pessoa.id, canal, telefone, linhas: resumo.linhas, variaveis: resumo.variaveis });
    return { situacao: "ENVIADO" };
  };
  const linhasDe = (u: string) => entregues.find((e) => e.usuario === u)?.linhas ?? [];

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    srv = await import("@/lib/ia/resumo-manha-server");

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Fictícia Ltda", nomeFantasia: "Clima Fictícia", cnpj: "12.345.678/0001-90", email: "e1@ficticio.test" },
      { id: "e2", nome: "Outra Fictícia", cnpj: "98.765.432/0001-10", email: "e2@ficticio.test" },
    ] });
    await prisma.configuracao.createMany({ data: [{ empresaId: "e1" }, { empresaId: "e2" }] });
    // A Frivo IA vem desligada por padrão: o resumo só sai com o módulo ligado
    await prisma.empresaModulo.createMany({ data: [{ empresaId: "e1", modulo: "frivoIa", ativo: true }, { empresaId: "e2", modulo: "frivoIa", ativo: true }] });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana Dona", email: "uA@ficticio.test", senha: "x", role: "ADMIN" },
      { id: "uG", empresaId: "e1", nome: "Gil Gestor", email: "uG@ficticio.test", senha: "x", role: "OPERADOR" },
      { id: "uT", empresaId: "e1", nome: "Téo Técnico", email: "uT@ficticio.test", senha: "x", role: "TECNICO" },
      { id: "uL", empresaId: "e1", nome: "Lia Tarde", email: "uL@ficticio.test", senha: "x", role: "ADMIN" },
      { id: "uF", empresaId: "e1", nome: "Fábio Falha", email: "uF@ficticio.test", senha: "x", role: "ADMIN" },
      { id: "uD", empresaId: "e1", nome: "Davi Desligado", email: "uD@ficticio.test", senha: "x", role: "ADMIN" },
      { id: "uB", empresaId: "e2", nome: "Beto Outra", email: "uB@ficticio.test", senha: "x", role: "ADMIN" },
    ] });
    await prisma.tecnico.createMany({ data: [
      { id: "tC", empresaId: "e1", nome: "Carlos Fictício", cpf: "1", telefone: "1", email: "tC@ficticio.test" },
      { id: "tJ", empresaId: "e1", nome: "João Fictício", cpf: "2", telefone: "1", email: "tJ@ficticio.test" },
    ] });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Padaria Fictícia", cpfCnpj: "11222333000181" },
      { id: "c2", empresaId: "e2", nome: "Cliente da Outra", cpfCnpj: "11222333000262" },
    ] });
    await prisma.unidade.createMany({ data: [{ id: "un1", empresaId: "e1", clienteId: "c1", nome: "Loja Centro" }, { id: "un2", empresaId: "e2", clienteId: "c2", nome: "Matriz" }] });
    const os = (id: string, numero: string, extra: Record<string, unknown>) => prisma.ordemServico.create({ data: { id, empresaId: "e1", numero, clienteId: "c1", unidadeId: "un1", criadoPorId: "uA", descricao: "Manutenção", ...extra } });
    await os("os1", "OS-1001", { status: "CONCLUIDA", dataConclusao: new Date("2026-12-21T15:00:00Z"), criadoEm: new Date("2026-12-10T12:00:00Z") });
    await os("os2", "OS-1002", { status: "ABERTA", criadoEm: new Date("2026-12-21T14:00:00Z") });
    await os("os3", "OS-1003", { status: "ABERTA", prazoExecucao: new Date("2026-12-16T00:00:00Z"), criadoEm: new Date("2026-12-01T12:00:00Z") });
    await prisma.contaReceber.createMany({ data: [
      { id: "cr1", empresaId: "e1", clienteId: "c1", numero: "CR-1", descricao: "Serviço", valor: 3200, status: "ATRASADO", dataVencimento: new Date("2026-12-02T00:00:00Z") },
      { id: "cr2", empresaId: "e1", clienteId: "c1", numero: "CR-2", descricao: "Serviço", valor: 500, status: "RECEBIDO", valorRecebido: 0, dataRecebimento: new Date("2026-12-21T00:00:00Z"), dataVencimento: new Date("2026-12-21T00:00:00Z") },
    ] });
    await prisma.resumoManhaConfig.createMany({ data: [
      { usuarioId: "uA", empresaId: "e1", ativo: true, canal: "email", hora: 7 },
      { usuarioId: "uG", empresaId: "e1", ativo: true, canal: "whatsapp", hora: 6, telefone: "5511988887777" },
      { usuarioId: "uT", empresaId: "e1", ativo: true, canal: "email", hora: 5 },
      { usuarioId: "uL", empresaId: "e1", ativo: true, canal: "email", hora: 9 },
      { usuarioId: "uF", empresaId: "e1", ativo: true, canal: "email", hora: 8 },
      { usuarioId: "uD", empresaId: "e1", ativo: false, canal: "email", hora: 5 },
      { usuarioId: "uB", empresaId: "e2", ativo: true, canal: "email", hora: 5 },
    ] });
  }, 240_000);

  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`).catch(() => {});
    await prisma?.$disconnect();
  });

  it("o SQL aditivo roda de novo sem erro e a tabela fica pronta", async () => {
    execFileSync("psql", [URL_PG!, "-v", "ON_ERROR_STOP=1", "-q", "-f", path.join(RAIZ, "prisma/sql/2027-07-04_resumo_da_manha.sql")], {
      env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA} --client_min_messages=warning` }, stdio: "pipe",
    });
    expect(await srv.tabelaPronta()).toBe(true);
  });

  it("às 7h30: sai para quem escolheu até 7h; técnico, desligado e quem escolheu 8h ou 9h ficam de fora", async () => {
    const conta = await srv.enviarResumosDaHora(AGORA, falsa);
    expect(entregues.map((e) => e.usuario).sort()).toEqual(["uA", "uB", "uG"]);
    expect(conta).toMatchObject({ enviados: 3, falhas: 0 });
    const gravados = await prisma.resumoManhaEnvio.findMany({ orderBy: { usuarioId: "asc" } });
    expect(gravados.map((g: any) => [g.usuarioId, g.situacao, g.canal])).toEqual([["uA", "ENVIADO", "email"], ["uB", "ENVIADO", "email"], ["uG", "ENVIADO", "whatsapp"]]);
    expect(entregues.find((e) => e.usuario === "uG")?.telefone).toBe("5511988887777");
  });

  it("a dona vê ontem, hoje, dinheiro, risco e as ações, em até 8 linhas, com os números da empresa", () => {
    const l = linhasDe("uA");
    expect(l.length).toBeLessThanOrEqual(MAX_LINHAS);
    expect(l[0]).toBe("Resumo da manhã · Clima Fictícia · ter, 22/12");
    expect(l[1]).toBe("Ontem: 1 OS concluída, 1 OS aberta, R$ 500,00 recebidos.");
    expect(l[2]).toBe("Hoje: nenhuma visita; 2 técnicos livres.");
    expect(l[3]).toMatch(/^Dinheiro: .*R\$ 3\.200,00 vencidos/);
    expect(l[4]).toBe("Risco: 1 OS atrasada.");
    expect(l).toContain("2. Resolver a OS-1003 de Padaria Fictícia, 6 dias atrasada.");
    expect(l.some((x) => /^\d\. Cobrar Padaria Fictícia: R\$ 3\.200,00 vencidos há 20 dias\.$/.test(x))).toBe(true);
    expect(l.some((x) => /Encaixar visitas para 2 técnicos livres/.test(x))).toBe(true);
  });

  it("sem o financeiro (perfil sem permissão): nenhum valor no texto nem no WhatsApp", () => {
    const e = entregues.find((x) => x.usuario === "uG")!;
    expect(e.linhas.join("\n")).not.toMatch(/R\$|Dinheiro:|Cobrar/);
    expect(e.variaveis.join(" ")).not.toMatch(/R\$/);
    expect(e.variaveis[3]).toBe("sem acesso ao financeiro");
  });

  it("técnico livre é a mesma conta da pergunta 'quem está livre?': sem ajudante, escritório, férias nem folga", async () => {
    const pessoa = (id: string, nome: string, extra: object = {}) => prisma.tecnico.create({ data: { id, empresaId: "e1", nome, cpf: id, telefone: "1", email: `${id}@ficticio.test`, ...extra } });
    await pessoa("tEsc", "Eva Escritório", { tipoEquipe: "ADMINISTRATIVO" });
    await pessoa("tFer", "Fred Férias", { statusColaborador: "FERIAS" });
    await pessoa("tFol", "Fábio Folga", { jornadaEntrada: "08:00", jornadaSaida: "17:00", jornadaDias: ["SEG"] }); // o dia é terça
    const at = await prisma.atividadeOs.create({ data: { empresaId: "e1", ordemServicoId: "os2", titulo: "Visita", tecnicoId: "tC", dataAgendada: new Date("2026-12-22T13:00:00Z"), tecnicosEquipe: { create: { tecnicoId: "tJ" } } } });
    const p = (await srv.pessoaDoResumo("uA", "e1", AGORA))!;
    const d = await srv.dadosDoResumo(p, AGORA);
    // O João vai junto: não está livre
    expect(d.hoje).toEqual({ visitas: 1, tecnicos: 2, semVisita: 0 });
    expect(montarResumo(d).linhas.join("\n")).not.toMatch(/livre|sem visita/);
    const { FERRAMENTAS_OPERACAO } = await import("@/lib/ia/ferramentas-operacao");
    const r: any = await FERRAMENTAS_OPERACAO.find((f) => f.nome === "tecnicos_livres")!.executar({}, p.ctx);
    expect(r.total ?? 0).toBe(0);
    await prisma.atividadeOs.delete({ where: { id: at.id } });
    expect((await srv.dadosDoResumo(p, AGORA)).hoje).toEqual({ visitas: 0, tecnicos: 0, semVisita: 2 });
    await prisma.tecnico.deleteMany({ where: { id: { in: ["tEsc", "tFer", "tFol"] } } });
  });

  describe("cada número pede a permissão da tela dele", () => {
    const resumoDe = async (permissoes: Permissoes, extra: { desligados?: Set<string> } = {}) => {
      const p = (await srv.pessoaDoResumo("uG", "e1", AGORA))!;
      return montarResumo(await srv.dadosDoResumo({ ...p, ctx: { ...p.ctx, permissoes, desligados: extra.desligados ?? p.ctx.desligados } as any }, AGORA)).linhas.join("\n");
    };
    beforeAll(async () => {
      const vence = new Date("2026-12-24T00:00:00Z");
      await prisma.contrato.create({ data: { id: "ct1", empresaId: "e1", clienteId: "c1", numero: "CT-1", tipo: "MANUTENCAO_PREVENTIVA", status: "ATIVO", dataInicio: new Date("2026-01-01T00:00:00Z"), dataFim: vence } });
      for (const [id, vendedorId] of [["o1", "uG"], ["o2", "uA"]]) {
        await prisma.orcamento.create({ data: { id, empresaId: "e1", clienteId: "c1", codigo: `ORC-${id}`, nome: "Split", status: "ENVIADO", vendedorId, criadoPorId: vendedorId, validadeEm: vence, tokenPublico: `tk-${id}` } });
      }
    });
    const OS = /OS concluída|OS aberta|OS atrasada|OS-100|visita/;

    it("o administrador vê os cinco assuntos", async () => {
      const t = await resumoDe(permissoesTotais());
      expect(t).toMatch(OS);
      expect(t).toMatch(/1 contrato vencendo/);
      expect(t).toMatch(/2 orçamentos vencendo/);
      expect(t).toMatch(/500,00 recebidos/);
    });
    it("Contador: só o financeiro, sem OS, contrato, PMOC nem orçamento", async () => {
      const t = await resumoDe(PRESETS.CONTADOR);
      expect(t).toMatch(/Dinheiro:.*vencidos/);
      expect(t).not.toMatch(OS);
      expect(t).not.toMatch(/contrato|PMOC|orçamento|Risco:|Hoje:/i);
    });
    it("Supervisor: as OS e os orçamentos (24/12: aprova o desconto), sem contrato nem dinheiro", async () => {
      const t = await resumoDe(PRESETS.SUPERVISOR);
      expect(t).toMatch(OS);
      expect(t).toMatch(/2 orçamentos vencendo/);
      expect(t).not.toMatch(/contrato|Dinheiro|receb|vencidos|Cobrar/i);
    });
    it("financeiro sem Contas a receber: nem o recebido, nem o vencido, nem o devedor", async () => {
      const t = await resumoDe(montarPermissoes({ financeiro: ["visualizar"] }));
      expect(t).toMatch(/Dinheiro: nada a pagar hoje/);
      expect(t).not.toMatch(/receb|vencidos|Cobrar|Padaria/);
    });
    it("Ver só os próprios: conta só os orçamentos da pessoa e não chama de livre o técnico dos outros", async () => {
      const t = await resumoDe(montarPermissoes({ orcamentos: ["visualizar", "verSoProprios"], ordens: ["visualizar", "verSoProprios"] }));
      expect(t).toMatch(/1 orçamento vencendo/);
      expect(t).not.toMatch(/OS-100|livre|sem visita/);
    });
    it("módulo desligado na empresa: o número some até para o administrador", async () => {
      expect(await resumoDe(permissoesTotais(), { desligados: new Set(["contratos"]) })).not.toMatch(/contrato/);
    });
    it("sem permissão nenhuma: só o título e o aviso de nada urgente", async () => {
      expect((await resumoDe(montarPermissoes({}))).split("\n")).toHaveLength(2);
    });
  });

  it("outra empresa: só os números dela", () => {
    const l = linhasDe("uB").join("\n");
    expect(l).toContain("Outra Fictícia");
    expect(l).not.toMatch(/Padaria|OS-100|3\.200/);
  });

  it("rodar de novo no mesmo dia não repete", async () => {
    const antes = entregues.length;
    const conta = await srv.enviarResumosDaHora(AGORA, falsa);
    expect(entregues.length).toBe(antes);
    expect(conta.enviados).toBe(0);
    expect(await prisma.resumoManhaEnvio.count()).toBe(3);
  });

  it("às 8h30, a entrega que falha fica gravada com o motivo (e não repete)", async () => {
    const quebrada: Entregador = async () => { throw new Error("Resend fora do ar"); };
    const conta = await srv.enviarResumosDaHora(hora(8), quebrada);
    expect(conta.falhas).toBe(1);
    const f = await prisma.resumoManhaEnvio.findFirst({ where: { usuarioId: "uF" } });
    expect(f).toMatchObject({ situacao: "FALHOU", erro: "Resend fora do ar" });
    expect((await srv.enviarResumosDaHora(hora(8), quebrada)).falhas).toBe(0);
  });

  it("o que falhou às 8h30 é tentado de novo às 9h30, uma vez só mesmo com duas rotinas, com a mesma chave e o mesmo texto", async () => {
    await prisma.resumoManhaConfig.update({ where: { usuarioId: "uL" }, data: { ativo: false } }); // a das 9h fica para o teste dela
    const { id, linhas } = await prisma.resumoManhaEnvio.findFirstOrThrow({ where: { usuarioId: "uF" } });
    const saiu: { usuario: string; chave: string; linhas: string }[] = [];
    const boa: Entregador = async ({ pessoa, resumo, chave }) => { saiu.push({ usuario: pessoa.id, chave, linhas: resumo.linhas.join("\n") }); return { situacao: "ENVIADO" }; };
    await Promise.all([srv.enviarResumosDaHora(hora(9), boa), srv.enviarResumosDaHora(hora(9), boa)]);
    expect(saiu.filter((x) => x.usuario === "uF")).toEqual([{ usuario: "uF", chave: `resumo-manha:${id}`, linhas }]);
    expect(await prisma.resumoManhaEnvio.findMany({ where: { usuarioId: "uF" } })).toMatchObject([{ situacao: "ENVIADO", erro: null }]);
  });

  it("a rotina que caiu no meio: o e-mail em ENVIANDO sai na hora seguinte; o WhatsApp, que pode ter saído, não se repete", async () => {
    const saiu: string[] = [];
    const boa: Entregador = async ({ pessoa }) => { saiu.push(pessoa.id); return { situacao: "ENVIADO" }; };
    const preso = (usuarioId: string) => prisma.resumoManhaEnvio.updateMany({ where: { usuarioId }, data: { situacao: "ENVIANDO", criadoEm: hora(7) } });
    await preso("uF"); await preso("uG");
    await srv.enviarResumosDaHora(new Date(hora(7).getTime() + 5 * 60_000), boa);
    expect(saiu).toEqual([]);
    await srv.enviarResumosDaHora(hora(9), boa);
    expect(saiu).toEqual(["uF"]);
    await prisma.resumoManhaEnvio.updateMany({ where: { usuarioId: "uG" }, data: { situacao: "ENVIADO" } });
    await prisma.resumoManhaConfig.update({ where: { usuarioId: "uL" }, data: { ativo: true } });
  });

  it("às 9h30, a entrega padrão nos testes é SIMULADA: nada vai para a rede", async () => {
    const rede = vi.spyOn(globalThis, "fetch");
    const conta = await srv.enviarResumosDaHora(hora(9));
    expect(conta).toMatchObject({ simulados: 1, enviados: 0 });
    expect(rede).not.toHaveBeenCalled();
    rede.mockRestore();
    expect(await prisma.resumoManhaEnvio.findFirst({ where: { usuarioId: "uL" } })).toMatchObject({ situacao: "SIMULADO", erro: null });
  });

  it("depois do meio-dia não sai mais", async () => {
    await prisma.resumoManhaConfig.update({ where: { usuarioId: "uD" }, data: { ativo: true } });
    expect((await srv.enviarResumosDaHora(hora(12), falsa)).enviados).toBe(0);
    await prisma.resumoManhaConfig.update({ where: { usuarioId: "uD" }, data: { ativo: false } });
  });

  describe("a tela (Meu perfil › Preferências)", () => {
    const rota = async (metodo: "GET" | "PUT", corpo?: unknown) => {
      const mod = await import("@/app/api/perfil/resumo-manha/route");
      const req = new NextRequest("http://localhost/api/perfil/resumo-manha", { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
      const res: Response = metodo === "GET" ? await mod.GET() : await mod.PUT(req);
      return { status: res.status, json: await res.json() };
    };

    it("GET: a escolha (desligado por padrão), a prévia de hoje e os canais da empresa", async () => {
      como("uD", "ADMIN", permissoesTotais());
      const { status, json } = await rota("GET");
      expect(status).toBe(200);
      expect(json).toMatchObject({ pronto: true, disponivel: true, canais: { email: false, whatsapp: "sem_conta" } });
      expect(json.config.ativo).toBe(false);
      expect(json.previa.length).toBeLessThanOrEqual(MAX_LINHAS);
      expect(json.previa[0]).toMatch(/^Resumo da manhã · Clima Fictícia/);
      // Quem nunca salvou: o padrão é desligado
      await prisma.resumoManhaConfig.delete({ where: { usuarioId: "uD" } });
      expect((await rota("GET")).json.config).toMatchObject({ ativo: false, canal: "email", hora: 7 });
    });

    it("PUT: WhatsApp ligado pede o celular; com celular, grava só dígitos", async () => {
      como("uD", "ADMIN", permissoesTotais());
      const sem = await rota("PUT", { ativo: true, canal: "whatsapp", hora: 6, telefone: "" });
      expect(sem.status).toBe(400);
      expect(sem.json.erro).toBe("Informe o celular com DDD, só números.");
      const ok = await rota("PUT", { ativo: true, canal: "whatsapp", hora: 6, telefone: "(11) 97777-6666" });
      expect(ok.status).toBe(200);
      expect(await prisma.resumoManhaConfig.findUnique({ where: { usuarioId: "uD" } })).toMatchObject({ ativo: true, canal: "whatsapp", hora: 6, empresaId: "e1" });
      expect((await prisma.resumoManhaConfig.findUnique({ where: { usuarioId: "uD" } })).telefone).toMatch(/^\d+$/);
    });

    it("técnico: indisponível no GET e recusado ao ligar", async () => {
      como("uT", "TECNICO", PRESETS.TECNICO);
      expect((await rota("GET")).json).toMatchObject({ pronto: true, disponivel: false });
      expect((await rota("PUT", { ativo: true, canal: "email", hora: 7 })).status).toBe(403);
    });

    it("a rotina sem o segredo do cron é recusada", async () => {
      const mod = await import("@/app/api/cron/resumo-manha/route");
      const res = await mod.GET(new NextRequest("http://localhost/api/cron/resumo-manha"));
      expect(res.status).toBe(401);
    });
  });
});
