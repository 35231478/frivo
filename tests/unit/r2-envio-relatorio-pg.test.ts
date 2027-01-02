/**
 * Leva 05/12, PR R2: ENVIO DO RELATÓRIO AO CLIENTE de ponta a ponta no servidor: rotas e páginas reais com o Prisma
 * real num PostgreSQL real (schema descartável via `prisma db push`), dados fictícios. Só o Resend é de mentira.
 *
 *  - Configurações › Envio do relatório: CONFERIR é o padrão; gravar exige Configurações › gerenciar; cada empresa a sua;
 *  - "Revisar e enviar": os destinatários são os contatos marcados para Ordens na aba Comunicação, pelo canal deles;
 *    e-mail sai pelo envio da empresa com um link curto próprio; WhatsApp volta com o wa.me e a mensagem pronta;
 *  - o registro na OS (a quem, canal, quando, aberto) e "Reenviar" (link novo, mesmo destino);
 *  - /r/<código>: a pessoa é levada ao relatório e a primeira abertura vira o "aberto"; robô da prévia e alguém da
 *    própria empresa não contam; cancelado ou inexistente: a mesma 404;
 *  - cancelar e renovar o link (todos os links da atividade param de abrir) exigem a permissão nova;
 *  - a prévia (Open Graph) do link curto e do comprido: a empresa assinante; sem o token certo, nada; o logo;
 *  - automático ao concluir a OS (escritório e app), uma vez por contato; o motivo de não sair fica na trilha;
 *  - a pendência "Cliente sem contato para receber relatório";
 *  - multiempresa: OS de outra empresa é a mesma 404.
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/r2-envio-relatorio-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { NextRequest } from "next/server";
import { PRESETS, montarPermissoes, permissoesTotais, type Acao, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_r2_envio_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const ORIGEM = "https://app.exemplo.com";
const LOGO_PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

const sessao = vi.hoisted(() => ({ atual: null as any }));
// Relatório único (c): o link da atividade leva ao relatório da OS (tests/unit/relatorio-links-antigos-pg). Aqui se
// confere o documento da atividade, que continua sendo o do PDF até o passo (e) e a página quando não há para onde ir
// A hora em que o teste roda não muda o que sai: aqui se escolhe se está no horário de mensagem
const relogio = vi.hoisted(() => ({ noHorario: true }));
vi.mock("@/lib/mensagens/horario", async (real) => ({ ...(await real<typeof import("@/lib/mensagens/horario")>()), horarioDeMensagem: () => relogio.noHorario }));
vi.mock("@/lib/relatorio-os/destino-unico-server", async (orig) => ({ ...(await orig<object>()), destinoDoLinkDaAtividade: async () => null }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const cab = vi.hoisted(() => ({ atual: new Headers() }));
vi.mock("next/headers", () => ({ headers: async () => cab.atual, cookies: async () => ({ get: () => undefined }) }));
vi.mock("next/navigation", () => ({
  notFound: () => { throw new Error("NEXT_NOT_FOUND"); },
  redirect: (u: string) => { throw new Error(`REDIRECT ${u}`); },
}));
const resend = vi.hoisted(() => ({ enviados: [] as any[], falhar: false }));
vi.mock("@/lib/nfse/webhook-server", async (orig) => ({ ...(await orig<object>()), reconciliarEmpresa: vi.fn(async () => {}) }));
// O que a rota deixa para depois da resposta (after): roda quando ela já respondeu, como no Next. O do sino, não
const depois = vi.hoisted(() => ({ fila: [] as (() => unknown)[] }));
vi.mock("next/server", async (orig) => ({ ...(await orig<object>()), after: (fn: () => unknown) => { depois.fila.push(fn); } }));
vi.mock("resend", () => ({
  Resend: class {
    emails = { send: async (m: any) => { resend.enviados.push(m); return resend.falhar ? { error: { message: "Domínio não verificado" } } : { data: { id: "x" } }; } };
  },
}));

const comoEscritorio = (permissoes: Permissoes = permissoesTotais(), empresaId = "e1", id = empresaId === "e1" ? "uA" : "uB") => {
  sessao.atual = { user: { id, name: "Ana", email: `${id}@x.com`, empresaId, role: "OPERADOR", permissoes, tecnicoId: null } };
};
const com = (parcial: Record<string, Acao[]>) => comoEscritorio(montarPermissoes(parcial));
const comoTecnico = () => { sessao.atual = { user: { id: "uT", name: "João", email: "uT@x.com", empresaId: "e1", role: "TECNICO", permissoes: PRESETS.TECNICO, tecnicoId: "t1" } }; };

/** Quantos e-mails já tinham saído quando a última rota respondeu */
let enviadosNaResposta = 0;
async function chamar(rota: string, metodo: string, params: Record<string, string>, corpo?: unknown, cabecalhos: Record<string, string> = {}, busca = "") {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest(`${ORIGEM}/api/x${busca}`, { method: metodo, headers: { "Content-Type": "application/json", ...cabecalhos }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  depois.fila.length = 0;
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  enviadosNaResposta = resend.enviados.length;
  if (rota !== "alertas") while (depois.fila.length) await depois.fila.shift()!();
  const tipo = res.headers.get("content-type") ?? "";
  return { status: res.status, tipo, json: tipo.includes("json") ? await res.json() : null, bytes: tipo.startsWith("image/") ? Buffer.from(await res.arrayBuffer()) : null };
}
const R_CONF = "configuracoes/envio-relatorio", R_ENVIO = "ordens/[id]/atividades/[atividadeId]/envio-relatorio", R_OS = "ordens/[id]/envio-relatorio";
const R_LINK = "ordens/[id]/atividades/[atividadeId]/link-relatorio", R_CURTO = "ordens/[id]/atividades/[atividadeId]/link-curto", R_LOGO = "publico/relatorio-logo";
const APARELHO = { "x-forwarded-for": "189.10.20.30, 10.0.0.1", "user-agent": "Mozilla/5.0 (Linux; Android 14) Chrome/130 Mobile" };
const NAVEGADOR = { "user-agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0) AppleWebKit/605.1.15 Safari/604.1", "sec-fetch-dest": "document", host: "app.exemplo.com", "x-forwarded-proto": "https" };
const ROBO = { "user-agent": "WhatsApp/2.23.20.0 A", host: "app.exemplo.com", "x-forwarded-proto": "https" };

describe.skipIf(!URL_PG)("Envio do relatório ao cliente (PostgreSQL real)", () => {
  let prisma: any;
  let n = 0;

  /** Uma OS com uma atividade; concluída por padrão (o relatório já existe) */
  async function os(extra: { empresaId?: string; clienteId?: string; status?: string; atividade?: string; dataConclusao?: Date } = {}) {
    const id = `os${++n}`;
    const { empresaId = "e1", clienteId = "c1", status = "CONCLUIDA", atividade = "CONCLUIDA", dataConclusao = new Date() } = extra;
    await prisma.ordemServico.create({ data: {
      id, empresaId, numero: `OS-${1000 + n}`, clienteId, unidadeId: empresaId === "e1" && clienteId === "c1" ? "un1" : null, criadoPorId: empresaId === "e1" ? "uA" : "uB",
      descricao: "Preventiva", status, dataConclusao: status === "CONCLUIDA" ? dataConclusao : null,
    } });
    const a = `${id}a1`;
    await prisma.atividadeOs.create({ data: {
      id: a, empresaId, ordemServicoId: id, titulo: "Limpeza dos splits", tipoOsId: empresaId === "e1" ? "toPrev" : null, tecnicoId: empresaId === "e1" ? "t1" : null,
      status: atividade, concluidaEm: atividade === "CONCLUIDA" ? new Date("2026-11-20T15:00:00.000Z") : null,
    } });
    if (empresaId === "e1") await prisma.atividadeEquipamento.create({ data: { atividadeId: a, equipamentoId: "q1", feito: true, feitoEm: new Date() } });
    return { id, a };
  }
  const enviar = (x: { id: string; a: string }, corpo: unknown) => chamar(R_ENVIO, "POST", { id: x.id, atividadeId: x.a }, corpo);
  const historico = async (osId: string, acao?: string): Promise<string[]> =>
    (await prisma.osHistorico.findMany({ where: { ordemServicoId: osId, ...(acao && { acao }) }, orderBy: [{ criadoEm: "asc" }, { id: "asc" }] })).map((h: any) => `${h.acao} | ${h.detalhes ?? ""}`);
  const modo = (m: "CONFERIR" | "AUTOMATICO", empresaId = "e1") => prisma.configuracao.upsert({ where: { empresaId }, create: { empresaId, relatorioEnvioModo: m }, update: { relatorioEnvioModo: m } });
  const codigoDe = (url: string) => /\/r\/([A-Za-z0-9]{12})/.exec(url)![1];

  /** Abre /r/<código> como um navegador (ou robô) abriria */
  async function abrirCurto(codigo: string, cabecalhos: Record<string, string> = NAVEGADOR) {
    cab.atual = new Headers(cabecalhos);
    const { default: Pagina } = await import("@/app/(publico)/r/[codigo]/page");
    try { await Pagina({ params: Promise.resolve({ codigo }) }); return "PAGINA"; } catch (e) { return (e as Error).message; }
  }
  async function metaCurto(codigo: string) {
    cab.atual = new Headers(ROBO);
    const { generateMetadata } = await import("@/app/(publico)/r/[codigo]/page");
    return generateMetadata({ params: Promise.resolve({ codigo }) }) as Promise<any>;
  }
  async function abrirComprido(url: string) {
    const u = new URL(url, ORIGEM);
    const { default: Pagina } = await import("@/app/(publico)/relatorio/atividade/[id]/page");
    try { await Pagina({ params: Promise.resolve({ id: u.pathname.split("/").pop()! }), searchParams: Promise.resolve({ t: u.searchParams.get("t") ?? undefined }) } as any); return "ABRIU"; }
    catch (e) { return (e as Error).message; }
  }

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    process.env.NEXTAUTH_URL = `${ORIGEM}/`;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    const { criptografar } = await import("@/lib/crypto");
    await Promise.all([R_CONF, R_ENVIO, R_OS, R_LINK, R_CURTO, R_LOGO, "ordens/[id]", "tecnico/sync"].map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));
    await Promise.all([import("@/app/(publico)/r/[codigo]/page"), import("@/app/(publico)/relatorio/atividade/[id]/page")]);

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total Engenharia Ltda", nomeFantasia: "Clima Total", cnpj: "12.345.678/0001-90", email: "e@x.com", logo: `data:image/png;base64,${LOGO_PNG}` },
      { id: "e2", nome: "Outra Climatização", cnpj: "98.765.432/0001-10", email: "o@x.com" },
    ] });
    await prisma.emailConfig.create({ data: { empresaId: "e1", ativo: true, apiKey: criptografar("re_teste"), remetente: "avisos@ct.com.br", nomeRemetente: "Clima Total" } });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana Souza", email: "ana@x.com", senha: "x", role: "ADMIN" },
      { id: "uT", empresaId: "e1", nome: "João Silva", email: "joao@x.com", senha: "x", role: "TECNICO" },
      { id: "uB", empresaId: "e2", nome: "Beto", email: "beto@x.com", senha: "x", role: "ADMIN" },
    ] });
    await prisma.tecnico.create({ data: { id: "t1", empresaId: "e1", nome: "João Silva", cpf: "1", telefone: "1", email: "joao@x.com" } });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Hospital Fictício Ltda", nomeFantasia: "Hospital Fictício", cpfCnpj: "1", email: "cadastro@hospital.exemplo" },
      { id: "cSem", empresaId: "e1", nome: "Padaria Sem Contato", cpfCnpj: "2" },
      { id: "cNaoEmail", empresaId: "e1", nome: "Colégio Só WhatsApp", cpfCnpj: "3", emailReceberRelatorios: false },
      { id: "cE2", empresaId: "e2", nome: "Cliente da Outra", cpfCnpj: "4" },
    ] });
    await prisma.unidade.create({ data: { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Bloco B" } });
    await prisma.equipamento.create({ data: { id: "q1", empresaId: "e1", unidadeId: "un1", tipo: "AR_CONDICIONADO_SPLIT", marca: "LG", modelo: "S4" } });
    // Item 16 (fotos mínimas): o assunto aqui é o envio do relatório, não as fotos — o tipo com mínimo 0 e 0 (desligado)
    await prisma.tipoOs.create({ data: { id: "toPrev", empresaId: "e1", nome: "Manutenção Preventiva", fotosAntesMinimo: 0, fotosDepoisMinimo: 0 } });
    await prisma.contatoCliente.createMany({ data: [
      { id: "kManut", empresaId: "e1", clienteId: "c1", nome: "Jorge Lima", email: "manutencao@hospital.exemplo", whatsapp: "(11) 96666-5555" },
      { id: "kZap", empresaId: "e1", clienteId: "c1", nome: "Rita Alves", whatsapp: "(11) 94444-3333" },
      { id: "kNao", empresaId: "e1", clienteId: "c1", nome: "Paula Reis", email: "diretoria@hospital.exemplo", principal: true },
      { id: "kCol", empresaId: "e1", clienteId: "cNaoEmail", nome: "Secretaria", email: "sec@colegio.exemplo", whatsapp: "(11) 95555-1234" },
      { id: "kE2", empresaId: "e2", clienteId: "cE2", nome: "Contato da outra", email: "c@outra.exemplo" },
    ] });
    // Aba Comunicação: ORDENS vão para o Jorge (e-mail e WhatsApp) e a Rita (só WhatsApp); a Paula não está marcada
    await prisma.comunicacaoPreferencia.createMany({ data: [
      { empresaId: "e1", clienteId: "c1", contatoId: "kManut", tipo: "ORDENS", canal: "AMBOS" },
      { empresaId: "e1", clienteId: "c1", contatoId: "kZap", tipo: "ORDENS", canal: "WHATSAPP" },
      { empresaId: "e1", clienteId: "c1", contatoId: "kNao", tipo: "FINANCEIRO", canal: "EMAIL" },
      { empresaId: "e1", clienteId: "cNaoEmail", contatoId: "kCol", tipo: "ORDENS", canal: "AMBOS" },
      { empresaId: "e2", clienteId: "cE2", contatoId: "kE2", tipo: "ORDENS", canal: "EMAIL" },
    ] });
  }, 180_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  beforeEach(async () => {
    resend.enviados.length = 0; resend.falhar = false;
    await prisma.ordemServico.deleteMany({});
    await prisma.emailConfig.update({ where: { empresaId: "e1" }, data: { ativo: true, notifOsConcluida: false } });
    await prisma.configuracao.deleteMany({});
    comoEscritorio();
  });

  describe("Configurações › Envio do relatório", () => {
    it("padrão CONFERIR e mensagem padrão; gravar exige Configurações › gerenciar; mensagem sem o link é recusada; cada empresa a sua", async () => {
      expect((await chamar(R_CONF, "GET", {})).json).toEqual({ modo: "CONFERIR", mensagem: null });
      com({ configuracoes: ["visualizar"] });
      expect((await chamar(R_CONF, "GET", {})).status).toBe(200);
      expect((await chamar(R_CONF, "PUT", {}, { modo: "AUTOMATICO", mensagem: null })).status).toBe(403);
      comoEscritorio();
      const semLink = await chamar(R_CONF, "PUT", {}, { modo: "AUTOMATICO", mensagem: "Olá {{contato_nome}}" });
      expect(semLink).toMatchObject({ status: 400, json: { erro: "A mensagem precisa do campo {{link_relatorio}}." } });
      const ok = await chamar(R_CONF, "PUT", {}, { modo: "AUTOMATICO", mensagem: "Relatório da OS {{numero_os}}: {{link_relatorio}}" });
      expect(ok.json).toEqual({ modo: "AUTOMATICO", mensagem: "Relatório da OS {{numero_os}}: {{link_relatorio}}" });
      expect((await chamar(R_CONF, "GET", {})).json.modo).toBe("AUTOMATICO");
      comoEscritorio(permissoesTotais(), "e2");
      expect((await chamar(R_CONF, "GET", {})).json).toEqual({ modo: "CONFERIR", mensagem: null });
    });
  });

  describe("Revisar e enviar", () => {
    it("mostra os contatos marcados para Ordens com o canal deles, a mensagem e a prévia; o não marcado fica de fora", async () => {
      const x = await os();
      const r = await chamar(R_ENVIO, "GET", { id: x.id, atividadeId: x.a });
      expect(r.status).toBe(200);
      expect(r.json.destinatarios.map((d: any) => [d.contatoId, d.canais])).toEqual([["kManut", ["EMAIL", "WHATSAPP"]], ["kZap", ["WHATSAPP"]]]);
      expect(r.json).toMatchObject({ concluida: true, clienteId: "c1", clienteNome: "Hospital Fictício", recebeEmail: true, emailAtivo: true });
      expect(r.json.linkRelatorio).toMatch(/^\/relatorio\/atividade\/os\d+a1\?t=[A-Za-z0-9_-]{43}$/);
      expect(r.json.mensagem).toBe([
        "Olá, Jorge Lima.", "Segue o relatório do serviço de Clima Total.", "OS-1001 · Manutenção Preventiva" /* QA-17: sem "OS OS-" */,
        "Local: Bloco B", "Equipamentos atendidos: 1", `${ORIGEM}/r/…`,
      ].join("\n"));
    });

    it("envia por e-mail com um link curto próprio; registra o envio e a trilha; o registro aparece na OS", async () => {
      const x = await os();
      const r = await enviar(x, { canal: "EMAIL", contatoIds: ["kManut"] });
      expect(r.status).toBe(201);
      expect(r.json.envios).toHaveLength(1);
      expect(r.json.envios[0]).toMatchObject({ canal: "EMAIL", contatoId: "kManut", destinatario: "Jorge Lima", destino: "manutencao@hospital.exemplo", situacao: "ENVIADO", erro: null });
      expect(resend.enviados).toHaveLength(1);
      const m = resend.enviados[0];
      expect([m.to].flat()).toEqual(["manutencao@hospital.exemplo"]);
      expect(m.subject).toMatch(/^Relatório de serviço da (OS|CH)\S+ · Clima Total$/);
      const codigo = codigoDe(m.html);
      // Varredura EML-08: o link só no botão (a linha do link sai do corpo; antes vinham o link longo e o botão)
      expect(m.html).toContain(`<a href="${ORIGEM}/r/${codigo}" style=`);
      expect(m.html.split(`${ORIGEM}/r/${codigo}`)).toHaveLength(2);
      expect(m.html).toContain("Olá, Jorge Lima.");
      expect(m.html).toContain("Abrir o relatório");
      expect(m.html).not.toContain("?t="); // o e-mail leva o curto, nunca o token
      const reg = await chamar(R_OS, "GET", { id: x.id });
      expect(reg.json.modo).toBe("CONFERIR");
      expect(reg.json.atividades[x.a].envios).toEqual([expect.objectContaining({
        canal: "EMAIL", destinatario: "Jorge Lima", destino: "manutencao@hospital.exemplo", situacao: "ENVIADO", automatico: false, enviadoPor: "Ana Souza", abertoEm: null, aberturas: 0, linkAtivo: true,
      })]);
      expect(await historico(x.id, "Relatório enviado ao cliente")).toEqual(['Relatório enviado ao cliente | "Limpeza dos splits" por e-mail: Jorge Lima (manutencao@hospital.exemplo)']);
    });

    it("falha do envio fica registrada como Não enviado, com o motivo", async () => {
      const x = await os();
      resend.falhar = true;
      const r = await enviar(x, { canal: "EMAIL", contatoIds: ["kManut"] });
      expect(r.json.envios[0]).toMatchObject({ situacao: "FALHOU", erro: expect.stringContaining("Domínio não verificado") });
      expect((await historico(x.id, "Relatório ao cliente não enviado"))[0]).toContain("Motivo: ");
    });

    it("WhatsApp: volta com o wa.me e a mensagem pronta (com o link curto e o nome do contato); nenhum e-mail sai", async () => {
      const x = await os();
      const r = await enviar(x, { canal: "WHATSAPP", contatoIds: ["kZap"] });
      expect(r.status).toBe(201);
      const [e] = r.json.envios;
      expect(e).toMatchObject({ canal: "WHATSAPP", destinatario: "Rita Alves", situacao: "ENVIADO" });
      expect(e.whatsappUrl.startsWith("https://wa.me/5511944443333?text=")).toBe(true);
      expect(decodeURIComponent(e.whatsappUrl.split("text=")[1])).toBe(e.mensagem);
      expect(e.mensagem).toMatch(new RegExp(`^Olá, Rita Alves\\.\\n[\\s\\S]*\\n${ORIGEM}/r/[A-Za-z0-9]{12}$`));
      expect(resend.enviados).toHaveLength(0);
      expect(await historico(x.id, "Relatório preparado no WhatsApp")).toHaveLength(1);
    });

    it("recusas: contato não marcado ou canal errado (422), dois no WhatsApp (422), atividade aberta (409), e-mail da empresa desligado (409), cliente que não recebe por e-mail", async () => {
      const x = await os();
      expect((await enviar(x, { canal: "EMAIL", contatoIds: ["kNao"] })).status).toBe(422);
      expect((await enviar(x, { canal: "EMAIL", contatoIds: ["kZap"] })).status).toBe(422);
      expect((await enviar(x, { canal: "EMAIL", contatoIds: ["kE2"] })).status).toBe(422);
      expect((await enviar(x, { canal: "WHATSAPP", contatoIds: ["kManut", "kZap"] })).json.erro).toBe("O WhatsApp abre um contato por vez.");
      expect((await enviar(x, { canal: "SMS", contatoIds: ["kManut"] })).status).toBe(400);
      expect((await enviar(x, { canal: "EMAIL", contatoIds: ["kManut"], extra: 1 })).status).toBe(400);
      const aberta = await os({ status: "EM_ANDAMENTO", atividade: "EM_ANDAMENTO" });
      expect(await enviar(aberta, { canal: "EMAIL", contatoIds: ["kManut"] })).toMatchObject({ status: 409, json: { erro: "O relatório é enviado depois que a atividade é concluída." } });
      await prisma.emailConfig.update({ where: { empresaId: "e1" }, data: { ativo: false } });
      expect((await enviar(x, { canal: "EMAIL", contatoIds: ["kManut"] })).status).toBe(409);
      expect((await enviar(x, { canal: "WHATSAPP", contatoIds: ["kZap"] })).status).toBe(201); // o WhatsApp não depende do e-mail
      const col = await os({ clienteId: "cNaoEmail" });
      const c = await chamar(R_ENVIO, "GET", { id: col.id, atividadeId: col.a });
      expect(c.json.destinatarios.map((d: any) => [d.contatoId, d.canais])).toEqual([["kCol", ["WHATSAPP"]]]);
      expect(c.json.recebeEmail).toBe(false);
      expect(resend.enviados).toHaveLength(0);
      expect(await prisma.relatorioEnvio.count()).toBe(1);
    });

    it("permissão: ler o registro basta OS › Visualizar; conferir, enviar, reenviar e mexer no link exigem Enviar relatório ao cliente", async () => {
      const x = await os();
      com({ ordens: ["visualizar", "editar", "concluir"] });
      expect((await chamar(R_OS, "GET", { id: x.id })).status).toBe(200);
      expect((await chamar(R_CURTO, "POST", { id: x.id, atividadeId: x.a })).status).toBe(200);
      expect((await chamar(R_ENVIO, "GET", { id: x.id, atividadeId: x.a })).status).toBe(403);
      expect((await enviar(x, { canal: "EMAIL", contatoIds: ["kManut"] })).status).toBe(403);
      expect((await chamar(R_LINK, "POST", { id: x.id, atividadeId: x.a })).status).toBe(403);
      expect((await chamar(R_LINK, "DELETE", { id: x.id, atividadeId: x.a })).status).toBe(403);
      com({ ordens: ["visualizar", "enviarRelatorio"] });
      expect((await enviar(x, { canal: "EMAIL", contatoIds: ["kManut"] })).status).toBe(201);
      sessao.atual = null;
      expect((await chamar(R_OS, "GET", { id: x.id })).status).toBe(401);
    });

    it("multiempresa: OS, atividade ou envio de outra empresa é a mesma 404, e nada é gravado", async () => {
      const x = await os();
      const y = await os({ empresaId: "e2", clienteId: "cE2" });
      const { json } = await enviar(x, { canal: "EMAIL", contatoIds: ["kManut"] });
      comoEscritorio(permissoesTotais(), "e2");
      expect((await chamar(R_OS, "GET", { id: x.id })).status).toBe(404);
      expect((await chamar(R_ENVIO, "GET", { id: x.id, atividadeId: x.a })).status).toBe(404);
      expect((await enviar(x, { canal: "EMAIL", contatoIds: ["kManut"] })).status).toBe(404);
      expect((await enviar(y, { reenviar: json.envios[0].envioId })).status).toBe(404); // o envio da outra empresa
      expect((await chamar(R_CURTO, "POST", { id: x.id, atividadeId: x.a })).status).toBe(404);
      expect((await chamar(R_LINK, "DELETE", { id: x.id, atividadeId: x.a })).status).toBe(404);
      expect((await chamar(R_ENVIO, "GET", { id: y.id, atividadeId: x.a })).status).toBe(404); // atividade que não é daquela OS
      expect(await prisma.relatorioEnvio.count()).toBe(1);
      expect(await prisma.relatorioLink.count({ where: { canceladoEm: { not: null } } })).toBe(0);
    });
  });

  describe("o link curto /r/<código>", () => {
    it("a pessoa vai ao relatório e a primeira abertura vira o 'aberto'; robô e a própria empresa não contam; código ruim é 404", async () => {
      const x = await os();
      const { json } = await enviar(x, { canal: "EMAIL", contatoIds: ["kManut"] });
      const codigo = codigoDe(resend.enviados[0].html);
      const comprido = (await chamar(R_ENVIO, "GET", { id: x.id, atividadeId: x.a })).json.linkRelatorio;
      sessao.atual = null;
      expect(await abrirCurto(codigo, ROBO)).toBe("PAGINA"); // a prévia do WhatsApp
      expect(await abrirCurto(codigo, { ...NAVEGADOR, "sec-purpose": "prefetch" })).toBe("PAGINA");
      expect(await prisma.relatorioLink.findUnique({ where: { codigo } })).toMatchObject({ abertoEm: null, aberturas: 0 });
      expect(await abrirCurto(codigo)).toBe(`REDIRECT ${comprido}`);
      const primeira = await prisma.relatorioLink.findUnique({ where: { codigo } });
      expect(primeira.abertoEm).toBeInstanceOf(Date);
      expect(primeira.aberturas).toBe(1);
      expect(await abrirCurto(codigo)).toBe(`REDIRECT ${comprido}`);
      expect(await prisma.relatorioLink.findUnique({ where: { codigo } })).toMatchObject({ abertoEm: primeira.abertoEm, aberturas: 2 });
      comoEscritorio(); // alguém do escritório conferindo o link logado: segue, mas não conta
      expect(await abrirCurto(codigo)).toBe(`REDIRECT ${comprido}`);
      expect((await prisma.relatorioLink.findUnique({ where: { codigo } })).aberturas).toBe(2);
      const reg = await chamar(R_OS, "GET", { id: x.id });
      expect(reg.json.atividades[x.a].envios[0]).toMatchObject({ id: json.envios[0].envioId, abertoEm: primeira.abertoEm.toISOString(), aberturas: 2 });
      sessao.atual = null;
      for (const ruim of ["Zz98Yy76Xx54", codigo.toLowerCase() === codigo ? codigo.toUpperCase() : codigo.toLowerCase(), `${codigo}x`, "../relatorio", ""]) {
        expect(await abrirCurto(ruim)).toBe("NEXT_NOT_FOUND");
      }
    });

    it("Copiar link: o mesmo link curto enquanto ativo (não é de nenhum envio); outro por atividade", async () => {
      const x = await os();
      const a = await chamar(R_CURTO, "POST", { id: x.id, atividadeId: x.a });
      const b = await chamar(R_CURTO, "POST", { id: x.id, atividadeId: x.a });
      expect(a.json.link).toMatch(new RegExp(`^${ORIGEM}/r/[A-Za-z0-9]{12}$`));
      expect(b.json.link).toBe(a.json.link);
      await enviar(x, { canal: "EMAIL", contatoIds: ["kManut"] });
      expect((await chamar(R_CURTO, "POST", { id: x.id, atividadeId: x.a })).json.link).toBe(a.json.link); // o do envio não é o de copiar
      expect((await chamar(R_OS, "GET", { id: x.id })).json.atividades[x.a].linkCurto).toBe(a.json.link);
      const y = await os();
      expect((await chamar(R_CURTO, "POST", { id: y.id, atividadeId: y.a })).json.link).not.toBe(a.json.link);
    });

    it("Cancelar: todos os links da atividade (os enviados também) e o comprido param de abrir (a mesma 404); Renovar: um link novo que abre", async () => {
      const x = await os();
      const outra = await os();
      const copiar = codigoDe((await chamar(R_CURTO, "POST", { id: x.id, atividadeId: x.a })).json.link);
      await enviar(x, { canal: "EMAIL", contatoIds: ["kManut"] });
      const enviado = codigoDe(resend.enviados[0].html);
      const daOutra = codigoDe((await chamar(R_CURTO, "POST", { id: outra.id, atividadeId: outra.a })).json.link);
      const comprido = (await chamar(R_ENVIO, "GET", { id: x.id, atividadeId: x.a })).json.linkRelatorio;
      com({ ordens: ["visualizar", "enviarRelatorio"] });
      const cancelado = await chamar(R_LINK, "DELETE", { id: x.id, atividadeId: x.a });
      expect(cancelado.status).toBe(200);
      expect(cancelado.json.linkCurto).toBeNull();
      expect(cancelado.json.link).not.toBe(comprido);
      sessao.atual = null;
      expect(await abrirCurto(copiar)).toBe("NEXT_NOT_FOUND");
      expect(await abrirCurto(enviado)).toBe("NEXT_NOT_FOUND");
      expect(await abrirComprido(comprido)).toBe("NEXT_NOT_FOUND");
      expect(await abrirCurto(daOutra)).toMatch(/^REDIRECT /); // a outra atividade não muda
      expect((await metaCurto(enviado)).title).toEqual({ absolute: "Relatório" });
      com({ ordens: ["visualizar", "enviarRelatorio"] });
      expect((await chamar(R_OS, "GET", { id: x.id })).json.atividades[x.a]).toMatchObject({ linkCurto: null, envios: [expect.objectContaining({ linkAtivo: false })] });
      const renovado = await chamar(R_LINK, "POST", { id: x.id, atividadeId: x.a });
      expect(renovado.status).toBe(200);
      const novo = codigoDe(renovado.json.linkCurto);
      expect([copiar, enviado]).not.toContain(novo);
      sessao.atual = null;
      expect(await abrirCurto(novo)).toBe(`REDIRECT ${renovado.json.link}`);
      expect(await abrirComprido(renovado.json.link)).toBe("ABRIU");
      expect(await abrirCurto(enviado)).toBe("NEXT_NOT_FOUND");
      expect(await historico(x.id)).toEqual(expect.arrayContaining([
        'Link do relatório cancelado | "Limpeza dos splits": o link anterior não abre mais',
        'Link do relatório renovado | "Limpeza dos splits": o link anterior não abre mais',
      ]));
    });

    it("Reenviar: mesmo canal e destino, link novo (o 'aberto' é de cada envio)", async () => {
      const x = await os();
      const { json } = await enviar(x, { canal: "EMAIL", contatoIds: ["kManut"] });
      sessao.atual = null;
      await abrirCurto(codigoDe(resend.enviados[0].html));
      comoEscritorio();
      const r = await enviar(x, { reenviar: json.envios[0].envioId });
      expect(r.status).toBe(201);
      expect(r.json.envios[0]).toMatchObject({ canal: "EMAIL", destino: "manutencao@hospital.exemplo", situacao: "ENVIADO" });
      expect(r.json.envios[0].envioId).not.toBe(json.envios[0].envioId);
      expect(resend.enviados).toHaveLength(2);
      expect(codigoDe(resend.enviados[1].html)).not.toBe(codigoDe(resend.enviados[0].html));
      const envios = (await chamar(R_OS, "GET", { id: x.id })).json.atividades[x.a].envios;
      expect(envios.map((e: any) => !!e.abertoEm)).toEqual([false, true]); // o mais novo primeiro
      const z = await enviar(x, { reenviar: "nao-existe" });
      expect(z.status).toBe(404);
    });
  });

  describe("a prévia do link (Open Graph)", () => {
    it("link curto e comprido: a empresa assinante, o tipo, o local e a data, e o logo; sem o token certo, nada", async () => {
      const x = await os();
      const copiar = codigoDe((await chamar(R_CURTO, "POST", { id: x.id, atividadeId: x.a })).json.link);
      const comprido = (await chamar(R_ENVIO, "GET", { id: x.id, atividadeId: x.a })).json.linkRelatorio;
      const m = await metaCurto(copiar);
      expect(m).toMatchObject({
        title: { absolute: "Relatório de serviço · Clima Total" }, description: "Manutenção Preventiva · Bloco B · 20/11/2026",
        robots: { index: false, follow: false }, referrer: "no-referrer",
        openGraph: { siteName: "Clima Total", title: "Relatório de serviço · Clima Total", url: `${ORIGEM}/r/${copiar}`, images: [{ url: `${ORIGEM}/api/publico/relatorio-logo?c=${copiar}`, alt: "Clima Total" }] },
      });
      expect(JSON.stringify(m)).not.toMatch(/Frivo/i);
      cab.atual = new Headers(ROBO);
      const { generateMetadata } = await import("@/app/(publico)/relatorio/atividade/[id]/page");
      const u = new URL(comprido, ORIGEM);
      const mc: any = await generateMetadata({ params: Promise.resolve({ id: x.a }), searchParams: Promise.resolve({ t: u.searchParams.get("t")! }) });
      expect(mc).toMatchObject({ title: { absolute: "Relatório de serviço · Clima Total" }, description: "Manutenção Preventiva · Bloco B · 20/11/2026" });
      expect(mc.openGraph.images[0].url).toContain("/api/publico/relatorio-logo?a=");
      for (const meta of [
        await generateMetadata({ params: Promise.resolve({ id: x.a }), searchParams: Promise.resolve({ t: "x".repeat(43) }) }),
        await generateMetadata({ params: Promise.resolve({ id: x.a }), searchParams: Promise.resolve({}) }),
        await metaCurto("Zz98Yy76Xx54"),
      ] as any[]) {
        expect(meta.title).toEqual({ absolute: "Relatório" });
        expect(JSON.stringify(meta)).not.toMatch(/Clima|Hospital|Bloco|Preventiva/);
      }
    });

    it("o logo: só com o código ativo ou o token certo; empresa sem logo, código cancelado ou token errado: 404", async () => {
      const x = await os();
      const codigo = codigoDe((await chamar(R_CURTO, "POST", { id: x.id, atividadeId: x.a })).json.link);
      const t = new URL((await chamar(R_ENVIO, "GET", { id: x.id, atividadeId: x.a })).json.linkRelatorio, ORIGEM).searchParams.get("t")!;
      sessao.atual = null;
      const img = await chamar(R_LOGO, "GET", {}, undefined, {}, `?c=${codigo}`);
      expect(img.status).toBe(200);
      expect(img.tipo).toBe("image/png");
      expect(img.bytes!.equals(Buffer.from(LOGO_PNG, "base64"))).toBe(true);
      expect((await chamar(R_LOGO, "GET", {}, undefined, {}, `?a=${x.a}&t=${t}`)).status).toBe(200);
      expect((await chamar(R_LOGO, "GET", {}, undefined, {}, `?a=${x.a}&t=${"A".repeat(43)}`)).status).toBe(404);
      expect((await chamar(R_LOGO, "GET", {}, undefined, {}, "?c=Zz98Yy76Xx54")).status).toBe(404);
      expect((await chamar(R_LOGO, "GET", {}, undefined, {}, "")).status).toBe(404);
      const y = await os({ empresaId: "e2", clienteId: "cE2" });
      comoEscritorio(permissoesTotais(), "e2");
      const semLogo = codigoDe((await chamar(R_CURTO, "POST", { id: y.id, atividadeId: y.a })).json.link);
      expect((await chamar(R_LOGO, "GET", {}, undefined, {}, `?c=${semLogo}`)).status).toBe(404);
      comoEscritorio();
      await chamar(R_LINK, "DELETE", { id: x.id, atividadeId: x.a });
      expect((await chamar(R_LOGO, "GET", {}, undefined, {}, `?c=${codigo}`)).status).toBe(404);
    });
  });

  describe("automático ao concluir a OS", () => {
    it("CONFERIR (o padrão): concluir não manda nada", async () => {
      const x = await os({ status: "EM_ANDAMENTO" });
      expect((await chamar("ordens/[id]", "PUT", { id: x.id }, { status: "CONCLUIDA" })).status).toBe(200);
      expect(resend.enviados).toHaveLength(0);
      expect(await prisma.relatorioEnvio.count()).toBe(0);
    });

    it("AUTOMATICO: o escritório conclui a OS e sai um e-mail por contato marcado (o WhatsApp fica com o escritório); repetir não duplica", async () => {
      await modo("AUTOMATICO");
      const x = await os({ status: "EM_ANDAMENTO" });
      const { relatorioConcluido } = await import("@/lib/relatorio-envio/server");
      // a atividade concluída numa OS ainda aberta espera a OS (é "ao concluir a OS")
      expect(await relatorioConcluido("e1", x.a, "uA")).toEqual({ enviados: 0, motivo: "OS ainda não concluída" });
      expect(resend.enviados).toHaveLength(0);
      expect((await chamar("ordens/[id]", "PUT", { id: x.id }, { status: "CONCLUIDA" })).status).toBe(200);
      expect(enviadosNaResposta).toBe(0); // quem conclui não espera o provedor de e-mail
      expect(resend.enviados).toHaveLength(1);
      expect(JSON.stringify(resend.enviados[0].to)).toContain("manutencao@hospital.exemplo");
      expect(await prisma.relatorioEnvio.findMany({ select: { canal: true, contatoId: true, automatico: true, enviadoPorId: true, situacao: true } }))
        .toEqual([{ canal: "EMAIL", contatoId: "kManut", automatico: true, enviadoPorId: "uA", situacao: "ENVIADO" }]);
      expect(await historico(x.id, "Relatório enviado ao cliente")).toEqual(['Relatório enviado ao cliente | "Limpeza dos splits" por e-mail (automático): Jorge Lima (manutencao@hospital.exemplo)']);
      expect(await relatorioConcluido("e1", x.a, null)).toEqual({ enviados: 0, motivo: null });
      expect(await relatorioConcluido("e2", x.a, null)).toEqual({ enviados: 0, motivo: "a empresa confere antes de enviar" }); // outra empresa
      expect(resend.enviados).toHaveLength(1);
      // reabrir e concluir de novo: o automático já saiu para esse contato
      await chamar("ordens/[id]", "PUT", { id: x.id }, { status: "EM_ANDAMENTO" });
      await chamar("ordens/[id]", "PUT", { id: x.id }, { status: "CONCLUIDA" });
      expect(resend.enviados).toHaveLength(1);
    });

    it("AUTOMATICO de noite ou no domingo: fica em espera, anotado uma vez, e a rotina da manhã manda uma vez só", async () => {
      await modo("AUTOMATICO");
      const { ACAO_EM_ESPERA, enviarRelatoriosEmEspera } = await import("@/lib/relatorio-envio/espera-server");
      const rodar = () => enviarRelatoriosEmEspera({ porEmpresa: async (ids: Iterable<string>, fn: (id: string) => Promise<unknown>) => { for (const id of ids) await fn(id); return new Map(); } } as any);
      const x = await os({ status: "EM_ANDAMENTO" }), reaberta = await os({ status: "EM_ANDAMENTO" });
      relogio.noHorario = false;
      try {
        for (const id of [x.id, reaberta.id]) expect((await chamar("ordens/[id]", "PUT", { id }, { status: "CONCLUIDA" })).status).toBe(200);
        await chamar("ordens/[id]", "PUT", { id: x.id }, { status: "EM_ANDAMENTO" });
        await chamar("ordens/[id]", "PUT", { id: x.id }, { status: "CONCLUIDA" });
        await chamar("ordens/[id]", "PUT", { id: reaberta.id }, { status: "EM_ANDAMENTO" });
        expect(await rodar()).toEqual({ ordens: 0, enviados: 0 }); // ainda fora do horário
        expect(resend.enviados).toHaveLength(0);
        expect(await historico(x.id, ACAO_EM_ESPERA)).toHaveLength(1);
      } finally { relogio.noHorario = true; }
      expect(await rodar()).toEqual({ ordens: 1, enviados: 1 }); // a reaberta não manda
      expect(JSON.stringify(resend.enviados[0].to)).toContain("manutencao@hospital.exemplo");
      expect((await rodar()).enviados).toBe(0);
      expect(resend.enviados).toHaveLength(1);
    });

    it("AUTOMATICO: dois contatos com o mesmo e-mail recebem um relatório só", async () => {
      await modo("AUTOMATICO");
      await prisma.contatoCliente.create({ data: { id: "kDobro", empresaId: "e1", clienteId: "c1", nome: "Portaria", email: "Manutencao@hospital.exemplo" } });
      await prisma.comunicacaoPreferencia.create({ data: { empresaId: "e1", clienteId: "c1", contatoId: "kDobro", tipo: "ORDENS", canal: "EMAIL" } });
      const x = await os({ status: "EM_ANDAMENTO" });
      const antes = resend.enviados.length;
      expect((await chamar("ordens/[id]", "PUT", { id: x.id }, { status: "CONCLUIDA" })).status).toBe(200);
      expect(resend.enviados.length - antes).toBe(1);
      await prisma.comunicacaoPreferencia.deleteMany({ where: { contatoId: "kDobro" } });
      await prisma.contatoCliente.delete({ where: { id: "kDobro" } });
    });

    it("AUTOMATICO pelo app do técnico: a última atividade conclui a OS e o relatório sai", async () => {
      await modo("AUTOMATICO");
      const x = await os({ status: "EM_ANDAMENTO", atividade: "EM_ANDAMENTO" });
      comoTecnico();
      const r = await chamar("tecnico/sync", "POST", {}, { operacoes: [{ id: randomUUID(), tipo: "concluir", atividadeId: x.a, dados: {} }] }, APARELHO);
      expect(r.json.resultados[0].ok, JSON.stringify(r.json)).toBe(true);
      expect((await prisma.ordemServico.findUnique({ where: { id: x.id } })).status).toBe("CONCLUIDA");
      expect(resend.enviados).toHaveLength(1);
      expect(await prisma.relatorioEnvio.count({ where: { automatico: true, atividadeId: x.a } })).toBe(1);
    });

    it("AUTOMATICO sem como enviar: a OS conclui igual e a trilha diz o porquê, uma vez", async () => {
      await modo("AUTOMATICO");
      const x = await os({ clienteId: "cSem", status: "EM_ANDAMENTO" });
      expect((await chamar("ordens/[id]", "PUT", { id: x.id }, { status: "CONCLUIDA" })).status).toBe(200);
      const { relatorioConcluido } = await import("@/lib/relatorio-envio/server");
      expect((await relatorioConcluido("e1", x.a)).motivo).toMatch(/nenhum contato marcado/);
      expect(await historico(x.id, "Relatório ao cliente não enviado")).toEqual([
        'Relatório ao cliente não enviado | "Limpeza dos splits" automático: nenhum contato marcado para receber relatório por e-mail (aba Comunicação do cliente)',
      ]);
      expect(resend.enviados).toHaveLength(0);
    });
  });

  describe("pendência: cliente sem contato para receber relatório", () => {
    it("conta clientes com OS concluída nos últimos 30 dias, sem envio e sem contato marcado; outra empresa e OS antiga não contam", async () => {
      const { contarRelatoriosSemContato } = await import("@/lib/relatorio-envio/server");
      expect(await contarRelatoriosSemContato("e1")).toEqual({ relatoriosSemContato: 0, relatorioSemContatoClienteId: null, relatorioSemContatoCliente: null });
      await os({ clienteId: "cSem" });
      await os({ clienteId: "cSem" });
      await os({ clienteId: "c1" }); // tem contato marcado
      await os({ clienteId: "cSem", dataConclusao: new Date(Date.now() - 40 * 86_400_000) });
      await os({ empresaId: "e2", clienteId: "cE2" });
      expect(await contarRelatoriosSemContato("e1")).toEqual({ relatoriosSemContato: 1, relatorioSemContatoClienteId: "cSem", relatorioSemContatoCliente: "Padaria Sem Contato" });
      expect((await contarRelatoriosSemContato("e2")).relatoriosSemContato).toBe(0);
      // marcou um contato para Ordens: some
      await prisma.contatoCliente.create({ data: { id: "kPad", empresaId: "e1", clienteId: "cSem", nome: "Dona Marta", email: "marta@padaria.exemplo" } });
      await prisma.comunicacaoPreferencia.create({ data: { empresaId: "e1", clienteId: "cSem", contatoId: "kPad", tipo: "ORDENS", canal: "EMAIL" } });
      expect((await contarRelatoriosSemContato("e1")).relatoriosSemContato).toBe(0);
      await prisma.comunicacaoPreferencia.deleteMany({ where: { contatoId: "kPad" } });
      await prisma.contatoCliente.delete({ where: { id: "kPad" } });
    });

    it("ninguém marcado, mas o cadastro tem e-mail ou celular: não é pendência, e o relatório vai para eles", async () => {
      const { contarRelatoriosSemContato } = await import("@/lib/relatorio-envio/server");
      const quantos = async () => (await contarRelatoriosSemContato("e1")).relatoriosSemContato;
      const muda = (data: object) => prisma.cliente.update({ where: { id: "cSem" }, data });
      const x = await os({ clienteId: "cSem" });
      const ver = async () => (await chamar(R_ENVIO, "GET", { id: x.id, atividadeId: x.a })).json.destinatarios;
      expect([await quantos(), await ver()]).toEqual([1, []]);
      await muda({ celular: "(11) 97777-1111" });
      expect(await quantos()).toBe(0);
      expect(await ver()).toMatchObject([{ contatoId: "CADASTRO", nome: "Padaria Sem Contato", canais: ["WHATSAPP"], doCadastro: true }]);
      await muda({ celular: "", email: "contato@padaria.exemplo" });
      expect(await quantos()).toBe(0);
      const r = await enviar(x, { canal: "EMAIL", contatoIds: ["CADASTRO"] });
      expect(r.status).toBe(201);
      expect(resend.enviados).toHaveLength(1);
      // no registro, sem contato: o destino é o do cadastro
      expect(await prisma.relatorioEnvio.findFirst({ where: { ordemServicoId: x.id } })).toMatchObject({ contatoId: null, destino: "contato@padaria.exemplo", destinatarioNome: "Padaria Sem Contato" });
      await os({ clienteId: "cSem" });
      // cliente que não recebe relatório por e-mail e sem celular: continua pendente
      await muda({ emailReceberRelatorios: false });
      expect(await quantos()).toBe(1);
      // o contato principal vem antes do cadastro
      await muda({ emailReceberRelatorios: true });
      await prisma.contatoCliente.create({ data: { id: "kPri", empresaId: "e1", clienteId: "cSem", nome: "Dona Marta", whatsapp: "(11) 98888-2222", principal: true } });
      expect(await ver()).toMatchObject([{ contatoId: "kPri", nome: "Dona Marta", email: "contato@padaria.exemplo", canais: ["EMAIL", "WHATSAPP"] }]);
      // alguém marcado: só a escolha da aba Comunicação
      await prisma.comunicacaoPreferencia.create({ data: { empresaId: "e1", clienteId: "cSem", contatoId: "kPri", tipo: "ORDENS", canal: "WHATSAPP" } });
      expect((await ver())[0]).toMatchObject({ contatoId: "kPri", canais: ["WHATSAPP"] });
      expect((await ver())[0].doCadastro).toBeUndefined();
      await prisma.contatoCliente.delete({ where: { id: "kPri" } });
      await muda({ email: null, celular: null });
    });

    it("AUTOMATICO sem ninguém marcado: sai um e-mail para o do cadastro, uma vez", async () => {
      await prisma.cliente.update({ where: { id: "cSem" }, data: { email: "contato@padaria.exemplo" } });
      await prisma.configuracao.upsert({ where: { empresaId: "e1" }, create: { empresaId: "e1", relatorioEnvioModo: "AUTOMATICO" }, update: { relatorioEnvioModo: "AUTOMATICO" } });
      const x = await os({ clienteId: "cSem" });
      const { relatorioConcluido } = await import("@/lib/relatorio-envio/server");
      expect((await relatorioConcluido("e1", x.a)).enviados).toBe(1);
      expect((await relatorioConcluido("e1", x.a)).enviados).toBe(0);
      expect(resend.enviados).toHaveLength(1);
      await prisma.cliente.update({ where: { id: "cSem" }, data: { email: null } });
    });

    it("aparece no painel de pendências de quem envia o relatório, e não para quem só vê OS", async () => {
      await os({ clienteId: "cSem" });
      const { contarSino } = await import("@/lib/alertas/sino-server");
      const { escopoDoSino } = await import("@/lib/alertas/sino");
      const quem = (p: Permissoes) => escopoDoSino({ permissoes: p, role: "OPERADOR", restrito: false });
      const contar = (p: Permissoes): Promise<any> => contarSino({ empresaId: "e1", usuarioId: "uA", escopo: quem(p), filtroTecnico: {}, painel: true });
      const envia = await contar(montarPermissoes({ ordens: ["visualizar", "enviarRelatorio"] }));
      expect(envia.foraDoNumero).toMatchObject({ relatoriosSemContato: 1, relatorioSemContatoClienteId: "cSem" });
      const so = await contar(montarPermissoes({ ordens: ["visualizar"] }));
      expect(so.foraDoNumero?.relatoriosSemContato ?? 0).toBe(0);
    });
  });
});
