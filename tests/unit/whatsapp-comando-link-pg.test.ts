/**
 * COMANDO PELO WHATSAPP, entrega 2, no PostgreSQL real e pelas rotas de verdade (Meta, modelo, banco, prefeitura e e-mail
 * falsos): fechar OS e orçamento pela conversa, e a página do link.
 *  - dinheiro, boleto, nota e aviso ao cliente NUNCA confirmam na conversa: nem botão, nem palavra, nem botão forjado;
 *  - o link exige login, só abre para a pessoa e a empresa do pedido, vale uma vez e vence;
 *  - o selo da proposta não sai do servidor;
 *  - o que mudou depois do cartão não grava, e a resposta não diz que gravou.
 *   PG_TESTE_URL="postgresql://…" npx vitest run tests/unit/whatsapp-comando-link-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais } from "@/lib/permissoes";
import { montarEdicao, type FormularioFechar } from "@/lib/ia/fechar-os";
import { montarEdicaoOrcar, MSG_TOTAL_MUDOU, type FormularioOrcar } from "@/lib/ia/orcar";
import { assinar } from "@/lib/whatsapp/assinatura";
import { MSG } from "@/lib/whatsapp/comando/regras";
import { AGORA, novaOs, semearFecharOs, type NovaOs } from "./helpers/prova-ia/semente-fechar-os";
import { modeloSimulado } from "./helpers/prova-ia/modelo-simulado";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_wa_link_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const HOJE = "2026-12-15", APP = "https://app.frivo.test";
vi.setConfig({ testTimeout: 60_000, hookTimeout: 180_000 });

// Credenciais e números FICTÍCIOS
const CONTA = {
  e1: { token: "EAAG-token-ficticio-empresa-1-0000000000AAAA", segredo: "segredoapp1ficticio0000000000001", pnid: "100000000000001", chave: "a".repeat(32) },
  e2: { token: "EAAG-token-ficticio-empresa-2-0000000000BBBB", segredo: "segredoapp2ficticio0000000000002", pnid: "100000000000002", chave: "b".repeat(32) },
} as const;
type Emp = keyof typeof CONTA;
const GESTAO = "5511900000001", OLGA = "5511900000002", DA_E2 = "5511900000003";

const m = vi.hoisted(() => ({ sessao: null as any, fila: [] as (() => unknown)[], envios: [] as any[], seq: 0, roteiro: [] as any[], modelo: [] as any[], boletos: [] as any[], notas: [] as any[], emails: [] as any[] }));
vi.mock("@/lib/auth", async () => {
  const { sessaoDoServidor } = await import("@/lib/acesso/identidade-servidor");
  return { auth: vi.fn(async () => sessaoDoServidor() ?? m.sessao) };
});
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: (fn: () => unknown) => { m.fila.push(fn); } }));
vi.mock("next/headers", () => ({ headers: async () => new Headers(), cookies: async () => ({ get: () => undefined }) }));
vi.mock("next/navigation", async (orig) => ({ ...(await orig<typeof import("next/navigation")>()), notFound: () => { throw new Error("404"); }, redirect: (p: string) => { throw new Error(`vai para ${p}`); } }));
vi.mock("@/lib/push/eventos", async (orig) => ({ ...(await orig<typeof import("@/lib/push/eventos")>()), agendarPush: () => {} }));
vi.mock("@/lib/inter-api", async (orig) => ({
  ...(await orig<typeof import("@/lib/inter-api")>()), carregarConfigInter: vi.fn(async () => ({ ativo: true, config: {} })),
  emitirBoletoInter: vi.fn(async (_e: string, d: any) => { m.boletos.push(d); return { codigoSolicitacao: "cs", nossoNumero: "nn", codigoBarras: "0779", linhaDigitavel: "0779" }; }),
}));
vi.mock("resend", () => ({ Resend: class { emails = { send: async (x: any) => { m.emails.push(x); return { data: { id: "1" } }; } }; } }));
vi.mock("@/lib/ia/assistente", async (orig) => {
  const real = await orig<typeof import("@/lib/ia/assistente")>();
  return { ...real, responderPergunta: (o: any) => { const s = modeloSimulado(m.roteiro); m.modelo.push({ kit: o.kit, pedidos: s.pedidos }); return real.responderPergunta({ ...o, cliente: s.cliente }); } };
});

const resp = (status: number, corpo: unknown) => new Response(JSON.stringify(corpo), { status, headers: { "Content-Type": "application/json" } });
async function redeFalsa(entrada: string | URL | Request, init?: RequestInit) {
  const url = new URL(String(entrada));
  if (url.host === "viacep.com.br") return resp(200, { ibge: "5220454", localidade: "Senador Canedo", uf: "GO" });
  if (url.pathname.endsWith("/nfse")) {
    const corpo = JSON.parse(String(init!.body)); m.notas.push(...corpo);
    return resp(200, { documents: corpo.map((n: any, i: number) => ({ idIntegracao: n.idIntegracao, prestador: n.prestador.cpfCnpj, id: `pn-${i}` })), message: "Em processamento", protocol: "p" });
  }
  const dono = Object.values(CONTA).find((c) => new Headers(init?.headers).get("authorization") === `Bearer ${c.token}`);
  if (url.host !== "graph.facebook.com" || !dono) return resp(404, { error: { message: "rota desconhecida" } });
  m.envios.push({ de: dono.pnid, ...JSON.parse(String(init?.body)) });
  return resp(200, { messages: [{ id: `wamid.OUT${++m.seq}` }] });
}
const limpa = (s: string) => s.replace(/\u00a0/g, " ");

describe.skipIf(!URL_PG)("WhatsApp: fechar OS, orçamento e o link (PostgreSQL real)", () => {
  let prisma: any;
  const PESSOAS = { "u-e1": "e1", "u-olga": "e1", "u-e2": "e2" } as const;
  const entrar = (id: keyof typeof PESSOAS = "u-e1", permissoes = permissoesTotais()) => { m.sessao = { user: { id, name: id, email: `${id}@x.exemplo`, empresaId: PESSOAS[id], role: "ADMIN", permissoes, tecnicoId: null } }; };
  const os = (o: NovaOs) => novaOs(prisma, o);
  async function avisar(msg: Record<string, unknown>, empresa: Emp = "e1", depois = true) {
    const c = CONTA[empresa];
    const bruto = JSON.stringify({ object: "whatsapp_business_account", entry: [{ id: "W", changes: [{ field: "messages", value: { messaging_product: "whatsapp", metadata: { phone_number_id: c.pnid }, messages: [msg] } }] }] });
    const { POST } = await import("@/app/api/webhooks/whatsapp/route");
    const antes = m.envios.length;
    expect((await POST(new NextRequest(`http://localhost/api/webhooks/whatsapp?c=${c.chave}`, { method: "POST", body: bruto, headers: { "X-Hub-Signature-256": assinar(bruto, c.segredo) } }))).status).toBe(200);
    // A conversa não tem cookie: sem a identidade do servidor, nada aconteceria
    const cookie = m.sessao; m.sessao = null;
    try { if (depois) while (m.fila.length) await m.fila.shift()!(); } finally { m.sessao = cookie; }
    return m.envios.slice(antes);
  }
  let n = 0;
  const base = (de: string) => { vi.setSystemTime(new Date(Date.now() + 1000)); return { id: `wamid.IN${++n}`, from: de, timestamp: String(Math.floor(Date.now() / 1000)) }; };
  const texto = (corpo: string, de = GESTAO) => ({ ...base(de), type: "text", text: { body: corpo } });
  const toque = (id: string, de = GESTAO) => ({ ...base(de), type: "interactive", interactive: { type: "button_reply", button_reply: { id, title: "x" } } });
  const corpoDe = (e: any): string => limpa(e.text?.body ?? e.interactive?.body?.text);
  const dizer = async (fala: string, de = GESTAO) => corpoDe((await avisar(texto(fala, de)))[0]);
  const tocar = async (id: string, resposta = "confirmar", de = GESTAO) => corpoDe((await avisar(toque(`cmd:${resposta}:${id}`, de)))[0]);

  async function pedir(ferramenta: string, fala: string, entrada: Record<string, unknown>, de = GESTAO, empresa: Emp = "e1") {
    m.roteiro = [{ ferramenta, entrada }];
    const envios = await avisar(texto(fala, de), empresa);
    expect(envios).toHaveLength(1);
    const c = await prisma.whatsappComando.findFirstOrThrow({ where: { texto: fala, telefone: de }, orderBy: { criadoEm: "desc" } });
    return { envio: envios[0], corpo: corpoDe(envios[0]), id: c.id as string, proposta: c.proposta, situacao: c.situacao as string };
  }
  const fechar = (fala: string, entrada: Record<string, unknown>, de?: string) => pedir("preparar_fechamento_os", fala, entrada, de);
  const orcar = (fala: string, entrada: Record<string, unknown>) => pedir("preparar_orcamento", fala, entrada);
  const situacao = async (id: string) => (await prisma.whatsappComando.findUniqueOrThrow({ where: { id } })).situacao;
  /** Tudo o que estas ações gravam ou mandam para fora */
  const foto = async () => JSON.stringify([
    await Promise.all(["ordemServico", "atividadeOs", "osItemOrcamento", "osMaterial", "medicao", "contaReceber", "notaFiscal", "relatorioEnvio", "orcamento"].map((t) => prisma[t].findMany({ orderBy: { id: "asc" } }))), m.boletos, m.notas, m.emails,
  ]);
  async function pagina(id: string) {
    const Pagina = (await import("@/app/(dashboard)/frivo-ia/pedido/[id]/page")).default;
    const el: any = await Pagina({ params: Promise.resolve({ id }) });
    const filhos = [el.props.children].flat(), ver = filhos.find((x: any) => x?.props?.estado);
    return { estado: ver.props.estado, descricao: filhos[1].props.description as string | undefined };
  }
  async function naPagina(id: string, metodo: "POST" | "DELETE" = "POST", corpo: unknown = {}) {
    const mod: any = await import("@/app/api/ia/pedido/[id]/route");
    const r: Response = await mod[metodo](new NextRequest(`http://localhost/api/ia/pedido/${id}`, { method: metodo, ...(metodo === "POST" && { body: JSON.stringify(corpo) }) }), { params: Promise.resolve({ id }) });
    return { status: r.status, json: await r.json() as any };
  }
  const escolhas = (f: FormularioFechar) => ({ fechamento: montarEdicao(f, HOJE) });

  beforeAll(async () => {
    vi.stubEnv("AUTH_SECRET", "segredo-de-teste-0123456789abcdef"); vi.stubEnv("NEXTAUTH_SECRET", "segredo-de-teste-0123456789abcdef");
    vi.stubEnv("NEXTAUTH_URL", APP); vi.stubEnv("ANTHROPIC_API_KEY", "chave-ficticia"); vi.stubEnv("ENCRYPTION_KEY", "chave-de-teste");
    vi.stubEnv("PLUGNOTAS_API_TOKEN", "token-de-teste"); vi.stubEnv("PLUGNOTAS_API_URL", "");
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    prisma = (await import("@/lib/prisma")).prisma;
  });
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: AGORA });
    vi.stubGlobal("fetch", vi.fn(redeFalsa));
    Object.assign(m, { fila: [], envios: [], roteiro: [], modelo: [], boletos: [], notas: [], emails: [] });
    await prisma.$executeRawUnsafe(`TRUNCATE "${SCHEMA}".empresas CASCADE`);
    const { criptografar } = await import("@/lib/crypto");
    await semearFecharOs(prisma, { chaveEmail: criptografar("chave-ficticia") });
    await prisma.usuario.create({ data: { id: "u-olga", empresaId: "e1", nome: "Olga", email: "olga@empresa.exemplo", senha: "x", role: "ADMIN" } });
    await prisma.servico.create({ data: { id: "s-inst", empresaId: "e1", nome: "Instalação de split 12.000 BTU/h", valorPadrao: 650 } });
    await prisma.servico.create({ data: { id: "s-hig", empresaId: "e1", nome: "Higienização de cassete" } });
    for (const e of ["e1", "e2"] as const) {
      await prisma.empresaModulo.create({ data: { empresaId: e, modulo: "whatsapp", ativo: true } });
      await prisma.whatsappConta.create({ data: { id: `conta-${e}`, empresaId: e, phoneNumberId: CONTA[e].pnid, wabaId: `w-${e}`, numeroExibicao: "+55 11 3000-0000", tokenCifrado: criptografar(CONTA[e].token), appSecretCifrado: criptografar(CONTA[e].segredo), chaveWebhook: CONTA[e].chave, origem: "MANUAL", ativo: true, config: { comando: { ativo: true } } } });
    }
    await prisma.whatsappNumero.createMany({ data: [["u-e1", GESTAO], ["u-olga", OLGA], ["u-e2", DA_E2]].map(([usuarioId, telefone]) => ({ empresaId: PESSOAS[usuarioId as "u-e1"], usuarioId, telefone, confirmadoEm: AGORA })) });
    entrar();
  });
  afterAll(async () => {
    vi.useRealTimers(); vi.unstubAllGlobals(); vi.unstubAllEnvs();
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`).catch(() => {});
    await prisma?.$disconnect();
  });

  const SIMPLES = { os: "OS-1", materiais: [{ nome: "tubo", quantidade: 2, unidade: "m" }] };
  const COBRADO = { os: "OS-1", passos: ["faturar"], vencimento: "2027-01-10" };
  const fecharSimples = async () => { await os({ id: "os-1" }); return fechar("fecha a OS-1, usei 2 m de tubo", SIMPLES); };
  const fecharCobrando = async () => { await os({ id: "os-1" }); return fechar("fecha a OS-1 e fatura para 10/01", COBRADO); };

  describe("fechar OS", () => {
    it("material e conclusão confirmam na conversa, uma vez, com o acesso de quem pediu", async () => {
      await os({ id: "os-1" });
      const antes = await foto();
      const c = await fechar("fecha a OS-1, usei 2 m de tubo", SIMPLES);
      expect(await foto()).toBe(antes);
      expect(c.corpo).toMatch(/^\*Concluir a OS-1\*\nCliente: Santa Clara\n/);
      expect(c.corpo).toContain("• Informar o material usado\n  Tubo de cobre 1/4: 2 m, R$ 65,00\n• Concluir a OS");
      expect(c.envio.interactive.type).toBe("button");
      expect(m.modelo[0].kit.ferramentas.map((f: any) => f.nome)).toEqual(["preparar_fechamento_os"]);
      expect(await tocar(c.id)).toBe(`OS-1: 2 passos feitos.\n${APP}/ordens/os-1`);
      const o = await prisma.ordemServico.findUniqueOrThrow({ where: { id: "os-1" }, include: { historico: true, itensOrcamento: true } });
      expect([o.status, o.itensOrcamento.length]).toEqual(["CONCLUIDA", 2]);
      expect(o.historico.some((h: any) => h.usuarioId === "u-e1" && /Pelo WhatsApp, com confirmação na conversa/.test(h.detalhes ?? ""))).toBe(true);
      const depois = await foto();
      expect(await tocar(c.id)).toMatch(/^Já confirmado\. OS-1: 2 passos feitos\./);
      expect(await foto()).toBe(depois);
      expect([m.boletos, m.notas, m.emails]).toEqual([[], [], []]);
    });
    it("fatura, boleto, nota e relatório: só o link. Nem a palavra nem o botão forjado gravam", async () => {
      for (const [k, passos] of [["faturar"], ["boleto"], ["nota"], ["relatorio"], ["faturar", "nota", "relatorio"]].entries()) {
        await os({ id: `os-${k + 1}` });
        const c = await fechar(`fecha a OS-${k + 1}`, { os: `OS-${k + 1}`, passos, vencimento: "2027-01-10" });
        expect(c.envio.interactive, passos.join()).toMatchObject({ type: "cta_url", action: { parameters: { display_text: "Conferir e confirmar", url: `${APP}/frivo-ia/pedido/${c.id}` } } });
        expect(c.corpo).toMatch(/Conferir e confirmar no Frivo\. O link vale 30 minutos\.$/);
        const antes = await foto();
        expect(await dizer("confirmar")).toBe(`${MSG.soNoFrivo}\n${APP}/frivo-ia/pedido/${c.id}`);
        expect(await tocar(c.id)).toBe(`${MSG.soNoFrivo}\n${APP}/frivo-ia/pedido/${c.id}`);
        expect(await foto()).toBe(antes);
        expect(await situacao(c.id)).toBe("AGUARDANDO");
      }
    });
    it("a última trava é a da rota: pela identidade do WhatsApp, dinheiro, edição e Desfazer são recusados", async () => {
      const c = await fecharCobrando(), { comoUsuario } = await import("@/lib/acesso/identidade-servidor");
      const { POST } = await import("@/app/api/ia/acoes/route");
      const antes = await foto();
      const mandar = (corpo: unknown) => comoUsuario({ usuarioId: "u-e1", empresaId: "e1" }, "whatsapp", async () => { const r = await POST(new NextRequest("http://localhost/api/ia/acoes", { method: "POST", body: JSON.stringify(corpo) })); return [r.status, (await r.json()).erro]; });
      const e = escolhas(c.proposta.fechamento).fechamento!;
      expect(await mandar({ token: c.proposta.token, fechamento: e })).toEqual({ ok: true, valor: [403, MSG.soNoFrivo] });
      expect(await mandar({ token: c.proposta.token })).toEqual({ ok: true, valor: [403, MSG.soNoFrivo] });
      expect(await foto()).toBe(antes);
    });
    it("empresa que manda o relatório sozinho: concluir é aviso ao cliente e vai por link, mesmo se ligarem depois do cartão", async () => {
      const c = await fecharSimples();
      expect(c.envio.interactive.type).toBe("button");
      await prisma.configuracao.update({ where: { empresaId: "e1" }, data: { relatorioEnvioModo: "AUTOMATICO" } });
      const antes = await foto();
      expect(await tocar(c.id)).toContain(MSG.soNoFrivo);
      expect(await foto()).toBe(antes);
      expect((await fechar("fecha a OS-1", { os: "OS-1" })).envio.interactive.type).toBe("cta_url");
    });
    it("a OS mudou depois do cartão: nada grava e a resposta não diz que já foi confirmado", async () => {
      const c = await fecharSimples();
      await prisma.ordemServico.update({ where: { id: "os-1" }, data: { status: "CANCELADA" } });
      const antes = await foto();
      expect(await tocar(c.id)).toBe("A OS mudou depois que o cartão foi preparado. Peça de novo no chat.");
      expect(await foto()).toBe(antes);
      expect(await situacao(c.id)).toBe("FALHOU");
    });
    it("quantidade não dita: pede, sem botão", async () => {
      await os({ id: "os-1" });
      const c = await fechar("fecha a OS-1, usei tubo", { os: "OS-1", materiais: [{ nome: "tubo" }] });
      expect([c.envio.type, c.situacao]).toEqual(["text", "RESPONDIDO"]);
      expect(c.corpo).toMatch(/Informe a quantidade de Tubo de cobre 1\/4\.$/);
    });
    it("duas OS na mesma mensagem: um cartão, e o texto avisa", async () => {
      await os({ id: "os-1" }); await os({ id: "os-2" });
      m.roteiro = [{ ferramenta: "preparar_fechamento_os", entrada: { os: "OS-1" } }, { ferramenta: "preparar_fechamento_os", entrada: { os: "OS-2" } }];
      const [e] = await avisar(texto("fecha a OS-1 e a OS-2"));
      expect(corpoDe(e).endsWith(MSG.umPorVez)).toBe(true);
      expect(await prisma.whatsappComando.count({ where: { situacao: "AGUARDANDO" } })).toBe(1);
    });
  });

  describe("orçamento", () => {
    const COM_PRECO = { cliente: "escola horizonte", itens: [{ descricao: "instalação de split 12.000", quantidade: 3 }] };
    it("com todos os preços, confirma na conversa e nasce em rascunho; nada vai ao cliente", async () => {
      const c = await orcar("faz um orçamento pra escola horizonte, instalação de 3 splits de 12.000", COM_PRECO);
      expect(c.envio.interactive.type).toBe("button");
      expect(c.corpo).toContain("Instalação de split 12.000 BTU/h: 3 x R$ 650,00");
      expect(c.corpo).toContain("Fica em rascunho. Nada vai ao cliente.");
      expect(await prisma.orcamento.count()).toBe(0);
      const r = await tocar(c.id);
      const o = await prisma.orcamento.findFirstOrThrow({ where: { empresaId: "e1" } });
      expect(r).toBe(`${o.codigo} de ${limpa(Number(o.totalGeral).toLocaleString("pt-BR", { style: "currency", currency: "BRL" }))} para Escola Horizonte, em rascunho.\n${APP}/orcamentos/${o.id}`);
      expect(o.status).toBe("RASCUNHO");
      await tocar(c.id);
      expect(await prisma.orcamento.count()).toBe(1);
      expect(m.emails).toEqual([]);
    });
    it("sem preço: o link, e o preço se informa na página", async () => {
      const c = await orcar("faz um orçamento pra escola horizonte, higienização de cassete", { cliente: "escola horizonte", itens: [{ descricao: "higienização de cassete" }] });
      expect(c.envio.interactive.type).toBe("cta_url");
      expect(c.corpo).toContain("Falta o preço de Higienização de cassete.");
      expect(await dizer("sim")).toContain(MSG.soNoFrivo);
      const f = (await pagina(c.id)).estado.proposta.orcar as FormularioOrcar;
      const preco = (v: number) => montarEdicaoOrcar({ ...f, itens: f.itens.map((i) => ({ ...i, preco: v, origem: "DIGITADO" as const })) })!;
      expect((await naPagina(c.id, "POST", {})).status).toBe(400); // sem preço não grava, e o cartão continua
      const r = await naPagina(c.id, "POST", { orcar: preco(220) });
      expect(r.status, JSON.stringify(r.json)).toBe(200);
      expect(Number((await prisma.orcamento.findFirstOrThrow()).subtotalServicos ?? 220)).toBe(220);
    });
    it("o preço do cadastro mudou depois do cartão: não grava outro total", async () => {
      const c = await orcar("faz um orçamento pra escola horizonte, higienização de cassete", { cliente: "escola horizonte", itens: [{ descricao: "higienização de cassete" }] });
      const f = (await pagina(c.id)).estado.proposta.orcar as FormularioOrcar;
      const e = montarEdicaoOrcar({ ...f, itens: f.itens.map((i) => ({ ...i, preco: 220 })) })!;
      expect(await naPagina(c.id, "POST", { orcar: { ...e, total: 1 } })).toMatchObject({ status: 409, json: { erro: MSG_TOTAL_MUDOU } });
      expect(await prisma.orcamento.count()).toBe(0);
    });
  });

  describe("o link", () => {
    it("a página mostra o mesmo cartão sem o selo, confirma uma vez e depois só mostra o que gravou", async () => {
      const c = await fecharCobrando();
      const p = await pagina(c.id);
      expect(p.descricao).toBe("Vale até 10:30 e confirma uma vez.");
      expect(p.estado).toMatchObject({ situacao: "aberto", proposta: { tipo: "fechar_os", token: "" } });
      expect(JSON.stringify(p.estado)).not.toContain(c.proposta.token);
      const r = await naPagina(c.id, "POST", { ...escolhas(p.estado.proposta.fechamento), token: "qualquer" });
      expect(r.json.feito?.passos.map((x: any) => `${x.passo} ${x.situacao}`), JSON.stringify(r.json)).toEqual(["concluir feito", "faturar feito"]);
      expect(await prisma.contaReceber.count({ where: { empresaId: "e1" } })).toBe(1);
      expect(await prisma.osHistorico.count({ where: { ordemServicoId: "os-1", detalhes: { contains: "Pelo WhatsApp, com confirmação na tela." } } })).toBeGreaterThan(0);
      const depois = await foto();
      expect(await naPagina(c.id, "POST", escolhas(p.estado.proposta.fechamento))).toMatchObject({ status: 409, json: { erro: "Já confirmado. OS-1: 2 passos feitos.", href: "/ordens/os-1" } });
      expect(await tocar(c.id)).toMatch(/^Já confirmado\./);
      expect(await foto()).toBe(depois);
      expect((await pagina(c.id)).estado).toMatchObject({ situacao: "feito", feito: { texto: "OS-1: 2 passos feitos.", passos: [{ passo: "concluir" }, { passo: "faturar" }] } });
    });
    it("dois Confirmar ao mesmo tempo, e a página com a conversa: grava uma vez", async () => {
      const c = await fecharCobrando(), e = escolhas(c.proposta.fechamento);
      const rs = await Promise.all([naPagina(c.id, "POST", e), naPagina(c.id, "POST", e), naPagina(c.id, "POST", e)]);
      expect(rs.map((r) => r.status).sort()).toEqual([200, 409, 409]);
      expect(await prisma.contaReceber.count({ where: { empresaId: "e1" } })).toBe(1);
      await os({ id: "os-2" });
      const d = await fechar("fecha a OS-2", { os: "OS-2", materiais: [{ nome: "tubo", quantidade: 1, unidade: "m" }] });
      await avisar(toque(`cmd:confirmar:${d.id}`), "e1", false);
      await Promise.all([naPagina(d.id, "POST", escolhas(d.proposta.fechamento)), ...m.fila.splice(0).map((f) => f())]);
      expect(await prisma.osItemOrcamento.count({ where: { ordemServicoId: "os-2", tipo: "PRODUTO" } })).toBe(1);
    });
    it("sem login: a página manda entrar e a rota responde 401", async () => {
      const c = await fecharCobrando(), antes = await foto();
      m.sessao = null;
      await expect(pagina(c.id)).rejects.toThrow(/vai para \/sessao-encerrada/);
      expect((await naPagina(c.id, "POST", escolhas(c.proposta.fechamento))).status).toBe(401);
      expect((await naPagina(c.id, "DELETE")).status).toBe(401);
      expect(await foto()).toBe(antes);
    });
    it("um colega com todas as permissões e o administrador de outra empresa não acham o cartão", async () => {
      const c = await fecharCobrando(), antes = await foto();
      for (const quem of ["u-olga", "u-e2"] as const) {
        entrar(quem);
        await expect(pagina(c.id)).rejects.toThrow("404");
        const r = await naPagina(c.id, "POST", escolhas(c.proposta.fechamento));
        expect([r.status, r.json]).toEqual([404, { erro: "Cartão não encontrado. Envie o pedido de novo pelo WhatsApp." }]);
        expect((await naPagina(c.id, "DELETE")).status).toBe(404);
        // nem levando o selo direto à rota do chat
        const { POST } = await import("@/app/api/ia/acoes/route");
        expect((await POST(new NextRequest("http://localhost/api/ia/acoes", { method: "POST", body: JSON.stringify({ token: c.proposta.token, ...escolhas(c.proposta.fechamento) }) }))).status).toBe(400);
      }
      for (const id of ["naoexiste123", "../x", "a' OR 1=1"]) await expect(pagina(id)).rejects.toThrow("404");
      expect(await foto()).toBe(antes);
      expect(await situacao(c.id)).toBe("AGUARDANDO");
      expect(await tocar(c.id, "confirmar", OLGA)).toBe(MSG.semCartao);
    });
    it("vence em 30 minutos, na página e na rota", async () => {
      const c = await fecharCobrando(), antes = await foto();
      vi.setSystemTime(new Date(AGORA.getTime() + 31 * 60_000));
      expect((await pagina(c.id)).estado).toEqual({ situacao: "encerrado", titulo: "Concluir a OS-1", motivo: MSG.vencido });
      expect(await naPagina(c.id, "POST", escolhas(c.proposta.fechamento))).toMatchObject({ status: 410, json: { erro: MSG.vencido } });
      expect(await foto()).toBe(antes);
      expect(await situacao(c.id)).toBe("VENCIDO");
    });
    it("cancelado, trocado por um cartão novo, celular desconectado ou pedidos desligados: não grava mais", async () => {
      const a = await fecharCobrando(), b = await fechar("fecha a OS-1 e fatura para 11/01", { ...COBRADO, vencimento: "2027-01-11" });
      const antes = await foto();
      expect((await pagina(a.id)).estado.motivo).toBe(MSG.substituido);
      expect(await naPagina(a.id, "POST", escolhas(a.proposta.fechamento))).toMatchObject({ status: 409, json: { erro: MSG.substituido } });
      await prisma.whatsappNumero.updateMany({ where: { usuarioId: "u-e1" }, data: { telefone: null } });
      expect((await pagina(b.id)).estado.motivo).toBe(MSG.celularFora);
      expect((await naPagina(b.id, "POST", escolhas(b.proposta.fechamento))).status).toBe(409);
      await prisma.whatsappNumero.updateMany({ where: { usuarioId: "u-e1" }, data: { telefone: GESTAO } });
      await prisma.whatsappConta.updateMany({ where: { empresaId: "e1" }, data: { config: {} } });
      expect((await naPagina(b.id, "POST", escolhas(b.proposta.fechamento))).status).toBe(409);
      await prisma.whatsappConta.updateMany({ where: { empresaId: "e1" }, data: { config: { comando: { ativo: true } } } });
      expect((await naPagina(b.id, "DELETE")).status).toBe(200);
      expect(await naPagina(b.id, "POST", escolhas(b.proposta.fechamento))).toMatchObject({ status: 409, json: { erro: MSG.cancelado } });
      expect(await foto()).toBe(antes);
    });
    it("a permissão é a de agora: sem ela a página não mostra o cartão e a rota recusa", async () => {
      const c = await fecharCobrando(), antes = await foto();
      entrar("u-e1", montarPermissoes({ ordens: ["visualizar"] }));
      m.sessao.user.role = "OPERADOR";
      const p = await pagina(c.id);
      expect(p.estado).toEqual({ situacao: "encerrado", titulo: "Concluir a OS-1", motivo: MSG.semPermissao });
      expect((await naPagina(c.id, "POST", escolhas(c.proposta.fechamento))).status).toBe(403);
      expect(await foto()).toBe(antes);
    });
    it("campo recusado na página: nada grava, e a pessoa corrige no mesmo cartão", async () => {
      const c = await fecharCobrando(), e = escolhas(c.proposta.fechamento).fechamento!;
      const antes = await foto();
      expect(await naPagina(c.id, "POST", { fechamento: { ...e, vencimento: "2026-12-01" } })).toMatchObject({ status: 400, json: { erro: "O vencimento já passou." } });
      expect(await foto()).toBe(antes);
      expect((await naPagina(c.id, "POST", { fechamento: e })).status).toBe(200);
    });
    it("tudo junto pela página: nota em teste e relatório saem uma vez, só depois do Confirmar", async () => {
      await os({ id: "os-1" });
      const c = await fechar("fecha a OS-1, fatura, emite a nota e manda o relatório", { os: "OS-1", passos: ["faturar", "nota", "relatorio"], vencimento: "2027-01-10" });
      expect([m.notas.length, m.emails.length]).toEqual([0, 0]);
      const r = await naPagina(c.id, "POST", escolhas(c.proposta.fechamento));
      expect(r.json.feito?.passos.map((x: any) => `${x.passo} ${x.situacao}`), JSON.stringify(r.json)).toEqual(["concluir feito", "faturar feito", "nota feito", "relatorio feito"]);
      const saiu = [m.notas.length, m.emails.length];
      expect(saiu[0]).toBe(1); expect(saiu[1]).toBeGreaterThan(0);
      await naPagina(c.id, "POST", escolhas(c.proposta.fechamento));
      expect([m.notas.length, m.emails.length]).toEqual(saiu);
    });
  });

  it("entre empresas: o pedido na e2 não acha a OS da e1, e o cartão de uma não aparece na outra", async () => {
    await os({ id: "os-1" });
    m.roteiro = [{ ferramenta: "preparar_fechamento_os", entrada: { os: "OS-1" } }];
    const [e] = await avisar(texto("fecha a OS-1", DA_E2), "e2");
    expect(e.type).toBe("text");
    expect(corpoDe(e)).not.toMatch(/Santa Clara|Split sem gelar/);
    expect(JSON.stringify(m.envios.filter((x) => x.de === CONTA.e1.pnid))).not.toContain("SIGILOSO");
    expect((await prisma.ordemServico.findUniqueOrThrow({ where: { id: "os-1" } })).status).toBe("EM_ANDAMENTO");
  });
});
