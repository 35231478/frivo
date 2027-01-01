/**
 * Frivo IA, Fase 6, no PostgreSQL real: SUA SEMANA e os NÍVEIS DE AUTONOMIA.
 *  - os seis cartões com o número das consultas das telas, só da empresa da sessão (a outra empresa tem dados iguais);
 *  - permissão: o técnico não vê dinheiro nem a agenda da equipe; o financeiro vê, mas não grava a visita;
 *  - nível 0 tira o cartão, nível 1 tira a ação; dinheiro, nota, boleto e mensagem ao cliente não passam do 2 (rota,
 *    código e o CHECK do SQL); a mudança fica em ia_uso;
 *  - o Confirmar grava pelas rotas das telas (OS do PMOC, renovação, lembrete, visita, OS do problema repetido) e
 *    recusa a proposta se a empresa baixou o nível depois de preparada;
 *  - a leitura entra em ia_uso uma vez por hora; a rotina do nível 3 roda em nome de quem ligou;
 *  - sem o SQL aplicado, valem os padrões e a gravação avisa.
 *   PG_TESTE_URL="postgresql://frivo:frivo@localhost:5432/postgres" npx vitest run tests/unit/frivo-ia-semana-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { PRESETS, permissoesTotais, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_ia_semana_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));

const AGORA = new Date();
const DIA = 86_400_000;
const diaDaqui = (n: number) => new Date(AGORA.getTime() + n * DIA).toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
const meiaNoite = (iso: string) => new Date(`${iso}T00:00:00Z`);

/** A outra empresa: um id que não se forma por acaso ("e2" aparecia, por sorteio, no token assinado do botão) */
const OUTRA = "empresa-outra";
const entrar = (empresaId = "e1", id = "u1", role = "ADMIN", permissoes: Permissoes = permissoesTotais(), tecnicoId?: string) => {
  sessao.atual = { user: { id, name: "Ana", email: `${id}@x.com`, empresaId, role, permissoes, tecnicoId } };
};

describe.skipIf(!URL_PG)("Frivo IA, Fase 6: Sua semana e níveis de autonomia (PostgreSQL real)", () => {
  let prisma: any;
  const segredoAntes = process.env.AUTH_SECRET;
  const cronAntes = process.env.CRON_SECRET;

  async function contexto() {
    const { contextoDaSessao } = await import("@/lib/ia/contexto-server");
    return (await contextoDaSessao())!;
  }
  async function semana() {
    const { suaSemana } = await import("@/lib/ia/semana-server");
    return suaSemana(await contexto());
  }
  const cartao = (cs: any[], id: string) => cs.find((c) => c.id === id);
  async function confirmar(token: string) {
    const mod = await import("@/app/api/ia/acoes/route");
    const res = await mod.POST(new NextRequest("http://localhost/api/ia/acoes", { method: "POST", body: JSON.stringify({ token }), headers: { "content-type": "application/json" } }));
    return { status: res.status, json: await res.json().catch(() => null) };
  }
  async function autonomia(metodo: "GET" | "PUT", corpo?: unknown) {
    const mod = await import("@/app/api/ia/autonomia/route");
    const req = new NextRequest("http://localhost/api/ia/autonomia", { method: metodo, body: corpo ? JSON.stringify(corpo) : undefined, headers: { "content-type": "application/json" } });
    const res = await (metodo === "GET" ? mod.GET() : mod.PUT(req));
    return { status: res.status, json: await res.json().catch(() => null) };
  }

  beforeAll(async () => {
    process.env.AUTH_SECRET = "segredo-de-teste";
    process.env.CRON_SECRET = "segredo-do-cron";
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    // O SQL da Fase 6 por cima (idempotente): traz o CHECK do teto, que o db push não cria
    execFileSync("psql", [URL_PG!, "-q", "-v", "ON_ERROR_STOP=1", "-c", `SET search_path TO ${SCHEMA};`, "-f", path.join(RAIZ, "prisma/sql/2027-06-30_ia_autonomia.sql")], { stdio: "pipe", env: { ...process.env, PGOPTIONS: `-c search_path=${SCHEMA}` } });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await import("@/app/api/ia/acoes/route");

    const hoje = diaDaqui(0);
    for (const e of ["e1", OUTRA]) {
      const sufixo = e === "e1" ? "" : " da Outra";
      await prisma.empresa.create({ data: { id: e, nome: `Empresa ${e}`, cnpj: `12.345.678/000${e === "e1" ? 1 : 2}-90`, email: `${e}@x.com` } });
      await prisma.usuario.create({ data: { id: e === "e1" ? "u1" : "u2", empresaId: e, nome: "Ana", email: `ana-${e}@x.com`, senha: "x", role: "ADMIN" } });
      await prisma.empresaModulo.create({ data: { empresaId: e, modulo: "frivoIa", ativo: true } });
      await prisma.cliente.create({ data: { id: `c-${e}`, empresaId: e, nome: `Padaria Pão Quente${sufixo}`, cpfCnpj: `1${e}`, whatsappFaturamento: "11999998888" } });
      await prisma.unidade.create({ data: { id: `un-${e}`, empresaId: e, clienteId: `c-${e}`, nome: `Loja Centro${sufixo}` } });
      await prisma.tecnico.create({ data: { id: `t-${e}`, empresaId: e, nome: `Rafael Souza${sufixo}`, cpf: `9${e}`, telefone: "1", email: `rafael-${e}@x.com` } });
      // Contrato vencendo em 10 dias (também entra no "A faturar" da competência)
      await prisma.contrato.create({ data: {
        id: `k-${e}`, empresaId: e, clienteId: `c-${e}`, numero: e === "e1" ? "CT-12" : "CT-SIGILO", tipo: "MANUTENCAO_PREVENTIVA", status: "ATIVO",
        dataInicio: meiaNoite(diaDaqui(-355)), dataFim: meiaNoite(diaDaqui(10)), valorMensal: 500, criadoEm: new Date(AGORA.getTime() - 355 * DIA), // no Frivo desde o início: nos primeiros dias do mês, o cartão olha o mês anterior
      } });
      // Conta vencida há 20 dias
      await prisma.contaReceber.create({ data: {
        id: `cr-${e}`, empresaId: e, clienteId: `c-${e}`, numero: `CR-${e}`, descricao: "Manutenção de novembro", valor: 300, status: "A_RECEBER", dataVencimento: meiaNoite(diaDaqui(-20)),
      } });
      // Equipamento com Atenção em duas visitas
      await prisma.tipoEquipamentoCustom.create({ data: { id: `te-${e}`, empresaId: e, nome: "Split" } });
      await prisma.checklistTipoItem.create({ data: { id: `it-${e}`, empresaId: e, tipoEquipamentoId: `te-${e}`, texto: "Dreno e bandeja: limpeza" } });
      await prisma.equipamento.create({ data: { id: `eq-${e}`, empresaId: e, unidadeId: `un-${e}`, tipo: "AR_CONDICIONADO_SPLIT", marca: "Fujitsu", modelo: "ASBG12", nome: `Split da recepção${sufixo}` } });
      for (const [k, dias] of [[1, -60], [2, -5]] as const) {
        await prisma.ordemServico.create({ data: { id: `os-${e}-${k}`, empresaId: e, numero: `OS-${e}-${k}`, clienteId: `c-${e}`, unidadeId: `un-${e}`, criadoPorId: e === "e1" ? "u1" : "u2", descricao: "Preventiva", status: "CONCLUIDA" } });
        await prisma.atividadeOs.create({ data: { id: `at-${e}-${k}`, empresaId: e, ordemServicoId: `os-${e}-${k}`, titulo: "Preventiva", status: "CONCLUIDA", tecnicoId: `t-${e}`, dataAgendada: new Date(AGORA.getTime() + dias * DIA) } });
        await prisma.checklistResposta.create({ data: { empresaId: e, atividadeId: `at-${e}-${k}`, equipamentoId: `eq-${e}`, itemId: `it-${e}`, textoItem: "Dreno e bandeja: limpeza", status: "ATENCAO", respondidoEm: new Date(AGORA.getTime() + dias * DIA) } });
      }
      // PMOC publicado com um item de cronograma que ainda não gerou as OS
      await prisma.tipoOs.create({ data: { id: `to-${e}`, empresaId: e, nome: "PMOC mensal", colaboradoresCompetentes: { connect: { id: `t-${e}` } } } });
      await prisma.atividadeOs.updateMany({ where: { empresaId: e }, data: { tipoOsId: `to-${e}` } });
      await prisma.pmoc.create({ data: {
        id: `p-${e}`, empresaId: e, clienteId: `c-${e}`, unidadeId: `un-${e}`, nome: `PMOC Loja Centro${sufixo}`, status: "PUBLICADO",
        dataInicio: meiaNoite(hoje), dataExpiracao: meiaNoite(diaDaqui(365)),
        equipamentos: { create: [{ equipamentoId: `eq-${e}` }] },
        cronograma: { create: [{ tipoOsId: `to-${e}`, dataInicio: meiaNoite(hoje), intervaloMeses: 1, diaExecucao: 28 }] },
      } });
    }
    // A visita sem data (e1), para o cartão da agenda propor
    await prisma.ordemServico.create({ data: { id: "os-sem-data", empresaId: "e1", numero: "OS-300", clienteId: "c-e1", unidadeId: "un-e1", criadoPorId: "u1", descricao: "Troca de capacitor" } });
    await prisma.atividadeOs.create({ data: { id: "at-sem-data", empresaId: "e1", ordemServicoId: "os-sem-data", titulo: "Visita técnica", status: "AGENDADA", tecnicoId: "t-e1" } });
    await prisma.usuario.create({ data: { id: "uT", empresaId: "e1", nome: "Rafael", email: "uT@x.com", senha: "x", role: "TECNICO" } });
    await prisma.usuario.create({ data: { id: "uF", empresaId: "e1", nome: "Lia", email: "uF@x.com", senha: "x", role: "OPERADOR" } });
  }, 180_000);
  afterAll(async () => {
    if (segredoAntes === undefined) delete process.env.AUTH_SECRET; else process.env.AUTH_SECRET = segredoAntes;
    if (cronAntes === undefined) delete process.env.CRON_SECRET; else process.env.CRON_SECRET = cronAntes;
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });
  beforeEach(() => entrar());

  describe("os seis cartões", () => {
    it("o número real de cada um, só da empresa da sessão", async () => {
      const cs = await semana();
      expect(cs.map((c: any) => c.id)).toEqual(["pmoc", "contratos", "devendo", "faturamento", "agenda", "repetido"]);
      expect(cs.filter((c: any) => c.erro)).toEqual([]);
      const pmoc = cartao(cs, "pmoc");
      expect(pmoc.numero).toBeGreaterThan(0);
      expect(pmoc.itens[0]).toMatchObject({ rotulo: "PMOC Loja Centro", href: "/pmoc/p-e1" });
      expect(cartao(cs, "contratos")).toMatchObject({ numero: 1, itens: [expect.objectContaining({ rotulo: "CT-12 · Padaria Pão Quente", href: "/contratos/k-e1", valor: 500 })] });
      expect(cartao(cs, "devendo")).toMatchObject({ numero: 1, total: 300, itens: [expect.objectContaining({ rotulo: "Padaria Pão Quente", valor: 300 })] });
      expect(cartao(cs, "faturamento")).toMatchObject({ numero: 1, total: 500 });
      expect(cartao(cs, "agenda")).toMatchObject({ numero: 1, itens: [expect.objectContaining({ rotulo: "Rafael Souza" })] });
      expect(cartao(cs, "repetido")).toMatchObject({ numero: 1, itens: [expect.objectContaining({ href: "/equipamentos/eq-e1", detalhe: expect.stringContaining("Atenção em 2 visitas") })] });
      const tudo = JSON.stringify(cs);
      for (const x of ["da Outra", "CT-SIGILO", OUTRA]) expect(tudo).not.toContain(x);
    });

    it("cada cartão traz a ação preparada (nível 2), assinada e sem nada gravado", async () => {
      const antes = { os: await prisma.ordemServico.count(), uso: await prisma.iaUso.count() };
      const cs = await semana();
      expect(cs.map((c: any) => c.acao?.tipo)).toEqual(["gerar_os_pmoc", "renovar_contrato", "lembrete_cobranca", "faturar_mes", "agendar_visita", "criar_os"]);
      for (const c of cs) expect(c.acao!.token, c.id).toMatch(/\./);
      expect(cartao(cs, "contratos").acao.avisos[0]).toMatch(/reajuste/);
      expect(cartao(cs, "agenda").acao.linhas).toEqual(expect.arrayContaining(["OS: OS-300, Padaria Pão Quente", "Quem executa: Rafael Souza"]));
      expect(cartao(cs, "repetido").acao.linhas).toEqual(expect.arrayContaining(["Equipamento: Split da recepção", "Tipo de OS: PMOC mensal", "Quem executa: Rafael Souza (a última visita)"]));
      expect(await prisma.ordemServico.count()).toBe(antes.os);
      expect(await prisma.iaUso.count()).toBe(antes.uso);
    });

    it("técnico: sem dinheiro, sem contratos e sem a agenda da equipe", async () => {
      entrar("e1", "uT", "TECNICO", PRESETS.TECNICO, "t-e1");
      const cs = await semana();
      const ids = cs.map((c: any) => c.id);
      for (const id of ["devendo", "faturamento", "agenda", "contratos"]) expect(ids).not.toContain(id);
      expect(JSON.stringify(cs)).not.toMatch(/"valor"|"total"|11999998888/);
    });

    it("financeiro: vê dinheiro e contratos; a agenda da equipe, só com a Agenda no perfil, e sem ação (não grava a agenda)", async () => {
      entrar("e1", "uF", "OPERADOR", PRESETS.FINANCEIRO);
      const cs = await semana();
      expect(cartao(cs, "devendo").acao.tipo).toBe("lembrete_cobranca");
      expect(cartao(cs, "faturamento").acao.tipo).toBe("faturar_mes");
      expect(cartao(cs, "agenda")).toBeUndefined();
      expect(cartao(cs, "pmoc")).toBeUndefined();
      entrar("e1", "uF", "OPERADOR", { ...PRESETS.FINANCEIRO, calendario: { visualizar: true } } as typeof PRESETS.FINANCEIRO);
      expect(cartao(await semana(), "agenda")).toMatchObject({ acao: null, semAcao: "Este perfil não grava esta ação." });
    });
  });

  describe("níveis de autonomia", () => {
    it("só quem gerencia as configurações muda; a mudança fica no registro", async () => {
      entrar("e1", "uF", "OPERADOR", PRESETS.FINANCEIRO);
      expect((await autonomia("PUT", { tipo: "abrir_os", nivel: 1 })).status).toBe(403);
      entrar();
      const r = await autonomia("PUT", { tipo: "abrir_os", nivel: 1 });
      expect(r.status).toBe(200);
      expect(r.json.niveis.abrir_os).toBe(1);
      const uso = await prisma.iaUso.findFirst({ where: { origem: "ia_autonomia" }, orderBy: { criadoEm: "desc" } });
      expect(uso).toMatchObject({ empresaId: "e1", usuarioId: "u1", pergunta: "Autonomia: Abrir OS de Preparar e confirmar para Só mostrar" });
      expect(uso.ferramentas).toEqual(["autonomia:abrir_os", "nivel:2>1"]);
      // a outra empresa continua no padrão
      entrar(OUTRA, "u2");
      expect((await autonomia("GET")).json.niveis.abrir_os).toBe(2);
      entrar();
      expect((await autonomia("PUT", { tipo: "abrir_os", nivel: 2 })).status).toBe(200);
    });

    it("dinheiro, nota, boleto e mensagem não passam do 2: a rota recusa e o banco também", async () => {
      for (const tipo of ["faturar_mes", "lembrete_cobranca", "criar_cobranca", "renovar_contrato", "abrir_os"]) {
        expect((await autonomia("PUT", { tipo, nivel: 3 })).status, tipo).toBe(400);
      }
      await expect(prisma.$executeRawUnsafe(`INSERT INTO ia_autonomia (id, empresa_id, tipo, nivel, atualizado_em) VALUES ('x1', 'e1', 'faturar_mes', 3, now())`)).rejects.toThrow(/ia_autonomia_nivel_teto/);
      await expect(prisma.$executeRawUnsafe(`INSERT INTO ia_autonomia (id, empresa_id, tipo, nivel, atualizado_em) VALUES ('x2', 'e1', 'lembrete_cobranca', 3, now())`)).rejects.toThrow(/ia_autonomia_nivel_teto/);
      // mesmo um dado gravado à força acima do teto vale o teto na leitura
      const { mapaDeLinhas } = await import("@/lib/ia/autonomia");
      expect(mapaDeLinhas([{ tipo: "faturar_mes", nivel: 3 }]).faturar_mes).toBe(2);
    });

    it("nível 0 tira o cartão; nível 1 deixa a lista e tira a ação", async () => {
      expect((await autonomia("PUT", { tipo: "lembrete_cobranca", nivel: 0 })).status).toBe(200);
      expect((await autonomia("PUT", { tipo: "renovar_contrato", nivel: 1 })).status).toBe(200);
      const cs = await semana();
      expect(cartao(cs, "devendo")).toBeUndefined();
      expect(cartao(cs, "contratos")).toMatchObject({ numero: 1, acao: null, semAcao: "A empresa deixou só para mostrar." });
      await autonomia("PUT", { tipo: "lembrete_cobranca", nivel: 2 });
      await autonomia("PUT", { tipo: "renovar_contrato", nivel: 2 });
    });

    it("a empresa baixou o nível depois de preparada: o Confirmar recusa e nada é gravado", async () => {
      const p = cartao(await semana(), "repetido").acao;
      await autonomia("PUT", { tipo: "abrir_os", nivel: 1 });
      const antes = await prisma.ordemServico.count();
      const r = await confirmar(p.token);
      expect(r.status).toBe(403);
      expect(r.json.erro).toMatch(/só para mostrar/);
      expect(await prisma.ordemServico.count()).toBe(antes);
      await autonomia("PUT", { tipo: "abrir_os", nivel: 2 });
    });

    it("o chat também respeita o nível: preparar_os no nível 1 não propõe", async () => {
      await autonomia("PUT", { tipo: "abrir_os", nivel: 1 });
      const { executarFerramenta } = await import("@/lib/ia/ferramentas");
      const r: any = await executarFerramenta("preparar_os", { cliente: "Padaria", descricao: "Ar pingando", tecnico: "Rafael" }, await contexto());
      expect(r.dados.proposta).toBeUndefined();
      expect(r.dados.erro).toMatch(/só para mostrar/);
      await autonomia("PUT", { tipo: "abrir_os", nivel: 2 });
    });
  });

  describe("o Confirmar grava pelas rotas das telas", () => {
    it("renovar contrato: o fim novo, uma vez só", async () => {
      const p = cartao(await semana(), "contratos").acao;
      const r = await confirmar(p.token);
      expect(r.status, JSON.stringify(r.json)).toBe(200);
      const k = await prisma.contrato.findUnique({ where: { id: "k-e1" } });
      expect(k.dataFim.toISOString().slice(0, 10)).toBe(new Date(meiaNoite(diaDaqui(10)).getTime()).toISOString().slice(0, 10).replace(/^(\d{4})/, (a) => String(Number(a) + 1)));
      expect((await confirmar(p.token)).status).toBe(409);
      expect(await prisma.iaUso.count({ where: { origem: "chat_acao", empresaId: "e1" } })).toBeGreaterThan(0);
    });

    it("lembrete de cobrança: registra a cobrança e devolve o link do WhatsApp", async () => {
      const p = cartao(await semana(), "devendo").acao;
      const r = await confirmar(p.token);
      expect(r.status, JSON.stringify(r.json)).toBe(200);
      expect(r.json.feito.abrir).toMatchObject({ rotulo: "Abrir o WhatsApp", url: expect.stringMatching(/^https:\/\/wa\.me\/5511999998888\?text=/) });
      expect(await prisma.contaReceberEvento.count({ where: { contaReceberId: "cr-e1", tipo: "COBRANCA_ENVIADA" } })).toBe(1);
    });

    it("visita sem data: agenda no técnico livre", async () => {
      const p = cartao(await semana(), "agenda").acao;
      const r = await confirmar(p.token);
      expect(r.status, JSON.stringify(r.json)).toBe(200);
      const at = await prisma.atividadeOs.findUnique({ where: { id: "at-sem-data" } });
      expect(at.dataAgendada).not.toBeNull();
      expect(at.dataAgendada.getTime()).toBeGreaterThan(AGORA.getTime());
    });

    it("problema repetido: abre a OS com o equipamento", async () => {
      const p = cartao(await semana(), "repetido").acao;
      const r = await confirmar(p.token);
      expect(r.status, JSON.stringify(r.json)).toBe(200);
      const os = await prisma.ordemServico.findFirst({ where: { empresaId: "e1", descricao: { startsWith: "Verificar Split da recepção" } }, include: { atividades: { include: { equipamentos: true } } } });
      expect(os).not.toBeNull();
      expect(os.prioridade).toBe("ALTA");
      expect(os.atividades.flatMap((a: any) => a.equipamentos.map((x: any) => x.equipamentoId))).toEqual(["eq-e1"]);
    });

    it("faturamento do mês: gera a fatura do que estava pronto, e o cartão zera", async () => {
      const p = cartao(await semana(), "faturamento").acao;
      const antes = await prisma.medicao.count({ where: { empresaId: "e1" } });
      const r = await confirmar(p.token);
      expect(r.status, JSON.stringify(r.json)).toBe(200);
      expect(r.json.feito.texto).toMatch(/fatura/i);
      expect(await prisma.medicao.count({ where: { empresaId: "e1" } })).toBe(antes + 1);
      expect(await prisma.medicao.count({ where: { empresaId: OUTRA } })).toBe(0);
      expect(cartao(await semana(), "faturamento")).toMatchObject({ numero: 0, acao: null });
    });

    it("OS do PMOC: cria o que falta, e o cartão zera", async () => {
      const antes = await prisma.pmocExecucao.count({ where: { pmocId: "p-e1", ordemServicoId: { not: null } } });
      const p = cartao(await semana(), "pmoc").acao;
      const r = await confirmar(p.token);
      expect(r.status, JSON.stringify(r.json)).toBe(200);
      expect(await prisma.pmocExecucao.count({ where: { pmocId: "p-e1", ordemServicoId: { not: null } } })).toBeGreaterThan(antes);
      expect(cartao(await semana(), "pmoc")).toMatchObject({ numero: 0, acao: null });
      expect(await prisma.ordemServico.count({ where: { empresaId: OUTRA } })).toBe(2);
    });

    it("selo de outra empresa: recusado", async () => {
      entrar(OUTRA, "u2");
      const p = cartao(await semana(), "faturamento").acao;
      entrar();
      expect((await confirmar(p.token)).status).toBe(400);
    });
  });

  describe("registro, rotina e sem o SQL", () => {
    it("a leitura pela rota entra em ia_uso uma vez por hora, sem pergunta ao modelo", async () => {
      const mod = await import("@/app/api/ia/semana/route");
      const { usoIADoMes } = await import("@/lib/ia/uso-server");
      const perguntasAntes = (await usoIADoMes("e1")).perguntas;
      const antes = await prisma.iaUso.count({ where: { origem: "sua_semana" } });
      expect((await mod.GET()).status).toBe(200);
      expect((await mod.GET()).status).toBe(200);
      const usos = await prisma.iaUso.findMany({ where: { origem: "sua_semana" } });
      expect(usos.length).toBe(antes + 1);
      expect(usos.at(-1)).toMatchObject({ empresaId: "e1", usuarioId: "u1", modelo: "regra", sucesso: true });
      expect(usos.at(-1).pergunta).toMatch(/^Sua semana: PMOC \d+ · contratos/);
      // a leitura não conta como pergunta no uso do mês
      expect((await usoIADoMes("e1")).perguntas).toBe(perguntasAntes);
    });

    it("módulo desligado: a rota de Sua semana responde 403", async () => {
      await prisma.empresaModulo.updateMany({ where: { empresaId: "e1", modulo: "frivoIa" }, data: { ativo: false } });
      const { esquecerModulos } = await import("@/lib/modulos/servidor");
      esquecerModulos("e1");
      const mod = await import("@/app/api/ia/semana/route");
      expect((await mod.GET()).status).toBe(403);
      await prisma.empresaModulo.updateMany({ where: { empresaId: "e1", modulo: "frivoIa" }, data: { ativo: true } });
      esquecerModulos("e1");
    });

    it("rotina do nível 3: só com o segredo; roda em nome de quem ligou e para se a pessoa perde a permissão", async () => {
      const cron = await import("@/app/api/cron/ia-autonomia/route");
      expect((await cron.GET(new NextRequest("http://localhost/api/cron/ia-autonomia"))).status).toBe(401);
      // A outra empresa no nível 3, com um item novo para gerar
      entrar(OUTRA, "u2");
      expect((await autonomia("PUT", { tipo: "gerar_os_pmoc", nivel: 3 })).status).toBe(200);
      const res = await cron.GET(new NextRequest("http://localhost/api/cron/ia-autonomia", { headers: { authorization: "Bearer segredo-do-cron" } }));
      const j = await res.json();
      expect(res.status).toBe(200);
      expect(j).toMatchObject({ ok: true, empresas: 1 });
      expect(j.criadas).toBeGreaterThan(0);
      expect(await prisma.iaUso.findFirst({ where: { empresaId: OUTRA, origem: "ia_automatica" } })).toMatchObject({ usuarioId: "u2", modelo: "rotina" });
      expect(await prisma.pmocExecucao.count({ where: { pmocId: "p-e1", ordemServico: { criadoPorId: "u2" } } })).toBe(0);
      // Sua semana conta o que a rotina fez
      expect(cartao(await semana(), "pmoc").feito).toMatch(/pela rotina em/);
      // quem ligou virou técnico: a rotina para
      await prisma.usuario.update({ where: { id: "u2" }, data: { role: "TECNICO" } });
      const { rodarAutonomiaNivel3 } = await import("@/lib/ia/autonomia-rotina-server");
      expect((await rodarAutonomiaNivel3()).puladas).toEqual([{ empresaId: OUTRA, motivo: "quem ligou não pode mais" }]);
      await prisma.usuario.update({ where: { id: "u2" }, data: { role: "ADMIN" } });
    });

    it("sem a tabela (SQL não aplicado): valem os padrões e a gravação avisa", async () => {
      await prisma.$executeRawUnsafe("DROP TABLE ia_autonomia");
      const { autonomiaDaEmpresa } = await import("@/lib/ia/autonomia-server");
      const a = await autonomiaDaEmpresa("e1");
      expect(a.semTabela).toBe(true);
      expect(Object.values(a.niveis).every((n) => n === 2)).toBe(true);
      expect((await autonomia("PUT", { tipo: "abrir_os", nivel: 1 })).status).toBe(503);
      const cs = await semana();
      expect(cs.length).toBe(6);
      expect(cs.every((c: any) => !c.erro)).toBe(true);
    });
  });
});
