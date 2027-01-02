/**
 * COMANDO PELO WHATSAPP, entrega 3, no PostgreSQL real e pelas rotas de verdade (Meta e leitura simuladas): o serviço já
 * feito, com as fotos da conversa.
 *  - nada é gravado antes do Confirmar, e a foto só é baixada depois dele;
 *  - dois toques, a repetição da Meta e o envio interrompido dão UMA OS, com cada foto uma vez;
 *  - a foto de uma pessoa ou de uma empresa nunca entra na OS de outra;
 *  - a empresa que manda o relatório sozinho confirma pelo link; o cliente nunca é avisado pela conversa;
 *  - foto que não veio e OS que não concluiu são ditas.
 *   PG_TESTE_URL="postgresql://…" npx vitest run tests/unit/whatsapp-comando-ja-feito-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais } from "@/lib/permissoes";
import { assinar } from "@/lib/whatsapp/assinatura";
import { MSG } from "@/lib/whatsapp/comando/regras";
import { semearAbrirOs } from "./helpers/prova-ia/frases-abrir-os";
import { modeloSimulado } from "./helpers/prova-ia/modelo-simulado";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_wa_feito_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
/** Terça, 15/12/2026, 10:00 em Brasília */
const AGORA = new Date("2026-12-15T13:00:00Z");
vi.setConfig({ testTimeout: 60_000, hookTimeout: 180_000 });

// Credenciais e números FICTÍCIOS
const CONTA = {
  e1: { token: "EAAG-token-ficticio-empresa-1-0000000000AAAA", segredo: "segredoapp1ficticio0000000000001", pnid: "100000000000001", chave: "a".repeat(32) },
  e2: { token: "EAAG-token-ficticio-empresa-2-0000000000BBBB", segredo: "segredoapp2ficticio0000000000002", pnid: "100000000000002", chave: "b".repeat(32) },
} as const;
type Emp = keyof typeof CONTA;
const GESTAO = "5511900000001", OUTRO = "5511900000002", ESTRANHO = "5511900000009";

const m = vi.hoisted(() => ({ sessao: null as any, fila: [] as (() => unknown)[], emails: [] as unknown[], envios: [] as any[], falharEnvio: false, seq: 0, roteiro: [] as any[], modelo: [] as any[], leitura: null as Record<string, unknown> | null, relatos: [] as string[], midias: new Map<string, Uint8Array | null>(), baixadas: [] as string[] }));
vi.mock("@/lib/auth", async () => {
  const { sessaoDoServidor } = await import("@/lib/acesso/identidade-servidor");
  return { auth: vi.fn(async () => sessaoDoServidor() ?? m.sessao) };
});
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: (fn: () => unknown) => { m.fila.push(fn); } }));
vi.mock("@/lib/email", async (orig) => ({ ...(await orig<typeof import("@/lib/email")>()), enviarEmail: vi.fn(async (...a: unknown[]) => { m.emails.push(a); return { ok: true }; }) }));
vi.mock("@/lib/ia/assistente", async (orig) => {
  const real = await orig<typeof import("@/lib/ia/assistente")>();
  return { ...real, responderPergunta: (o: any) => { const s = modeloSimulado(m.roteiro); m.modelo.push({ pergunta: o.pergunta, historico: o.historico, kit: o.kit, pedidos: s.pedidos }); return real.responderPergunta({ ...o, cliente: s.cliente }); } };
});
vi.mock("@/lib/ia/texto", async (orig) => ({ ...(await orig<typeof import("@/lib/ia/texto")>()), pedirTextoIA: vi.fn(async (o: { texto: string }) => {
  m.relatos.push(o.texto);
  if (!m.leitura) throw new Error("A IA está indisponível no momento.");
  return { resposta: JSON.stringify(m.leitura), ferramentas: [], uso: { entrada: 900, saida: 120, cacheLeitura: 0, cacheEscrita: 0 }, modelo: "modelo-simulado", custoUsd: 0.001 };
}) }));
vi.mock("@/lib/push/eventos", async (orig) => ({ ...(await orig<typeof import("@/lib/push/eventos")>()), agendarPush: () => {} }));

const resp = (status: number, corpo: unknown) => new Response(JSON.stringify(corpo), { status, headers: { "Content-Type": "application/json" } });
async function metaFalsa(entrada: string | URL | Request, init?: RequestInit) {
  const url = new URL(String(entrada));
  const dono = Object.values(CONTA).find((c) => new Headers(init?.headers).get("authorization") === `Bearer ${c.token}`);
  // A mídia: a Meta dá o endereço, e o arquivo sai dele com o mesmo token
  const midia = url.pathname.split("/").pop()!;
  if (dono && (init?.method ?? "GET") === "GET" && m.midias.has(midia)) {
    const bytes = m.midias.get(midia);
    if (!bytes) return resp(404, { error: { message: "expirou", code: 100 } });
    if (url.host === "graph.facebook.com") return resp(200, { url: `https://lookaside.fbsbx.com/arquivo/${midia}`, mime_type: "image/jpeg", file_size: bytes.length });
    m.baixadas.push(midia);
    return new Response(bytes as BodyInit);
  }
  if (url.host !== "graph.facebook.com" || !dono || !url.pathname.endsWith(`/${dono.pnid}/messages`)) throw new Error(`chamada inesperada: ${url.host}`);
  if (m.falharEnvio) return resp(500, { error: { message: "fora", code: 131000 } });
  m.envios.push({ de: dono.pnid, ...JSON.parse(String(init?.body)) });
  return resp(200, { messages: [{ id: `wamid.OUT${++m.seq}` }] });
}


/** Ontem, 14/12. Quem fez, o tipo, o serviço e as horas ditos por inteiro */
const RELATO = "Serviço feito ontem na Padaria Pão Quente, preventiva no split salão, limpeza dos filtros e da serpentina, com o Rafael Lima, das 14h às 15h30";
const dito = (valor: string) => ({ valor, trecho: valor });
const LEITURA: Record<string, unknown> = { cliente: dito("Padaria Pão Quente"), equipamentos: [dito("split salão")], tipo: dito("preventiva"), servico: dito("limpeza dos filtros e da serpentina"), tecnico: dito("Rafael Lima"), dia: dito("ontem") };

describe.skipIf(!URL_PG)("Serviço já feito pelo WhatsApp, com fotos (PostgreSQL real, Meta e leitura simuladas)", () => {
  let prisma: any, JPEG: Uint8Array;
  const entrar = (id = "u-e1", empresaId = "e1", role = "ADMIN", permissoes = permissoesTotais()) => { m.sessao = { user: { id, name: id, email: `${id}@x.exemplo`, empresaId, role, permissoes, tecnicoId: null } }; };
  const rodarDepois = async () => { while (m.fila.length) await m.fila.shift()!(); };
  async function rota(caminho: string, metodo: string, corpo?: unknown) {
    const mod: any = await import(/* @vite-ignore */ `@/app/api/${caminho}/route`);
    const r: Response = await mod[metodo](new NextRequest(`http://localhost/api/${caminho}`, { method: metodo, ...(corpo !== undefined && { body: JSON.stringify(corpo) }) }));
    return { status: r.status, json: await r.json().catch(() => null) as any };
  }
  /** O aviso da Meta, assinado, na URL da conta. Devolve o que o Frivo mandou de volta */
  async function avisar(msg: Record<string, unknown>, empresa: Emp = "e1", depois = true) {
    const c = CONTA[empresa];
    const bruto = JSON.stringify({ object: "whatsapp_business_account", entry: [{ id: "W", changes: [{ field: "messages", value: { messaging_product: "whatsapp", metadata: { phone_number_id: c.pnid }, messages: [msg] } }] }] });
    const { POST } = await import("@/app/api/webhooks/whatsapp/route");
    const antes = m.envios.length;
    const r = await POST(new NextRequest(`http://localhost/api/webhooks/whatsapp?c=${c.chave}`, { method: "POST", body: bruto, headers: { "X-Hub-Signature-256": assinar(bruto, c.segredo) } }));
    expect(r.status).toBe(200);
    if (depois) await rodarDepois();
    return m.envios.slice(antes);
  }
  let n = 0;
  const base = (de: string) => { vi.setSystemTime(new Date(Date.now() + 1000)); return { id: `wamid.IN${++n}`, from: de, timestamp: String(Math.floor(Date.now() / 1000)) }; };
  const texto = (corpo: string, de = GESTAO) => ({ ...base(de), type: "text", text: { body: corpo } });
  const toque = (id: string, de = GESTAO) => ({ ...base(de), type: "interactive", interactive: { type: "button_reply", button_reply: { id, title: id.split(":")[1] } } });
  const botoes = (envio: any) => Object.fromEntries(envio.interactive.action.buttons.map((b: any) => [b.reply.title, b.reply.id])) as { Confirmar: string; Cancelar: string };
  const corpoDe = (envio: any): string => envio.text?.body ?? envio.interactive?.body?.text;
  const foto = (id: string, legenda?: string, de = GESTAO) => { m.midias.set(id, m.midias.has(id) ? m.midias.get(id)! : JPEG); return { ...base(de), type: "image", image: { id, mime_type: "image/jpeg", ...(legenda && { caption: legenda }) } }; };
  const contar = async (empresaId = "e1") => ({ os: await prisma.ordemServico.count({ where: { empresaId } }), atendimento: await prisma.whatsappMensagem.count({ where: { empresaId } }), comandos: await prisma.whatsappComando.count({ where: { empresaId } }) });

  const chave = (empresaId: Emp, ativo: boolean) => prisma.whatsappConta.updateMany({ where: { empresaId }, data: { config: { comando: { ativo } } } });
  async function conectar(de: string, usuarioId = "u-e1", empresa: Emp = "e1") {
    entrar(usuarioId, empresa);
    const c = await rota("perfil/whatsapp", "POST");
    expect(c.status).toBe(200);
    const [r] = await avisar(texto(c.json.texto, de), empresa);
    return { codigo: c.json.texto as string, resposta: r && corpoDe(r) };
  }

  beforeAll(async () => {
    process.env.AUTH_SECRET = "segredo-de-teste-0123456789abcdef";
    process.env.NEXTAUTH_SECRET = "segredo-de-teste-0123456789abcdef";
    process.env.NEXTAUTH_URL = "https://app.frivo.test";
    process.env.ANTHROPIC_API_KEY = "chave-ficticia";
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    prisma = (await import("@/lib/prisma")).prisma;
    JPEG = new Uint8Array(await (await import("sharp")).default({ create: { width: 1600, height: 1200, channels: 3, background: "#3b82f6" } }).jpeg().toBuffer());
    vi.stubGlobal("fetch", vi.fn(metaFalsa));
    vi.useFakeTimers({ toFake: ["Date"], now: AGORA });
    await semearAbrirOs(prisma);
    await prisma.perfilAcesso.create({ data: { id: "p-operacao", empresaId: "e1", nome: "Operação", permissoes: montarPermissoes({ ordens: ["visualizar", "criar"] }) } });
    await prisma.usuario.create({ data: { id: "u-olga", empresaId: "e1", nome: "Olga Operadora", email: "olga@empresa.exemplo", senha: "x", role: "OPERADOR", perfilAcessoId: "p-operacao" } });
    const { criptografar } = await import("@/lib/crypto");
    for (const e of ["e1", "e2"] as const) {
      await prisma.empresaModulo.create({ data: { empresaId: e, modulo: "whatsapp", ativo: true } });
      await prisma.whatsappConta.create({ data: { id: `conta-${e}`, empresaId: e, phoneNumberId: CONTA[e].pnid, wabaId: `w-${e}`, numeroExibicao: "+55 11 3000-0000", tokenCifrado: criptografar(CONTA[e].token), appSecretCifrado: criptografar(CONTA[e].segredo), chaveWebhook: CONTA[e].chave, origem: "MANUAL", ativo: true } });
    }
  });
  beforeEach(async () => {
    vi.setSystemTime(AGORA);
    m.envios = []; m.emails = []; m.modelo = []; m.fila = []; m.falharEnvio = false; m.roteiro = []; m.leitura = null; m.relatos = []; m.baixadas = []; m.midias.clear();
    await prisma.whatsappComando.deleteMany(); await prisma.whatsappNumero.deleteMany();
    await prisma.whatsappMensagem.deleteMany(); await prisma.whatsappConversa.deleteMany();
    await prisma.iaUso.deleteMany();
    await prisma.usuario.updateMany({ data: { ativo: true, trocarSenha: false } });
    await chave("e1", true); await chave("e2", true);
    entrar();
  });
  afterAll(async () => {
    vi.useRealTimers(); vi.unstubAllGlobals();
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  const ultimo = (envios: any[]) => envios[envios.length - 1];
  const osDe = (empresaId = "e1") => prisma.ordemServico.findMany({ where: { empresaId }, orderBy: { criadoEm: "asc" }, include: { atividades: true } });
  /** O relato lido pelo modelo; devolve o cartão */
  async function contar1(relato = RELATO, leitura: Record<string, unknown> | null = LEITURA, de = GESTAO) {
    m.leitura = leitura;
    const envios = await avisar(texto(relato, de));
    expect(envios).toHaveLength(1);
    return envios[0];
  }
  beforeEach(async () => { await conectar(GESTAO); m.envios = []; });

  const fotosDa = (osId: string) => prisma.osAnexo.findMany({ where: { ordemServicoId: osId }, orderBy: { nome: "asc" } });
  const gravado = async () => [await prisma.ordemServico.count(), await prisma.osAnexo.count(), await prisma.osRegistroDepois.count()];
  const novaOs = async (antes: string[]) => (await osDe()).filter((o: any) => !antes.includes(o.id));
  const ids = async () => (await osDe()).map((o: any) => o.id);

  describe("o relato", () => {
    it("fotos, relato e Confirmar: uma OS concluída com as horas reais, o material e cada foto uma vez", async () => {
      const antes = await gravado(), tinha = await ids();
      // O álbum: a primeira foto pede o relato, as outras entram caladas
      const r1 = await avisar(foto("M1")), r2 = await avisar(foto("M2")), r3 = await avisar(foto("M3"));
      expect([corpoDe(r1[0]), r2, r3]).toEqual([MSG.fotoRecebida, [], []]);
      const cartao = await contar1(`${RELATO}, usei 2 filtros`);
      expect(corpoDe(cartao)).toBe([
        "*Serviço já feito*", "Cliente: Padaria Pão Quente", "Local: Loja Centro", "Equipamento: Split Salão — Elgin Eco", "Tipo de OS: Preventiva", "Serviço: limpeza dos filtros e da serpentina",
        "Quem fez: Rafael Lima", "Quando: 14/12, das 14:00 às 15:30", "Material: filtros: 2 un", "", "Fotos: 3. As enviadas antes do Confirmar também entram.", "A OS é concluída, salvo item obrigatório pendente. O cliente não é avisado.",
      ].join("\n"));
      // A quarta, já com o cartão na conversa, entra calada
      expect(await avisar(foto("M4"))).toEqual([]);
      expect(await gravado()).toEqual(antes);
      expect(m.baixadas).toEqual([]);

      const [feito] = await avisar(toque(botoes(cartao).Confirmar));
      const [os] = await novaOs(tinha);
      expect(corpoDe(feito)).toBe(`${os.numero} registrada e concluída, com 4 fotos.\nhttps://app.frivo.test/ordens/${os.id}`);
      expect(os).toMatchObject({ clienteId: "c-pao", unidadeId: "un-pao", tipoOsId: "to-pre", status: "CONCLUIDA" });
      expect(os.atividades).toHaveLength(1);
      expect(os.atividades[0]).toMatchObject({ iniciadaEm: new Date("2026-12-14T17:00:00Z"), concluidaEm: new Date("2026-12-14T18:30:00Z") });
      const fotos = await fotosDa(os.id);
      expect(fotos).toHaveLength(4);
      for (const f of fotos) expect(f).toMatchObject({ equipamentoId: "q-sal", tipo: "image/jpeg", criadoPorId: "u-e1" });
      // A foto entra reduzida, no tamanho da foto do app
      const { width } = await (await import("sharp")).default(Buffer.from(fotos[0].conteudo.split(",")[1], "base64")).metadata();
      expect(width).toBe(1280);
      expect(m.baixadas.sort()).toEqual(["M1", "M2", "M3", "M4"]);
      expect((await prisma.osHistorico.findMany({ where: { ordemServicoId: os.id, acao: "Frivo IA" } })).map((h: any) => h.detalhes)).toEqual(["Pelo WhatsApp, com confirmação na conversa."]);
      expect(m.emails).toEqual([]);
    });

    it("dois toques ao mesmo tempo, o toque repetido e a repetição da Meta: uma OS", async () => {
      const tinha = await ids(), f = foto("R1");
      await avisar(f); await avisar(f);
      const cartao = await contar1(), t1 = toque(botoes(cartao).Confirmar), t2 = toque(botoes(cartao).Confirmar);
      await Promise.all([avisar(t1, "e1", false), avisar(t2, "e1", false)]);
      await Promise.all(m.fila.splice(0).map((fn) => fn()));
      await rodarDepois();
      await avisar(t1);
      const [de3] = await avisar(toque(botoes(cartao).Confirmar));
      const novas = await novaOs(tinha);
      expect(novas).toHaveLength(1);
      expect(await fotosDa(novas[0].id)).toHaveLength(1);
      expect(corpoDe(de3)).toContain(`${MSG.jaConfirmado} ${novas[0].numero} registrada e concluída, com 1 foto.`);
    });

    it("com a IA fora do ar, a regra lê os nomes do cadastro; \"fiz\" é de quem escreve", async () => {
      await prisma.usuario.create({ data: { id: "u-bruno", empresaId: "e1", nome: "Bruno Teixeira", email: "t-bruno@empresa.exemplo", senha: "x", role: "ADMIN" } });
      await conectar(OUTRO, "u-bruno");
      const cartao = await contar1("Fiz ontem a preventiva na padaria pão quente das 14h às 15h30", null, OUTRO);
      expect(corpoDe(cartao)).toContain("Falta informar: o que foi feito.");
      const [pronto] = await avisar(texto("limpeza dos filtros do salão", OUTRO));
      expect(corpoDe(pronto)).toContain("Serviço: limpeza dos filtros do salão\nQuem fez: Bruno Teixeira\nQuando: 14/12, das 14:00 às 15:30");
      expect(Object.keys(botoes(pronto))).toEqual(["Confirmar", "Cancelar"]);
    });

    it("o que falta é pedido, a resposta completa, e a correção troca só o campo dito", async () => {
      const tinha = await ids();
      const { tecnico: _t, ...semQuem } = LEITURA;
      const falta = await contar1("Serviço feito ontem na Padaria Pão Quente, preventiva no split salão, limpeza dos filtros e da serpentina", semQuem);
      expect(corpoDe(falta)).toContain("Falta informar: quem fez, a hora de início, a hora de conclusão.");
      expect(falta.interactive).toBeUndefined();
      const pronto = await contar1("foi o Rafael Lima das 14h às 15h30", { tecnico: dito("Rafael Lima") });
      expect(corpoDe(pronto)).toContain("Quem fez: Rafael Lima\nQuando: 14/12, das 14:00 às 15:30");
      const trocado = await contar1("quem fez foi a Ana Costa", { tecnico: dito("Ana Costa") });
      expect(corpoDe(trocado)).toContain("Quem fez: Ana Costa\nQuando: 14/12, das 14:00 às 15:30");
      // O cartão de antes da correção não vale
      const [velho] = await avisar(toque(botoes(pronto).Confirmar));
      expect(corpoDe(velho)).toBe(MSG.substituido);
      await avisar(toque(botoes(trocado).Confirmar));
      const [os, ...outras] = await novaOs(tinha);
      expect(outras).toEqual([]);
      expect(os.atividades[0].tecnicoId ?? os.tecnicoResponsavelId).toBe("t-ana");
    });

    it("dois parecidos: pergunta com as opções, e o número respondido escolhe", async () => {
      const q = await contar1("Serviço feito ontem na Santa Clara, preventiva no split da recepção, limpeza dos filtros, com o Rafael Lima, das 14h às 15h30", {
        cliente: dito("Santa Clara"), equipamentos: [dito("split da recepção")], tipo: dito("preventiva"), servico: dito("limpeza dos filtros"), tecnico: dito("Rafael Lima"), dia: dito("ontem"),
      });
      expect(corpoDe(q)).toMatch(/^Mais de uma opção para o (local|equipamento):\n1\. .+\n2\. .+/);
      expect(q.interactive).toBeUndefined();
      const lidas = m.relatos.length;
      let [r] = await avisar(texto("2"));
      // A escolha não gasta a IA
      expect(m.relatos).toHaveLength(lidas);
      if (/^Mais de uma/.test(corpoDe(r))) [r] = await avisar(texto("1"));
      expect(corpoDe(r)).toContain("Cliente: Santa Clara\nLocal: Bloco B");
      expect(Object.keys(botoes(r))).toEqual(["Confirmar", "Cancelar"]);
    });

    it("sem equipamento: o cartão diz que a OS fica em aberto, e a resposta com ele conclui", async () => {
      const tinha = await ids(), { equipamentos: _e, ...sem } = LEITURA;
      const fala = "Serviço feito ontem na Padaria Pão Quente, preventiva, limpeza dos filtros e da serpentina, com o Rafael Lima, das 14h às 15h30";
      const um = await contar1(fala, sem);
      expect(corpoDe(um)).toContain("Sem equipamento, a OS é registrada e fica em aberto. Para concluir, responder com o equipamento.");
      const dois = await contar1("foi no split salão", { equipamentos: [dito("split salão")] });
      expect(corpoDe(dois)).toContain("Equipamento: Split Salão");
      expect(corpoDe(dois)).toContain("A OS é concluída, salvo item obrigatório pendente.");
      // Confirmado mesmo assim, sem o equipamento: a OS fica em aberto, com o motivo
      const tres = await contar1(fala, sem), [r] = await avisar(toque(botoes(tres).Confirmar));
      const [os] = await novaOs(tinha);
      expect(corpoDe(r)).toContain(`${os.numero} registrada. A OS não foi concluída.`);
      expect(os.status).not.toBe("CONCLUIDA");
    });

    it("a medição dita não vira material nem resposta do checklist, e o resumo diz que não foi lançada", async () => {
      const tinha = await ids();
      const cartao = await contar1(`${RELATO}, corrente 6,2 amperes e pressão 118, usei 2 filtros`);
      expect(corpoDe(cartao)).toContain("Quando: 14/12, das 14:00 às 15:30");
      expect(corpoDe(cartao)).toContain("Material: filtros: 2 un\n");
      expect(corpoDe(cartao)).toContain("Medição não lançada: corrente 6,2 A; pressão 118. Para lançar, cancelar aqui e usar a tela Serviço já feito.\n");
      expect(corpoDe(cartao).split("\n\n")[0]).not.toMatch(/medi[cç]|corrente|press[aã]o|6,2|118/i);
      await avisar(toque(botoes(cartao).Confirmar));
      const [os] = await novaOs(tinha);
      expect(os.status).toBe("CONCLUIDA");
      expect(await prisma.checklistResposta.count({ where: { empresaId: "e1", atividade: { ordemServicoId: os.id } } })).toBe(0);
      expect(corpoDe(await contar1())).not.toMatch(/medi[cç]/i);
    });

    it("hora futura é recusada no texto, e nada é gravado", async () => {
      const antes = await gravado();
      const r = await contar1("Serviço feito hoje na Padaria Pão Quente, preventiva no split salão, limpeza dos filtros e da serpentina, com o Rafael Lima, das 14h às 15h30", { ...LEITURA, dia: dito("hoje") });
      expect(r.interactive).toBeUndefined();
      expect(corpoDe(r)).toMatch(/futur|ainda não/i);
      expect(await gravado()).toEqual(antes);
    });

    it("a foto com o relato na legenda já traz o cartão; áudio segue pedindo texto", async () => {
      m.leitura = LEITURA;
      const [r] = await avisar(foto("L1", RELATO));
      expect(corpoDe(r)).toContain("Fotos: 1.");
      expect(Object.keys(botoes(r))).toEqual(["Confirmar", "Cancelar"]);
      const [a] = await avisar({ ...base(GESTAO), type: "audio", audio: { id: "A1", mime_type: "audio/ogg" } });
      expect(corpoDe(a)).toBe(MSG.soTexto);
    });
  });

  describe("as fotos", () => {
    it("cancelar devolve as fotos para o cartão seguinte; a que entrou numa OS não entra em outra", async () => {
      const tinha = await ids();
      await avisar(foto("C1"));
      const um = await contar1(), [cancelado] = await avisar(toque(botoes(um).Cancelar));
      expect(corpoDe(cancelado)).toBe(MSG.cancelado);
      const dois = await contar1();
      expect(corpoDe(dois)).toContain("Fotos: 1.");
      await avisar(toque(botoes(dois).Confirmar));
      const tres = await contar1();
      expect(corpoDe(tres)).toContain("Sem foto.");
      await avisar(toque(botoes(tres).Confirmar));
      const novas = await novaOs(tinha);
      expect(await Promise.all(novas.map(async (o: any) => (await fotosDa(o.id)).length))).toEqual([1, 0]);
    });

    it("foto que a Meta não entrega ou que não é imagem fica de fora, e a resposta diz quantas", async () => {
      const tinha = await ids();
      m.midias.set("X1", null); m.midias.set("X2", new TextEncoder().encode("isto não é uma imagem"));
      await avisar(foto("X1")); await avisar(foto("X2")); await avisar(foto("X3"));
      const [feito] = await avisar(toque(botoes(await contar1()).Confirmar));
      const [os] = await novaOs(tinha);
      expect(corpoDe(feito)).toContain(`${os.numero} registrada e concluída, com 1 foto. 2 fotos não entraram. Anexar pela OS.`);
      expect(await fotosDa(os.id)).toHaveLength(1);
    });

    it("com pedido de abrir ou fechar OS na legenda, o texto diz que a foto não entra", async () => {
      m.roteiro = [{ ferramenta: "preparar_os", entrada: { cliente: "padaria pão quente", equipamentos: ["câmara fria"], tipo: "corretiva", descricao: "a câmara fria não gela", tecnico: "rafael lima", data: "2026-12-16", hora: "09:00" } }];
      const [r] = await avisar(foto("F1", "abre uma os de corretiva pra padaria pão quente a câmara fria não gela manda o rafael lima amanhã às nove"));
      expect(corpoDe(r)).toMatch(/^\*Nova OS\*/);
      expect(corpoDe(r).endsWith(MSG.fotoForaDaqui)).toBe(true);
      expect(Object.keys(botoes(r))).toEqual(["Confirmar", "Cancelar"]);
    });
  });

  describe("o envio interrompido", () => {
    it("o servidor cai depois de abrir a OS: o Confirmar de novo termina a mesma OS, e Cancelar não diz que nada foi gravado", async () => {
      const tinha = await ids();
      await avisar(foto("I1"));
      const cartao = await contar1();
      const sync = await import("@/app/api/tecnico/sync/route");
      const queda = vi.spyOn(sync, "POST").mockRejectedValue(new Error("caiu"));
      const [r] = await avisar(toque(botoes(cartao).Confirmar));
      queda.mockRestore();
      expect(corpoDe(r)).toBe(MSG.denovo);
      const [os, ...mais] = await novaOs(tinha);
      expect(mais).toEqual([]);
      const [c] = await avisar(toque(botoes(cartao).Cancelar));
      expect(corpoDe(c)).toBe(`${os.numero} registrada, com parte do envio pendente. Tocar em Confirmar para concluir.`);
      // Mesmo depois do prazo do cartão
      vi.setSystemTime(new Date(Date.now() + 40 * 60_000));
      const [ok] = await avisar(toque(botoes(cartao).Confirmar));
      expect(corpoDe(ok)).toContain(`${os.numero} registrada e concluída, com 1 foto.`);
      expect(await novaOs(tinha)).toHaveLength(1);
      expect(await fotosDa(os.id)).toHaveLength(1);
      expect(await prisma.osHistorico.count({ where: { ordemServicoId: os.id, acao: "Frivo IA" } })).toBe(1);
    });

    it("o servidor cai logo depois de separar as fotos: elas não se perdem", async () => {
      const tinha = await ids();
      await avisar(foto("P1"));
      const cartao = await contar1(), id = botoes(cartao).Confirmar.split(":").pop();
      await prisma.whatsappComando.updateMany({ where: { tipo: "imagem" }, data: { dados: { tipo: "foto", midiaId: "P1", usadaPor: id } } });
      await avisar(toque(botoes(cartao).Confirmar));
      const [os] = await novaOs(tinha);
      expect(await fotosDa(os.id)).toHaveLength(1);
    });

    it("vencido em 30 minutos: não grava", async () => {
      const cartao = await contar1(), antes = await gravado();
      vi.setSystemTime(new Date(Date.now() + 31 * 60_000));
      const [r] = await avisar(toque(botoes(cartao).Confirmar));
      expect(corpoDe(r)).toBe(MSG.vencido);
      expect(await gravado()).toEqual(antes);
    });
  });

  describe("quem pode e o cliente", () => {
    it("o cliente que recebe o relatório sozinho: confirma só pelo link, dentro do Frivo", async () => {
      const tinha = await ids(), antes = await gravado();
      await avisar(foto("K1"));
      const cartao = await contar1();
      // Ligaram o envio automático depois do cartão: o botão não vale mais
      await prisma.configuracao.upsert({ where: { empresaId: "e1" }, create: { empresaId: "e1", relatorioEnvioModo: "AUTOMATICO" }, update: { relatorioEnvioModo: "AUTOMATICO" } });
      try {
        const [r] = await avisar(toque(botoes(cartao).Confirmar));
        expect(corpoDe(r)).toContain(MSG.soNoFrivo);
        expect(await gravado()).toEqual(antes);
        const link = await contar1();
        expect(link.interactive.type).toBe("cta_url");
        expect(corpoDe(link)).toContain("O relatório sai para o cliente.");
        const id = link.interactive.action.parameters.url.split("/").pop();
        const { POST } = await import("@/app/api/ia/pedido/[id]/route");
        const confirmar = () => POST(new NextRequest(`http://localhost/api/ia/pedido/${id}`, { method: "POST", body: "{}" }), { params: Promise.resolve({ id }) });
        // Um colega e a outra empresa não acham o cartão
        entrar("u-olga"); expect((await confirmar()).status).toBe(404);
        entrar("u-e2", "e2"); expect((await confirmar()).status).toBe(404);
        entrar();
        const { cartaoDaPessoa, estadoDoCartao } = await import("@/lib/whatsapp/comando/link-server");
        const { contextoDaSessao } = await import("@/lib/ia/contexto-server");
        const estado = async () => { const ctx = (await contextoDaSessao())!; return estadoDoCartao((await cartaoDaPessoa(id, ctx))!, ctx); };
        expect(await estado()).toMatchObject({ situacao: "resumo", titulo: "Serviço já feito", avisos: [expect.stringContaining("O relatório sai para o cliente."), expect.any(String)] });
        const [a, b] = [await confirmar(), await confirmar()];
        expect([a.status, b.status]).toEqual([200, 409]);
        const novas = await novaOs(tinha);
        expect(novas).toHaveLength(1);
        expect(await fotosDa(novas[0].id)).toHaveLength(1);
        expect(await estado()).toMatchObject({ situacao: "resumo", faltou: false, feito: { href: `/ordens/${novas[0].id}` } });
      } finally { await prisma.configuracao.update({ where: { empresaId: "e1" }, data: { relatorioEnvioModo: "MANUAL" } }); }
    });

    it("sem criar OS: nem lê, nem confirma depois de perder a permissão", async () => {
      await prisma.perfilAcesso.update({ where: { id: "p-operacao" }, data: { permissoes: montarPermissoes({ ordens: ["visualizar", "criar", "editar"] }) } });
      await conectar(OUTRO, "u-olga");
      const cartao = await contar1(RELATO, LEITURA, OUTRO), antes = await gravado();
      await prisma.perfilAcesso.update({ where: { id: "p-operacao" }, data: { permissoes: montarPermissoes({ ordens: ["visualizar"] }) } });
      await avisar(toque(botoes(cartao).Confirmar, OUTRO));
      const lidas = m.relatos.length;
      const r = await contar1(RELATO, LEITURA, OUTRO);
      expect(corpoDe(r)).toBe(MSG.semPermissao);
      expect(m.relatos).toHaveLength(lidas);
      expect(await gravado()).toEqual(antes);
    });

    it("a foto é de quem mandou: nem o colega, nem a outra empresa, nem o número desconhecido a levam", async () => {
      await conectar(OUTRO, "u-olga"); await conectar(GESTAO, "u-e2", "e2");
      await avisar(foto("S1"));
      const doColega = await contar1(RELATO, LEITURA, OUTRO);
      expect(corpoDe(doColega)).not.toContain("Fotos: 1");
      // O mesmo celular, no número da outra empresa: o cadastro e as fotos são os dela
      m.leitura = LEITURA;
      const [daE2] = await avisar(texto(RELATO), "e2");
      expect(corpoDe(daE2)).not.toMatch(/Padaria Pão Quente\n|Split Salão|Fotos: 1/);
      const antes = await gravado();
      expect(await avisar(foto("S2", RELATO, ESTRANHO))).toEqual([]);
      expect(await gravado()).toEqual(antes);
      expect(await prisma.whatsappMensagem.count({ where: { empresaId: "e1" } })).toBe(1);
      expect(corpoDe(await contar1())).toContain("Fotos: 1.");
    });
  });
});
