/**
 * CF-06 (decisão do Edione, 17/12: "uma escolha só para o envio do relatório") — o RELATÓRIO AO CLIENTE NA CONCLUSÃO
 * DA OS, de ponta a ponta no servidor: rotas reais com o Prisma real num PostgreSQL real (schema descartável via
 * `prisma db push`). Só o Resend é de mentira.
 *
 * Antes havia duas chaves para a mesma coisa: "OS concluída" (Configurações › E-mail, que mandava um e-mail próprio
 * com o link do aceite) e "Envio do relatório" (Conferir/Automático). Agora vale só a segunda. O que se prova:
 *  - a chave antiga DESLIGADA e o modo Conferir (o padrão): concluir não manda nada;
 *  - a configuração ANTIGA é respeitada: "OS concluída" ligada é lida como Automático, e concluir (app ou escritório)
 *    manda o relatório do Envio do relatório, um e-mail por contato marcado, e não mais o e-mail "OS concluída";
 *  - as duas ligadas não duplicam: um e-mail por contato por atividade;
 *  - salvar o Envio do relatório desliga a chave antiga: daí em diante vale só a escolha salva;
 *  - multiempresa: a chave antiga de uma empresa não liga o envio da outra.
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/relatorio-automatico-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { NextRequest } from "next/server";
import { PRESETS, montarPermissoes, permissoesTotais, type Acao, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_rel_auto_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const ORIGEM = "https://app.exemplo.com";

const sessao = vi.hoisted(() => ({ atual: null as any }));
// O dia da semana e a hora do teste não mudam o que sai
vi.mock("@/lib/mensagens/horario", async (real) => ({ ...(await real<typeof import("@/lib/mensagens/horario")>()), diaDaSemanaBR: () => 3, diaDeMensagem: () => true, horarioDeMensagem: () => true }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const portal = vi.hoisted(() => ({ sessao: null as any }));
vi.mock("@/lib/auth-portal", () => ({ getPortalSession: vi.fn(async () => portal.sessao) }));
const resend = vi.hoisted(() => ({ enviados: [] as any[], falhar: false }));
// O sino (/api/alertas) agenda tarefas com after(), que só existe numa requisição do Next: aqui não faz nada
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
const comOs = (acoes: Acao[]) => comoEscritorio(montarPermissoes({ ordens: acoes }));
const comoTecnico = (tecnicoId = "t1", id = "uT", permissoes: Permissoes = PRESETS.TECNICO) => {
  sessao.atual = { user: { id, name: "João", email: `${id}@x.com`, empresaId: "e1", role: "TECNICO", permissoes, tecnicoId } };
};
const comoContato = (id = "kPrincipal", clienteId = "c1", empresaId = "e1", permissoes: Record<string, boolean> = { verOS: true, abrirChamados: true }) => {
  portal.sessao = { user: { id, name: "Dra. Paula", clienteId, clienteNome: "Hospital", empresaId, permissoes } };
};

/** Quantos e-mails já tinham saído quando a última rota respondeu */
let enviadosNaResposta = 0;
async function chamar(rota: string, metodo: string, params: Record<string, string>, corpo?: unknown, cabecalhos: Record<string, string> = {}) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest(`${ORIGEM}/api/x`, { method: metodo, headers: { "Content-Type": "application/json", ...cabecalhos }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  depois.fila.length = 0;
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  enviadosNaResposta = resend.enviados.length;
  if (rota !== "alertas") while (depois.fila.length) await depois.fila.shift()!();
  return { status: res.status, json: (res.headers.get("content-type") ?? "").includes("json") ? await res.json() : null };
}
const APARELHO = { "x-forwarded-for": "189.10.20.30, 10.0.0.1", "user-agent": "Mozilla/5.0 (Linux; Android 14) Chrome/130 Mobile" };
const sync = async (operacoes: unknown[], cabecalhos: Record<string, string> = APARELHO) => (await chamar("tecnico/sync", "POST", {}, { operacoes }, cabecalhos)).json.resultados as any[];
const ASSINATURA = `data:image/png;base64,${"iVBORw0KGgo".padEnd(400, "A")}`;
const opConcluir = (atividadeId: string) => ({ id: randomUUID(), tipo: "concluir", atividadeId, dados: {} });
const opAceite = (atividadeId: string, nome = "João Pereira da Silva", assinatura: unknown = ASSINATURA) => ({ id: randomUUID(), tipo: "aceite", atividadeId, dados: { nome, assinatura } });
const R_ACEITE = "ordens/[id]/aceite", R_ENVIAR = "ordens/[id]/aceite/enviar", R_PUBLICO = "publico/aceites/[token]/confirmar", R_VISTO = "ordens/[id]/aceite/visto";
const CLIENTE_IP = { "x-forwarded-for": "200.150.10.5", "user-agent": "Mozilla/5.0 (iPhone) Safari/605" };

describe.skipIf(!URL_PG)("CF-06: uma escolha só para o relatório na conclusão da OS (PostgreSQL real)", () => {
  let prisma: any;
  let n = 0;
  /**
   * Uma OS em andamento, com a atividade do técnico t1 e o equipamento já atendido (falta só concluir).
   * `extra`: campos da OS; `atividades`: outras atividades da mesma OS.
   */
  async function os(extra: Record<string, unknown> = {}, atividades: { status?: string; tecnicoId?: string | null; concluidaEm?: Date }[] = [{}]) {
    const id = `os${++n}`;
    const { empresaId = "e1", clienteId = "c1", ...resto } = extra as { empresaId?: string; clienteId?: string };
    await prisma.ordemServico.create({ data: { id, empresaId, numero: `OS-${1000 + n}`, clienteId, criadoPorId: empresaId === "e1" ? "uA" : "uB", descricao: "Manutenção preventiva dos splits", status: "EM_ANDAMENTO", ...resto } });
    const ids: string[] = [];
    for (const [i, a] of atividades.entries()) {
      const aid = `${id}a${i + 1}`; ids.push(aid);
      await prisma.atividadeOs.create({ data: { id: aid, empresaId, ordemServicoId: id, titulo: "Manutenção Preventiva", tipoOsId: empresaId === "e1" ? "toPrev" : null, tecnicoId: a.tecnicoId === undefined ? "t1" : a.tecnicoId, status: a.status ?? "EM_ANDAMENTO", concluidaEm: a.concluidaEm } });
      if (empresaId === "e1") await prisma.atividadeEquipamento.create({ data: { atividadeId: aid, equipamentoId: "q1", feito: true, feitoEm: new Date() } });
    }
    return { id, a: ids[0], atividades: ids };
  }
  /** OS já concluída pelo app, com o aceite pendente */
  async function concluida(extra: Record<string, unknown> = {}) {
    const x = await os(extra);
    comoTecnico();
    const [r] = await sync([opConcluir(x.a)]);
    expect(r.ok, JSON.stringify(r)).toBe(true);
    comoEscritorio();
    return x;
  }
  const aceite = (osId: string) => prisma.osAceite.findUnique({ where: { ordemServicoId: osId } });
  const statusDa = async (osId: string) => (await prisma.ordemServico.findUnique({ where: { id: osId }, select: { status: true } })).status;
  const historico = async (osId: string, acao?: string): Promise<string[]> => (await prisma.osHistorico.findMany({ where: { ordemServicoId: osId, ...(acao && { acao }) }, orderBy: [{ criadoEm: "asc" }, { id: "asc" }] })).map((h: any) => `${h.acao} | ${h.detalhes ?? ""} | ${h.usuarioId}`);
  const opcao = (dados: Record<string, boolean>, empresaId = "e1") => prisma.configuracao.upsert({ where: { empresaId }, create: { empresaId, ...dados }, update: dados });
  const erro = async (r: Promise<{ status: number; json: any }>) => { const x = await r; return `${x.status} ${x.json?.erro ?? ""}`; };

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    process.env.NEXTAUTH_URL = "https://app.exemplo.com/";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    const { criptografar } = await import("@/lib/crypto");
    await Promise.all(["tecnico/sync", "tecnico/atividades/[atividadeId]", R_ACEITE, R_ENVIAR, R_PUBLICO, R_VISTO, "portal/chamados", "ordens/[id]", "configuracoes", "configuracoes/envio-relatorio", "alertas"].map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total Engenharia Ltda", nomeFantasia: "Clima Total", cnpj: "12.345.678/0001-90", email: "e@x.com" },
      { id: "e2", nome: "Outra Climatização", cnpj: "98.765.432/0001-10", email: "o@x.com" },
    ] });
    await prisma.emailConfig.create({ data: { empresaId: "e1", ativo: true, apiKey: criptografar("re_teste"), remetente: "avisos@ct.com.br", nomeRemetente: "Clima Total" } });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana Souza", email: "ana@x.com", senha: "x", role: "ADMIN" },
      { id: "uT", empresaId: "e1", nome: "João Silva", email: "joao@x.com", senha: "x", role: "TECNICO" },
      { id: "uT2", empresaId: "e1", nome: "Outro técnico", email: "t2@x.com", senha: "x", role: "TECNICO" },
      { id: "uB", empresaId: "e2", nome: "Beto", email: "beto@x.com", senha: "x", role: "ADMIN" },
    ] });
    await prisma.tecnico.createMany({ data: [
      { id: "t1", empresaId: "e1", nome: "João Silva", cpf: "1", telefone: "1", email: "joao@x.com" },
      { id: "t2", empresaId: "e1", nome: "Outro técnico", cpf: "2", telefone: "2", email: "t2@x.com" },
    ] });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Hospital Santa Luzia Ltda", nomeFantasia: "Hospital Santa Luzia", cpfCnpj: "1", email: "cadastro@hospital.com", celular: "(11) 97777-0000", emailsCopia: ["copia@hospital.com"] },
      { id: "c2", empresaId: "e1", nome: "Shopping Norte", cpfCnpj: "2", email: "adm@shopping.com" },
      { id: "cSem", empresaId: "e1", nome: "Padaria sem contato", cpfCnpj: "3" },
      { id: "cNao", empresaId: "e1", nome: "Colégio que não quer e-mail de OS", cpfCnpj: "4", email: "secretaria@colegio.com", emailReceberOs: false, celular: "11 95555-1234" },
      { id: "cE2", empresaId: "e2", nome: "Cliente da outra empresa", cpfCnpj: "5", email: "x@outra.com" },
    ] });
    await prisma.unidade.create({ data: { id: "u1", empresaId: "e1", clienteId: "c1", nome: "Matriz" } });
    await prisma.equipamento.create({ data: { id: "q1", empresaId: "e1", unidadeId: "u1", tipo: "AR_CONDICIONADO_SPLIT", marca: "LG", modelo: "S4", nome: "Split da recepção", patrimonio: "AC-001" } });
    // Item 16 (fotos mínimas): o assunto aqui é o relatório automático, não as fotos — o tipo com mínimo 0 e 0 (desligado)
    await prisma.tipoOs.create({ data: { id: "toPrev", empresaId: "e1", nome: "Manutenção Preventiva", fotosAntesMinimo: 0, fotosDepoisMinimo: 0 } });
    await prisma.contatoCliente.createMany({ data: [
      { id: "kPrincipal", empresaId: "e1", clienteId: "c1", nome: "Dra. Paula Reis", email: "diretoria@hospital.com", whatsapp: "(11) 98888-7777", principal: true },
      { id: "kManut", empresaId: "e1", clienteId: "c1", nome: "Seu Jorge", email: "manutencao@hospital.com", whatsapp: "(11) 96666-5555", tipo: "OPERACIONAL" },
      { id: "kChamado", empresaId: "e1", clienteId: "c1", nome: "Recepção Central", email: "recepcao@hospital.com", whatsapp: "(11) 94444-3333" },
      { id: "kShopping", empresaId: "e1", clienteId: "c2", nome: "Gerente do shopping", email: "gerente@shopping.com" },
      { id: "kE2", empresaId: "e2", clienteId: "cE2", nome: "Contato da outra empresa", email: "c@outra.com" },
    ] });
    // Aba Comunicação do cliente: as comunicações de ORDENS vão para o Seu Jorge, por e-mail e WhatsApp
    await prisma.comunicacaoPreferencia.create({ data: { empresaId: "e1", clienteId: "c1", contatoId: "kManut", tipo: "ORDENS", canal: "AMBOS" } });
  }, 180_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  beforeEach(async () => {
    resend.enviados.length = 0; resend.falhar = false;
    portal.sessao = null;
    await prisma.ordemServico.deleteMany({});
    await prisma.tentativaAcesso.deleteMany({});
    await prisma.emailConfig.update({ where: { empresaId: "e1" }, data: { ativo: true, notifOsConcluida: false } });
    await opcao({ portalAceiteObrigatorio: false, appExibirContatosCliente: true, appExibirDadosCliente: true, aceitePedirAvaliacao: true, relatorioEnvioModo: "CONFERIR" } as any);
    await opcao({ portalAceiteObrigatorio: false, aceitePedirAvaliacao: true, relatorioEnvioModo: "CONFERIR" } as any, "e2");
    comoEscritorio();
  });


  /** A chave antiga "OS concluída" (Configurações › E-mail), como ficou gravada nas empresas que a ligaram */
  const chaveAntiga = (v = true, empresaId = "e1") => prisma.emailConfig.update({ where: { empresaId }, data: { notifOsConcluida: v } });
  const modo = (m: "CONFERIR" | "AUTOMATICO", empresaId = "e1") => opcao({ relatorioEnvioModo: m } as any, empresaId);
  const R_CONF = "configuracoes/envio-relatorio";
  const ENVIADO = "Relatório enviado ao cliente";
  const ANTIGO = "Relatório enviado ao cliente (automático)", ANTIGO_FALHOU = "Relatório automático ao cliente não enviado";
  /** O e-mail antigo "OS concluída" (com o link do aceite) */
  const ehOsConcluida = (m: any) => /concluída —/.test(m.subject) || String(m.html).includes("/relatorio/aceite/");

  it("chave antiga desligada e modo Conferir (o padrão): concluir não manda nada", async () => {
    const x = await concluida();
    expect(await statusDa(x.id)).toBe("CONCLUIDA");
    expect(resend.enviados).toHaveLength(0);
    expect(await historico(x.id, ENVIADO)).toEqual([]);
    expect(await historico(x.id, ANTIGO)).toEqual([]);
  });

  it("configuração antiga respeitada: 'OS concluída' ligada vale como Automático; sai o relatório do Envio do relatório, não o e-mail 'OS concluída'", async () => {
    await chaveAntiga();
    expect((await chamar(R_CONF, "GET", {})).json.modo).toBe("AUTOMATICO");
    const x = await concluida();
    expect(resend.enviados).toHaveLength(1);
    const [m] = resend.enviados;
    expect(m.to).toBe("manutencao@hospital.com"); // o contato marcado para Ordens na aba Comunicação
    expect(ehOsConcluida(m)).toBe(false);
    expect(await historico(x.id, ENVIADO)).toEqual([`${ENVIADO} | "Manutenção Preventiva" por e-mail (automático): Seu Jorge (manutencao@hospital.com) | uT`]);
    expect(await historico(x.id, ANTIGO)).toEqual([]);
    expect(await historico(x.id, ANTIGO_FALHOU)).toEqual([]);
    // o aceite não conta pedido por e-mail: o relatório automático não é o pedido de confirmação
    expect((await aceite(x.id))?.envios ?? 0).toBe(0);
  });

  it("concluir pelo ESCRITÓRIO com a chave antiga ligada também manda, uma vez; reabrir e concluir de novo não duplica", async () => {
    await chaveAntiga();
    const x = await os({}, [{ status: "CONCLUIDA" }]);
    expect((await chamar("ordens/[id]", "PUT", { id: x.id }, { status: "CONCLUIDA" })).status).toBe(200);
    expect(resend.enviados).toHaveLength(1);
    expect(ehOsConcluida(resend.enviados[0])).toBe(false);
    expect((await chamar("ordens/[id]", "PUT", { id: x.id }, { status: "EM_ANDAMENTO" })).status).toBe(200);
    expect((await chamar("ordens/[id]", "PUT", { id: x.id }, { status: "CONCLUIDA" })).status).toBe(200);
    expect(resend.enviados).toHaveLength(1);
  });

  it("OS com três atividades: um relatório por contato, não um por atividade; atividade nova depois de reabrir manda de novo", async () => {
    await modo("AUTOMATICO");
    const x = await os({}, [{ status: "CONCLUIDA", concluidaEm: new Date(Date.now() - 60_000) }, { status: "CONCLUIDA", concluidaEm: new Date(Date.now() - 30_000) }, { status: "CONCLUIDA" }]);
    const situar = (status: string) => chamar("ordens/[id]", "PUT", { id: x.id }, { status });
    expect((await situar("CONCLUIDA")).status).toBe(200);
    expect(resend.enviados).toHaveLength(1);
    // Reabrir e concluir sem atividade nova: nada de novo para o cliente
    await situar("EM_ANDAMENTO"); await situar("CONCLUIDA");
    expect(resend.enviados).toHaveLength(1);
    await situar("EM_ANDAMENTO");
    await prisma.atividadeOs.create({ data: { empresaId: "e1", ordemServicoId: x.id, titulo: "Retorno", tecnicoId: "t1", status: "CONCLUIDA", concluidaEm: new Date(Date.now() + 1000) } });
    await situar("CONCLUIDA");
    expect(resend.enviados).toHaveLength(2);
  });

  it("as duas ligadas (chave antiga e Automático): um e-mail por contato por atividade, sem duplicar", async () => {
    await chaveAntiga();
    await modo("AUTOMATICO");
    const x = await concluida();
    expect(resend.enviados).toHaveLength(1);
    expect(resend.enviados.filter(ehOsConcluida)).toHaveLength(0);
    expect(await historico(x.id, ENVIADO)).toHaveLength(1);
  });

  it("a conclusão segue a escolha única: Automático manda; salvar Conferir desliga a chave antiga e daí em diante nada sai", async () => {
    await modo("AUTOMATICO");
    await concluida();
    expect(resend.enviados).toHaveLength(1);

    await chaveAntiga();
    resend.enviados.length = 0;
    const salvo = await chamar(R_CONF, "PUT", {}, { modo: "CONFERIR", mensagem: null });
    expect(salvo.status).toBe(200);
    expect(salvo.json.modo).toBe("CONFERIR");
    expect((await prisma.emailConfig.findUnique({ where: { empresaId: "e1" } })).notifOsConcluida).toBe(false);
    const x = await concluida();
    expect(await statusDa(x.id)).toBe("CONCLUIDA");
    expect(resend.enviados).toHaveLength(0);
  });

  it("sem como enviar com a chave antiga ligada: a OS conclui igual e a trilha diz o porquê", async () => {
    await chaveAntiga();
    // O shopping não tem contato marcado para Ordens nem e-mail no cadastro, que seria a reserva
    await prisma.cliente.update({ where: { id: "c2" }, data: { email: null } });
    const x = await concluida({ clienteId: "c2" });
    await prisma.cliente.update({ where: { id: "c2" }, data: { email: "adm@shopping.com" } });
    expect(await statusDa(x.id)).toBe("CONCLUIDA");
    expect(resend.enviados).toHaveLength(0);
    expect(await historico(x.id, "Relatório ao cliente não enviado")).toEqual([
      'Relatório ao cliente não enviado | "Manutenção Preventiva" automático: nenhum contato marcado para receber relatório por e-mail (aba Comunicação do cliente) | uT',
    ]);
  });

  it("multiempresa: a chave antiga ligada em uma empresa não liga o envio da outra", async () => {
    await chaveAntiga(true, "e1");
    await prisma.emailConfig.upsert({ where: { empresaId: "e2" }, create: { empresaId: "e2", ativo: true, apiKey: "x", remetente: "o@outra.com", notifOsConcluida: false }, update: { notifOsConcluida: false } });
    const { configDoEnvio } = await import("@/lib/relatorio-envio/server");
    expect((await configDoEnvio("e1")).modo).toBe("AUTOMATICO");
    expect((await configDoEnvio("e2")).modo).toBe("CONFERIR");
    comoEscritorio(permissoesTotais(), "e2");
    expect((await chamar(R_CONF, "GET", {})).json.modo).toBe("CONFERIR");
    // salvar na e2 não mexe na chave da e1
    expect((await chamar(R_CONF, "PUT", {}, { modo: "CONFERIR", mensagem: null })).status).toBe(200);
    expect((await prisma.emailConfig.findUnique({ where: { empresaId: "e1" } })).notifOsConcluida).toBe(true);
  });

  it("o modelo OS concluída carregado e ativo é o do automático, com a mensagem da empresa; inativo, volta o Relatório de serviço; o Conferir segue sem mandar", async () => {
    const { CORPO_ANTIGO_OS_CONCLUIDA } = await import("@/lib/relatorio-envio/modelo");
    const gravar = (d: object) => prisma.emailTemplate.upsert({ where: { empresaId_tipo: { empresaId: "e1", tipo: "OS_CONCLUIDA" } }, create: { empresaId: "e1", tipo: "OS_CONCLUIDA", nome: "OS concluída", assunto: "Ordem de serviço {{numero_os}} concluída — {{empresa_nome}}", corpo: CORPO_ANTIGO_OS_CONCLUIDA, ativo: true, ...d }, update: d });
    try {
      await gravar({});
      await concluida();
      expect(resend.enviados).toHaveLength(0); // modo Conferir
      await modo("AUTOMATICO");
      await concluida();
      expect(resend.enviados).toHaveLength(1);
      expect(resend.enviados[0].subject).toMatch(/^Ordem de serviço .+ concluída — Clima Total$/);
      expect(resend.enviados[0].html).toContain("Seu Jorge"); // a mensagem do Envio do relatório, não o texto antigo
      expect(resend.enviados[0].html).toMatch(/\/r\/[A-Za-z0-9]{12}/);
      await gravar({ corpo: "<p>{{contato_nome}}, a {{numero_os}} terminou.</p>" });
      await concluida();
      expect(resend.enviados[1].html).toMatch(/Seu Jorge, a OS-\d+ terminou\./);
      await gravar({ ativo: false });
      await concluida();
      expect(resend.enviados[2].subject).toMatch(/^Relatório de serviço da OS\S+ · Clima Total$/);
    } finally { await prisma.emailTemplate.deleteMany({ where: { empresaId: "e1", tipo: "OS_CONCLUIDA" } }); }
  });

  it("o e-mail antigo 'OS concluída' não existe mais: nenhuma função o manda", async () => {
    const mod: Record<string, unknown> = await import("@/lib/os/aceite-server");
    expect(mod.relatorioAutomaticoAoCliente).toBeUndefined();
  });
});
