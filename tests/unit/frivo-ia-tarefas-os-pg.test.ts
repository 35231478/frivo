/**
 * Frivo IA, tarefas pelo chat, grupo 2 (OS e agenda), no PostgreSQL real. Uma prova por tarefa de
 * docs/frivo-ia/tarefas-pelo-chat.csv, com as três falas (escritório, erro de digitação e voz):
 *  1. a fala entra pelo chat (responderPergunta) com o modelo simulado, que passa o nome do jeito que a pessoa disse;
 *  2. o texto da resposta, os links e o cartão são conferidos contra o banco, e nada foi gravado;
 *  3. o Confirmar (POST /api/ia/acoes) grava pela rota da tela, e o banco é conferido depois.
 *   PG_TESTE_URL="postgresql://…" npx vitest run tests/unit/frivo-ia-tarefas-os-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais, type Permissoes } from "@/lib/permissoes";
import type { PropostaIA } from "@/lib/ia/proposta";
import { AGORA, PESSOAS, ctxDe, hora, semear, type Persona } from "./helpers/prova-ia/semente";
import { semearOperacao } from "./helpers/prova-ia/semente-operacao";
import { modeloSimulado } from "./helpers/prova-ia/modelo-simulado";
import { numero, tarefasDoCsv, trecho } from "./helpers/prova-ia/falas";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_ia_tarefas_os_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000, hookTimeout: 180_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
// O dia da semana e a hora do teste não mudam o que sai
vi.mock("@/lib/mensagens/horario", async (real) => ({ ...(await real<typeof import("@/lib/mensagens/horario")>()), diaDaSemanaBR: () => 3, diaDeMensagem: () => true, horarioDeMensagem: () => true }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));

const limpa = (s: string) => s.replace(/\u00a0/g, " ");
/** O dia que a pessoa disse, contado de terça, 15/12/2026 (é a conta que o modelo faz) */
function quando(fala: string): string {
  const d = trecho(fala, /(amanha|quarta|quinta|se[sx]ta)/);
  return ({ amanha: "2026-12-16", quarta: "2026-12-16", quinta: "2026-12-17", sexta: "2026-12-18", sesta: "2026-12-18" } as Record<string, string>)[d];
}
const horas = (fala: string) => `${String(numero(fala, /as (\d{1,2})/)).padStart(2, "0")}:00`;
const daOs = (fala: string) => `OS-${numero(fala, /os[- ]?(\d+)/)}`;

describe.skipIf(!URL_PG)("Frivo IA, tarefas pelo chat: OS e agenda (PostgreSQL real)", () => {
  let prisma: any;
  const segredoAntes = process.env.AUTH_SECRET;
  const TAREFAS = new Map(tarefasDoCsv().map((x) => [x.numero, x]));
  const falas = (n: string) => TAREFAS.get(n)!.falas;

  const entrar = (p: Persona, permissoes: Permissoes = PESSOAS[p].permissoes, empresaId = "e1", id = PESSOAS[p].usuarioId) => {
    sessao.atual = { user: { id, name: PESSOAS[p].nome, email: "x@x.exemplo", empresaId, role: PESSOAS[p].role, permissoes } };
  };
  const foto = async () => JSON.stringify(await Promise.all([
    prisma.ordemServico.findMany({ orderBy: { id: "asc" } }), prisma.atividadeOs.findMany({ orderBy: { id: "asc" } }), prisma.atividadeTecnico.findMany({ orderBy: [{ atividadeId: "asc" }, { tecnicoId: "asc" }] }),
    prisma.osComentario.findMany({ orderBy: { id: "asc" } }), prisma.osHistorico.findMany({ orderBy: { id: "asc" } }), prisma.pmocExecucao.findMany({ orderBy: { id: "asc" } }),
  ]));
  async function perguntar(pergunta: string, ferramenta: string, entrada: Record<string, unknown>, quem: Persona = "gestor", ctx = ctxDe(quem), historico: { papel: "usuario" | "assistente"; texto: string }[] = []) {
    const { responderPergunta } = await import("@/lib/ia/assistente");
    const { cliente, pedidos } = modeloSimulado([{ ferramenta, entrada }]);
    const r = await responderPergunta({ pergunta, ctx, cliente, historico });
    expect(JSON.stringify(r)).not.toContain("SIGILOSO");
    return { ...r, texto: limpa(r.resposta), pedidos };
  }
  async function confirmar(token: string) {
    const mod = await import("@/app/api/ia/acoes/route");
    const res = await mod.POST(new NextRequest("http://localhost/api/ia/acoes", { method: "POST", body: JSON.stringify({ token }), headers: { "content-type": "application/json" } }));
    const json = await res.json().catch(() => null);
    return { status: res.status, json, texto: limpa(json?.feito?.texto ?? json?.erro ?? ""), href: json?.feito?.href };
  }
  /** As três falas têm de dar no MESMO cartão (fora a linha que copia as palavras da pessoa), sem gravar nada */
  async function preparar(tarefa: string, ferramenta: string, entrada: (fala: string) => Record<string, unknown>, titulo: string, copia = /^$/): Promise<PropostaIA> {
    const antes = await foto();
    const cartoes: PropostaIA[] = [];
    for (const f of falas(tarefa)) {
      const r = await perguntar(f.texto, ferramenta, entrada(f.texto));
      expect(r.texto, `${f.jeito}: ${f.texto}`).toBe(`Preparei: ${titulo}. O cartão está abaixo para conferir e confirmar.`);
      expect(r.propostas).toHaveLength(1);
      expect(JSON.stringify(r.pedidos)).not.toContain(r.propostas![0].token);
      cartoes.push(r.propostas![0]);
    }
    const semCopia = (p: PropostaIA) => p.linhas.filter((l) => !copia.test(l));
    for (const c of cartoes) expect(semCopia(c)).toEqual(semCopia(cartoes[0]));
    expect(await foto()).toBe(antes);
    return cartoes[0];
  }
  /** As três falas de uma consulta: o mesmo texto e os mesmos links, sem gravar nada */
  async function consultar(tarefa: string, ferramenta: string, entrada: (fala: string) => Record<string, unknown>, quem: Persona = "gestor") {
    const antes = await foto();
    const respostas = [];
    for (const f of falas(tarefa)) respostas.push(await perguntar(f.texto, ferramenta, entrada(f.texto), quem));
    for (const r of respostas) {
      expect(r.texto).toBe(respostas[0].texto);
      expect(r.propostas ?? []).toEqual([]);
    }
    expect(await foto()).toBe(antes);
    const r = respostas[0];
    return { texto: r.texto, listas: r.listas ?? [], links: (r.listas ?? []).flatMap((l: any) => [l.href, ...l.itens.map((i: any) => i.href)]) };
  }
  const visita = (id: string) => prisma.atividadeOs.findUnique({ where: { id }, include: { tecnicosEquipe: true } });
  const historico = (osId: string) => prisma.osHistorico.findMany({ where: { ordemServicoId: osId }, orderBy: { criadoEm: "asc" } }).then((l: any[]) => l.map((h) => `${h.acao}: ${h.detalhes}`));

  beforeAll(async () => {
    process.env.AUTH_SECRET = "segredo-de-teste";
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    prisma = (await import("@/lib/prisma")).prisma;
    // A ordem de um banco que ignora o espaço (o da CI): nela, Rafaela Souza vem antes de Rafael Lima. A resposta não pode depender disso
    await prisma.$executeRawUnsafe(`CREATE COLLATION "${SCHEMA}".ignora_espaco (provider = icu, locale = 'pt-u-ka-shifted')`);
    await prisma.$executeRawUnsafe(`ALTER TABLE "${SCHEMA}".tecnicos ALTER COLUMN nome TYPE text COLLATE "${SCHEMA}".ignora_espaco`);
    await import("@/app/api/ia/acoes/route");
  });
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: AGORA });
    await prisma.$executeRawUnsafe(`TRUNCATE "${SCHEMA}".empresas CASCADE`);
    await semear(prisma);
    await semearOperacao(prisma);
    entrar("gestor");
  });
  afterAll(async () => {
    vi.useRealTimers();
    if (segredoAntes === undefined) delete process.env.AUTH_SECRET; else process.env.AUTH_SECRET = segredoAntes;
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`).catch(() => {});
    await prisma?.$disconnect();
  });

  /* ───────── o que grava, pelo cartão ───────── */

  it("31: abrir uma OS com técnico, dia e hora; o tipo que não foi dito fica em branco no cartão", async () => {
    const entrada = (f: string) => ({
      cliente: trecho(f, /para a (padaria sao joao)|(?:pra) (padaria sao joao)/.test(f) ? /(padaria sao joao)/ : /(padaria sao joao)/), descricao: "Câmara fria sem gelar",
      tecnico: trecho(f, /o (rafael lima) vai/), data: quando(f), hora: horas(f),
    });
    const semTipo = await preparar("31", "preparar_os", entrada, "Nova OS");
    expect(semTipo.linhas).toContain("Tipo de OS: não informado");
    const fala = falas("31")[0].texto;
    const c = await perguntar("corretiva", "preparar_os", { ...entrada(fala), tipo: "corretiva" }, "gestor", undefined, [{ papel: "usuario", texto: fala }, { papel: "assistente", texto: "Preparei: Nova OS. O cartão está abaixo para conferir e confirmar." }]);
    expect(c.texto).toBe("Preparei: Nova OS. O cartão está abaixo para conferir e confirmar.");
    const p = c.propostas![0];
    expect(p.linhas).toEqual(["Cliente: Padaria São João", "Local: Loja Centro", "Tipo de OS: Corretiva", "Serviço: Câmara fria sem gelar", "Quem executa: Rafael Lima", "Quando: 16/12 às 09:00", "Prioridade: Normal"]);
    const r = await confirmar(p.token);
    expect(r.status, r.texto).toBe(200);
    const nova = await prisma.ordemServico.findFirst({ where: { empresaId: "e1", descricao: "Câmara fria sem gelar" }, include: { atividades: true } });
    expect(r.texto).toBe(`${nova.numero} aberta.`);
    expect(r.href).toBe(`/ordens/${nova.id}`);
    expect([nova.clienteId, nova.unidadeId, nova.atividades.length, nova.atividades[0].tecnicoId, nova.atividades[0].dataAgendada.toISOString()]).toEqual(["c2", "un2", 1, "t1", hora("2026-12-16T09:00").toISOString()]);
  });

  it("32: passar a visita para outro dia", async () => {
    const p = await preparar("32", "preparar_agendamento", (f) => ({ os: daOs(f), data: quando(f), hora: horas(f) }), "Agendar visita");
    expect(p.linhas).toEqual(["OS: OS-105, Escola Horizonte", "Visita: Preventiva", "Quem executa: Ana Costa", "Quando: 18/12 às 14:00 (antes: 16/12 às 08:00)"]);
    const r = await confirmar(p.token);
    expect([r.status, r.texto]).toEqual([200, "Visita da OS-105 agendada para 18/12 às 14:00."]);
    expect((await visita("a105")).dataAgendada.toISOString()).toBe(hora("2026-12-18T14:00").toISOString());
  });

  it("33: trocar quem vai, sem dizer de novo o dia e a hora", async () => {
    const p = await preparar("33", "preparar_troca_tecnico", (f) => ({ os: daOs(f), tecnico: trecho(f, /(bruno)/) }), "Trocar técnico da visita");
    expect(p.linhas).toEqual(["OS: OS-106, Bom Preço", "Visita: Preventiva, 17/12 às 14:00", "Quem executa: Bruno Teixeira (antes: Rafael Lima)"]);
    expect(p.avisos).toEqual([]);
    expect(p.registros).toEqual([{ rotulo: "OS-106", href: "/ordens/o106" }]);
    const r = await confirmar(p.token);
    expect([r.status, r.texto, r.href]).toEqual([200, "Visita da OS-106 de 17/12 às 14:00 com Bruno Teixeira.", "/ordens/o106"]);
    const v = await visita("a106");
    expect([v.tecnicoId, v.tecnicosEquipe.length, v.status, v.dataAgendada.toISOString()]).toEqual(["t4", 0, "AGENDADA", hora("2026-12-17T14:00").toISOString()]);
    const h = await historico("o106");
    expect(h).toContain("Frivo IA: Visita da OS-106 de 17/12 às 14:00 com Bruno Teixeira. Pelo chat do Frivo IA, com confirmação na tela.");
    // O mesmo cartão não grava duas vezes
    expect((await confirmar(p.token)).status).toBe(409);
  });

  it("47: gerar as OS do PMOC: o cartão diz quantas são deste mês e até quando vai", async () => {
    const p = await preparar("47", "preparar_os_pmoc", () => ({}), "Gerar as OS do PMOC");
    expect(p.linhas).toEqual(["PMOC Bom Preço: 3 OS", "OS a gerar: 3 (1 neste mês)", "Período: de 18/12/2026 a 18/02/2027"]);
    expect(p.avisos).toEqual(["O cronograma gera todas as OS que faltam até o fim do plano, não só as deste mês."]);
    expect(p.registros).toEqual([{ rotulo: "PMOC Bom Preço", href: "/pmoc/pm3" }]);
    const antes = await prisma.ordemServico.count({ where: { empresaId: "e1" } });
    const r = await confirmar(p.token);
    expect([r.status, r.texto, r.href]).toEqual([200, "3 OS do PMOC geradas.", "/pmoc/pm3"]);
    expect(await prisma.ordemServico.count({ where: { empresaId: "e1" } })).toBe(antes + 3);
    const ex = await prisma.pmocExecucao.findMany({ where: { pmocId: "pm3" }, orderBy: { dataPrevista: "asc" } });
    expect(ex.map((x: any) => x.dataPrevista.toISOString().slice(0, 10))).toEqual(["2026-12-18", "2027-01-18", "2027-02-18"]);
    // Em dia: não há o que preparar
    const de_novo = await perguntar(falas("47")[0].texto, "preparar_os_pmoc", {});
    expect(de_novo.texto).toBe("Não deu para preparar: Nada a gerar: os cronogramas do PMOC estão em dia.");
  });

  it("48: marcar mais uma visita na OS, com o serviço e o tipo da última", async () => {
    const p = await preparar("48", "preparar_visita", (f) => ({ os: daOs(f), tecnico: trecho(f, /o (bruno) vai/), data: quando(f), hora: horas(f) }), "Nova visita");
    expect(p.linhas).toEqual(["OS: OS-103, Hospital Santa Clara", "Visita: Corretiva", "Tipo: Corretiva", "Quando: 17/12 às 08:00", "Quem executa: Bruno Teixeira"]);
    expect(p.avisos).toEqual(["A OS já tem visita: 15/12 às 08:00, Rafael Lima.", "A visita entra sem equipamento marcado. A escolha é na tela da OS."]);
    const r = await confirmar(p.token);
    expect([r.status, r.texto]).toEqual([200, "Visita da OS-103 marcada para 17/12 às 08:00, com Bruno Teixeira."]);
    const v = await prisma.atividadeOs.findMany({ where: { ordemServicoId: "o103", id: { not: "a103" } } });
    expect(v).toHaveLength(1);
    expect([v[0].tecnicoId, v[0].titulo, v[0].tipoOsId, v[0].status, v[0].dataAgendada.toISOString()]).toEqual(["t4", "Corretiva", "tp2", "AGENDADA", hora("2026-12-17T08:00").toISOString()]);
    expect((await visita("a103")).status).toBe("EM_ANDAMENTO");
  });

  it("49: cancelar a visita, com o motivo no histórico; a OS continua", async () => {
    const p = await preparar("49", "preparar_cancelamento_visita", (f) => ({ os: daOs(f), motivo: trecho(f, /\d+ ?,? ?(a escola vai .+)/) }), "Cancelar visita", /^Motivo/);
    expect(p.linhas).toEqual(["OS: OS-105, Escola Horizonte", "Visita: Preventiva, 16/12 às 08:00", "Quem iria: Ana Costa", "Situação: Cancelada (antes: Agendada)", "Motivo: a escola vai fechar"]);
    expect(p.avisos).toEqual(["A OS continua aberta, sem nenhuma visita marcada."]);
    const r = await confirmar(p.token);
    const os = await prisma.ordemServico.findUnique({ where: { id: "o105" } });
    expect([r.status, r.texto]).toEqual([200, "Visita da OS-105 de 16/12 às 08:00 cancelada. A OS passou para Aberta."]);
    expect([(await visita("a105")).status, os.status]).toEqual(["CANCELADA", "ABERTA"]);
    expect((await historico("o105")).join("\n")).toContain("Motivo: a escola vai fechar.");
  });

  it("50: mudar a prioridade", async () => {
    const p = await preparar("50", "preparar_ajuste_os", (f) => ({ os: daOs(f), prioridade: /ur[gj]ente/.test(f) ? "URGENTE" : "" }), "Editar prioridade");
    expect(p.linhas).toEqual(["OS: OS-112, Escola Horizonte", "Serviço: Ar da sala 5 desligando sozinho", "Prioridade: Urgente (antes: Normal)"]);
    const r = await confirmar(p.token);
    expect([r.status, r.texto]).toEqual([200, "OS-112 com prioridade Urgente."]);
    expect((await prisma.ordemServico.findUnique({ where: { id: "o112" } })).prioridade).toBe("URGENTE");
    expect((await perguntar(falas("50")[0].texto, "preparar_ajuste_os", { os: "112", prioridade: "URGENTE" })).texto).toBe("Não deu para preparar: A OS-112 já está assim: nada a mudar.");
  });

  it("51: comentário na conversa interna da OS; o cliente não recebe nada", async () => {
    const p = await preparar("51", "preparar_comentario", (f) => ({ os: daOs(f), texto: trecho(f, /q(?:ue)? (a pe[a-z]+ chega quarta)/) }), "Novo comentário na OS", /^Comentário/);
    expect(p.linhas).toEqual(["OS: OS-104, Padaria São João", "Comentário: a peca chega quarta"]);
    expect(p.avisos).toEqual(["Conversa interna: quem está na OS recebe o aviso e o cliente não vê."]);
    const r = await confirmar(p.token);
    expect([r.status, r.texto, r.href]).toEqual([200, "Comentário gravado na OS-104.", "/ordens/o104"]);
    const c = await prisma.osComentario.findMany({ where: { ordemServicoId: "o104" } });
    expect(c.map((x: any) => [x.texto, x.origem, x.usuarioId, x.canal])).toEqual([["a peca chega quarta", "ESCRITORIO", "u-gestor", "PRINCIPAL"]]);
  });

  /* ───────── o que só responde ───────── */

  it("a ordem dos técnicos não depende do banco", async () => {
    const doBanco = await prisma.tecnico.findMany({ where: { empresaId: "e1", nome: { startsWith: "Rafa" } }, orderBy: { nome: "asc" }, select: { nome: true } });
    expect(doBanco.map((x: any) => x.nome)).toEqual(["Rafaela Souza", "Rafael Lima"]);
    const { acharTecnicosIA } = await import("@/lib/ia/nomes-server");
    expect((await acharTecnicosIA("Rafa", "e1")).map((x) => x.nome)).toEqual(["Rafael Lima", "Rafaela Souza"]);
    expect((await acharTecnicosIA("Rafa", "e1", { take: 1 })).map((x) => x.nome)).toEqual(["Rafael Lima"]);
  });

  it("34: quem está livre amanhã, com quem tem visita e quem está fora", async () => {
    const r = await consultar("34", "tecnicos_livres", (f) => ({ dia: quando(f) }));
    // No banco: em 16/12 só a Ana tem visita; Carla está de férias e Davi não trabalha na quarta
    expect(r.texto).toContain("Livres em 16/12/2026: 3 técnicos.");
    expect(r.listas[0].itens.map((i: any) => i.rotulo)).toEqual(["Bruno Teixeira", "Rafael Lima", "Rafaela Souza"]);
    expect(r.listas[1].itens).toEqual([{ rotulo: "Ana Costa", detalhe: "1 visita: 08:00 · OS-105", href: "/ordens/o105" }]);
    expect(r.texto).toContain("foraDoDia: Carla Dias (férias); Davi Luz (não trabalha no dia)");
    expect(r.links).toContain("/linha-do-tempo?dia=2026-12-16");
    // Com uma visita nova, sai da lista: o número vem do banco
    await prisma.atividadeOs.update({ where: { id: "a106" }, data: { dataAgendada: hora("2026-12-16T14:00") } });
    expect((await consultar("34", "tecnicos_livres", (f) => ({ dia: quando(f) }))).texto).toContain("Livres em 16/12/2026: 2 técnicos.");
  });

  it("35: a agenda da semana por técnico", async () => {
    const r = await consultar("35", "agenda_semana", () => ({ semana: "atual" }));
    const n = await prisma.atividadeOs.count({ where: { empresaId: "e1", dataAgendada: { gte: hora("2026-12-14T00:00"), lt: hora("2026-12-21T00:00") } } });
    expect(n).toBe(4); // a visita da OS-107 (11/12) é da semana passada
    expect(r.texto).toContain(`${n} atividades`);
    expect(r.links.some((l: string) => l.startsWith("/linha-do-tempo?dia=2026-12-14") || l.startsWith("/ordens/"))).toBe(true);
  });

  it("36: as OS atrasadas, uma a uma, com o link", async () => {
    const r = await consultar("36", "listar_os", () => ({ apenasAtrasadas: true }));
    expect(r.listas[0]).toMatchObject({ titulo: "OS atrasadas", href: "/ordens?prazo=atrasadas&periodo=todos", quantidade: 2 });
    expect(r.listas[0].itens.map((i: any) => [i.rotulo, i.detalhe, i.href]).sort()).toEqual([
      ["OS-104 · Padaria São João", "Aguardando Peça · prazo 10/12/2026", "/ordens/o104"],
      ["OS-108 · Condomínio Jardim das Flores", "Aberta · prazo 12/12/2026", "/ordens/o108"],
    ]);
    // O resumo do período traz o mesmo número, com as mesmas OS
    const resumo = await perguntar("resumo da semana", "resumo_periodo", { periodo: "semana" });
    expect(resumo.listas![0]).toMatchObject({ quantidade: 2 });
  });

  it("37: o que falta conferir, com os números do painel de Pendências", async () => {
    const r = await consultar("37", "falta_conferir", () => ({}), "dono");
    const { contarSino } = await import("@/lib/alertas/sino-server");
    const { escopoDoSino } = await import("@/lib/alertas/sino");
    const { painelDePendencias } = await import("@/lib/alertas/pendencias");
    const escopo = escopoDoSino({ permissoes: permissoesTotais(), role: "ADMIN", restrito: false });
    const quem = { id: "u-dono", role: "ADMIN", permissoes: permissoesTotais() };
    const painel = painelDePendencias(await contarSino({ empresaId: "e1", usuarioId: "u-dono", escopo, filtroTecnico: {}, quem, agora: AGORA, painel: true }), escopo).flatMap((a) => a.itens);
    const itens = r.listas[0].itens;
    expect(itens.length).toBeGreaterThan(1);
    for (const i of itens) expect(painel.find((x) => x.rotulo === i.rotulo)).toMatchObject({ valor: Number(i.detalhe!.split(" ")[0]), href: i.href });
    expect(itens.map((i: any) => i.rotulo)).toEqual(expect.arrayContaining(["OS a conferir", "Despesas de campo a aprovar"]));
    expect(r.listas[1].itens).toEqual([{ rotulo: "OS-107 · Restaurante Sabor da Terra", detalhe: "concluída em 11/12/2026 · Rafaela Souza", href: "/ordens/o107?conferir=1" }]);
    // O supervisor de fábrica aprova despesa de campo (#2257) e vê o número dela; sem essa permissão nem o Financeiro, não vê
    expect((await consultar("37", "falta_conferir", () => ({}))).texto).toContain("Despesas de campo a aprovar");
    const gestor = PESSOAS.gestor.permissoes as any;
    const semAprovar = { ...ctxDe("gestor"), permissoes: { ...gestor, equipes: { ...gestor.equipes, aprovarDespesas: false } } as Permissoes };
    const texto = (await perguntar(falas("37")[0].texto, "falta_conferir", {}, "gestor", semAprovar)).texto;
    expect(texto).toContain("OS a conferir");
    expect(texto).not.toContain("Despesas de campo");
  });

  it("38: o histórico do equipamento, do jeito que a pessoa chama", async () => {
    const r = await consultar("38", "historico_equipamento", (f) => ({ equipamento: trecho(f, /n[oa] (split.*)$/).replace(/\?$/, "") }));
    expect(r.listas[0]).toMatchObject({ href: "/equipamentos/eq2", quantidade: 3 });
    expect(r.listas[0].itens.map((i: any) => i.href)).toEqual(["/ordens/o103", "/ordens/o102", "/ordens/o101"]);
    expect(r.listas[0].itens[1]).toMatchObject({ rotulo: "OS-102 · Corretiva", detalhe: expect.stringContaining("28/11/2026 · Concluída · Rafaela Souza · Trocado o capacitor e refeita a solda") });
    const varios = await perguntar("o que já foi feito no split do hospital?", "historico_equipamento", { equipamento: "split do hospital" });
    expect(varios.texto).toContain("Há mais de um equipamento parecido");
    expect(varios.listas![0].itens.map((i: any) => i.href).sort()).toEqual(["/equipamentos/eq1", "/equipamentos/eq2"]);
  });

  it("52: a situação da OS, com o link dela e do equipamento", async () => {
    const r = await consultar("52", "consultar_os", (f) => ({ numero: daOs(f) }));
    expect(r.texto).toContain("status: EM_ANDAMENTO");
    expect(r.texto).toContain("cliente: Hospital Santa Clara");
    expect(r.links).toEqual(["/ordens/o103", "/equipamentos/eq2"]);
  });

  it("53: os dados do laudo, só o que está na OS", async () => {
    const r = await consultar("53", "dados_laudo_os", (f) => ({ numero: daOs(f) }));
    expect(r.texto).toContain("cliente: Restaurante Sabor da Terra");
    expect(r.texto).toContain("Instalação");
    expect(r.links).toEqual(["/ordens/o107", "/equipamentos/eq6"]);
  });

  it("57: a garantia do equipamento, com erro de digitação no nome", async () => {
    const r = await consultar("57", "buscar_equipamento", (f) => ({ termo: trecho(f, /o (cas.+) (?:ta|esta) na/) }));
    expect(r.texto).toContain("garantia até 01/03/2027");
    expect(r.links).toEqual(["/equipamentos/eq6", "/equipamentos/eq6"]);
  });

  it("59: o PMOC vencendo e o vencido", async () => {
    const r = await consultar("59", "pendencias_pmoc", () => ({}));
    expect(r.texto).toContain("PMOC Hospital Santa Clara");
    expect(r.links.some((l: string) => l.startsWith("/pmoc"))).toBe(true);
  });

  it("60: as solicitações do cliente que esperam resposta, sem o telefone de quem pediu", async () => {
    const r = await consultar("60", "chamados_do_cliente", () => ({}));
    expect(r.texto).toContain("Solicitações de clientes: 2 solicitações.");
    expect(r.listas[0].itens.map((i: any) => [i.rotulo, i.detalhe, i.href])).toEqual([
      ["OS-114 · Restaurante Sabor da Terra", "QR Code · chegou 14/12/2026 17:40 · Salão · Cassete pingando no salão", "/ordens/o114"],
      ["OS-113 · Clínica Sorriso Feliz", "Portal · chegou 15/12/2026 08:20 · Consultório · Ar da recepção com cheiro forte", "/ordens/o113"],
    ]);
    expect(r.texto).not.toContain("98888");
    await prisma.ordemServico.updateMany({ where: { id: { in: ["o113", "o114"] } }, data: { status: "AGENDADA" } });
    expect((await perguntar("tem chamado novo?", "chamados_do_cliente", {})).texto).toBe("Não encontrei. Nenhuma solicitação de cliente esperando resposta.");
  });

  /* ───────── o que não vira cartão ───────── */

  describe("o que não vira cartão", () => {
    const pede = async (fala: string, ferramenta: string, entrada: Record<string, unknown>) => {
      const antes = await foto();
      const r = await perguntar(fala, ferramenta, entrada);
      expect(r.propostas ?? []).toEqual([]);
      expect(await foto()).toBe(antes);
      return r.texto;
    };
    it("OS com duas visitas: pergunta qual; com o dia dito, prepara a certa", async () => {
      expect(await pede("cancela a visita da OS-110", "preparar_cancelamento_visita", { os: "OS-110" })).toContain("Há mais de uma visita parecida: 21/12 às 08:00, Rafael Lima; 23/12 às 08:00, Ana Costa. Qual delas?");
      expect(await pede("passa a visita da OS-110 pro dia 28 às 9", "preparar_agendamento", { os: "OS-110", data: "2026-12-28", hora: "09:00" })).toContain("Qual delas?");
      const r = await perguntar("cancela a visita da OS-110 do dia 23", "preparar_cancelamento_visita", { os: "OS-110", dia: "2026-12-23" });
      expect(r.propostas![0].linhas).toContain("Visita: Preventiva, 23/12 às 08:00");
      const a = await perguntar("passa a visita da OS-110 do dia 23 pro dia 28 às 9", "preparar_agendamento", { os: "OS-110", visita: "2026-12-23", data: "2026-12-28", hora: "09:00" });
      expect(a.propostas![0].linhas).toContain("Quando: 28/12 às 09:00 (antes: 23/12 às 08:00)");
    });
    it("OS sem visita por fazer: agendar é marcar a visita que falta", async () => {
      const r = await perguntar("agenda a OS-108 pra Ana na quinta às 14h", "preparar_agendamento", { os: "108", tecnico: "Ana", data: "2026-12-17", hora: "14:00" });
      expect([r.propostas![0].tipo, r.propostas![0].titulo]).toEqual(["nova_visita", "Nova visita"]);
      expect((await confirmar(r.propostas![0].token)).status).toBe(200);
      expect(await prisma.atividadeOs.findMany({ where: { ordemServicoId: "o108" }, select: { tecnicoId: true, status: true } })).toEqual([{ tecnicoId: "t3", status: "AGENDADA" }]);
      expect(await pede("agenda a OS-104 na quinta às 14h", "preparar_agendamento", { os: "104", data: "2026-12-17", hora: "14:00" })).toContain("falta quem executa");
    });
    it("visita em dupla: pergunta quem sai; o outro continua", async () => {
      expect(await pede("troca o técnico da OS-109, vai o Bruno", "preparar_troca_tecnico", { os: "OS-109", tecnico: "Bruno" })).toBe("Para preparar, falta quem sai da visita (Rafaela Souza ou Ana Costa). Pode informar?");
      const r = await perguntar("troca a Ana pelo Bruno na OS-109", "preparar_troca_tecnico", { os: "OS-109", tecnico: "Bruno", sai: "Ana" });
      expect(r.propostas![0].linhas).toEqual(expect.arrayContaining(["Entra: Bruno Teixeira", "Sai: Ana Costa", "Continua: Rafaela Souza"]));
      expect((await confirmar(r.propostas![0].token)).status).toBe(200);
      const v = await visita("a109");
      expect([v.tecnicoId, v.tecnicosEquipe.map((x: any) => x.tecnicoId)]).toEqual(["t2", ["t4"]]);
    });
    it("nome com dois técnicos, técnico inativo, quem já está na visita", async () => {
      expect(await pede("troca o técnico da OS-105, vai o Rafa", "preparar_troca_tecnico", { os: "105", tecnico: "Rafa" })).toContain("Há mais de um técnico parecido: Rafael Lima; Rafaela Souza");
      expect(await pede("troca o técnico da OS-105, vai o Joaquim", "preparar_troca_tecnico", { os: "105", tecnico: "Joaquim" })).toContain("Nenhum técnico ativo encontrado");
      expect(await pede("troca o técnico da OS-105, vai a Ana", "preparar_troca_tecnico", { os: "105", tecnico: "Ana Costa" })).toContain("Ana Costa já está na visita de 16/12 às 08:00.");
    });
    it("sem a competência no tipo da OS: o motivo aparece antes do cartão", async () => {
      expect(await pede("marca mais uma visita na OS-103, a Ana vai quinta às 8", "preparar_visita", { os: "103", tecnico: "Ana", data: "2026-12-17", hora: "08:00" })).toBe("Não deu para preparar: Sem competência neste tipo de OS: Ana Costa.");
    });
    it("visita que já começou, OS concluída, cancelada ou que não existe", async () => {
      expect(await pede("cancela a visita da OS-103", "preparar_cancelamento_visita", { os: "103" })).toContain("A visita da OS-103 já começou. A mudança é pela tela da OS.");
      expect(await pede("marca mais uma visita na OS-107, o Bruno vai quinta às 8", "preparar_visita", { os: "107", tecnico: "Bruno", data: "2026-12-17", hora: "08:00" })).toContain("A OS-107 está concluída. Para uma visita nova, reabra pela tela da OS.");
      expect(await pede("anota na OS-111 que o cliente desistiu", "preparar_comentario", { os: "111", texto: "o cliente desistiu" })).toContain("A OS-111 está cancelada.");
      expect(await pede("põe a OS-999 como urgente", "preparar_ajuste_os", { os: "999", prioridade: "URGENTE" })).toContain("OS 999 não encontrada.");
    });
    it("sem o dia, a hora ou o técnico, diz o que falta; hora que já passou não entra", async () => {
      expect(await pede("marca mais uma visita na OS-106", "preparar_visita", { os: "106" })).toContain("falta quem executa");
      expect(await pede("marca mais uma visita na OS-106 com o Bruno", "preparar_visita", { os: "106", tecnico: "Bruno" })).toContain("falta o dia e o horário da visita");
      expect(await pede("marca mais uma visita na OS-106 com o Bruno hoje às 8", "preparar_visita", { os: "106", tecnico: "Bruno", data: "2026-12-15", hora: "08:00" })).toContain("A data e a hora já passaram.");
    });
    it("ninguém pediu: o texto de um registro não vira ação", async () => {
      for (const [f, e] of [["preparar_troca_tecnico", { os: "106", tecnico: "Bruno" }], ["preparar_cancelamento_visita", { os: "105" }], ["preparar_ajuste_os", { os: "112", prioridade: "URGENTE" }], ["preparar_comentario", { os: "104", texto: "x" }], ["preparar_os_pmoc", {}], ["preparar_visita", { os: "106" }]] as const) {
        expect(await pede("como tá a OS-103?", f, e), f).toContain("não pediu esta ação");
      }
    });
  });

  it("cancelar a última visita que faltava: avisa que a OS conclui e, com envio automático, que o relatório pode sair", async () => {
    await prisma.atividadeOs.update({ where: { id: "a110" }, data: { status: "CONCLUIDA" } });
    let r = await perguntar("cancela a visita da OS-110", "preparar_cancelamento_visita", { os: "110" });
    expect(r.propostas![0].avisos).toEqual(["As outras visitas já terminaram: a OS passa para Concluída."]);
    await prisma.configuracao.update({ where: { empresaId: "e1" }, data: { relatorioEnvioModo: "AUTOMATICO" } });
    r = await perguntar("cancela a visita da OS-110", "preparar_cancelamento_visita", { os: "110" });
    expect(r.propostas![0].avisos).toEqual(["As outras visitas já terminaram: a OS passa para Concluída.", "O envio automático está ligado: o relatório pode ir ao cliente por e-mail."]);
  });

  /* ───────── permissão e empresa ───────── */

  describe("permissão e empresa", () => {
    const NOVAS = ["preparar_troca_tecnico", "preparar_visita", "preparar_cancelamento_visita", "preparar_ajuste_os", "preparar_comentario", "preparar_os_pmoc"];
    it("o técnico não muda OS, não vê a agenda dos outros nem as solicitações", async () => {
      const { ferramentasDisponiveis, executarFerramenta } = await import("@/lib/ia/ferramentas");
      const nomes = (ctx: any) => ferramentasDisponiveis(ctx).map((f) => f.nome);
      expect(nomes(ctxDe("gestor"))).toEqual(expect.arrayContaining([...NOVAS, "tecnicos_livres", "falta_conferir", "historico_equipamento", "chamados_do_cliente"]));
      const antes = await foto();
      // As duas do Rafael (OS-106) e o que é só do escritório: nada sai, nem na OS dele
      const pedidos: [string, Record<string, unknown>][] = [
        ["preparar_troca_tecnico", { os: "106", tecnico: "Bruno" }], ["preparar_visita", { os: "106", tecnico: "Bruno", data: "2026-12-18", hora: "08:00" }], ["preparar_cancelamento_visita", { os: "106" }],
        ["preparar_ajuste_os", { os: "106", prioridade: "ALTA" }], ["preparar_comentario", { os: "106", texto: "x" }], ["preparar_os_pmoc", {}],
        ["tecnicos_livres", {}], ["falta_conferir", {}], ["chamados_do_cliente", {}],
      ];
      for (const [f, e] of pedidos) {
        const r: any = await executarFerramenta(f, e, ctxDe("tecnico"));
        if (r.ok) expect(Object.keys(r.dados), f).toEqual(["erro"]);
        expect(JSON.stringify(r), f).not.toMatch(/Ana Costa|"proposta"|OS-11[34]/);
      }
      expect(await foto()).toBe(antes);
    });
    it("\"Ver só os próprios\": a OS dos outros não é achada", async () => {
      const total = permissoesTotais() as any;
      const so = { ...PESSOAS.gestor.permissoes, ordens: { ...(PESSOAS.gestor.permissoes as any).ordens, verSoProprios: true, soProprios: true } } as Permissoes;
      const { soProprios } = await import("@/lib/escopo/proprios");
      expect(total).toBeTruthy();
      if (!soProprios({ id: "u-gestor", role: "GERENTE", permissoes: so }, "ordens")) return expect.unreachable("a chave de Ver só os próprios mudou");
      const ctx = { ...ctxDe("gestor"), permissoes: so };
      const r = await perguntar("cancela a visita da OS-105", "preparar_cancelamento_visita", { os: "105" }, "gestor", ctx);
      expect(r.propostas ?? []).toEqual([]);
      expect(r.texto).toContain("OS 105 não encontrada.");
      expect((await perguntar("quem tá livre amanhã?", "tecnicos_livres", { dia: "2026-12-16" }, "gestor", ctx)).texto).toContain("só vê a própria agenda");
    });
    it("o cartão não vale para outra empresa, nem para quem perdeu a permissão", async () => {
      const p = (await perguntar("cancela a visita da OS-105", "preparar_cancelamento_visita", { os: "105" })).propostas![0];
      entrar("dono", permissoesTotais(), "e2", "u-e2");
      expect((await confirmar(p.token)).status).toBe(400);
      entrar("gestor", { ...PESSOAS.gestor.permissoes, ordens: { visualizar: true } } as Permissoes);
      expect((await confirmar(p.token)).status).toBe(403);
      expect((await visita("a105")).status).toBe("AGENDADA");
    });
    it("a visita começou ou mudou de dia depois do cartão: não cancela", async () => {
      const p = (await perguntar("cancela a visita da OS-105", "preparar_cancelamento_visita", { os: "105" })).propostas![0];
      await prisma.atividadeOs.update({ where: { id: "a105" }, data: { dataAgendada: hora("2026-12-17T10:00") } });
      const r = await confirmar(p.token);
      expect([r.status, r.texto]).toEqual([409, "A visita mudou depois que o cartão foi preparado. Peça de novo no chat."]);
      await prisma.atividadeOs.update({ where: { id: "a105" }, data: { dataAgendada: hora("2026-12-16T08:00"), status: "EM_ANDAMENTO" } });
      expect((await confirmar(p.token)).status).toBe(409);
      expect((await visita("a105")).status).toBe("EM_ANDAMENTO");
    });
    it("OS e equipamento de outra empresa não aparecem", async () => {
      expect((await perguntar("anota na OS-900 que chegou", "preparar_comentario", { os: "OS-900", texto: "chegou" })).texto).toContain("OS OS-900 não encontrada.");
      expect((await perguntar("o que já foi feito no LG-18-0001-X?", "historico_equipamento", { equipamento: "LG-18-0001-X" })).texto).toContain("Não encontrei.");
    });
    it("a empresa deixou a ação só para mostrar: nada é preparado", async () => {
      await prisma.iaAutonomia.create({ data: { empresaId: "e1", tipo: "mudar_os", nivel: 1 } });
      const r = await perguntar("cancela a visita da OS-105", "preparar_cancelamento_visita", { os: "105" });
      expect(r.propostas ?? []).toEqual([]);
      expect(r.texto).toContain("só para mostrar");
    });
  });
});
