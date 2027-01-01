/**
 * Frivo IA, "Abrir OS falando", no PostgreSQL real:
 *  1. as frases de tests/unit/helpers/prova-ia/frases-abrir-os entram pelo chat (responderPergunta), com o modelo
 *     simulado passando os nomes como foram ditos, com o erro junto: o cartão inteiro é conferido e o acerto é medido;
 *  2. o Confirmar grava os campos editados pela rota da tela Nova OS, uma vez só, com os avisos das caixas;
 *  3. o Desfazer cancela a OS. Nenhuma chamada sai para a IA de verdade nem para o e-mail.
 *   PG_TESTE_URL="postgresql://…" npx vitest run tests/unit/frivo-ia-abrir-os-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais, type Permissoes } from "@/lib/permissoes";
import { rotuloEquipe } from "@/lib/atividade-equipe";
import type { EdicaoOs, FormularioOs } from "@/lib/ia/abrir-os";
import { normalizarFala, periodoDaFala } from "@/lib/ia/entender";
import { FRASES, semearAbrirOs, type CartaoCerto, type Dito, type Frase } from "./helpers/prova-ia/frases-abrir-os";
import { modeloSimulado } from "./helpers/prova-ia/modelo-simulado";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_ia_abrir_os_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
/** Terça, 15/12/2026, 10:00 em Brasília */
const AGORA = new Date("2026-12-15T13:00:00Z");
vi.setConfig({ testTimeout: 60_000, hookTimeout: 180_000 });

const m = vi.hoisted(() => ({ sessao: null as any, emails: [] as any[], emailFalha: false, avisados: [] as string[][] }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => m.sessao) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
vi.mock("@/lib/email", async (orig) => ({ ...(await orig<typeof import("@/lib/email")>()), enviarEmail: vi.fn(async (empresaId: string, e: any) => { m.emails.push({ empresaId, ...e }); return m.emailFalha ? { ok: false, erro: "caixa cheia" } : { ok: true }; }) }));
vi.mock("@/lib/push/eventos", async (orig) => ({ ...(await orig<typeof import("@/lib/push/eventos")>()), agendarPush: (fn: () => unknown) => { void fn(); }, notificarAtribuicao: vi.fn(async (_id: string, tecnicos: string[]) => { m.avisados.push(tecnicos); return null; }) }));

const conhecido = (s: string) => s.toLowerCase();
/** Cada trecho do que o modelo passa tem de estar na frase, do jeito que foi dito */
const trechos = ({ hora: _h, prioridade: _p, avisarCliente: _a, equipamentos, outrosTecnicos, ...d }: Dito) => [...Object.values(d), ...(equipamentos ?? []), ...(outrosTecnicos ?? [])] as string[];
/** O dia da frase sai da regra do período do Frivo, não de um gabarito */
function dataDe(x: Frase) {
  if (!x.dito.hora) return {};
  const p = periodoDaFala(normalizarFala(x.fala), AGORA);
  return p && p.de === p.ate ? { data: p.de } : {};
}

const ABERTURA = [
  "# Abrir OS falando: as frases de teste", "",
  "Gerado pelo teste `tests/unit/frivo-ia-abrir-os-pg.test.ts`, contra o banco de teste (agora = terça, 15/12/2026, 10:00). As frases foram escritas para o teste, no jeito de quem fala ou digita com pressa. Clientes, equipes e equipamentos são fictícios.", "",
  "**O que foi medido:** o caminho do Frivo, da frase ao cartão. O modelo é simulado e passa os nomes como foram ditos, com o erro junto. O Frivo confere se houve pedido, lê o dia, acha cliente, local, equipamento, equipe e tipo de OS, troca a fala comum pelo termo da tela e, na dúvida, pergunta. O cartão conta como certo quando todos os campos batem.", "",
  "**O que não foi medido:** a leitura da frase pela IA de verdade, que a CI não chama.", "",
  "Com o gabarito conferido, a primeira medição deu 50 de 61. As 11 erradas eram abreviação, erro de digitação e pedido sem \"abre\", e foram corrigidas no código. As mesmas frases serviram para medir e para corrigir: frase nova pode errar.", "",
];
/** O cartão certo em uma linha, ou a pergunta que o chat faz */
function resultadoDe(c: CartaoCerto | { escolher: string; opcoes: string[] } | Record<string, unknown>): string {
  if ("escolher" in c) return `Pergunta qual ${c.escolher}: ${(c.opcoes as string[]).join("; ")}`;
  if (!("cliente" in c)) return Object.values(c).join(" ");
  const x = c as CartaoCerto;
  return [x.cliente, x.local, ...(x.equipamentos ?? []), x.tipo, x.quem, x.dia && `${x.dia.slice(8)}/${x.dia.slice(5, 7)} às ${x.hora}`, x.servico, x.prioridade?.toLowerCase(), x.pediuAviso && "lembra da caixa do aviso ao cliente"].filter(Boolean).join(" · ");
}

describe.skipIf(!URL_PG)("Frivo IA: Abrir OS falando (PostgreSQL real)", () => {
  let prisma: any;
  const segredoAntes = process.env.AUTH_SECRET;
  const entrar = (permissoes: Permissoes = permissoesTotais(), role = "ADMIN", empresaId = "e1") => {
    m.sessao = { user: { id: `u-${empresaId}`, name: "Gestão", email: "x@x.exemplo", empresaId, role, permissoes } };
  };
  const contexto = async () => ({ ...(await (await import("@/lib/ia/contexto-server")).contextoDaSessao())!, agora: AGORA });
  async function falar(fala: string, entrada: Record<string, unknown>) {
    const { responderPergunta } = await import("@/lib/ia/assistente");
    const { cliente, pedidos } = modeloSimulado([{ ferramenta: "preparar_os", entrada }]);
    const r = await responderPergunta({ pergunta: fala, ctx: await contexto(), cliente, historico: [] });
    const paraOModelo = JSON.stringify(pedidos);
    expect(paraOModelo + JSON.stringify(r)).not.toContain("SIGILOSO");
    return { ...r, paraOModelo };
  }
  const preparar = async (entrada: Record<string, unknown>) => (await (await import("@/lib/ia/ferramentas")).executarFerramenta("preparar_os", entrada, await contexto()) as any).dados;
  async function confirmar(token: string, edicao?: unknown) {
    const { POST } = await import("@/app/api/ia/acoes/route");
    const res = await POST(new NextRequest("http://localhost/api/ia/acoes", { method: "POST", body: JSON.stringify({ token, ...(edicao !== undefined && { edicao }) }), headers: { "content-type": "application/json" } }));
    return { status: res.status, json: await res.json().catch(() => null) };
  }
  /** O que o cartão manda sem ninguém mexer em nada */
  const comoEsta = (f: FormularioOs, muda: Partial<EdicaoOs> = {}): EdicaoOs => ({
    clienteId: f.clienteId, unidadeId: f.unidadeId || null, contratoId: f.contratoId || null, equipamentoIds: f.equipamentos.map((e) => e.id), descricao: f.descricao, prioridade: f.prioridade,
    execucao: { tipoOsId: f.tipoOsId, tecnicoIds: f.tecnicos.map((t) => t.id), responsavelId: f.responsavelId, equipeId: f.equipeId, veiculoId: f.veiculoId, dataAgendada: f.dia ? new Date(`${f.dia}T${f.hora}:00-03:00`).toISOString() : null },
    avisarTecnico: f.avisarTecnico, avisarCliente: false, ...muda,
  });
  const nomes = async () => {
    const [clientes, unidades, tipos, equipes] = await Promise.all(["cliente", "unidade", "tipoOs", "equipe"].map((t) => prisma[t].findMany({ where: { empresaId: "e1" } })));
    const de = (l: any[], id: string | null) => { const x = l.find((y) => y.id === id); return x ? x.nomeFantasia || x.nome : undefined; };
    return { clientes, unidades, tipos, equipes, de };
  };
  /** O cartão, com os ids trocados pelos nomes: o que ficou em branco não aparece */
  async function lido(f: FormularioOs): Promise<CartaoCerto> {
    const n = await nomes();
    const equipe = n.de(n.equipes, f.equipeId);
    const quem = [f.responsavelId, ...f.tecnicos.map((t) => t.id)].filter((x, i, l) => x && l.indexOf(x) === i).map((id) => f.tecnicos.find((t) => t.id === id)!.nome).join(", ");
    const c: Record<string, unknown> = {
      cliente: n.de(n.clientes, f.clienteId), local: n.de(n.unidades, f.unidadeId), equipamentos: f.equipamentos.length ? f.equipamentos.map((e) => e.nome) : undefined, tipo: n.de(n.tipos, f.tipoOsId),
      quem: quem ? `${equipe ? `${rotuloEquipe(equipe)}: ` : ""}${quem}` : undefined, dia: f.dia || undefined, hora: f.hora || undefined, servico: f.descricao || undefined, prioridade: f.prioridade === "NORMAL" ? undefined : f.prioridade,
      pediuAviso: f.avisos.some((a) => a.campo === "avisarCliente") || undefined,
    };
    return JSON.parse(JSON.stringify(c));
  }

  beforeAll(async () => {
    process.env.AUTH_SECRET = "segredo-de-teste";
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    prisma = (await import("@/lib/prisma")).prisma;
    vi.useFakeTimers({ toFake: ["Date"], now: AGORA });
    await semearAbrirOs(prisma);
    await import("@/app/api/ia/acoes/route");
  });
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: AGORA });
    m.emails = []; m.avisados = []; m.emailFalha = false;
    entrar();
  });
  afterAll(async () => {
    vi.useRealTimers();
    if (segredoAntes === undefined) delete process.env.AUTH_SECRET; else process.env.AUTH_SECRET = segredoAntes;
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`).catch(() => {});
    await prisma?.$disconnect();
  });

  it("as frases: cada trecho está na fala como foi dito, e são pelo menos 60 diferentes", () => {
    expect(new Set(FRASES.map((x) => x.fala)).size).toBeGreaterThanOrEqual(60);
    for (const x of FRASES) for (const t of trechos(x.dito)) expect(conhecido(x.fala), `${x.fala} -> ${t}`).toContain(conhecido(t));
  });

  it("o acerto do cartão em cada frase, medido por jeito de falar", async () => {
    const antes = await prisma.ordemServico.count();
    const porJeito = new Map<string, { certas: number; total: number }>();
    const erradas: string[] = [], linhas: string[] = [];
    for (const x of FRASES) {
      const r = await falar(x.fala, { ...x.dito, ...dataDe(x) });
      const f = r.propostas?.[0]?.formulario;
      let veio: unknown = f ? await lido(f) : null;
      if (!f) {
        const d = await preparar({ ...x.dito, ...dataDe(x) });
        veio = d;
      }
      const j = porJeito.get(x.jeito) ?? { certas: 0, total: 0 };
      j.total++;
      const ordenado = (o: any) => JSON.stringify(Object.entries(o).sort(([a], [b]) => a.localeCompare(b)));
      if (ordenado(veio) === ordenado(x.certo)) j.certas++;
      else erradas.push(`${x.fala}\n     veio ${JSON.stringify(veio)}\n    certo ${JSON.stringify(x.certo)}\n    texto ${r.resposta}`);
      porJeito.set(x.jeito, j);
      linhas.push(`| ${linhas.length + 1} | ${x.jeito} | ${x.fala} | ${resultadoDe(x.certo)} |`);
      // Nada é adivinhado nem gravado ao preparar, e o aviso ao cliente nunca vem marcado
      expect(JSON.stringify(f ?? {})).not.toContain('"avisarCliente":true');
      if (r.propostas?.[0]) expect(r.paraOModelo).not.toContain(r.propostas[0].token);
    }
    expect(await prisma.ordemServico.count()).toBe(antes);
    const placar = [...porJeito].map(([j, n]) => `${j}: ${n.certas} de ${n.total}`);
    const certas = [...porJeito.values()].reduce((s, n) => s + n.certas, 0);
    if (process.env.PLACAR) console.log([`ACERTO ${certas} de ${FRASES.length}`, ...placar, ...erradas].join("\n"));
    expect(erradas).toEqual([]);
    // O documento da prova mostra o que foi medido aqui
    const doc = [
      ...ABERTURA, "| Jeito de falar | Cartão certo |", "| --- | --- |", ...[...porJeito].map(([j, n]) => `| ${j} | ${n.certas} de ${n.total} |`), `| Todas | ${certas} de ${FRASES.length} |`,
      "", "## Frase por frase", "", "| # | Jeito | Frase | O que o chat prepara |", "| --- | --- | --- | --- |", ...linhas, "",
    ].join("\n");
    const arquivo = path.join(RAIZ, "docs/frivo-ia/abrir-os-falando.md");
    if (process.env.PLACAR) writeFileSync(arquivo, doc);
    expect(readFileSync(arquivo, "utf8")).toBe(doc);
  }, 180_000);

  const pedido = { cliente: "santa clara", equipamentos: ["split da uti"], equipe: "equipe alfa", tipo: "corretiva", descricao: "split da uti sem gás", data: "2026-12-16", hora: "08:00", avisarCliente: true };

  it("o cartão: linhas, veículo da equipe, aviso ao cliente desmarcado com o porquê; os ids não vão ao modelo", async () => {
    const { proposta: p } = await preparar(pedido);
    expect(p.linhas).toEqual([
      "Cliente: Santa Clara", "Local: Bloco A", "Equipamento: Split UTI — LG Dual Inverter", "Tipo de OS: Corretiva", "Serviço: split da uti sem fluido refrigerante",
      "Quem executa: Equipe Alfa: Rafael Lima, Bruno Teixeira", "Veículo: FRV1A11 — Renault Kangoo", "Quando: 16/12 às 08:00", "Prioridade: Normal",
    ]);
    expect(p.formulario).toMatchObject({ veiculoId: "v-alfa", equipeId: "eq-alfa", responsavelId: "t-rafael", avisarTecnico: true, podeAvisarCliente: true });
    expect(p.formulario).not.toHaveProperty("avisarCliente");
    expect(p.avisos).toContain("Aviso ao cliente pedido: marque a caixa no cartão para enviar.");
    const { semSelo } = await import("@/lib/ia/proposta");
    expect(JSON.stringify(semSelo({ proposta: p }))).not.toMatch(/un-a|q-uti|t-rafael|eq-alfa/);
    // Técnico sozinho: o veículo padrão dele
    expect((await preparar({ cliente: "escola horizonte", tecnico: "ana" })).proposta.formulario).toMatchObject({ equipeId: null, veiculoId: "v-ana" });
  });

  it("Confirmar como está: uma OS com equipamento, equipe e veículo; técnico avisado, cliente não", async () => {
    const { proposta: p } = await preparar(pedido);
    const n = await prisma.ordemServico.count();
    const r = await confirmar(p.token, comoEsta(p.formulario));
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    const os = await prisma.ordemServico.findFirst({ orderBy: { criadoEm: "desc" }, where: { empresaId: "e1" }, include: { historico: true, atividades: { include: { tecnicosEquipe: true, equipamentos: true } } } });
    const a = os.atividades[0];
    expect([os.clienteId, os.unidadeId, os.tipoOsId, os.descricao, os.atividades.length]).toEqual(["c-hsc", "un-a", "to-cor", "split da uti sem fluido refrigerante", 1]);
    expect([a.tecnicoId, a.equipeId, a.veiculoId, a.dataAgendada.toISOString(), a.tecnicosEquipe.map((t: any) => t.tecnicoId), a.equipamentos.map((e: any) => e.equipamentoId)])
      .toEqual(["t-rafael", "eq-alfa", "v-alfa", "2026-12-16T11:00:00.000Z", ["t-bruno"], ["q-uti"]]);
    expect(r.json.feito).toMatchObject({ texto: `${os.numero} aberta.`, href: `/ordens/${os.id}` });
    expect(r.json.feito.linhas).toEqual([
      "Cliente: Santa Clara", "Local: Bloco A", "Equipamento: Split UTI — LG Dual Inverter", "Tipo de OS: Corretiva", "Quem executa: Equipe Alfa: Rafael Lima, Bruno Teixeira", "Veículo: FRV1A11 — Renault Kangoo",
      "Quando: 16/12 às 08:00", "Prioridade: Normal", "Aviso ao técnico: no app, para Rafael Lima; sem acesso ao app: Bruno Teixeira", "Aviso ao cliente: não enviado",
    ]);
    expect(m.emails).toEqual([]);
    expect(m.avisados).toEqual([["t-rafael", "t-bruno"]]);

    // Repetir o Confirmar, até com outros campos, não abre a segunda; o cartão mostra a que já existe
    const de2 = await Promise.all([confirmar(p.token, comoEsta(p.formulario)), confirmar(p.token, comoEsta(p.formulario, { descricao: "Outro serviço" })), confirmar(p.token)]);
    for (const x of de2) expect([x.status, x.json]).toEqual([409, { erro: "Esta proposta já foi confirmada.", jaConfirmada: true, href: `/ordens/${os.id}` }]);
    expect(await prisma.ordemServico.count()).toBe(n + 1);

    // Desfazer cancela a OS
    expect(r.json.feito.desfazer.texto).toBe(`A ${os.numero} fica cancelada.`);
    const volta = await confirmar(r.json.feito.desfazer.token);
    expect([volta.status, volta.json.feito.texto]).toEqual([200, `${os.numero} cancelada.`]);
    expect((await prisma.ordemServico.findUnique({ where: { id: os.id } })).status).toBe("CANCELADA");
  });

  it("dois Confirmar ao mesmo tempo: uma OS", async () => {
    const { proposta: p } = await preparar(pedido);
    const n = await prisma.ordemServico.count();
    const rs = await Promise.all([1, 2, 3].map(() => confirmar(p.token, comoEsta(p.formulario))));
    expect(rs.map((r) => r.status).sort()).toEqual([200, 409, 409]);
    expect(await prisma.ordemServico.count()).toBe(n + 1);
  });

  it("os campos editados no cartão são os que valem, conferidos pela rota da tela", async () => {
    const { proposta: p } = await preparar(pedido);
    const ed = comoEsta(p.formulario);
    const execucao = { ...ed.execucao, tipoOsId: "to-pre", tecnicoIds: ["t-ana"], responsavelId: "t-ana", equipeId: null, veiculoId: null, dataAgendada: null };
    const n = await prisma.ordemServico.count();
    // O que a tela recusaria volta como erro, nada grava e o Confirmar continua valendo
    for (const [errada, motivo] of [
      [{ ...ed, unidadeId: "un-esc" }, /local/i], [{ ...ed, equipamentoIds: ["q-bib"] }, /equipamento/i], [{ ...ed, equipamentoIds: ["x-uti"] }, /equipamento/i], [{ ...ed, clienteId: "x-hsc" }, /cliente/i],
      [{ ...ed, execucao: { ...ed.execucao, tecnicoIds: [], responsavelId: null, equipeId: null } }, /executa|equipe|colaborador/i], [{ ...ed, execucao: { ...ed.execucao, tipoOsId: "" } }, /tipo/i],
      [{ ...ed, execucao: { ...ed.execucao, tipoOsId: "to-ins", tecnicoIds: ["t-carlos"], responsavelId: "t-carlos", equipeId: null } }, /compet/i],
      [{ ...ed, avisarCliente: true, execucao: { ...ed.execucao, dataAgendada: null } }, /data/i],
    ] as [EdicaoOs, RegExp][]) {
      const r = await confirmar(p.token, errada);
      expect(r.status, JSON.stringify(r.json)).toBeGreaterThanOrEqual(400);
      expect(r.status).toBeLessThan(500);
      expect(r.json.erro).toMatch(motivo);
    }
    expect((await confirmar(p.token, { ...ed, empresaId: "e2" })).status).toBe(400);
    expect(await prisma.ordemServico.count()).toBe(n);
    const r = await confirmar(p.token, { ...ed, clienteId: "c-pao", unidadeId: "un-pao", equipamentoIds: ["q-cam", "q-sal"], descricao: "Limpeza geral", prioridade: "ALTA", execucao, avisarTecnico: false });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    expect(r.json.feito.linhas).toEqual([
      "Cliente: Padaria Pão Quente", "Local: Loja Centro", "Equipamentos: Câmara fria — Danfoss Optyma; Split Salão — Elgin Eco", "Tipo de OS: Preventiva", "Quem executa: Ana Costa",
      "Quando: sem data (agendar depois)", "Prioridade: Alta", "Aviso ao técnico: não enviado", "Aviso ao cliente: não enviado",
    ]);
    expect(await prisma.ordemServico.count()).toBe(n + 1);
    expect(m.avisados).toEqual([]);
  });

  it("caixa do cliente marcada: um e-mail da visita, no Histórico; o Desfazer avisa que o e-mail não volta", async () => {
    const { proposta: p } = await preparar(pedido);
    const r = await confirmar(p.token, comoEsta(p.formulario, { avisarCliente: true }));
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    expect(m.emails).toHaveLength(1);
    expect(m.emails[0]).toMatchObject({ empresaId: "e1", tipo: "VISITA_AGENDADA", para: "c-hsc@cliente.exemplo", variaveis: { cliente_nome: "Santa Clara" } });
    expect(r.json.feito.linhas.at(-1)).toBe("Aviso ao cliente: e-mail para c-hsc@cliente.exemplo");
    const osId = r.json.feito.href.split("/").at(-1);
    expect((await prisma.osHistorico.findMany({ where: { ordemServicoId: osId } })).map((h: any) => h.acao)).toEqual(expect.arrayContaining(["Frivo IA", "Cliente avisado da visita"]));
    expect(r.json.feito.desfazer.texto).toMatch(/O e-mail enviado ao cliente não volta\.$/);
    // Repetir não manda outro
    await confirmar(p.token, comoEsta(p.formulario, { avisarCliente: true }));
    expect(m.emails).toHaveLength(1);
  });

  it("e-mail que falha não derruba a OS: o cartão diz que não saiu e o Confirmar não abre outra", async () => {
    m.emailFalha = true;
    const { proposta: p } = await preparar(pedido);
    const n = await prisma.ordemServico.count();
    const r = await confirmar(p.token, comoEsta(p.formulario, { avisarCliente: true }));
    expect(r.status).toBe(200);
    expect(r.json.feito.linhas.at(-1)).toMatch(/^Aviso ao cliente: não enviado \(.*caixa cheia\)$/);
    expect((await confirmar(p.token, comoEsta(p.formulario, { avisarCliente: true }))).status).toBe(409);
    expect(await prisma.ordemServico.count()).toBe(n + 1);
  });

  it("permissões da tela: sem criar OS não há cartão; sem editar OS não há aviso ao cliente", async () => {
    const todas = permissoesTotais() as any;
    entrar({ ...todas, ordens: { ...todas.ordens, criar: false } }, "GESTOR");
    const { executarFerramenta } = await import("@/lib/ia/ferramentas");
    expect((await executarFerramenta("preparar_os", pedido, await contexto()) as any).ok).toBe(false);
    entrar({ ...todas, ordens: { ...todas.ordens, editar: false } }, "GESTOR");
    const { proposta: p } = await preparar(pedido);
    expect(p.formulario.podeAvisarCliente).toBe(false);
    expect(p.avisos).toContain("Este perfil não envia aviso ao cliente.");
    const n = await prisma.ordemServico.count();
    const r = await confirmar(p.token, comoEsta(p.formulario, { avisarCliente: true }));
    expect([r.status, r.json.erro]).toEqual([400, "Este perfil não envia aviso ao cliente. Desmarque a caixa para abrir a OS."]);
    expect(await prisma.ordemServico.count()).toBe(n);
    expect(m.emails).toEqual([]);
    expect((await confirmar(p.token, comoEsta(p.formulario))).status).toBe(200);
  });

  it("nomes iguais no cadastro: sem perguntar \"A ou A?\", o campo fica em branco para escolher no cartão", async () => {
    await prisma.tipoOs.create({ data: { id: "to-cor2", empresaId: "e1", nome: "Corretiva" } });
    const gemeo = { empresaId: "e1", unidadeId: "un-pao", tipo: "AR_CONDICIONADO_SPLIT", nome: "Cassete", marca: "LG", modelo: "X" };
    await prisma.equipamento.createMany({ data: [{ id: "q-g1", ...gemeo }, { id: "q-g2", ...gemeo }] });
    try {
      const { proposta: p } = await preparar({ cliente: "padaria pão quente", equipamentos: ["cassete"], tipo: "corretiva", tecnico: "ana" });
      expect([p.formulario.tipoOsId, p.formulario.equipamentos]).toEqual(["", []]);
      expect(p.avisos).toContain('2 equipamentos com o nome "cassete". Vincule o certo no cartão.');
    } finally {
      await prisma.equipamento.deleteMany({ where: { id: { in: ["q-g1", "q-g2"] } } });
      await prisma.tipoOs.delete({ where: { id: "to-cor2" } });
    }
  });

  it("a edição só entra no cartão da OS nova", async () => {
    const { assinarProposta } = await import("@/lib/ia/acoes-token");
    const { proposta: p } = await preparar(pedido);
    const outro = assinarProposta({ tipo: "criar_cobranca", dados: {}, empresaId: "e1", usuarioId: "u-e1" } as any);
    expect(await confirmar(outro as string, comoEsta(p.formulario))).toMatchObject({ status: 400, json: { erro: "Este cartão não aceita edição." } });
  });
});
