/**
 * ATENDIMENTO WHATSAPP (Fase 1, PR 3) — o cliente da conversa, com o Prisma num PostgreSQL real (dados fictícios):
 *  - IDENTIFICAÇÃO pelo telefone quando a conversa NASCE: um cliente achado = vinculada (com o contato, se o número é
 *    de um contato) e uma linha na conversa; vários, nenhum, inativo, sem DDD, de outra empresa = sem cliente; a
 *    conversa que já existe NUNCA é revinculada sozinha;
 *  - o PAINEL e o VÍNCULO pela rota real: RBAC (atender + ver clientes; guardar contato pede editar; dados pedem ver
 *    clientes; OS pedem ver OS), multiempresa, cliente inativo ou de outra empresa recusado, contato de outro cliente
 *    recusado, trocar e desvincular — cada mudança vira uma linha de evento;
 *  - a BUSCA da lista acha pelo nome do cliente vinculado.
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/whatsapp-cliente-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { montarPermissoes, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_wa_cliente_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const APP = "https://app.frivo.test";
// Credenciais FICTÍCIAS de teste
const P1 = "300000000000011";
const P2 = "300000000000012";

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const NOMES: Record<string, string> = { uDona: "Gabi Dona", uAna: "Ana Lima", uBia: "Bia Souza", uCe: "Ceci Vê", uSup: "Sara Supervisora", uB: "Beto Dono" };
const logar = (id: string, permissoes: Permissoes, o: { empresaId?: string; role?: string } = {}) => {
  sessao.atual = { user: { id, name: NOMES[id] ?? id, email: `${id}@x.test`, empresaId: o.empresaId ?? "e1", role: o.role ?? "OPERADOR", permissoes, tecnicoId: null } };
};
// Ana: atende e tem tudo de clientes e OS; Ceci: atende e só VÊ clientes; Bia: só atende; Sara: só acompanha
const P_ANA = montarPermissoes({ atendimento: ["atender"], clientes: ["visualizar", "criar", "editar"], ordens: ["visualizar"] });
const P_CECI = montarPermissoes({ atendimento: ["atender"], clientes: ["visualizar"] });
const P_BIA = montarPermissoes({ atendimento: ["atender"] });
const P_SARA = montarPermissoes({ atendimento: ["verTodas"], clientes: ["visualizar"], ordens: ["visualizar"] });
const comoAna = () => logar("uAna", P_ANA);
const comoCeci = () => logar("uCe", P_CECI);
const comoBia = () => logar("uBia", P_BIA);
const comoSara = () => logar("uSup", P_SARA);
const comoBeto = () => logar("uB", montarPermissoes({}), { empresaId: "e2", role: "ADMIN" });

async function chamar(rota: string, metodo: string, o: { corpo?: unknown; params?: Record<string, string>; busca?: string } = {}) {
  const { NextRequest } = await import("next/server");
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const init: RequestInit = { method: metodo };
  if (o.corpo !== undefined) { init.body = JSON.stringify(o.corpo); init.headers = { "Content-Type": "application/json" }; }
  const req = new NextRequest(`${APP}/api/${rota}${o.busca ?? ""}`, init as any);
  const res: Response = await (mod as any)[metodo](req, { params: Promise.resolve(o.params ?? {}) });
  const t = await res.text();
  let json: any = null;
  try { json = JSON.parse(t); } catch { /* não é JSON */ }
  return { status: res.status, json };
}
const painel = (id: string) => chamar("atendimento/conversas/[id]/cliente", "GET", { params: { id } });
const vincular = (id: string, corpo: Record<string, unknown>) => chamar("atendimento/conversas/[id]/cliente", "POST", { params: { id }, corpo });
const lista = (busca: string) => chamar("atendimento/conversas", "GET", { busca: `?busca=${encodeURIComponent(busca)}` });

function avisoMeta(phoneNumberId: string, de: string, wamid: string, nome = "Pessoa Fictícia") {
  return { object: "whatsapp_business_account", entry: [{ id: "WABA", changes: [{ field: "messages", value: {
    messaging_product: "whatsapp", metadata: { display_phone_number: "556230000000", phone_number_id: phoneNumberId },
    contacts: [{ wa_id: de, profile: { name: nome } }],
    messages: [{ id: wamid, from: de, timestamp: String(Math.floor(Date.now() / 1000)), type: "text", text: { body: "Oi, o ar parou" } }],
  } }] }] };
}

describe.skipIf(!URL_PG)("Atendimento WhatsApp — o cliente da conversa (PostgreSQL real)", () => {
  let prisma: any;
  let receber: typeof import("@/lib/whatsapp/receber-server");
  let aviso: typeof import("@/lib/whatsapp/aviso");
  const contas: Record<string, string> = {};
  let seq = 0;

  /** Chega a 1ª mensagem de `de` na conta da empresa: devolve a conversa como ficou */
  async function chega(de: string, empresa = "e1", nome?: string) {
    const r = await receber.gravarAviso(aviso.lerAviso(avisoMeta(empresa === "e1" ? P1 : P2, de, `wamid.T${++seq}`, nome)), { contaId: contas[empresa] });
    expect(r.gravadas).toBe(1);
    return prisma.whatsappConversa.findFirst({ where: { empresaId: empresa, telefone: de } });
  }
  const eventos = async (id: string) =>
    (await prisma.whatsappMensagem.findMany({ where: { conversaId: id, direcao: "INTERNA" }, orderBy: [{ enviadaEm: "asc" }, { criadoEm: "asc" }] })).map((m: any) => m.texto);

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    receber = await import("@/lib/whatsapp/receber-server");
    aviso = await import("@/lib/whatsapp/aviso");
    const modulos = await import("@/lib/modulos/servidor");
    const { criptografar } = await import("@/lib/crypto");
    vi.spyOn(console, "error").mockImplementation(() => {});

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Fictício", cnpj: "12345678000190", email: "e1@x.test" },
      { id: "e2", nome: "Frio Exemplo", cnpj: "98765432000110", email: "e2@x.test" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "uDona", empresaId: "e1", nome: NOMES.uDona, email: "d@x.test", senha: "x", role: "ADMIN" },
      { id: "uAna", empresaId: "e1", nome: NOMES.uAna, email: "a@x.test", senha: "x", role: "OPERADOR" },
      { id: "uBia", empresaId: "e1", nome: NOMES.uBia, email: "b@x.test", senha: "x", role: "OPERADOR" },
      { id: "uCe", empresaId: "e1", nome: NOMES.uCe, email: "c@x.test", senha: "x", role: "OPERADOR" },
      { id: "uSup", empresaId: "e1", nome: NOMES.uSup, email: "s@x.test", senha: "x", role: "OPERADOR" },
      { id: "uB", empresaId: "e2", nome: NOMES.uB, email: "bb@x.test", senha: "x", role: "ADMIN" },
    ] });
    for (const e of ["e1", "e2"]) await modulos.definirModulo(e, "whatsapp", true, null);
    modulos.esquecerModulos();
    contas.e1 = (await prisma.whatsappConta.create({ data: { empresaId: "e1", phoneNumberId: P1, wabaId: "400000000000011", tokenCifrado: criptografar("EAAG-ficticio-1"), chaveWebhook: "e".repeat(32) } })).id;
    contas.e2 = (await prisma.whatsappConta.create({ data: { empresaId: "e2", phoneNumberId: P2, wabaId: "400000000000012", tokenCifrado: criptografar("EAAG-ficticio-2"), chaveWebhook: "f".repeat(32) } })).id;

    // Clientes FICTÍCIOS, com os telefones escritos de jeitos diferentes
    const cliente = (id: string, o: Record<string, unknown>) => prisma.cliente.create({ data: { id, empresaId: "e1", cpfCnpj: `000000000${id.length}${id}`.slice(-14), ...o } });
    await cliente("clAlfa", { nome: "Refrigeração Alfa Ltda", nomeFantasia: "Alfa Frio", celular: "(62) 98888-1111", cidade: "Goiânia", estado: "GO" });
    await cliente("clBeta", { nome: "Beta Climatização", telefone: "62 3333-2222" });
    await cliente("clGama", { nome: "Gama Ar", whatsappFaturamento: "+55 62 3333-2222" });
    await cliente("clDelta", { nome: "Delta Comércio" });
    await prisma.contatoCliente.create({ data: { id: "kDelta", empresaId: "e1", clienteId: "clDelta", nome: "Rita Compras", cargo: "Compras", whatsapp: "(62) 97777-3333" } });
    await cliente("clVelho", { nome: "Cliente Inativo", celular: "(62) 96666-4444", ativo: false });
    await cliente("clSemDdd", { nome: "Sem DDD", celular: "95555-6666" });
    await cliente("clLivre", { nome: "Ômega Serviços" });
    await prisma.contatoCliente.create({ data: { id: "kOmega", empresaId: "e1", clienteId: "clLivre", nome: "Paulo", whatsapp: "(62) 91234-0000" } });
    await prisma.cliente.create({ data: { id: "clOutra", empresaId: "e2", cpfCnpj: "99999999000199", nome: "Da Outra Empresa", celular: "(62) 95555-5555" } });
    // OS do Alfa: 2 em aberto, 1 concluída
    const os = (n: string, status: string, previsaoConclusao: Date | null = null) => prisma.ordemServico.create({ data: { empresaId: "e1", numero: n, clienteId: "clAlfa", criadoPorId: "uDona", descricao: `Serviço ${n}`, status, previsaoConclusao } });
    await os("OS-1", "CONCLUIDA");
    await os("OS-2", "ABERTA");
    await os("OS-3", "AGENDADA", new Date("2027-11-15T15:00:00Z"));
  }, 180_000);

  beforeEach(() => comoAna());

  afterAll(async () => {
    vi.restoreAllMocks();
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  describe("Identificação quando a conversa nasce", () => {
    it("UM cliente com o número: nasce vinculada, com uma linha na conversa (sem autor)", async () => {
      const c = await chega("5562988881111");
      expect(c).toMatchObject({ clienteId: "clAlfa", contatoClienteId: null });
      expect(await eventos(c.id)).toEqual(["Cliente identificado pelo telefone: Alfa Frio"]);
      const ev = await prisma.whatsappMensagem.findFirst({ where: { conversaId: c.id, direcao: "INTERNA" } });
      expect(ev.autorId).toBeNull();
    });

    it("o número de um CONTATO: vincula o cliente e o contato", async () => {
      const c = await chega("5562977773333");
      expect(c).toMatchObject({ clienteId: "clDelta", contatoClienteId: "kDelta" });
    });

    it("o mesmo número em VÁRIOS clientes: ninguém é escolhido sozinho (e sem linha na conversa)", async () => {
      const c = await chega("556233332222");
      expect(c.clienteId).toBeNull();
      expect(await eventos(c.id)).toEqual([]);
    });

    it("nenhum, só inativo, sem DDD no cadastro, de outra empresa ou de fora do Brasil: sem cliente", async () => {
      for (const de of ["5562900000000", "5562966664444", "5562955556666", "5562955555555", "14155550100"]) {
        expect((await chega(de)).clienteId).toBeNull();
      }
    });

    it("a conversa que JÁ EXISTE nunca é revinculada sozinha (quem desvinculou não vê voltar)", async () => {
      const c = await chega("5562912340000");
      expect(c.clienteId).toBe("clLivre");
      await prisma.whatsappConversa.update({ where: { id: c.id }, data: { clienteId: null, contatoClienteId: null } });
      const depois = await chega("5562912340000");
      expect(depois.id).toBe(c.id);
      expect(depois.clienteId).toBeNull();
      expect(await eventos(c.id)).toEqual(["Cliente identificado pelo telefone: Ômega Serviços"]);
    });

    it("cada empresa acha só os próprios clientes", async () => {
      expect((await chega("5562955555555", "e2")).clienteId).toBe("clOutra");
    });
  });

  describe("O painel", () => {
    it("vinculado: dados, contato e as OS (em aberto e recentes) para quem vê clientes e OS", async () => {
      const c = await prisma.whatsappConversa.findFirst({ where: { telefone: "5562988881111" } });
      const r = await painel(c.id);
      expect(r.status).toBe(200);
      expect(r.json).toMatchObject({
        acoes: { vincular: true, cadastrar: true, guardarContato: true, verDados: true, verOrdens: true },
        cliente: { id: "clAlfa", nome: "Alfa Frio", razaoSocial: "Refrigeração Alfa Ltda", cidade: "Goiânia / GO" },
        numeroNoCadastro: true, candidatos: [], telefoneCadastro: "(62) 98888-1111",
        ordens: { emAberto: 2 },
      });
      expect(r.json.cliente.documento).toBeTruthy();
      expect(r.json.ordens.recentes.map((o: any) => o.numero).sort()).toEqual(["OS-1", "OS-2", "OS-3"]);
      // QA-54: a data que vai para a tela é a prevista (a agenda), não a de criação
      expect(r.json.ordens.recentes.find((o: any) => o.numero === "OS-3").prevista).toBe("2027-11-15T15:00:00.000Z");
      expect(r.json.ordens.recentes.find((o: any) => o.numero === "OS-2").prevista).toBeNull();
      expect(r.json.ordens.recentes[0]).not.toHaveProperty("criadoEm");
    });

    it("sem ver clientes: só o nome; sem ver OS: sem OS; e nada de candidatos", async () => {
      comoBia();
      const c = await prisma.whatsappConversa.findFirst({ where: { telefone: "5562988881111" } });
      const r = await painel(c.id);
      expect(r.json.acoes).toEqual({ vincular: false, cadastrar: false, guardarContato: false, verDados: false, verOrdens: false });
      expect(r.json.cliente).toEqual({ id: "clAlfa", nome: "Alfa Frio", razaoSocial: null, documento: null, cidade: null });
      expect(r.json.ordens).toBeNull();
      const v = await prisma.whatsappConversa.findFirst({ where: { telefone: "556233332222" } });
      expect((await painel(v.id)).json.candidatos).toEqual([]);
    });

    it("sem cliente: os cadastros com o mesmo telefone, para quem pode vincular", async () => {
      const c = await prisma.whatsappConversa.findFirst({ where: { telefone: "556233332222" } });
      const r = await painel(c.id);
      expect(r.json.cliente).toBeNull();
      expect(r.json.candidatos.map((k: any) => [k.clienteId, k.onde])).toEqual([["clBeta", ["no cadastro do cliente"]], ["clGama", ["no cadastro do cliente"]]]);
    });

    it("conversa que a pessoa não vê, ou de outra empresa: 404", async () => {
      const c = await prisma.whatsappConversa.findFirst({ where: { telefone: "5562988881111" } });
      await prisma.whatsappConversa.update({ where: { id: c.id }, data: { atendenteId: "uBia" } });
      expect((await painel(c.id)).status).toBe(404);
      expect((await vincular(c.id, { clienteId: null })).status).toBe(404);
      comoSara();
      expect((await painel(c.id)).status).toBe(200);
      await prisma.whatsappConversa.update({ where: { id: c.id }, data: { atendenteId: null } });
      comoBeto();
      expect((await painel(c.id)).status).toBe(404);
    });
  });

  describe("Vincular, trocar, desvincular", () => {
    it("vincula a um dos candidatos; troca; desvincula — cada um vira uma linha na conversa", async () => {
      const c = await prisma.whatsappConversa.findFirst({ where: { telefone: "556233332222" } });
      let r = await vincular(c.id, { clienteId: "clBeta" });
      expect(r.status).toBe(200);
      expect(r.json.cliente.id).toBe("clBeta");
      r = await vincular(c.id, { clienteId: "clGama" });
      expect(r.json.cliente.id).toBe("clGama");
      r = await vincular(c.id, { clienteId: null });
      expect(r.json.cliente).toBeNull();
      expect(r.json.candidatos).toHaveLength(2);
      expect((await vincular(c.id, { clienteId: null })).status).toBe(409);
      expect(await eventos(c.id)).toEqual([
        "Ana Lima vinculou a conversa ao cliente Beta Climatização",
        "Ana Lima trocou o cliente de Beta Climatização para Gama Ar",
        "Ana Lima desvinculou o cliente Gama Ar",
      ]);
      const ev = await prisma.whatsappMensagem.findFirst({ where: { conversaId: c.id, direcao: "INTERNA" } });
      expect(ev.autorId).toBe("uAna");
    });

    it("a busca da lista acha pelo nome do cliente vinculado", async () => {
      const c = await prisma.whatsappConversa.findFirst({ where: { telefone: "5562977773333" } });
      const r = await lista("delta com");
      expect(r.status).toBe(200);
      expect(r.json.conversas.map((x: any) => x.id)).toEqual([c.id]);
      expect(r.json.conversas[0]).toMatchObject({ clienteId: "clDelta", cliente: "Delta Comércio" });
    });

    it("guardar o número como contato: cria o contato com o número e o nome do perfil, e liga a conversa a ele", async () => {
      const c = await prisma.whatsappConversa.findFirst({ where: { telefone: "5562900000000" } });
      const r = await vincular(c.id, { clienteId: "clLivre", guardarContato: true });
      expect(r.status).toBe(200);
      const k = await prisma.contatoCliente.findMany({ where: { clienteId: "clLivre", whatsapp: "(62) 90000-0000" } });
      expect(k).toHaveLength(1);
      expect(k[0]).toMatchObject({ nome: "Pessoa Fictícia", empresaId: "e1", tipo: "OUTRO" });
      expect(r.json).toMatchObject({ contato: { id: k[0].id }, numeroNoCadastro: true });
      expect((await eventos(c.id)).at(-1)).toBe("Ana Lima vinculou a conversa ao cliente Ômega Serviços e guardou o número como contato");
      // De novo: o número já está no cadastro, não duplica
      await vincular(c.id, { clienteId: "clLivre", guardarContato: true });
      expect(await prisma.contatoCliente.count({ where: { clienteId: "clLivre", whatsapp: "(62) 90000-0000" } })).toBe(1);
    });

    it("RBAC: só ver clientes vincula mas não guarda contato; só atender não vincula; quem só acompanha não vincula", async () => {
      const c = await prisma.whatsappConversa.findFirst({ where: { telefone: "5562966664444" } });
      comoCeci();
      expect((await vincular(c.id, { clienteId: "clLivre", guardarContato: true })).status).toBe(403);
      expect((await vincular(c.id, { clienteId: "clLivre" })).status).toBe(200);
      comoBia();
      expect((await vincular(c.id, { clienteId: null })).status).toBe(403);
      comoSara();
      expect((await vincular(c.id, { clienteId: null })).status).toBe(403);
      expect((await prisma.whatsappConversa.findUnique({ where: { id: c.id } })).clienteId).toBe("clLivre");
      expect(await prisma.contatoCliente.count({ where: { whatsapp: "(62) 96666-4444" } })).toBe(0);
    });

    it("recusa cliente inativo, de outra empresa, inexistente, e contato de outro cliente", async () => {
      const c = await prisma.whatsappConversa.findFirst({ where: { telefone: "5562955556666" } });
      expect((await vincular(c.id, { clienteId: "clVelho" })).status).toBe(400);
      expect((await vincular(c.id, { clienteId: "clOutra" })).status).toBe(400);
      expect((await vincular(c.id, { clienteId: "nao-existe" })).status).toBe(400);
      expect((await vincular(c.id, { clienteId: "clAlfa", contatoClienteId: "kDelta" })).status).toBe(400);
      expect((await vincular(c.id, { clienteId: 123 })).status).toBe(400);
      expect((await prisma.whatsappConversa.findUnique({ where: { id: c.id } })).clienteId).toBeNull();
      expect(await eventos(c.id)).toEqual([]);
    });

    it("escolher o contato do cliente junto", async () => {
      const c = await prisma.whatsappConversa.findFirst({ where: { telefone: "5562955556666" } });
      const r = await vincular(c.id, { clienteId: "clDelta", contatoClienteId: "kDelta" });
      expect(r.json.contato).toEqual({ id: "kDelta", nome: "Rita Compras", cargo: "Compras" });
    });

    it("nada muda nos cadastros: só a conversa e as linhas de evento (e o contato pedido)", async () => {
      expect(await prisma.cliente.count({ where: { empresaId: "e1" } })).toBe(7);
      expect((await prisma.cliente.findUnique({ where: { id: "clAlfa" } })).celular).toBe("(62) 98888-1111");
    });
  });
});
