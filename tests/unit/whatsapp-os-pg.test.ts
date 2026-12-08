/**
 * ATENDIMENTO WHATSAPP (Fase 1, PR 4) — da conversa para a OS, com o Prisma num PostgreSQL real (dados fictícios):
 *  - ABRIR OS pela rota real: nasce a Solicitação (origem WHATSAPP, "Aguardando atendimento", número do chamado),
 *    com a descrição, o endereço, o equipamento, o contato e as fotos/documentos escolhidos como anexos; o vínculo,
 *    o histórico da OS e a linha na conversa;
 *  - a caixa de Solicitações (canal "WhatsApp", "Abrir conversa"), o filtro de origem da lista de OS, o ACEITAR
 *    (agenda) e o RECUSAR (cancela) valem para ela como para o portal;
 *  - VINCULAR a uma OS do cliente, ANEXAR numa ligada, DESVINCULAR (nada é apagado);
 *  - RBAC (atender + criar/ver/editar OS), "Ver só os próprios", multiempresa, mídia de outra conversa recusada;
 *  - CRIAR ORÇAMENTO: o orçamento salvo com a conversa fica ligado (só com o mesmo cliente);
 *  - a conversa na OS e no cliente.
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/whatsapp-os-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { montarPermissoes, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_wa_os_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const APP = "https://app.frivo.test";

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const NOMES: Record<string, string> = { uDona: "Gabi Dona", uAna: "Ana Lima", uBia: "Bia Souza", uCe: "Ceci Vê", uSup: "Sara Supervisora", uPro: "Pedro Próprios", uB: "Beto Dono" };
const logar = (id: string, permissoes: Permissoes, o: { empresaId?: string; role?: string } = {}) => {
  sessao.atual = { user: { id, name: NOMES[id] ?? id, email: `${id}@x.test`, empresaId: o.empresaId ?? "e1", role: o.role ?? "OPERADOR", permissoes, tecnicoId: null } };
};
// Ana: atende e tem tudo de OS e orçamentos; Bia: atende e só VÊ OS; Ceci: só atende; Sara: só acompanha;
// Pedro: atende, cria OS, mas "Ver só os próprios"
const P_ANA = montarPermissoes({ atendimento: ["atender"], clientes: ["visualizar"], ordens: ["visualizar", "criar", "editar"], orcamentos: ["visualizar", "criar"] });
const P_BIA = montarPermissoes({ atendimento: ["atender"], ordens: ["visualizar"] });
const P_CECI = montarPermissoes({ atendimento: ["atender"] });
const P_SARA = montarPermissoes({ atendimento: ["verTodas"], ordens: ["visualizar"], orcamentos: ["visualizar"] });
const P_PEDRO = montarPermissoes({ atendimento: ["atender"], ordens: ["visualizar", "criar", "editar", "verSoProprios"] });
const comoAna = () => logar("uAna", P_ANA);
const comoBia = () => logar("uBia", P_BIA);
const comoCeci = () => logar("uCe", P_CECI);
const comoSara = () => logar("uSup", P_SARA);
const comoPedro = () => logar("uPro", P_PEDRO);
const comoDona = () => logar("uDona", montarPermissoes({}), { role: "ADMIN" });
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
const ROTA = "atendimento/conversas/[id]/os";
const painel = (id: string) => chamar(ROTA, "GET", { params: { id } });
const opcoes = (id: string) => chamar(ROTA, "GET", { params: { id }, busca: "?opcoes=1" });
const acao = (id: string, corpo: Record<string, unknown>) => chamar(ROTA, "POST", { params: { id }, corpo });

// Arquivos FICTÍCIOS (um PNG de 1 px e um PDF mínimo)
const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=";
const PDF = Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n").toString("base64");

describe.skipIf(!URL_PG)("Atendimento WhatsApp — da conversa para a OS (PostgreSQL real)", () => {
  let prisma: any;
  let osServer: typeof import("@/lib/whatsapp/os-server");
  const conta: Record<string, string> = {};
  let seq = 0;

  const eventos = async (id: string) =>
    (await prisma.whatsappMensagem.findMany({ where: { conversaId: id, direcao: "INTERNA" }, orderBy: [{ enviadaEm: "asc" }, { criadoEm: "asc" }] })).map((m: any) => m.texto);

  /** Uma conversa FICTÍCIA com mensagens: texto do cliente, foto, PDF, áudio e uma resposta */
  async function conversa(id: string, o: { empresa?: string; clienteId?: string | null; contatoClienteId?: string | null; atendenteId?: string | null; telefone?: string } = {}) {
    const empresaId = o.empresa ?? "e1";
    const abertaEm = new Date(Date.now() - 60 * 60_000);
    await prisma.whatsappConversa.create({ data: {
      id, empresaId, contaId: conta[empresaId], telefone: o.telefone ?? `55629${String(++seq).padStart(8, "0")}`, nomePerfil: `Pessoa ${id}`,
      clienteId: o.clienteId === undefined ? "clAlfa" : o.clienteId, contatoClienteId: o.contatoClienteId ?? null, atendenteId: o.atendenteId ?? null, abertaEm,
    } });
    const msg = (sufixo: string, minutos: number, d: Record<string, unknown>) => prisma.whatsappMensagem.create({ data: {
      id: `${id}-${sufixo}`, empresaId, contaId: conta[empresaId], conversaId: id, wamid: `wamid.${id}.${sufixo}`, status: "RECEBIDA", enviadaEm: new Date(abertaEm.getTime() + minutos * 60_000), ...d,
    } });
    await msg("txt", 1, { direcao: "ENTRADA", tipo: "texto", texto: "O ar da recepção parou de gelar" });
    await msg("foto", 2, { direcao: "ENTRADA", tipo: "imagem", midiaSituacao: "OK", midiaMime: "image/png", midiaTamanho: 68, conteudo: `data:image/png;base64,${PNG}` });
    await msg("pdf", 3, { direcao: "ENTRADA", tipo: "documento", midiaSituacao: "OK", midiaMime: "application/pdf", midiaNome: "nota-do-aparelho.pdf", midiaTamanho: 48, conteudo: `data:application/pdf;base64,${PDF}` });
    await msg("audio", 4, { direcao: "ENTRADA", tipo: "audio", midiaSituacao: "OK", midiaMime: "audio/ogg", midiaTamanho: 500, conteudo: "data:audio/ogg;base64,AAAA" });
    await msg("txt2", 5, { direcao: "ENTRADA", tipo: "texto", texto: "Está pingando água também" });
    await msg("resp", 6, { direcao: "SAIDA", tipo: "texto", texto: "Bom dia, vamos ver", autorId: "uAna" });
  }

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    osServer = await import("@/lib/whatsapp/os-server");
    const modulos = await import("@/lib/modulos/servidor");
    const { criptografar } = await import("@/lib/crypto");
    vi.spyOn(console, "error").mockImplementation(() => {});
    // As rotas que o teste chama (carregar antes deixa o primeiro teste no tempo de sempre)
    await Promise.all([ROTA, "solicitacoes", "solicitacoes/[id]/aceitar", "ordens", "ordens/[id]", "orcamentos"].map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));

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
      { id: "uPro", empresaId: "e1", nome: NOMES.uPro, email: "p@x.test", senha: "x", role: "OPERADOR" },
      { id: "uB", empresaId: "e2", nome: NOMES.uB, email: "bb@x.test", senha: "x", role: "ADMIN" },
    ] });
    for (const e of ["e1", "e2"]) await modulos.definirModulo(e, "whatsapp", true, null);
    modulos.esquecerModulos();
    conta.e1 = (await prisma.whatsappConta.create({ data: { empresaId: "e1", phoneNumberId: "300000000000021", wabaId: "400000000000021", tokenCifrado: criptografar("EAAG-ficticio-1"), chaveWebhook: "e".repeat(32) } })).id;
    conta.e2 = (await prisma.whatsappConta.create({ data: { empresaId: "e2", phoneNumberId: "300000000000022", wabaId: "400000000000022", tokenCifrado: criptografar("EAAG-ficticio-2"), chaveWebhook: "f".repeat(32) } })).id;

    // Clientes FICTÍCIOS: o Alfa com dois endereços e um equipamento; o Beta; um da outra empresa
    await prisma.cliente.create({ data: { id: "clAlfa", empresaId: "e1", cpfCnpj: "00000000000101", nome: "Refrigeração Alfa Ltda", nomeFantasia: "Alfa Frio" } });
    await prisma.cliente.create({ data: { id: "clBeta", empresaId: "e1", cpfCnpj: "00000000000102", nome: "Beta Climatização" } });
    await prisma.cliente.create({ data: { id: "clOutra", empresaId: "e2", cpfCnpj: "00000000000103", nome: "Da Outra Empresa" } });
    await prisma.contatoCliente.create({ data: { id: "kAlfa", empresaId: "e1", clienteId: "clAlfa", nome: "Rita Compras", whatsapp: "(62) 97777-3333" } });
    await prisma.unidade.create({ data: { id: "unSede", empresaId: "e1", clienteId: "clAlfa", nome: "Sede", logradouro: "Rua Fictícia", numero: "100", cidade: "Goiânia", principal: true } });
    await prisma.unidade.create({ data: { id: "unLoja", empresaId: "e1", clienteId: "clAlfa", nome: "Loja", cidade: "Anápolis" } });
    await prisma.unidade.create({ data: { id: "unBeta", empresaId: "e1", clienteId: "clBeta", nome: "Beta Sede" } });
    await prisma.equipamento.create({ data: { id: "eqSede", empresaId: "e1", unidadeId: "unSede", nome: "Split recepção", tipo: "AR_CONDICIONADO_SPLIT", marca: "Marca Fictícia", modelo: "MF-12" } });
    await prisma.tecnico.create({ data: { id: "t1", empresaId: "e1", nome: "Técnico Fictício", cpf: "52998224725", telefone: "62999990000" } });
    // OS do Alfa que já existem
    await prisma.ordemServico.create({ data: { id: "osAlfa1", empresaId: "e1", numero: "OS-0001", clienteId: "clAlfa", criadoPorId: "uDona", descricao: "Preventiva da sede", status: "AGENDADA", previsaoConclusao: new Date("2027-11-15T15:00:00Z") } });
    await prisma.ordemServico.create({ data: { id: "osAlfa2", empresaId: "e1", numero: "OS-0002", clienteId: "clAlfa", criadoPorId: "uDona", descricao: "Troca de capacitor", status: "ABERTA" } });
    await prisma.ordemServico.create({ data: { id: "osBeta", empresaId: "e1", numero: "OS-0003", clienteId: "clBeta", criadoPorId: "uDona", descricao: "Do Beta", status: "ABERTA" } });

    await conversa("cv1", { contatoClienteId: "kAlfa" });
    await conversa("cv2");
    await conversa("cvSem", { clienteId: null });
    await conversa("cvDoBeto", { atendenteId: "uBia" });
    await conversa("cvOutra", { empresa: "e2", clienteId: "clOutra" });
  }, 180_000);

  beforeEach(() => comoAna());

  afterAll(async () => {
    vi.restoreAllMocks();
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  describe("O painel e as opções", () => {
    it("quem atende e tem tudo: pode tudo, nada ligado ainda", async () => {
      const r = await painel("cv1");
      expect(r.status).toBe(200);
      expect(r.json.acoes).toMatchObject({ abrir: true, vincular: true, anexar: true, criarOrcamento: true });
      expect(r.json.vinculos).toEqual([]);
      expect(r.json.motivo).toBeNull();
    });

    it("as opções: endereços e equipamentos do cliente, as OS dele, só foto e PDF, e a descrição do que o cliente escreveu", async () => {
      const r = await opcoes("cv1");
      expect(r.status).toBe(200);
      expect(r.json.cliente).toEqual({ id: "clAlfa", nome: "Alfa Frio" });
      expect(r.json.unidades.map((u: any) => u.id)).toEqual(["unSede", "unLoja"]);
      expect(r.json.equipamentos.map((e: any) => e.id)).toEqual(["eqSede"]);
      expect(r.json.osDoCliente.map((o: any) => o.id).sort()).toEqual(["osAlfa1", "osAlfa2"]);
      // QA-54: a data que vai para a tela é a prevista (a agenda), não a de criação
      expect(r.json.osDoCliente.find((o: any) => o.id === "osAlfa1").prevista).toBe("2027-11-15T15:00:00.000Z");
      expect(r.json.osDoCliente.find((o: any) => o.id === "osAlfa2").prevista).toBeNull();
      expect(r.json.osDoCliente[0]).not.toHaveProperty("criadoEm");
      expect(r.json.midias.map((m: any) => m.id).sort()).toEqual(["cv1-foto", "cv1-pdf"]);
      expect(r.json.midias.find((m: any) => m.id === "cv1-pdf").nome).toBe("nota-do-aparelho.pdf");
      expect(r.json.descricao).toBe("O ar da recepção parou de gelar\nEstá pingando água também");
    });

    it("QA-55: pelo webhook, a mensagem que abre e a que reabre o atendimento entram na descrição; a do atendimento anterior não", async () => {
      const { lerAviso } = await import("@/lib/whatsapp/aviso");
      const { gravarAviso } = await import("@/lib/whatsapp/receber-server");
      const telefone = "5562933330055";
      const chegou = async (wamid: string, texto: string, segundosAtras: number) => {
        const aviso = lerAviso({ object: "whatsapp_business_account", entry: [{ id: "W", changes: [{ field: "messages", value: {
          metadata: { phone_number_id: "300000000000021" }, contacts: [{ wa_id: telefone, profile: { name: "Cliente Fictício" } }],
          messages: [{ id: wamid, from: telefone, timestamp: String(Math.floor(Date.now() / 1000) - segundosAtras), type: "text", text: { body: texto } }],
        } }] }] });
        await gravarAviso(aviso, { contaId: conta.e1 });
      };
      // A 1ª mensagem cria a conversa: a hora do celular vem antes da hora de abertura
      await chegou("wamid.qa55.1", "O split da sala não liga", 30);
      const c = await prisma.whatsappConversa.findFirstOrThrow({ where: { telefone } });
      expect((await prisma.whatsappMensagem.findFirstOrThrow({ where: { wamid: "wamid.qa55.1" } })).enviadaEm.getTime()).toBeLessThan(c.abertaEm.getTime());
      expect((await opcoes(c.id)).json.descricao).toBe("O split da sala não liga");

      // Atendimento encerrado ontem; o cliente escreve hoje, de um celular que estava sem sinal havia 2 horas: reabre
      const ontem = new Date(Date.now() - 86_400_000);
      await prisma.whatsappMensagem.updateMany({ where: { conversaId: c.id }, data: { criadoEm: ontem } });
      await prisma.whatsappConversa.update({ where: { id: c.id }, data: { abertaEm: ontem, situacao: "ENCERRADA", encerradaEm: ontem } });
      await chegou("wamid.qa55.2", "Agora é a cozinha", 2 * 3600);
      expect((await prisma.whatsappConversa.findUniqueOrThrow({ where: { id: c.id } })).situacao).toBe("ABERTA");
      expect((await opcoes(c.id)).json.descricao).toBe("Agora é a cozinha");
    });

    it("sem cliente: não abre nem vincula, com o motivo", async () => {
      const r = await painel("cvSem");
      expect(r.json.acoes).toMatchObject({ abrir: false, vincular: false, criarOrcamento: false });
      expect(r.json.motivo).toMatch(/Vincule a conversa a um cliente/);
      expect((await acao("cvSem", { acao: "abrir", descricao: "Ar parado na sala" })).status).toBe(409);
    });

    it("conversa de outra pessoa, de outra empresa ou que não existe: 404", async () => {
      expect((await painel("cvDoBeto")).status).toBe(404);
      expect((await painel("cvOutra")).status).toBe(404);
      expect((await painel("nao-existe")).status).toBe(404);
      comoBeto();
      expect((await painel("cv1")).status).toBe(404);
      expect((await acao("cv1", { acao: "abrir", descricao: "Tentando de fora" })).status).toBe(404);
    });
  });

  describe("Abrir OS (a Solicitação do cliente)", () => {
    let osId = "";

    it("RBAC: sem criar OS não abre; quem só acompanha não abre; sem nada de OS não vê nada", async () => {
      comoBia();
      expect((await acao("cv1", { acao: "abrir", descricao: "Ar parado na sala" })).status).toBe(403);
      comoSara();
      expect((await acao("cv1", { acao: "abrir", descricao: "Ar parado na sala" })).status).toBe(403);
      comoCeci();
      const p = await painel("cv1");
      expect(Object.values(p.json.acoes).every((v) => v === false)).toBe(true);
      expect((await acao("cv1", { acao: "abrir", descricao: "Ar parado na sala" })).status).toBe(403);
      expect(await prisma.ordemServico.count({ where: { origem: "WHATSAPP" } })).toBe(0);
    });

    it("o pedido é conferido: descrição curta, endereço de outro cliente, equipamento de outro endereço, mídia de outra conversa ou áudio", async () => {
      expect((await acao("cv1", { acao: "abrir", descricao: "ar" })).status).toBe(400);
      expect((await acao("cv1", { acao: "abrir", descricao: "Ar parado na sala", unidadeId: "unBeta" })).json.erro).toMatch(/Endereço não encontrado/);
      expect((await acao("cv1", { acao: "abrir", descricao: "Ar parado na sala", unidadeId: "unLoja", equipamentoId: "eqSede" })).json.erro).toMatch(/outro endereço/);
      expect((await acao("cv1", { acao: "abrir", descricao: "Ar parado na sala", midias: ["cv2-foto"] })).status).toBe(400);
      expect((await acao("cv1", { acao: "abrir", descricao: "Ar parado na sala", midias: ["cv1-audio"] })).status).toBe(400);
      expect((await acao("cv1", { acao: "abrir", descricao: "Ar parado na sala", midias: Array.from({ length: 11 }, (_, i) => `x${i}`) })).status).toBe(400);
      expect(await prisma.ordemServico.count({ where: { origem: "WHATSAPP" } })).toBe(0);
    });

    it("abre: Solicitação de origem WhatsApp, aguardando atendimento, com o equipamento, o contato e os arquivos como anexos", async () => {
      const r = await acao("cv1", { acao: "abrir", descricao: "O ar da recepção parou de gelar", equipamentoId: "eqSede", prioridade: "ALTA", midias: ["cv1-foto", "cv1-pdf"] });
      expect(r.status).toBe(201);
      expect(r.json.os.chamado).toBeTruthy();
      osId = r.json.os.id;
      const os = await prisma.ordemServico.findUnique({ where: { id: osId }, include: { anexos: true } });
      expect(os).toMatchObject({
        empresaId: "e1", clienteId: "clAlfa", unidadeId: "unSede", equipamentoId: "eqSede", contatoOrigemId: "kAlfa", criadoPorId: "uAna",
        origem: "WHATSAPP", status: "AGUARDANDO_ATENDIMENTO", prioridade: "ALTA", descricao: "O ar da recepção parou de gelar",
      });
      expect(os.chamadoAbertoEm).toBeInstanceOf(Date);
      const anexos = [...os.anexos].sort((a: any, b: any) => a.tipo.localeCompare(b.tipo));
      expect(anexos.map((a: any) => [a.tipo, a.legenda])).toEqual([["application/pdf", "Do WhatsApp"], ["image/png", "Do WhatsApp"]]);
      expect(anexos[0].nome).toBe("nota-do-aparelho.pdf");
      expect(anexos[1].nome).toMatch(/^whatsapp-foto-.*\.png$/);
      // O arquivo é o mesmo da conversa
      const pdf = os.anexos.find((a: any) => a.tipo === "application/pdf");
      expect(pdf.conteudo).toContain(PDF);
      // O vínculo, o histórico da OS e a linha na conversa
      expect(r.json.painel.vinculos).toEqual([expect.objectContaining({ tipo: "os", como: "ABRIU", alvoId: osId, status: "AGUARDANDO_ATENDIMENTO" })]);
      expect(await prisma.osHistorico.findFirst({ where: { ordemServicoId: osId, acao: "Chamado aberto pelo WhatsApp" } })).toBeTruthy();
      expect((await eventos("cv1")).at(-1)).toBe(`Ana Lima abriu a solicitação ${r.json.os.chamado} com 2 arquivos da conversa`);
      // A conversa não perdeu nada (a mídia continua nela)
      expect(await prisma.whatsappMensagem.count({ where: { conversaId: "cv1", direcao: { not: "INTERNA" } } })).toBe(6);
    });

    it("entra na caixa de Solicitações com o canal WhatsApp e a conversa", async () => {
      comoDona();
      const r = await chamar("solicitacoes", "GET");
      expect(r.status).toBe(200);
      const s = r.json.find((x: any) => x.id === osId);
      expect(s).toMatchObject({ canal: "WhatsApp", conversaId: "cv1", cliente: "Alfa Frio", fotos: 2 });
      expect(s.contato).toContain("Rita Compras");
      const contador = await chamar("solicitacoes/contador", "GET");
      expect(contador.status).toBe(200);
      expect(JSON.stringify(contador.json)).toMatch(/1/);
    });

    it("a lista de OS filtra por várias origens (o atalho da tela completa)", async () => {
      comoDona();
      const so = await chamar("ordens", "GET", { busca: "?origem=WHATSAPP&periodo=todos" });
      const ambas = await chamar("ordens", "GET", { busca: "?origem=PORTAL_CLIENTE,WHATSAPP&periodo=todos" });
      const manual = await chamar("ordens", "GET", { busca: "?origem=MANUAL&periodo=todos" });
      const ids = (j: any) => (Array.isArray(j) ? j : j.dados ?? j.itens ?? j.ordens ?? []).map((o: any) => o.id);
      expect(ids(so.json)).toEqual([osId]);
      expect(ids(ambas.json)).toEqual([osId]);
      expect(ids(manual.json)).not.toContain(osId);
    });

    it("a conversa aparece na OS e no cliente; o Aceitar agenda a Solicitação do WhatsApp como a do portal", async () => {
      expect(await osServer.conversasDaOs({ id: "uAna", permissoes: P_ANA, role: "OPERADOR" }, "e1", osId)).toEqual([{ id: "cv1", titulo: "Pessoa cv1" }]);
      expect(await osServer.conversasDaOs({ id: "uCe", permissoes: montarPermissoes({}), role: "OPERADOR" }, "e1", osId)).toEqual([]);
      expect((await osServer.conversasDoCliente({ id: "uAna", permissoes: P_ANA, role: "OPERADOR" }, "e1", "clAlfa")).map((c: any) => c.id).sort()).toEqual(["cv1", "cv2"]);
      comoDona();
      const r = await chamar("solicitacoes/[id]/aceitar", "POST", { params: { id: osId }, corpo: { dataHora: "2030-01-10T14:00", descricao: "O ar da recepção parou de gelar", tecnicoIds: ["t1"], responsavelId: "t1" } });
      expect(r.status).toBe(200);
      expect((await prisma.ordemServico.findUnique({ where: { id: osId } })).status).toBe("AGENDADA");
      // Já tratada: sai da caixa
      expect((await chamar("solicitacoes", "GET")).json.find((x: any) => x.id === osId)).toBeUndefined();
    });

    it("o Recusar vale para a Solicitação do WhatsApp (vira Cancelada)", async () => {
      const r = await acao("cv2", { acao: "abrir", descricao: "Barulho no aparelho da loja", unidadeId: "unLoja" });
      expect(r.status).toBe(201);
      comoDona();
      const rec = await chamar("ordens/[id]", "DELETE", { params: { id: r.json.os.id }, corpo: { recusa: true, motivo: "Fora da área atendida" } });
      expect(rec.status).toBe(200);
      expect((await prisma.ordemServico.findUnique({ where: { id: r.json.os.id } })).status).toBe("CANCELADA");
    });
  });

  describe("Vincular, anexar e desvincular", () => {
    it("RBAC: quem só vê OS vincula sem arquivos; com arquivos precisa editar OS", async () => {
      comoBia();
      expect((await acao("cv2", { acao: "vincular", ordemServicoId: "osAlfa1", midias: ["cv2-foto"] })).status).toBe(403);
      const r = await acao("cv2", { acao: "vincular", ordemServicoId: "osAlfa1" });
      expect(r.status).toBe(200);
      expect(r.json.painel.vinculos.some((v: any) => v.alvoId === "osAlfa1" && v.como === "VINCULOU")).toBe(true);
      // QA-54: o vínculo leva a data prevista da OS
      expect(r.json.painel.vinculos.find((v: any) => v.alvoId === "osAlfa1").prevista).toBe("2027-11-15T15:00:00.000Z");
      expect((await eventos("cv2")).at(-1)).toBe("Bia Souza vinculou a conversa à OS OS-0001");
    });

    it("OS de outro cliente ou já vinculada: recusada", async () => {
      expect((await acao("cv2", { acao: "vincular", ordemServicoId: "osBeta" })).status).toBe(400);
      expect((await acao("cv2", { acao: "vincular", ordemServicoId: "osAlfa1" })).status).toBe(409);
    });

    it("vincular com arquivos: os anexos entram na OS, com o histórico", async () => {
      const antes = await prisma.osAnexo.count({ where: { ordemServicoId: "osAlfa2" } });
      const r = await acao("cv2", { acao: "vincular", ordemServicoId: "osAlfa2", midias: ["cv2-foto"] });
      expect(r.status).toBe(200);
      expect(await prisma.osAnexo.count({ where: { ordemServicoId: "osAlfa2" } })).toBe(antes + 1);
      expect(await prisma.osHistorico.findFirst({ where: { ordemServicoId: "osAlfa2", acao: "Conversa do WhatsApp vinculada" } })).toBeTruthy();
      expect((await eventos("cv2")).at(-1)).toBe("Ana Lima vinculou a conversa à OS OS-0002 com 1 arquivo da conversa");
    });

    it("anexar numa OS ligada; o vínculo de outra conversa não serve", async () => {
      const p = await painel("cv2");
      const v = p.json.vinculos.find((x: any) => x.alvoId === "osAlfa1");
      expect((await acao("cv2", { acao: "anexar", vinculoId: v.id, midias: [] })).status).toBe(400);
      const r = await acao("cv2", { acao: "anexar", vinculoId: v.id, midias: ["cv2-pdf"] });
      expect(r.status).toBe(200);
      expect(await prisma.osAnexo.count({ where: { ordemServicoId: "osAlfa1", nome: "nota-do-aparelho.pdf" } })).toBe(1);
      expect((await eventos("cv2")).at(-1)).toBe("Ana Lima anexou 1 arquivo da conversa à OS OS-0001");
      expect((await acao("cv1", { acao: "anexar", vinculoId: v.id, midias: ["cv1-pdf"] })).status).toBe(404);
      comoBia();
      expect((await acao("cv2", { acao: "anexar", vinculoId: v.id, midias: ["cv2-pdf"] })).status).toBe(403);
    });

    it("\"Ver só os próprios\": a OS de outra pessoa não aparece nem vincula", async () => {
      comoPedro();
      const o = await opcoes("cv2");
      expect(o.json.osDoCliente).toEqual([]);
      expect((await painel("cv2")).json.vinculos).toEqual([]);
      // A OS de outra pessoa é como se não existisse para Pedro
      const r = await acao("cv1", { acao: "vincular", ordemServicoId: "osAlfa1" });
      expect(r.status).toBe(400);
      expect(r.json.erro).toMatch(/OS não encontrada/);
    });

    it("desvincular: a ligação sai, a OS e os anexos ficam", async () => {
      const p = await painel("cv2");
      const v = p.json.vinculos.find((x: any) => x.alvoId === "osAlfa2");
      const anexos = await prisma.osAnexo.count({ where: { ordemServicoId: "osAlfa2" } });
      comoSara();
      expect((await acao("cv2", { acao: "desvincular", vinculoId: v.id })).status).toBe(403);
      comoAna();
      const r = await acao("cv2", { acao: "desvincular", vinculoId: v.id });
      expect(r.status).toBe(200);
      expect(r.json.painel.vinculos.some((x: any) => x.alvoId === "osAlfa2")).toBe(false);
      expect(await prisma.ordemServico.findUnique({ where: { id: "osAlfa2" } })).toBeTruthy();
      expect(await prisma.osAnexo.count({ where: { ordemServicoId: "osAlfa2" } })).toBe(anexos);
      expect((await eventos("cv2")).at(-1)).toBe("Ana Lima desvinculou a OS OS-0002");
      expect((await acao("cv2", { acao: "desvincular", vinculoId: v.id })).status).toBe(404);
    });
  });

  describe("Criar orçamento a partir da conversa", () => {
    const quem = { id: "uAna", name: "Ana Lima", permissoes: P_ANA, role: "OPERADOR" };

    it("a conversa vale para a tela do orçamento novo só para quem atende, com cliente", async () => {
      expect(await osServer.conversaParaOrcamento(quem, "e1", "cv1")).toEqual({ id: "cv1", titulo: "Pessoa cv1", clienteId: "clAlfa" });
      expect(await osServer.conversaParaOrcamento(quem, "e1", "cvSem")).toBeNull();
      expect(await osServer.conversaParaOrcamento(quem, "e1", "cvDoBeto")).toBeNull();
      expect(await osServer.conversaParaOrcamento(quem, "e2", "cv1")).toBeNull();
    });

    it("o orçamento salvo pela rota com a conversa fica ligado a ela", async () => {
      const r = await chamar("orcamentos", "POST", { corpo: { clienteId: "clAlfa", descricao: "Troca do split da recepção", conversaWhatsappId: "cv1" } });
      expect(r.status).toBe(201);
      const v = await prisma.whatsappVinculo.findFirst({ where: { conversaId: "cv1", orcamentoId: r.json.id } });
      expect(v).toMatchObject({ como: "CRIOU", criadoPorId: "uAna", empresaId: "e1" });
      expect((await eventos("cv1")).at(-1)).toBe(`Ana Lima criou o orçamento ${r.json.codigo}`);
      const p = await painel("cv1");
      expect(p.json.vinculos.some((x: any) => x.tipo === "orcamento" && x.alvoId === r.json.id)).toBe(true);
    });

    it("cliente diferente do da conversa: o orçamento é salvo, sem ligar", async () => {
      const r = await chamar("orcamentos", "POST", { corpo: { clienteId: "clBeta", descricao: "Outro cliente", conversaWhatsappId: "cv1" } });
      expect(r.status).toBe(201);
      expect(await prisma.whatsappVinculo.count({ where: { orcamentoId: r.json.id } })).toBe(0);
    });

    it("conversa de outra empresa: ignorada", async () => {
      const r = await chamar("orcamentos", "POST", { corpo: { clienteId: "clAlfa", descricao: "Tentando ligar de fora", conversaWhatsappId: "cvOutra" } });
      expect(r.status).toBe(201);
      expect(await prisma.whatsappVinculo.count({ where: { orcamentoId: r.json.id } })).toBe(0);
    });
  });

  it("multiempresa: nada da empresa 1 aparece para a empresa 2", async () => {
    comoBeto();
    expect((await chamar("solicitacoes", "GET")).json).toEqual([]);
    expect(await osServer.conversasDoCliente({ id: "uB", permissoes: montarPermissoes({}), role: "ADMIN" }, "e2", "clAlfa")).toEqual([]);
    expect(await prisma.whatsappVinculo.count({ where: { empresaId: "e2" } })).toBe(0);
  });
});
