/**
 * "OS do que já foi feito" no PostgreSQL real, da fala à OS: a leitura monta o cartão, a pessoa confere e o envio grava
 * pelas rotas de sempre, com a internet caindo no meio. O modelo é simulado: o que se prova é o que o Frivo aceita dele.
 *   PG_TESTE_URL="postgresql://…" npx vitest run tests/unit/os-ja-feita-tela-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { NextRequest } from "next/server";
import { PRESETS, permissoesTotais, type Permissoes } from "@/lib/permissoes";
import { operacoesDaConferencia, conferenciaInicial } from "@/lib/tecnico/contar-gravar";
import { emBranco, errosDoCartao, operacoesDoCartao, type CartaoJaFeita, type Lido } from "@/lib/os/ja-feita/cartao";
import { enviar } from "@/lib/os/ja-feita/envio";
import type { JaFeitaGuardada } from "@/lib/os/ja-feita/guardadas";
import type { EquipamentoContado } from "@/lib/ia/contar";
import { semearAbrirOs } from "./helpers/prova-ia/frases-abrir-os";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_ja_feita_tela_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
/** Terça, 15/12/2026, 10:00 em Brasília */
const AGORA = new Date("2026-12-15T13:00:00Z");
const FOTO = `data:image/png;base64,${"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="}`;
vi.setConfig({ testTimeout: 60_000, hookTimeout: 180_000 });

const m = vi.hoisted(() => ({ sessao: null as any, modelo: null as unknown, avisados: [] as string[] }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => m.sessao) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
vi.mock("@/lib/email", async (orig) => ({ ...(await orig<typeof import("@/lib/email")>()), enviarEmail: vi.fn(async () => ({ ok: true })) }));
vi.mock("@/lib/push/eventos", async (orig) => ({ ...(await orig<typeof import("@/lib/push/eventos")>()), agendarPush: (fn: () => unknown) => { void fn(); }, notificarAtribuicao: vi.fn(async (id: string) => { m.avisados.push(id); }) }));
vi.mock("@/lib/ia/texto", async (orig) => ({ ...(await orig<typeof import("@/lib/ia/texto")>()), pedirTextoIA: vi.fn(async () => {
  if (!m.modelo) throw new Error("fora do ar");
  return { resposta: JSON.stringify(m.modelo), ferramentas: [], uso: { entrada: 1, saida: 1, cacheLeitura: 0, cacheEscrita: 0 }, modelo: "teste", custoUsd: 0 };
}) }));

async function chamar(url: string, metodo: string, corpo: unknown) {
  const rota = url.replace(/^\/api\//, ""), edicao = /^ordens\/([^/]+)\/atividades\/([^/]+)$/.exec(rota);
  const modulo = await import(/* @vite-ignore */ `@/app/api/${edicao ? "ordens/[id]/atividades/[atividadeId]" : rota}/route`);
  const req = new NextRequest(`http://localhost${url}`, { method: metodo, body: JSON.stringify(corpo), headers: { "content-type": "application/json" } });
  return modulo[metodo](req, { params: Promise.resolve(edicao ? { id: edicao[1], atividadeId: edicao[2] } : {}) }) as Promise<Response>;
}
const ler = async (fala: string, extra: Record<string, unknown> = {}) => { const r = await chamar("/api/ordens/ja-feita/ler", "POST", { fala, ...extra }); return { status: r.status, json: (await r.json()) as Lido & { erro?: string } }; };
const checklist = async (cartao: CartaoJaFeita, fala: string) =>
  (await (await chamar("/api/ordens/ja-feita/checklist", "POST", { clienteId: cartao.clienteId, tipoOsId: cartao.tipoOsId, equipamentoIds: cartao.equipamentos.map((e) => e.id), fala })).json()) as { equipamentos: EquipamentoContado[]; semEquipamento: string[] };

const FALA = "Ontem das 14h às 15h30 fiz a preventiva na Padaria Pão Quente, no split do salão. Limpei os filtros. Troquei 1 capacitor. Foi o Rafael Lima.";
const DO_MODELO = {
  cliente: { valor: "Padaria Pão Quente", trecho: "na Padaria Pão Quente" }, equipamentos: [{ valor: "split do salão", trecho: "no split do salão" }],
  tipo: { valor: "preventiva", trecho: "a preventiva" }, servico: { valor: "fiz a preventiva", trecho: "fiz a preventiva" }, tecnico: { valor: "Rafael Lima", trecho: "o Rafael Lima" }, dia: { valor: "ontem", trecho: "Ontem" },
};

describe.skipIf(!URL_PG)("OS do que já foi feito, da fala à OS (PostgreSQL real)", () => {
  let prisma: any;
  const entrar = (permissoes: Permissoes = permissoesTotais(), quem: Record<string, unknown> = {}) => {
    m.sessao = { user: { id: "u-e1", name: "Gestão", email: "gestao-e1@empresa.exemplo", empresaId: "e1", role: "ADMIN", permissoes, ...quem } };
  };
  const total = () => prisma.ordemServico.count({ where: { empresaId: "e1" } });
  /** O que a tela guarda ao confirmar */
  const confirmada = (cartao: CartaoJaFeita, contados: EquipamentoContado[] = [], fotos = 0): JaFeitaGuardada => {
    const conferidas = Object.fromEntries(contados.map((s) => {
      const { confirmados } = conferenciaInicial(s);
      const c = { itens: s.itens.filter((i) => confirmados.has(`item:${i.itemId}`)), campos: [], pecas: s.pecas, observacao: s.observacao, parado: false, tudoNormal: [] };
      return [s.equipamentoId, { operacoes: operacoesDaConferencia("", { equipamento: { id: s.equipamentoId } as any, observacao: null }, c), texto: "" }];
    }));
    const em = new Date().toISOString();
    const g = { chave: randomUUID(), usuarioId: "u-e1", criadaEm: em, fala: FALA, audios: [], leituras: [], fotos: Array.from({ length: fotos }, () => ({ clientId: randomUUID(), dataUrl: FOTO, tiradaEm: null })), lido: { cartao, trechos: {}, opcoes: {}, avisos: {}, eu: null }, confirmadaEm: em, conferidas };
    return { ...g, operacoes: operacoesDoCartao(cartao, Object.fromEntries(Object.entries(conferidas).map(([k, v]) => [k, v.operacoes])), g.fotos, randomUUID, em) };
  };
  /** A medição que a pessoa digitou na conferência */
  const medicao = (g: JaFeitaGuardada) => ({ id: randomUUID(), tipo: "resposta" as const, em: g.confirmadaEm!, equipamentoId: "q-sal", itemId: "i-succao", dados: { valor: 118, unidade: "psi" } });
  /** O aparelho: guarda a cada passo e a internet cai nos pedidos marcados */
  const aparelho = (cai: (n: number, depois: boolean) => boolean = () => false) => {
    const a = { salva: null as JaFeitaGuardada | null, pedidos: [] as string[] };
    const fazer = async (url: any, init: any) => {
      a.pedidos.push(`${init.method} ${url}`);
      const n = a.pedidos.length;
      if (cai(n, false)) throw new TypeError("Failed to fetch");
      const r = await chamar(url, init.method, JSON.parse(init.body));
      if (cai(n, true)) throw new TypeError("Failed to fetch"); // o servidor gravou, a resposta não chegou
      return r;
    };
    return { a, meios: { fazer: fazer as typeof fetch, guardar: async (g: JaFeitaGuardada) => { a.salva = structuredClone(g); } } };
  };

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    process.env.ANTHROPIC_API_KEY = "teste";
    process.env.AUTH_SECRET ??= "segredo-de-teste";
    (globalThis as any).prisma = undefined;
    prisma = (await import("@/lib/prisma")).prisma;
    vi.useFakeTimers({ toFake: ["Date"], now: AGORA });
    await semearAbrirOs(prisma);
    await prisma.tipoEquipamentoCustom.create({ data: { id: "te", empresaId: "e1", nome: "Split", chaveEnum: "AR_CONDICIONADO_SPLIT" } });
    await prisma.checklistTipoItem.createMany({ data: [
      { id: "i-filtro", empresaId: "e1", tipoEquipamentoId: "te", texto: "Limpeza dos filtros", ordem: 1 },
      { id: "i-succao", empresaId: "e1", tipoEquipamentoId: "te", texto: "Pressão de sucção", tipoResposta: "MEDICAO", unidade: "psi", ordem: 2 },
    ] });
    await prisma.equipamento.updateMany({ where: { id: { in: ["q-sal", "q-s1"] } }, data: { tipoEquipamentoId: "te" } });
    await prisma.equipamento.update({ where: { id: "q-sal" }, data: { numeroSerie: " SN-778 " } });
    await prisma.equipamento.updateMany({ where: { id: { in: ["q-s1", "q-s2"] } }, data: { numeroSerie: "REPETIDA" } });
    await prisma.qrcode.createMany({ data: [
      { empresaId: "e1", codigo: "QR-1", equipamentoId: "q-s1", tokenPublico: "tok-s1" }, { empresaId: "e1", codigo: "QR-2", equipamentoId: "q-uti", tokenPublico: "tok-uti", canceladoEm: AGORA }, { empresaId: "e2", codigo: "QR-9", equipamentoId: "x-uti", tokenPublico: "tok-x" },
    ] });
  });
  beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"], now: AGORA }); m.modelo = null; m.avisados = []; entrar(); });
  afterAll(async () => {
    vi.useRealTimers();
    delete process.env.ANTHROPIC_API_KEY;
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`).catch(() => {});
    await prisma?.$disconnect();
  });

  it("a fala monta o cartão, com o trecho de cada campo; nada é gravado na leitura", async () => {
    m.modelo = DO_MODELO;
    const antes = await total();
    const { json } = await ler(FALA);
    expect(json.cartao).toMatchObject({ clienteId: "c-pao", unidadeId: "un-pao", tipoOsId: "to-pre", equipamentos: [{ id: "q-sal" }], tecnicos: [{ id: "t-rafael" }], responsavelId: "t-rafael", descricao: "fiz a preventiva", dia: "2026-12-14", inicio: "14:00", fim: "15:30", veiculoId: null });
    expect(json.trechos).toMatchObject({ cliente: "na Padaria Pão Quente", tipo: "a preventiva", executor: "o Rafael Lima", dia: "Ontem", inicio: "das 14h às 15h30" });
    expect(emBranco(json.cartao)).toEqual([]);
    const c = await checklist(json.cartao, FALA);
    expect(c.equipamentos).toHaveLength(1);
    expect(c.equipamentos[0].itens.map((i) => [i.itemId, i.status])).toEqual([["i-filtro", "OK"]]);
    expect(c.equipamentos[0].faltam.map((f) => f.itemId)).toEqual(["i-succao"]);
    expect(c.equipamentos[0].pecas).toMatchObject([{ quantidade: 1 }]);
    expect(await total()).toBe(antes);
  });

  it("o que não foi dito fica em branco, inclusive o tipo mais usado e o que o modelo inventou", async () => {
    m.modelo = { cliente: DO_MODELO.cliente, tipo: { valor: "Corretiva", trecho: "corretiva" }, tecnico: { valor: "Bruno Teixeira", trecho: "Bruno" }, dia: { valor: "hoje", trecho: "hoje" } };
    const { json } = await ler("Fui na Padaria Pão Quente e limpei tudo");
    expect(json.cartao.clienteId).toBe("c-pao");
    expect(emBranco(json.cartao)).toEqual(["equipamentos", "tipo", "servico", "executor", "dia", "inicio", "diaFim", "fim"]);
    expect(Object.keys(errosDoCartao(json.cartao, AGORA)).sort()).toEqual(["dia", "diaFim", "executor", "fim", "inicio", "servico", "tipo"]);
  });

  it("sem equipamento, o material dito entra na lista do cartão", async () => {
    m.modelo = { cliente: DO_MODELO.cliente };
    const { json } = await ler("Fui na Padaria Pão Quente. Troquei 1 capacitor.");
    expect(json.cartao.materiais).toMatchObject([{ quantidade: 1, trecho: expect.stringMatching(/capacitor/i) }]);
    m.modelo = DO_MODELO;
    expect((await ler(FALA)).json.cartao.materiais).toEqual([]);
  });

  it("dois parecidos viram opções, e a escolha preenche; o resto do que foi dito não se perde", async () => {
    m.modelo = { cliente: { valor: "Santa Clara", trecho: "no Santa Clara" }, equipamentos: [{ valor: "split da recepção", trecho: "split da recepção" }], tecnico: { valor: "Rafael", trecho: "o Rafael" }, tipo: { valor: "corretiva", trecho: "corretiva" } };
    const fala = "Fui no Santa Clara, corretiva no split da recepção, com o Rafael";
    const { json } = await ler(fala);
    expect(json.cartao).toMatchObject({ clienteId: "c-hsc", tipoOsId: "to-cor", equipamentos: [], tecnicos: [] });
    expect(json.opcoes.equipamentos).toHaveLength(2);
    expect(json.opcoes.executor).toEqual(["Rafael Lima", "Rafael Nunes"]);
    const b = json.opcoes.equipamentos!.find((o) => o.includes("Bloco B"))!;
    // A escolha usa a leitura já feita: a IA não é chamada de novo
    m.modelo = null;
    const depois = (await ler(fala, { escolhas: { equipamentos: b, executor: "Rafael Nunes" }, leitura: json.leitura })).json;
    expect(depois.cartao).toMatchObject({ unidadeId: "un-b", equipamentos: [{ id: "q-recb" }], tecnicos: [{ id: "t-nunes" }] });
    expect(depois.opcoes).toEqual({});
  });

  it("o QR e a etiqueta dizem o equipamento, o cliente e o local; cancelado, de outra empresa ou série repetida não", async () => {
    const qr = (await ler("", { qrs: ["https://frivo.exemplo/qr/tok-s1"] })).json;
    expect(qr.cartao).toMatchObject({ clienteId: "c-esc", unidadeId: "un-esc", equipamentos: [{ id: "q-s1" }] });
    expect(qr.cartao.nomes).toMatchObject({ "c-esc": "Escola Horizonte", "un-esc": "Sede" });
    expect((await ler("", { series: ["sn-778"] })).json.cartao).toMatchObject({ clienteId: "c-pao", equipamentos: [{ id: "q-sal" }] });
    const nada = (await ler("", { qrs: ["tok-uti", "tok-x"], series: ["REPETIDA", "NADA-1"] })).json;
    expect(nada.cartao).toMatchObject({ clienteId: "", equipamentos: [] });
    expect(nada.avisos.equipamentos).toBe("QR Code não reconhecido. Mais de um equipamento com o número de série REPETIDA. Vincule o certo. Número de série NADA-1 não encontrado no cadastro.");
    expect((await ler("", { qrs: ["tok-s1"], series: ["sn-778"] })).json).toMatchObject({ cartao: { clienteId: "", equipamentos: [] }, avisos: { equipamentos: expect.stringContaining("clientes diferentes") } });
  });

  it("com a IA fora do ar, a regra lê os nomes do cadastro, o dia e a hora", async () => {
    const { json } = await ler(FALA);
    expect(json.cartao).toMatchObject({ clienteId: "c-pao", tipoOsId: "to-pre", tecnicos: [{ id: "t-rafael" }], dia: "2026-12-14", inicio: "14:00", fim: "15:30", descricao: "" });
    expect(json.trechos).toMatchObject({ cliente: "Padaria Pão Quente", executor: "Rafael Lima" });
    // A leitura volta na escolha de uma opção
    expect(await ler(FALA, { leitura: json.leitura, escolhas: { executor: "Rafael Nunes" } })).toMatchObject({ status: 200, json: { cartao: { clienteId: "c-pao", tecnicos: [{ id: "t-nunes" }] } } });
  });

  it("sem criar OS ou com o módulo Frivo IA desligado, não lê", async () => {
    const sem = permissoesTotais(); (sem as any).ordens.criar = false;
    entrar(sem, { role: "GESTOR" });
    expect((await ler(FALA)).status).toBe(403);
    entrar();
    await prisma.empresaModulo.updateMany({ where: { empresaId: "e1", modulo: "frivoIa" }, data: { ativo: false } });
    (await import("@/lib/modulos/servidor") as any).esquecerModulos?.("e1");
    vi.setSystemTime(new Date(AGORA.getTime() + 3_600_000));
    expect((await ler(FALA)).status).toBe(403);
    await prisma.empresaModulo.updateMany({ where: { empresaId: "e1", modulo: "frivoIa" }, data: { ativo: true } });
    vi.setSystemTime(new Date(AGORA.getTime() + 7_200_000));
    expect((await ler(FALA)).status).toBe(200);
  });

  it("a internet cai em cada passo, antes e depois de o servidor gravar: uma OS, uma vez cada gravação", async () => {
    m.modelo = DO_MODELO;
    const { cartao } = (await ler(FALA)).json;
    const { equipamentos } = await checklist(cartao, FALA);
    const antes = await total(), g = confirmada(cartao, equipamentos, 2);
    g.fotos[0] = { ...g.fotos[0], legenda: "Filtro antes da limpeza", de: { equipamentoId: "q-sal", momento: "ANTES" } };
    g.fotos[1] = { ...g.fotos[1], legenda: "Quadro elétrico" };
    g.operacoes = operacoesDoCartao(cartao, Object.fromEntries(Object.entries(g.conferidas!).map(([k, v]) => [k, v.operacoes])), g.fotos, randomUUID, g.confirmadaEm!);
    g.operacoes!.splice(-1, 0, medicao(g));
    const { a, meios } = aparelho((n, depois) => (n === 1 && !depois) || (n === 2 && depois) || (n === 4 && !depois) || (n === 5 && depois));
    let r = g;
    for (let i = 0; i < 6 && !r.enviada; i++) r = await enviar(a.salva ?? g, meios);
    expect(r).toMatchObject({ enviada: true, concluida: true, avisos: [], fotos: [] });
    expect(await total()).toBe(antes + 1);
    const atividadeId = r.os!.atividadeId;
    expect(await prisma.atividadeOs.findUnique({ where: { id: atividadeId }, select: { status: true, iniciadaEm: true, concluidaEm: true, resumo: true } }))
      .toEqual({ status: "CONCLUIDA", iniciadaEm: new Date("2026-12-14T17:00:00Z"), concluidaEm: new Date("2026-12-14T18:30:00Z"), resumo: "fiz a preventiva" });
    expect((await prisma.checklistResposta.findMany({ where: { atividadeId }, orderBy: { itemId: "asc" } })).map((x: any) => [x.itemId, x.status, x.valor && Number(x.valor)])).toEqual([["i-filtro", "OK", null], ["i-succao", null, 118]]);
    // Cada foto com a legenda dela: a do equipamento, de antes, e a geral da OS
    const legendas = async () => [await prisma.fotoAtendimento.findMany({ where: { atividadeId }, select: { momento: true, legenda: true } }), await prisma.osAnexo.findMany({ where: { atividadeId }, select: { legenda: true } })];
    expect(await legendas()).toEqual([[{ momento: "ANTES", legenda: "Filtro antes da limpeza" }], [{ legenda: "Quadro elétrico" }]]);
    expect(await prisma.atividadeMaterial.count({ where: { atividadeId } })).toBe(1);
    expect(m.avisados).toEqual([]);
    // Confirmar de novo o mesmo registro, com tudo já enviado ou com o aparelho sem saber disso
    await enviar(r, meios);
    await enviar({ ...g }, meios);
    expect(await total()).toBe(antes + 1);
    expect(await legendas()).toEqual([[{ momento: "ANTES", legenda: "Filtro antes da limpeza" }], [{ legenda: "Quadro elétrico" }]]);
    expect(await prisma.atividadeMaterial.count({ where: { atividadeId } })).toBe(1);
  });

  it.each([7, -7])("o relógio do aparelho %i minutos fora não muda a hora dita", async (minutos) => {
    m.modelo = DO_MODELO;
    const { cartao } = (await ler(FALA)).json;
    const g = confirmada(cartao, (await checklist(cartao, FALA)).equipamentos);
    g.operacoes!.splice(-1, 0, medicao(g));
    const r = await enviar(g, { ...aparelho().meios, agora: () => new Date(AGORA.getTime() + minutos * 60_000) });
    expect(r).toMatchObject({ concluida: true, avisos: [] });
    expect(await prisma.atividadeOs.findUnique({ where: { id: r.os!.atividadeId }, select: { iniciadaEm: true, concluidaEm: true } }))
      .toEqual({ iniciadaEm: new Date("2026-12-14T17:00:00Z"), concluidaEm: new Date("2026-12-14T18:30:00Z") });
  });

  it("a medição não dita segura a conclusão, com o motivo da tela; serviço de dez dias atrás fica com as horas reais", async () => {
    m.modelo = DO_MODELO;
    const { cartao } = (await ler(FALA)).json;
    const falta = await enviar(confirmada(cartao, (await checklist(cartao, FALA)).equipamentos), aparelho().meios);
    expect(falta).toMatchObject({ enviada: true });
    expect(falta.concluida).toBeFalsy();
    expect(falta.avisos).toEqual([expect.stringContaining("Pressão de sucção")]);
    // Falta concluir, e as horas são as do serviço
    expect(await prisma.atividadeOs.findUnique({ where: { id: falta.os!.atividadeId }, select: { status: true, iniciadaEm: true, concluidaEm: true } }))
      .toEqual({ status: "EM_ANDAMENTO", iniciadaEm: new Date("2026-12-14T17:00:00Z"), concluidaEm: new Date("2026-12-14T18:30:00Z") });

    const velha = await enviar(confirmada({ ...cartao, dia: "2026-12-05", diaFim: "2026-12-05", equipamentos: [{ id: "q-cam", nome: "Câmara fria", detalhe: "" }] }), aparelho().meios);
    expect(velha).toMatchObject({ enviada: true, concluida: true, avisos: [] });
    expect(await prisma.atividadeOs.findUnique({ where: { id: velha.os!.atividadeId }, select: { iniciadaEm: true, concluidaEm: true } })).toEqual({ iniciadaEm: new Date("2026-12-05T17:00:00Z"), concluidaEm: new Date("2026-12-05T18:30:00Z") });
  });

  it("a recusa da OS volta para o campo do cartão e nada é gravado", async () => {
    m.modelo = DO_MODELO;
    const { cartao } = (await ler(FALA)).json, antes = await total();
    const r = await enviar(confirmada({ ...cartao, tipoOsId: "to-ins", tecnicos: [{ id: "t-carlos", nome: "Carlos Mendes" }], responsavelId: "t-carlos" }), aparelho().meios);
    expect(r).toMatchObject({ confirmadaEm: null, erro: expect.any(String) });
    expect(r.enviada).toBeFalsy();
    expect(await total()).toBe(antes);
  });

  it("pelo app do técnico: a OS é dele, com o equipamento, as horas reais e só os tipos que ele atende", async () => {
    entrar({ ...PRESETS.TECNICO, ordens: { ...PRESETS.TECNICO.ordens, criar: true } } as Permissoes, { id: "u-rafael", name: "Rafael Lima", email: "t-rafael@empresa.exemplo", role: "TECNICO", tecnicoId: "t-rafael" });
    m.modelo = { ...DO_MODELO, tecnico: { valor: "Bruno Teixeira", trecho: "o Bruno Teixeira" } };
    const fala = FALA.replace("o Rafael Lima", "o Bruno Teixeira"), { json, status } = await ler(fala);
    expect(status).toBe(200);
    expect(json.cartao).toMatchObject({ clienteId: "c-pao", tecnicos: [{ id: "t-rafael", nome: "Rafael Lima" }], responsavelId: "t-rafael", contratoId: "", equipeId: null });
    expect(json.trechos.executor).toBeUndefined();
    // A escolha no cartão: os equipamentos do cliente, só da empresa
    const { GET } = await import("@/app/api/ordens/ja-feita/equipamentos/route");
    const doCliente = async (id: string) => (await (await GET(new NextRequest(`http://localhost/x?clienteId=${id}`))).json()).map((e: { id: string }) => e.id);
    expect(await doCliente("c-pao")).toContain("q-sal");
    expect(await doCliente("x-hsc")).toEqual([]);
    const { equipamentos } = await checklist(json.cartao, fala), antes = await total();
    const g = { ...confirmada(json.cartao, equipamentos, 2), app: true };
    // O tipo de OS pede uma foto de antes e uma de depois: a pessoa marcou no cartão
    g.fotos = g.fotos.map((f, i) => ({ ...f, de: { equipamentoId: "q-sal", momento: i ? "DEPOIS" : "ANTES" } }));
    g.operacoes = operacoesDoCartao(json.cartao, { "q-sal": [{ tipo: "resposta", atividadeId: "", equipamentoId: "q-sal", itemId: "i-succao", dados: { valor: 118, unidade: "psi" } } as any, ...operacoesDaConferencia("", { equipamento: { id: "q-sal" } as any, observacao: null }, { itens: equipamentos[0].itens, campos: [], pecas: [], observacao: null, parado: false, tudoNormal: [] } as any)] }, g.fotos, randomUUID, g.confirmadaEm!, true);
    const { a, meios } = aparelho((n, depois) => n === 1 && depois);
    let r = await enviar(g, meios);
    expect(r.enviada).toBeFalsy();
    r = await enviar(a.salva ?? g, meios);
    expect(r).toMatchObject({ enviada: true, concluida: true, avisos: [] });
    expect(a.pedidos.filter((x) => x.endsWith("/api/tecnico/ordens"))).toHaveLength(2);
    expect(await total()).toBe(antes + 1);
    expect(await prisma.atividadeOs.findUnique({ where: { id: r.os!.atividadeId }, select: { status: true, iniciadaEm: true, concluidaEm: true, equipamentos: { select: { equipamentoId: true } } } }))
      .toEqual({ status: "CONCLUIDA", iniciadaEm: new Date("2026-12-14T17:00:00Z"), concluidaEm: new Date("2026-12-14T18:30:00Z"), equipamentos: [{ equipamentoId: "q-sal" }] });
    expect(await prisma.osRegistroDepois.count({ where: { ordemServicoId: r.os!.id, usuarioId: "u-rafael" } })).toBe(1);
  });
});
