/**
 * App do técnico (PR6) — RELATÓRIO AO CLIENTE AUTOMÁTICO, de ponta a ponta no servidor: rotas reais com o Prisma real
 * num PostgreSQL real (schema descartável via `prisma db push`). Só o Resend é de mentira.
 *
 * O que se prova:
 *  - com a opção "OS concluída" (Configurações › E-mail) DESLIGADA, que é o padrão, nada sai (como hoje);
 *  - ligada: a OS que conclui pelo app (ou pelo escritório) manda UM e-mail "OS concluída" com o link do relatório
 *    (a página pública do aceite), para os destinatários de sempre dos e-mails de OS;
 *  - a confirmação pendente conta como pedido enviado por e-mail; assinada no local (mesma subida), o texto não
 *    pede confirmação e o registro do aceite não muda;
 *  - concluir uma visita com outra em aberto não manda nada; reabrir e concluir de novo manda de novo;
 *  - o cliente que não recebe e-mail de OS, empresa sem e-mail configurado ou falha do envio: a OS conclui igual e a
 *    trilha diz o porquê;
 *  - multiempresa: a opção de uma empresa não liga o envio da outra.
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
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const portal = vi.hoisted(() => ({ sessao: null as any }));
vi.mock("@/lib/auth-portal", () => ({ getPortalSession: vi.fn(async () => portal.sessao) }));
const resend = vi.hoisted(() => ({ enviados: [] as any[], falhar: false }));
// O sino (/api/alertas) agenda tarefas com after(), que só existe numa requisição do Next: aqui não faz nada
vi.mock("@/lib/nfse/webhook-server", async (orig) => ({ ...(await orig<object>()), reconciliarEmpresa: vi.fn(async () => {}) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<object>()), after: (fn: () => void) => { void fn; } }));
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

async function chamar(rota: string, metodo: string, params: Record<string, string>, corpo?: unknown, cabecalhos: Record<string, string> = {}) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest(`${ORIGEM}/api/x`, { method: metodo, headers: { "Content-Type": "application/json", ...cabecalhos }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: (res.headers.get("content-type") ?? "").includes("json") ? await res.json() : null };
}
const APARELHO = { "x-forwarded-for": "189.10.20.30, 10.0.0.1", "user-agent": "Mozilla/5.0 (Linux; Android 14) Chrome/130 Mobile" };
const sync = async (operacoes: unknown[], cabecalhos: Record<string, string> = APARELHO) => (await chamar("tecnico/sync", "POST", {}, { operacoes }, cabecalhos)).json.resultados as any[];
const ASSINATURA = `data:image/png;base64,${"iVBORw0KGgo".padEnd(400, "A")}`;
const opConcluir = (atividadeId: string) => ({ id: randomUUID(), tipo: "concluir", atividadeId, dados: {} });
const opAceite = (atividadeId: string, nome = "João Pereira da Silva", assinatura: unknown = ASSINATURA) => ({ id: randomUUID(), tipo: "aceite", atividadeId, dados: { nome, assinatura } });
const R_ACEITE = "ordens/[id]/aceite", R_ENVIAR = "ordens/[id]/aceite/enviar", R_PUBLICO = "publico/aceites/[token]/confirmar", R_VISTO = "ordens/[id]/aceite/visto";
const CLIENTE_IP = { "x-forwarded-for": "200.150.10.5", "user-agent": "Mozilla/5.0 (iPhone) Safari/605" };

describe.skipIf(!URL_PG)("Relatório ao cliente automático na conclusão da OS (PostgreSQL real)", () => {
  let prisma: any;
  let n = 0;
  /**
   * Uma OS em andamento, com a atividade do técnico t1 e o equipamento já atendido (falta só concluir).
   * `extra`: campos da OS; `atividades`: outras atividades da mesma OS.
   */
  async function os(extra: Record<string, unknown> = {}, atividades: { status?: string; tecnicoId?: string | null }[] = [{}]) {
    const id = `os${++n}`;
    const { empresaId = "e1", clienteId = "c1", ...resto } = extra as { empresaId?: string; clienteId?: string };
    await prisma.ordemServico.create({ data: { id, empresaId, numero: `OS-${1000 + n}`, clienteId, criadoPorId: empresaId === "e1" ? "uA" : "uB", descricao: "Manutenção preventiva dos splits", status: "EM_ANDAMENTO", ...resto } });
    const ids: string[] = [];
    for (const [i, a] of atividades.entries()) {
      const aid = `${id}a${i + 1}`; ids.push(aid);
      await prisma.atividadeOs.create({ data: { id: aid, empresaId, ordemServicoId: id, titulo: "Manutenção Preventiva", tipoOsId: empresaId === "e1" ? "toPrev" : null, tecnicoId: a.tecnicoId === undefined ? "t1" : a.tecnicoId, status: a.status ?? "EM_ANDAMENTO" } });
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
    await Promise.all(["tecnico/sync", "tecnico/atividades/[atividadeId]", R_ACEITE, R_ENVIAR, R_PUBLICO, R_VISTO, "portal/chamados", "ordens/[id]", "configuracoes", "alertas"].map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));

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
    await opcao({ portalAceiteObrigatorio: false, appExibirContatosCliente: true, appExibirDadosCliente: true, aceitePedirAvaliacao: true });
    await opcao({ portalAceiteObrigatorio: false, aceitePedirAvaliacao: true }, "e2");
    comoEscritorio();
  });

  const ligar = (v = true, empresaId = "e1") => prisma.emailConfig.update({ where: { empresaId }, data: { notifOsConcluida: v } });
  const LINK = (token: string) => `https://app.exemplo.com/relatorio/aceite/${token}`;
  const AUTO = "Relatório enviado ao cliente (automático)", FALHOU = "Relatório automático ao cliente não enviado";

  it("opção DESLIGADA (o padrão): concluir não manda nada nem escreve na trilha", async () => {
    const x = await concluida();
    expect(await statusDa(x.id)).toBe("CONCLUIDA");
    expect(resend.enviados).toHaveLength(0);
    expect(await historico(x.id, AUTO)).toEqual([]);
    expect(await historico(x.id, FALHOU)).toEqual([]);
  });

  it("opção LIGADA: concluir pelo app manda UM e-mail 'OS concluída' com o link do relatório; a confirmação pendente conta como pedido", async () => {
    await ligar();
    const x = await concluida();
    expect(resend.enviados).toHaveLength(1);
    const [m] = resend.enviados;
    const a = await aceite(x.id);
    expect(m.to).toBe("manutencao@hospital.com"); // as comunicações de Ordens do cliente
    expect(m.cc).toEqual(["copia@hospital.com"]); // a cópia do cadastro
    expect(m.subject).toBe(`Ordem de serviço ${(await prisma.ordemServico.findUnique({ where: { id: x.id } })).numero} concluída — Clima Total`);
    expect(m.html).toContain(LINK(a.token));
    expect(m.html).toContain("Ver o relatório");
    expect(m.html).not.toContain("Confirme o serviço");
    expect(a).toMatchObject({ situacao: "PENDENTE", envios: 1, enviadoCanal: "EMAIL", enviadoPara: "manutencao@hospital.com" });
    expect(a.enviadoEm).not.toBeNull();
    expect(await historico(x.id, AUTO)).toEqual([`${AUTO} | Por e-mail: manutencao@hospital.com, copia@hospital.com | uT`]);
  });

  it("concluiu e o cliente ASSINOU no local na mesma subida: o e-mail não pede confirmação e o aceite fica como foi colhido", async () => {
    await ligar();
    const x = await os();
    comoTecnico();
    const rs = await sync([opConcluir(x.a), opAceite(x.a)]);
    expect(rs.map((r: any) => r.ok)).toEqual([true, true]);
    expect(resend.enviados).toHaveLength(1);
    expect(resend.enviados[0].html).not.toContain("Confirme o serviço");
    const a = await aceite(x.id);
    expect(a).toMatchObject({ situacao: "CONFIRMADO", metodo: "LOCAL", nome: "João Pereira da Silva" });
    expect(a.envios).toBe(1); // o envio saiu com a confirmação ainda pendente (o técnico assinou logo depois)
  });

  it("uma visita concluída com outra em aberto não manda nada; a última manda; reabrir e concluir de novo manda de novo", async () => {
    await ligar();
    const x = await os({}, [{}, { tecnicoId: "t1" }]);
    comoTecnico();
    await sync([opConcluir(x.atividades[0])]);
    expect(await statusDa(x.id)).not.toBe("CONCLUIDA");
    expect(resend.enviados).toHaveLength(0);
    await sync([opConcluir(x.atividades[1])]);
    expect(await statusDa(x.id)).toBe("CONCLUIDA");
    expect(resend.enviados).toHaveLength(1);
    comoEscritorio();
    expect((await chamar("ordens/[id]", "PUT", { id: x.id }, { status: "EM_ANDAMENTO" })).status).toBe(200);
    expect(resend.enviados).toHaveLength(1);
    expect((await chamar("ordens/[id]", "PUT", { id: x.id }, { status: "CONCLUIDA" })).status).toBe(200);
    expect(resend.enviados).toHaveLength(2);
    expect((await historico(x.id, AUTO)).map((h) => h.split(" | ").pop())).toEqual(["uT", "uA"]);
  });

  it("concluir pelo ESCRITÓRIO (status à mão) também manda, uma vez", async () => {
    await ligar();
    const x = await os({}, [{ status: "CONCLUIDA" }]);
    expect((await chamar("ordens/[id]", "PUT", { id: x.id }, { status: "CONCLUIDA" })).status).toBe(200);
    expect(resend.enviados).toHaveLength(1);
    expect(resend.enviados[0].html).toContain(LINK((await aceite(x.id)).token));
  });

  it("sem como enviar, a OS conclui igual e a trilha diz o porquê: cliente sem e-mail de OS, empresa sem e-mail, falha do envio", async () => {
    await ligar();
    const semOs = await concluida({ clienteId: "cNao" });
    expect(await statusDa(semOs.id)).toBe("CONCLUIDA");
    expect(await historico(semOs.id, FALHOU)).toEqual([`${FALHOU} | o cliente não recebe e-mails de OS (cadastro do cliente) | uT`]);

    await prisma.emailConfig.update({ where: { empresaId: "e1" }, data: { ativo: false } });
    const semEmail = await concluida();
    expect(await historico(semEmail.id, FALHOU)).toEqual([`${FALHOU} | e-mail da empresa não configurado | uT`]);
    await prisma.emailConfig.update({ where: { empresaId: "e1" }, data: { ativo: true } });

    resend.falhar = true;
    const falha = await concluida();
    expect(await statusDa(falha.id)).toBe("CONCLUIDA");
    expect(await historico(falha.id, FALHOU)).toEqual([`${FALHOU} | falha no envio: Domínio não verificado | uT`]);
    expect((await aceite(falha.id)).envios).toBe(0); // não conta pedido que não saiu
    expect(resend.enviados).toHaveLength(1); // só a tentativa que falhou: sem destinatário ou sem e-mail, nem tenta
  });

  it("multiempresa: a opção ligada em uma empresa não manda e-mail pela outra", async () => {
    await ligar(true, "e1");
    await prisma.emailConfig.upsert({ where: { empresaId: "e2" }, create: { empresaId: "e2", ativo: true, apiKey: "x", remetente: "o@outra.com", notifOsConcluida: false }, update: { notifOsConcluida: false } });
    const { relatorioAutomaticoAoCliente } = await import("@/lib/os/aceite-server");
    const x = await concluida();
    resend.enviados.length = 0;
    // a OS é da e1: pedir pela e2 não acha nada (nem vaza)
    expect(await relatorioAutomaticoAoCliente(x.id, "e2", null)).toEqual({ enviado: false, motivo: "opção desligada" });
    await ligar(true, "e2");
    expect(await relatorioAutomaticoAoCliente(x.id, "e2", null)).toEqual({ enviado: false, motivo: "OS não concluída" });
    expect(resend.enviados).toHaveLength(0);
  });
});
