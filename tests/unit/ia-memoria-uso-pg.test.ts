/**
 * Memória da empresa nos cartões da Frivo IA, no PostgreSQL real. O que se prova:
 *  1. três correções iguais da mesma pessoa viram a pergunta, e só o Sim grava; o Não não volta a perguntar;
 *  2. a regra gravada entra no cartão seguinte, que diz qual foi, e o que a pessoa disse na frase ganha dela;
 *  3. cada empresa usa e aprende só o que é dela, e a permissão de quem pergunta e de quem responde vale;
 *  4. confirmar duas vezes conta uma; preço, senha e dado bancário não entram; sem o SQL, tudo segue como antes.
 *   PG_TESTE_URL="postgresql://frivo:frivo@localhost:5432/postgres" npx vitest run tests/unit/ia-memoria-uso-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { criptografar } from "@/lib/crypto";
import { PRESETS, permissoesTotais, type Permissoes } from "@/lib/permissoes";
import { montarEdicao, type EdicaoFechar, type FormularioFechar } from "@/lib/ia/fechar-os";
import type { EdicaoOs, FormularioOs } from "@/lib/ia/abrir-os";
import type { PropostaIA } from "@/lib/ia/proposta";
import { AGORA, novaOs, semearFecharOs, type NovaOs } from "./helpers/prova-ia/semente-fechar-os";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_ia_memoria_uso_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
// Sem regra, o cartão sugere 30 dias; a correção das provas é 20
const HOJE = "2026-12-15", PADRAO = "2027-01-14", EM_20 = "2027-01-04";
vi.setConfig({ testTimeout: 60_000, hookTimeout: 180_000 });
const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
vi.mock("@/lib/push/eventos", async (orig) => ({ ...(await orig<typeof import("@/lib/push/eventos")>()), agendarPush: () => {} }));
// O chat de verdade, com a pergunta respondida pela ferramenta do teste no lugar do modelo
const chat = vi.hoisted(() => ({ responder: null as any }));
vi.mock("@/lib/ia/assistente", async (orig) => ({ ...(await orig<typeof import("@/lib/ia/assistente")>()), responderPergunta: (x: any) => chat.responder(x) }));
vi.mock("resend", () => ({ Resend: class { emails = { send: async () => ({ data: { id: "1" } }) }; } }));

const entrar = (permissoes: Permissoes = permissoesTotais(), role = "ADMIN", empresaId = "e1", id = `u-${empresaId}`) => {
  sessao.atual = { user: { id, name: "Gestão", email: "x@x.exemplo", empresaId, role, permissoes, tecnicoId: role === "TECNICO" ? "t-rafael" : null } };
};
const menos = (modulo: string, ...acoes: string[]): Permissoes => { const p = structuredClone(permissoesTotais()) as any; for (const a of acoes) p[modulo][a] = false; return p; };

describe.skipIf(!URL_PG)("memória da empresa nos cartões (PostgreSQL real)", () => {
  let prisma: any;
  const segredoAntes = process.env.AUTH_SECRET;
  let n = 0;
  const rodar = async (ferramenta: string, entrada: Record<string, unknown>, fala: string) => {
    const ctx = { ...(await (await import("@/lib/ia/contexto-server")).contextoDaSessao())!, agora: AGORA, falas: [fala], anotacoes: (await import("@/lib/ia/memoria-uso")).novasAnotacoes() };
    // Sem o SQL, não há o que comparar
    const retrato = async () => JSON.stringify(await Promise.all([regras(), correcoes()]).catch(() => null)), antes = await retrato();
    const r = await (await import("@/lib/ia/ferramentas")).executarFerramenta(ferramenta, entrada, ctx) as any;
    expect(r.ok, JSON.stringify(r)).toBe(true);
    // A ferramenta só lê: quem anota é a rota do chat, depois
    expect(await retrato()).toBe(antes);
    await (await import("@/lib/ia/memoria-uso")).guardarAnotacoes(ctx);
    return r.dados;
  };
  const proposta = (d: any): PropostaIA => { expect(d, JSON.stringify(d)).toHaveProperty("proposta"); return d.proposta; };
  const mandar = async (rota: "acoes" | "memoria", corpo: unknown) => {
    const { POST } = rota === "acoes" ? await import("@/app/api/ia/acoes/route") : await import("@/app/api/ia/memoria/route");
    const res = await POST(new NextRequest(`http://localhost/api/ia/${rota}`, { method: "POST", body: JSON.stringify(corpo), headers: { "content-type": "application/json" } }));
    return { status: res.status, json: await res.json().catch(() => null) as any };
  };
  const regras = (empresaId = "e1") => prisma.iaMemoria.findMany({ where: { empresaId }, orderBy: { criadoEm: "asc" } });
  const correcoes = () => prisma.iaMemoriaCorrecao.findMany({ orderBy: { id: "asc" } });

  /* fechar a OS */
  const prepararFechar = async (entrada: Record<string, unknown> = {}, os: Partial<NovaOs> = {}, fala = "fecha a os e fatura") => {
    const id = `os-${300 + ++n}`;
    await novaOs(prisma, { id, ...os });
    return rodar("preparar_fechamento_os", { os: id.toUpperCase(), passos: ["faturar"], ...entrada }, fala);
  };
  const confirmarFechar = async (p: PropostaIA, muda: Partial<EdicaoFechar> & { forma?: string | null } = {}) => {
    const { forma, ...resto } = muda, e = { ...montarEdicao(p.fechamento as FormularioFechar, HOJE)!, ...resto };
    const r = await mandar("acoes", { token: p.token, fechamento: { ...e, ...(forma !== undefined && { cobranca: { ...e.cobranca!, formaPagamento: forma } }) } });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    return r.json.feito;
  };
  const fechar = async (muda: Parameters<typeof confirmarFechar>[1], os: Partial<NovaOs> = {}) => confirmarFechar(proposta(await prepararFechar({}, os)), muda);

  /* abrir OS */
  const edicaoDe = (f: FormularioOs, muda: Partial<EdicaoOs> = {}, execucao: Partial<EdicaoOs["execucao"]> = {}): EdicaoOs => ({
    clienteId: f.clienteId, unidadeId: f.unidadeId || null, contratoId: null, equipamentoIds: [], descricao: f.descricao || "Split sem gelar", prioridade: f.prioridade,
    execucao: { tipoOsId: "to-cor", tecnicoIds: f.tecnicos.length ? f.tecnicos.map((t) => t.id) : ["t-rafael"], responsavelId: f.responsavelId ?? "t-rafael", equipeId: f.equipeId, veiculoId: null, dataAgendada: null, ...execucao },
    avisarTecnico: false, avisarCliente: false, ...muda,
  });
  const NORTE = { equipeId: "q-norte", tecnicoIds: ["t-rafael"], responsavelId: "t-rafael" }, SUL = { equipeId: "q-sul", tecnicoIds: ["t-ana"], responsavelId: "t-ana" };
  const abrir = async (cliente: string, muda: (f: FormularioOs) => EdicaoOs, fala = `abre uma os para ${cliente}`) => {
    const p = proposta(await rodar("preparar_os", { cliente, descricao: "Split sem gelar" }, fala));
    const r = await mandar("acoes", { token: p.token, edicao: muda(p.formulario!) });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    return { p, feito: r.json.feito };
  };
  const comEquipe = (execucao: Partial<EdicaoOs["execucao"]>) => (f: FormularioOs) => edicaoDe(f, {}, execucao);
  const sim = async (p: any, valor = p.opcoes[0].valor) => { const r = await mandar("memoria", { tipo: p.tipo, gatilho: p.gatilho, valor }); expect(r.status, JSON.stringify(r.json)).toBe(200); };

  beforeAll(async () => {
    process.env.AUTH_SECRET = "segredo-de-teste";
    vi.stubEnv("NEXTAUTH_URL", "http://localhost");
    vi.stubEnv("ENCRYPTION_KEY", "chave-de-teste");
    const url = `${URL_PG}?schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    prisma = (await import("@/lib/prisma")).prisma;
    await import("@/app/api/ia/acoes/route");
  });
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: AGORA });
    await prisma.$executeRawUnsafe(`TRUNCATE "${SCHEMA}".empresas CASCADE`);
    // O uso não cai com a empresa, e os casos anteriores passariam do limite por hora
    await prisma.iaUso.deleteMany();
    await semearFecharOs(prisma, { chaveEmail: criptografar("chave-ficticia") });
    await prisma.equipe.create({ data: { id: "q-norte", empresaId: "e1", nome: "Norte", liderId: "t-rafael", membros: { connect: [{ id: "t-rafael" }] } } });
    await prisma.equipe.create({ data: { id: "q-sul", empresaId: "e1", nome: "Sul", liderId: "t-ana", membros: { connect: [{ id: "t-ana" }] } } });
    await prisma.tecnico.updateMany({ data: { ativo: true } });
    for (const t of ["t-rafael", "t-ana"]) await prisma.tecnico.update({ where: { id: t }, data: { competencias: { connect: [{ id: "to-cor" }, { id: "to-pre" }] } } });
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 404 })));
    n = 0;
    entrar();
  });
  afterAll(async () => {
    vi.useRealTimers(); vi.unstubAllGlobals();
    if (segredoAntes === undefined) delete process.env.AUTH_SECRET; else process.env.AUTH_SECRET = segredoAntes;
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`).catch(() => {});
    await prisma?.$disconnect();
  });

  it("vencimento e forma de pagamento: na terceira, a pergunta; só o Sim grava; o cartão seguinte usa e diz", async () => {
    const muda = { vencimento: EM_20, forma: "PIX" };
    expect((await fechar(muda)).pergunta).toBeUndefined();
    expect((await fechar(muda)).pergunta).toBeUndefined();
    const { pergunta } = await fechar(muda);
    // No mesmo dia, 20 dias depois e dia 4 explicam as três: quem escolhe é a pessoa
    expect(pergunta).toEqual({ tipo: "vencimento", gatilho: "cliente:c-hsc", texto: "Qual vencimento usar nas próximas faturas de Santa Clara?", opcoes: [{ valor: "dias:20", rotulo: "20 dias depois da fatura" }, { valor: "dia:4", rotulo: "Todo dia 4" }] });
    expect(await regras()).toEqual([]);
    expect(proposta(await prepararFechar()).fechamento!.vencimento).toBe(PADRAO);
    await sim(pergunta);
    // A outra correção pergunta na próxima vez
    const p4 = proposta(await prepararFechar());
    expect(p4.fechamento!.vencimento).toBe(EM_20);
    expect(p4.aprendidos).toEqual(["Vencimento 20 dias depois da fatura (Santa Clara)"]);
    const f4 = await confirmarFechar(p4, { forma: "PIX" });
    expect(f4.pergunta).toMatchObject({ tipo: "forma_pagamento", texto: "Usar PIX nas próximas faturas de Santa Clara?", opcoes: [{ valor: "PIX", rotulo: "Sim" }] });
    await sim(f4.pergunta);
    const p5 = proposta(await prepararFechar());
    expect(p5.fechamento!.cobranca!.formaPagamento).toBe("PIX");
    expect(p5.aprendidos).toHaveLength(2);
    expect((await confirmarFechar(p5)).pergunta).toBeUndefined();
    const lidas = await regras();
    expect(lidas.map((r: any) => [r.tipo, r.valor, r.situacao, r.confirmadoPor, r.usos, r.ultimoUsoRotulo])).toEqual([["vencimento", "dias:20", "ATIVA", "u-e1", 2, "OS-306"], ["forma_pagamento", "PIX", "ATIVA", "u-e1", 1, "OS-306"]]);
    expect(lidas[0].ultimoUsoHref).toBe("/ordens/os-306");
    const conta = await prisma.contaReceber.findFirstOrThrow({ orderBy: { criadoEm: "desc" }, where: { ordemServicoId: undefined, formaPagamento: "PIX" } });
    expect(conta.dataVencimento.toISOString().slice(0, 10)).toBe(EM_20);
  });

  it("o dito na frase ganha da regra e não ensina; o dia de faturamento do cadastro ganha da regra de todos", async () => {
    const m = await import("@/lib/ia/memoria-server");
    const a = { empresaId: "e1", usuarioId: "u-e1" };
    await m.gravarRegra(a, { tipo: "forma_pagamento", gatilho: "cliente:c-hsc", clienteId: "c-hsc", valor: "PIX", situacao: "ATIVA" });
    await m.gravarRegra(a, { tipo: "vencimento", gatilho: "todos", valor: "dias:20", situacao: "ATIVA" });
    const dito = proposta(await prepararFechar({}, {}, "fecha a os e fatura no cartão para 15 dias"));
    expect(dito.fechamento!.cobranca!.formaPagamento).toBe("CARTAO");
    expect(dito.fechamento!.vencimento).toBe("2026-12-30");
    expect(dito.aprendidos).toBeUndefined();
    await confirmarFechar(dito);
    expect(await correcoes()).toEqual([]);
    expect(proposta(await prepararFechar()).aprendidos).toEqual(["Forma de pagamento PIX (Santa Clara)", "Vencimento 20 dias depois da fatura (todos os clientes)"]);
    await prisma.cliente.update({ where: { id: "c-hsc" }, data: { diaFaturamento: 20 } });
    const p = proposta(await prepararFechar());
    expect(p.fechamento!.vencimento.slice(8)).toBe("20");
    expect(p.aprendidos).toEqual(["Forma de pagamento PIX (Santa Clara)"]);
  });

  it("equipe: aceitar o cartão ou escolher outra recomeça a conta, e a regra trocada três vezes pergunta de novo", async () => {
    await abrir("Santa Clara", comEquipe(NORTE)); await abrir("Santa Clara", comEquipe(NORTE));
    expect((await abrir("Santa Clara", comEquipe(SUL))).feito.pergunta).toBeUndefined();
    await abrir("Santa Clara", comEquipe(NORTE)); await abrir("Santa Clara", comEquipe(NORTE));
    const { feito } = await abrir("Santa Clara", comEquipe(NORTE));
    expect(feito.pergunta).toMatchObject({ tipo: "equipe", texto: "Usar Equipe Norte nas próximas OS de Santa Clara?" });
    await sim(feito.pergunta);
    const usou = await abrir("Santa Clara", (f) => edicaoDe(f));
    expect(usou.p.formulario).toMatchObject({ equipeId: "q-norte", responsavelId: "t-rafael" });
    expect(usou.p.aprendidos).toEqual(["Equipe Norte (Santa Clara)"]);
    expect((await prisma.ordemServico.findFirstOrThrow({ orderBy: { criadoEm: "desc" }, include: { atividades: true } })).atividades[0].equipeId).toBe("q-norte");
    // Dito na frase ganha
    expect(proposta(await rodar("preparar_os", { cliente: "Santa Clara", equipe: "Sul" }, "abre os da santa clara para a equipe sul")).formulario!.equipeId).toBe("q-sul");
    await abrir("Santa Clara", comEquipe(SUL)); await abrir("Santa Clara", comEquipe(SUL));
    const outra = (await abrir("Santa Clara", comEquipe(SUL))).feito.pergunta;
    expect(outra.texto).toBe("Usar Equipe Sul nas próximas OS de Santa Clara?");
    await sim(outra);
    expect((await regras()).map((r: any) => [r.valor, r.situacao, r.usos])).toEqual([["q-sul", "ATIVA", 0]]);
  });

  it("a equipe aprendida que não pode ir deixa o campo em branco, sem erro nem aviso de regra", async () => {
    await (await import("@/lib/ia/memoria-server")).gravarRegra({ empresaId: "e1", usuarioId: "u-e1" }, { tipo: "equipe", gatilho: "todos", valor: "q-norte", situacao: "ATIVA" });
    await prisma.tecnico.update({ where: { id: "t-rafael" }, data: { ativo: false } });
    const p = proposta(await rodar("preparar_os", { cliente: "Santa Clara", tipo: "Corretiva" }, "abre corretiva na santa clara"));
    expect(p.formulario).toMatchObject({ equipeId: null, tecnicos: [], responsavelId: null });
    expect(p.aprendidos).toBeUndefined();
    await prisma.equipe.update({ where: { id: "q-norte" }, data: { status: "INATIVA" } });
    expect(proposta(await rodar("preparar_os", { cliente: "Santa Clara" }, "abre os na santa clara")).formulario!.equipeId).toBeNull();
  });

  it("três clientes com a mesma equipe: a pergunta para todos só aparece para quem gerencia as configurações", async () => {
    const tres = async () => { let r: any; for (const c of ["Santa Clara", "Padaria Pão Quente", "Escola Horizonte"]) r = await abrir(c, comEquipe(NORTE)); return r.feito.pergunta; };
    entrar(menos("configuracoes", "gerenciar"), "OPERADOR");
    expect(await tres()).toBeUndefined();
    expect((await mandar("memoria", { tipo: "equipe", gatilho: "todos", valor: "q-norte" })).status).toBe(403);
    entrar();
    const p = await tres();
    expect(p).toMatchObject({ gatilho: "todos", texto: "Usar Equipe Norte nas próximas OS de todos os clientes?" });
    await sim(p);
    expect(proposta(await rodar("preparar_os", { cliente: "Mercado Bom Preço" }, "abre os no mercado bom preço")).aprendidos).toEqual(["Equipe Norte (todos os clientes)"]);
  });

  it("outro nome do cliente: o que veio em dobro ou não existe, resolvido três vezes, vira a pergunta", async () => {
    for (const [dito, certo, id] of [["bom preco", "Mercado Bom Preço Filial", "c-bp2"], ["marlene", "Escola Horizonte", "c-esc"]]) {
      let pergunta: any;
      for (let k = 0; k < 3; k++) {
        expect(pergunta).toBeUndefined();
        expect(await rodar("preparar_os", { cliente: dito }, `abre uma os no ${dito}`)).not.toHaveProperty("proposta");
        ({ feito: { pergunta } } = await abrir(certo, (f) => edicaoDe(f)));
      }
      expect(pergunta).toMatchObject({ tipo: "cliente", texto: `Usar ${certo} quando a frase disser "${dito}"?` });
      await sim(pergunta);
      const p = proposta(await rodar("preparar_os", { cliente: dito }, `abre uma os no ${dito}`));
      expect(p.formulario!.clienteId).toBe(id);
      expect(p.aprendidos).toEqual([`"${dito}" é ${certo}`]);
    }
    // A consulta também entende o nome, conta o uso e diz qual foi
    const c = await rodar("buscar_cliente", { termo: "Marlene" }, "telefone da marlene");
    expect(JSON.stringify(c)).toContain("Escola Horizonte");
    expect(c.memoriaDaEmpresa).toEqual(['"marlene" é Escola Horizonte']);
    expect((await regras()).at(-1)).toMatchObject({ usos: 1, ultimoUsoRotulo: "Consulta no chat", ultimoUsoHref: null });
    // Quem tem o nome no cadastro ganha do nome aprendido
    await prisma.cliente.create({ data: { id: "c-mar", empresaId: "e1", nome: "Marlene", cpfCnpj: "1" } });
    expect(proposta(await rodar("preparar_os", { cliente: "marlene" }, "abre os da marlene")).formulario!.clienteId).toBe("c-mar");
  });

  // Soma do Pacote BK: a memória no cartão (#2561) com o orçamento pela conversa (#2544)
  it("o orçamento pela conversa usa o nome aprendido, diz qual foi e conta o uso ao confirmar", async () => {
    await (await import("@/lib/ia/memoria-server")).gravarRegra({ empresaId: "e1", usuarioId: "u-e1" }, { tipo: "cliente", gatilho: "marlene", dito: "marlene", valor: "c-esc", situacao: "ATIVA" });
    const pedir = () => rodar("preparar_orcamento", { cliente: "marlene", itens: [{ descricao: "manutenção corretiva", valor: 300 }] }, "orçamento de manutenção corretiva por 300 para a marlene").then(proposta);
    const p = await pedir();
    expect([p.orcar!.cliente.nome, p.orcar!.itens[0].preco, p.aprendidos]).toEqual(["Escola Horizonte", 300, ['"marlene" é Escola Horizonte']]);
    const { montarEdicaoOrcar } = await import("@/lib/ia/orcar"), { propostaValida } = await import("@/lib/ia/proposta");
    // A conversa guardada e reaberta mantém o formulário e a regra usada
    expect(propostaValida(JSON.parse(JSON.stringify(p)))).toMatchObject({ orcar: { cliente: { nome: "Escola Horizonte" } }, aprendidos: p.aprendidos });
    const r = await mandar("acoes", { token: p.token, orcar: montarEdicaoOrcar(p.orcar!) });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    expect(await prisma.orcamento.findFirstOrThrow({ where: { empresaId: "e1" }, orderBy: { criadoEm: "desc" }, select: { clienteId: true, status: true } })).toEqual({ clienteId: "c-esc", status: "RASCUNHO" });
    expect((await regras()).map((x: any) => x.usos)).toEqual([1]);
  });

  it("na rota do chat, o nome não achado e o uso da consulta ficam anotados; a pergunta sem isso não anota nada", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "chave-ficticia");
    const { executarFerramenta } = await import("@/lib/ia/ferramentas"), { POST } = await import("@/app/api/ia/chat/route");
    const perguntar = async (pergunta: string, ferramenta: string, entrada: unknown) => {
      chat.responder = async ({ ctx }: any) => { await executarFerramenta(ferramenta, entrada, { ...ctx, agora: AGORA, falas: [pergunta] }); return { resposta: "Ok.", ferramentas: [ferramenta], modelo: "teste", custoUsd: 0, uso: { entrada: 1, saida: 1, cacheLeitura: 0, cacheEscrita: 0 } }; };
      const res = await POST(new NextRequest("http://localhost/api/ia/chat", { method: "POST", body: JSON.stringify({ pergunta }) }));
      expect(res.status, JSON.stringify(await res.json())).toBe(200);
    };
    await perguntar("abre uma os na santa clara", "preparar_os", { cliente: "Santa Clara" });
    expect(await correcoes()).toEqual([]);
    await perguntar("abre uma os no bom preco", "preparar_os", { cliente: "bom preco" });
    expect(await correcoes()).toMatchObject([{ empresaId: "e1", usuarioId: "u-e1", tipo: "cliente", gatilho: "bom preco", valor: "?c-bp1,c-bp2" }]);
    expect(await regras()).toEqual([]);
    await (await import("@/lib/ia/memoria-server")).gravarRegra({ empresaId: "e1", usuarioId: "u-e1" }, { tipo: "cliente", gatilho: "hsc", dito: "HSC", valor: "c-hsc", situacao: "ATIVA" });
    await perguntar("contato do hsc", "buscar_cliente", { termo: "hsc" });
    expect(await regras()).toMatchObject([{ usos: 1, ultimoUsoRotulo: "Consulta no chat" }]);
  });

  it("trocar o cliente no cartão ensina o nome dito; o nome que só o modelo escreveu não ensina", async () => {
    let r: any;
    const trocar = (f: FormularioOs) => edicaoDe(f, { clienteId: "c-pao", unidadeId: "un-c-pao" });
    for (let k = 0; k < 3; k++) r = await abrir("escola", trocar, "abre uma os na escola");
    expect(r.feito.pergunta).toMatchObject({ tipo: "cliente", texto: 'Usar Padaria Pão Quente quando a frase disser "escola"?' });
    await prisma.iaMemoriaCorrecao.deleteMany();
    for (let k = 0; k < 3; k++) r = await abrir("escola", trocar, "abre uma os naquele lugar");
    expect(r.feito.pergunta).toBeUndefined();
    expect(await correcoes()).toEqual([]);
  });

  it("outro nome do produto: ensinado pelo material que entrou no lugar", async () => {
    const material = (nome: string) => [{ nome: "fita isolante", quantidade: 1, unidade: "un" }, { nome, quantidade: 2, unidade: "m" }];
    let pergunta: any;
    for (let k = 0; k < 3; k++) {
      const semEle = await prepararFechar({ materiais: material("mangueira fina") }, {}, "fecha, usei fita isolante e 2 m de mangueira fina");
      expect(JSON.stringify(semEle)).toContain("Nenhum produto com");
      pergunta = (await confirmarFechar(proposta(await prepararFechar({ materiais: material("tubo de cobre") }, {}, "fecha, usei fita isolante e 2 m de tubo de cobre")))).pergunta;
    }
    expect(pergunta).toMatchObject({ tipo: "produto", texto: 'Usar Tubo de cobre 1/4 quando a frase disser "mangueira fina"?' });
    await sim(pergunta);
    const p = proposta(await prepararFechar({ materiais: material("mangueira fina") }, {}, "fecha, usei fita isolante e 2 m de mangueira fina"));
    expect(p.fechamento!.materiais.map((m) => m.nome)).toEqual(["Fita isolante", "Tubo de cobre 1/4"]);
    expect(p.aprendidos).toEqual(['"mangueira fina" é Tubo de cobre 1/4']);
    // Já na OS: é a linha dela, não um item novo
    const naOs = proposta(await prepararFechar({ materiais: material("mangueira fina").slice(1) }, { materiais: { "p-tubo": 3 } }, "usei 2 m de mangueira fina"));
    expect(naOs.fechamento!.materiais[0].detalhe).toContain("Já está na OS");
  });

  it("cada empresa aprende e usa só o que é dela", async () => {
    const m = await import("@/lib/ia/memoria-server");
    await prisma.iaMemoria.create({ data: { empresaId: "e2", tipo: "cliente", gatilho: "marlene", dito: "marlene", valor: "x-hsc", situacao: "ATIVA", confirmadoPor: "u-e2", confirmadoEm: AGORA } });
    // Mesmo uma regra torta na e1, apontando para cadastro da outra, não abre o cadastro dela
    await prisma.iaMemoria.create({ data: { empresaId: "e1", tipo: "cliente", gatilho: "vizinha", dito: "vizinha", valor: "x-hsc", situacao: "ATIVA", confirmadoPor: "u-e1", confirmadoEm: AGORA } });
    await prisma.iaMemoria.create({ data: { empresaId: "e2", tipo: "forma_pagamento", gatilho: "todos", valor: "CHEQUE", situacao: "ATIVA", confirmadoPor: "u-e2", confirmadoEm: AGORA } });
    for (const nome of ["marlene", "vizinha"]) {
      const d = await rodar("preparar_os", { cliente: nome }, `os da ${nome}`);
      expect(d).not.toHaveProperty("proposta");
      expect(JSON.stringify(d)).not.toContain("SIGILOSO");
    }
    expect(proposta(await prepararFechar()).fechamento!.cobranca!.formaPagamento).toBeNull();
    // As correções de uma empresa não deixam a outra responder
    for (let k = 0; k < 3; k++) await fechar({ forma: "PIX" });
    entrar(permissoesTotais(), "ADMIN", "e2");
    expect((await mandar("memoria", { tipo: "forma_pagamento", gatilho: "cliente:c-hsc", valor: "PIX" })).status).toBe(409);
    expect(await regras("e2")).toHaveLength(2);
    expect((await m.listarMemoria("e2")).linhas.map((l) => l.quando).sort()).toEqual(['"marlene"', "Todos os clientes"]);
  });

  it("as correções são de cada pessoa, e o Sim pede a permissão do cartão", async () => {
    await prisma.usuario.create({ data: { id: "u-bia", empresaId: "e1", nome: "Bia", email: "bia@empresa.exemplo", senha: "x", role: "OPERADOR" } });
    await fechar({ forma: "PIX" }); await fechar({ forma: "PIX" });
    entrar(permissoesTotais(), "ADMIN", "e1", "u-bia");
    expect((await fechar({ forma: "PIX" })).pergunta).toBeUndefined();
    entrar();
    const { pergunta } = await fechar({ forma: "PIX" });
    expect(pergunta.tipo).toBe("forma_pagamento");
    const responder = () => mandar("memoria", { tipo: pergunta.tipo, gatilho: pergunta.gatilho, valor: "PIX" });
    entrar(menos("financeiro", "contasReceber"), "OPERADOR");
    expect((await responder()).status).toBe(403);
    entrar(PRESETS.TECNICO as Permissoes ?? permissoesTotais(), "TECNICO");
    expect((await responder()).status).toBe(403);
    sessao.atual = null;
    expect((await responder()).status).toBe(401);
    entrar();
    await prisma.empresaModulo.updateMany({ where: { empresaId: "e1", modulo: "frivoIa" }, data: { ativo: false } });
    (await import("@/lib/modulos/servidor")).esquecerModulos("e1");
    expect((await responder()).status).toBe(403);
    await prisma.empresaModulo.updateMany({ where: { empresaId: "e1", modulo: "frivoIa" }, data: { ativo: true } });
    (await import("@/lib/modulos/servidor")).esquecerModulos("e1");
    expect(await regras()).toEqual([]);
    // Valor que não saiu das correções não vira regra, venha de onde vier
    expect((await mandar("memoria", { tipo: pergunta.tipo, gatilho: pergunta.gatilho, valor: "CHEQUE" })).status).toBe(409);
    expect((await mandar("memoria", { tipo: "preco", gatilho: "todos", valor: "100" })).status).toBe(400);
    expect((await responder()).status).toBe(200);
    expect((await responder()).status).toBe(200);
    expect(await regras()).toHaveLength(1);
  });

  it("o Não fica guardado e a mesma pergunta não volta", async () => {
    await fechar({ forma: "PIX" }); await fechar({ forma: "PIX" });
    const { pergunta } = await fechar({ forma: "PIX" });
    expect((await mandar("memoria", { tipo: pergunta.tipo, gatilho: pergunta.gatilho, valor: null })).status).toBe(200);
    expect(await regras()).toMatchObject([{ valor: "PIX", situacao: "RECUSADA" }]);
    const p = proposta(await prepararFechar());
    expect(p.fechamento!.cobranca!.formaPagamento).toBeNull();
    expect((await confirmarFechar(p, { forma: "PIX" })).pergunta).toBeUndefined();
  });

  it("confirmar o mesmo cartão duas vezes conta uma correção", async () => {
    const p = proposta(await prepararFechar()), e = montarEdicao(p.fechamento!, HOJE)!;
    const corpo = { token: p.token, fechamento: { ...e, cobranca: { ...e.cobranca!, formaPagamento: "PIX" } } };
    const r = await Promise.all([mandar("acoes", corpo), mandar("acoes", corpo), mandar("acoes", corpo)]);
    expect(r.map((x) => x.status).sort()).toEqual([200, 409, 409]);
    expect(await correcoes()).toMatchObject([{ tipo: "forma_pagamento", valor: "PIX" }]);
  });

  it("preço, senha, conta e documento não viram correção; o cartão cancelado também não", async () => {
    for (const nome of ["senha 1234", "conta 98765-4", "chave pix maria", "maria@casa.exemplo", "11222333000199"]) await rodar("preparar_os", { cliente: nome }, `abre os para ${nome}`);
    await prepararFechar();
    await fechar({ materiais: [] });
    const tudo = await correcoes();
    expect(tudo).toEqual([]);
    const colunas = await prisma.$queryRawUnsafe(`SELECT column_name FROM information_schema.columns WHERE table_schema = '${SCHEMA}' AND table_name LIKE 'ia_memoria%'`);
    expect(colunas.map((c: any) => c.column_name).filter((c: string) => /preco|senha|conta|banco/.test(c))).toEqual([]);
  });

  it("no app do colaborador, o nome aprendido vale dentro do alcance dele, e nada se aprende", async () => {
    await (await import("@/lib/ia/memoria-server")).gravarRegra({ empresaId: "e1", usuarioId: "u-e1" }, { tipo: "cliente", gatilho: "hsc", dito: "HSC", valor: "c-hsc", situacao: "ATIVA" });
    const { acharClientesIA } = await import("@/lib/ia/nomes-server"), { clientesVisiveis } = await import("@/lib/ia/base");
    const ctx = { empresaId: "e1", usuarioId: "u-tec", role: "TECNICO", permissoes: PRESETS.TECNICO as Permissoes ?? {}, tecnicoId: "t-rafael" } as any;
    const achar = () => acharClientesIA("hsc", "e1", { visiveis: clientesVisiveis(ctx) });
    expect(await achar()).toEqual([]);
    await novaOs(prisma, { id: "os-900" });
    expect((await achar()).map((c) => c.id)).toEqual(["c-hsc"]);
    const u = await import("@/lib/ia/memoria-uso");
    const anotacoes = u.novasAnotacoes();
    u.naoResolveu({ ...ctx, falas: ["os da marlene"], memoria: u.novaMemoria("x"), anotacoes }, "cliente", "marlene");
    expect(anotacoes.naoResolvidos).toEqual([]);
    expect(await correcoes()).toEqual([]);
  });

  it("sem o SQL aplicado, os cartões abrem, confirmam e não perguntam", async () => {
    await prisma.$executeRawUnsafe(`ALTER TABLE "${SCHEMA}".ia_memoria RENAME TO ia_memoria_fora`);
    await prisma.$executeRawUnsafe(`ALTER TABLE "${SCHEMA}".ia_memoria_correcoes RENAME TO ia_memoria_correcoes_fora`);
    try {
      const f = await fechar({ forma: "PIX", vencimento: EM_20 });
      expect(f.passos.map((p: any) => p.situacao)).toEqual(["feito", "feito"]);
      expect(f.pergunta).toBeUndefined();
      expect((await abrir("Santa Clara", comEquipe(NORTE))).feito.texto).toMatch(/aberta\.$/);
      expect(await rodar("preparar_os", { cliente: "bom preco" }, "os no bom preco")).toHaveProperty("escolher");
    } finally {
      await prisma.$executeRawUnsafe(`ALTER TABLE "${SCHEMA}".ia_memoria_fora RENAME TO ia_memoria`);
      await prisma.$executeRawUnsafe(`ALTER TABLE "${SCHEMA}".ia_memoria_correcoes_fora RENAME TO ia_memoria_correcoes`);
    }
  });
});
