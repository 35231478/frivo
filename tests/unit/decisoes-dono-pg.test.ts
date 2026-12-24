/**
 * As decisões do Edione de 22/12/2026, no PostgreSQL real e pelas rotas:
 *  1. portal: o cliente cancela o próprio chamado enquanto ninguém saiu para atender, corrige o comentário em até 15
 *     minutos e retira o pedido em conferência; a empresa é avisada;
 *  2. chat: o autor apaga a própria mensagem em até 15 minutos e fica "Mensagem apagada";
 *  3. despesa de campo: o escritório corrige valor e categoria antes de pagar, com o motivo; o original fica no
 *     histórico e o técnico é avisado.
 * A quarta (trocar a decisão da comissão até o mês fechar) está em com2-executor-pg.test.ts.
 *   PG_TESTE_URL=postgresql://... npx vitest run tests/unit/decisoes-dono-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";
import { diaCivilDeChave, chaveHojeBR } from "@/lib/fuso";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_decisoes_dono_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000 });

const estado = vi.hoisted(() => ({ sessao: null as any, portal: null as any, tarefas: [] as (() => Promise<unknown>)[], avisos: [] as any[] }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => estado.sessao) }));
vi.mock("@/lib/auth-portal", () => ({ getPortalSession: vi.fn(async () => estado.portal) }));
// O aviso roda "depois da resposta": aqui fica guardado e o teste o executa
vi.mock("next/server", async (orig) => ({ ...(await orig<object>()), after: (f: () => Promise<unknown>) => { estado.tarefas.push(f); } }));
vi.mock("@/lib/push/servidor", async (orig) => ({
  ...(await orig<object>()), usuariosComAparelho: vi.fn(async () => ["uA"]), usuariosDaEmpresa: vi.fn(async () => ["uA"]), enviarPush: vi.fn(async (a: any) => { estado.avisos.push(a); return { enviados: 1 }; }),
}));
const avisos = async () => { for (const f of estado.tarefas.splice(0)) await f(); return estado.avisos.map((a) => `${a.usuarios.join()}|${a.mensagem.titulo}`); };

const escritorio = (id = "uA", empresaId = "e1") => { estado.sessao = { user: { id, name: id, email: `${id}@x.test`, empresaId, role: "ADMIN", permissoes: permissoesTotais(), tecnicoId: null } }; };
const tecnico = () => { estado.sessao = { user: { id: "uT", name: "Técnico", email: "t@x.test", empresaId: "e1", role: "TECNICO", permissoes: permissoesTotais(), tecnicoId: "tA" } }; };
const contato = (id = "k1", clienteId = "c1", permissoes: object = { verOS: true, abrirChamados: true, verOrcamentos: true, enviarPedidoCompra: true }) => {
  estado.portal = { user: { id, name: id === "k1" ? "Paula Souza" : "Rui Lima", clienteId, clienteNome: "Escola", empresaId: "e1", permissoes } };
};
const R = {
  cancelar: () => import("@/app/api/portal/chamados/[id]/cancelar/route"),
  comentario: () => import("@/app/api/portal/chamados/[id]/comentarios/[comentarioId]/route"),
  pedido: () => import("@/app/api/portal/pedidos-compra/[id]/route"),
  chatEsc: () => import("@/app/api/conversas/mensagens/[comentarioId]/route"),
  chatApp: () => import("@/app/api/tecnico/conversas/mensagens/[comentarioId]/route"),
  corrigir: () => import("@/app/api/despesas-campo/[id]/corrigir/route"),
  aprovar: () => import("@/app/api/despesas-campo/[id]/aprovar/route"),
  pagar: () => import("@/app/api/contas-pagar/[id]/pagamentos/route"),
};
async function chamar(rota: () => Promise<any>, metodo: string, params: Record<string, string>, corpo?: unknown) {
  const mod = await rota();
  const res: Response = await mod[metodo](new NextRequest("http://localhost/api/x", { method: metodo, ...(corpo !== undefined && { body: JSON.stringify(corpo), headers: { "Content-Type": "application/json" } }) }), { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json().catch(() => null) };
}
const haMin = (m: number) => new Date(Date.now() - m * 60_000);

describe.skipIf(!URL_PG)("decisões de 22/12 (PostgreSQL real)", () => {
  let prisma: any;
  let n = 0;
  const os = (extra: object = {}) => prisma.ordemServico.create({ data: { empresaId: "e1", clienteId: "c1", numero: `OS-${++n}`, descricao: "Split pingando", criadoPorId: "uA", origem: "PORTAL_CLIENTE", contatoOrigemId: "k1", status: "ABERTA", ...extra } });
  const historico = async (id: string) => (await prisma.osHistorico.findMany({ where: { ordemServicoId: id }, orderBy: { criadoEm: "asc" } })).map((h: any) => `${h.acao} | ${h.detalhes ?? ""}`);

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.createMany({ data: [{ id: "e1", nome: "Clima", cnpj: "12.345.678/0001-90", email: "e@x.test" }, { id: "e2", nome: "Outra", cnpj: "98.765.432/0001-10", email: "o@x.test" }] });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana", email: "a@x.test", senha: "x", role: "ADMIN" }, { id: "uC", empresaId: "e1", nome: "Caio", email: "c@x.test", senha: "x", role: "ADMIN" },
      { id: "uT", empresaId: "e1", nome: "Técnico", email: "t@x.test", senha: "x", role: "TECNICO" }, { id: "uB", empresaId: "e2", nome: "Beto", email: "b@x.test", senha: "x", role: "ADMIN" },
    ] });
    await prisma.tecnico.create({ data: { id: "tA", empresaId: "e1", nome: "Rui Reis", cpf: "529.982.247-25", telefone: "1", pixTipo: "CPF", pixChave: "52998224725" } });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Escola", cpfCnpj: "11222333000181", portalAtivo: true, comprasEmail: "compras@escola.test" },
      { id: "c2", empresaId: "e1", nome: "Outro", cpfCnpj: "22333444000181", portalAtivo: true },
    ] });
    await prisma.contatoCliente.createMany({ data: [
      { id: "k1", empresaId: "e1", clienteId: "c1", nome: "Paula Souza", email: "paula@escola.test", principal: true }, { id: "k2", empresaId: "e1", clienteId: "c1", nome: "Rui Lima", email: "rui@escola.test" },
    ] });
    await prisma.contaBancaria.create({ data: { id: "cb", empresaId: "e1", nome: "Banco", tipo: "CORRENTE", padrao: true } });
  }, 240_000);
  afterAll(async () => {
    if (!URL_PG) return;
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE;`], { stdio: "pipe" });
  });
  beforeEach(() => { estado.tarefas.length = 0; estado.avisos.length = 0; escritorio(); contato(); });

  /* ───────── 1. portal ───────── */

  it("chamado: quem abriu cancela com o motivo; a OS fica Cancelada, o histórico diz que foi o cliente e a empresa é avisada", async () => {
    const o = await os();
    expect(await chamar(R.cancelar, "POST", { id: o.id }, { motivo: "Já resolvi" })).toEqual({ status: 200, json: { ok: true } });
    expect((await prisma.ordemServico.findUnique({ where: { id: o.id } })).status).toBe("CANCELADA");
    expect((await historico(o.id)).join("\n")).toContain("cancelado pelo cliente no portal (Paula Souza): Já resolvi");
    expect(await avisos()).toEqual([`uA|Chamado cancelado pelo cliente: ${o.numero}`]);
    // de novo: já encerrado, sem outro aviso
    expect((await chamar(R.cancelar, "POST", { id: o.id })).status).toBe(409);
    expect(estado.tarefas).toHaveLength(0);
  });

  it("chamado: a caminho, chegou, iniciado ou em andamento não cancela; a OS fica como estava", async () => {
    const comAtividade = async (atividade: object, aviso?: string, status = "AGENDADA") => {
      const o = await os({ status });
      const a = await prisma.atividadeOs.create({ data: { empresaId: "e1", ordemServicoId: o.id, titulo: "Visita", tecnicoId: "tA", status: "AGENDADA", ...atividade } });
      if (aviso) await prisma.atividadeAviso.create({ data: { empresaId: "e1", atividadeId: a.id, evento: aviso, dia: new Date(), registradoEm: new Date(), usuarioId: "uT" } });
      return o;
    };
    for (const o of [await comAtividade({}, "A_CAMINHO"), await comAtividade({}, "CHEGOU"), await comAtividade({ iniciadaEm: new Date() }), await comAtividade({ status: "EM_ANDAMENTO" }, undefined, "EM_ANDAMENTO")]) {
      const r = await chamar(R.cancelar, "POST", { id: o.id });
      expect(r).toMatchObject({ status: 409, json: { erro: expect.stringMatching(/já começou/) } });
      expect((await prisma.ordemServico.findUnique({ where: { id: o.id } })).status).toBe(o.status);
    }
    // agendada e ninguém saiu: cancela
    expect((await chamar(R.cancelar, "POST", { id: (await comAtividade({})).id })).status).toBe(200);
  });

  it("chamado: a condição vale na gravação (o técnico saiu entre a leitura e o clique)", async () => {
    const { cancelarOs } = await import("@/lib/acoes-massa/regras");
    const o = await os();
    const r = await cancelarOs(o.id, { empresaId: "e1", usuarioId: "uA", usuarioNome: "x" } as any, { enquanto: { where: { status: "AGENDADA" }, motivo: "não dá mais" } });
    expect(r).toMatchObject({ ok: false, motivo: "não dá mais" });
    expect((await prisma.ordemServico.findUnique({ where: { id: o.id } })).status).toBe("ABERTA");
    expect(await historico(o.id)).toEqual([]);
  });

  it("chamado: só quem abriu; outro cliente, OS do escritório, sem permissão e senha provisória não cancelam", async () => {
    const o = await os(), interna = await os({ origem: "MANUAL", contatoOrigemId: null });
    expect((await chamar(R.cancelar, "POST", { id: interna.id })).status).toBe(409);
    contato("k2"); expect((await chamar(R.cancelar, "POST", { id: o.id })).status).toBe(409);
    contato("k1", "c2"); expect((await chamar(R.cancelar, "POST", { id: o.id })).status).toBe(404);
    contato("k1", "c1", { verOS: true }); expect((await chamar(R.cancelar, "POST", { id: o.id })).status).toBe(403);
    contato(); estado.portal.user.trocarSenha = true; expect((await chamar(R.cancelar, "POST", { id: o.id })).status).toBe(403);
    estado.portal = null; expect((await chamar(R.cancelar, "POST", { id: o.id })).status).toBe(401);
    expect((await prisma.ordemServico.findUnique({ where: { id: o.id } })).status).toBe("ABERTA");
  });

  it("chamado e comentário: o contato de um local não alcança OS de outro local, mesmo a que ele abriu", async () => {
    for (const id of ["l1", "l2"]) await prisma.unidade.create({ data: { id, empresaId: "e1", clienteId: "c1", nome: id } });
    const o = await os({ unidadeId: "l2" }), minha = await os({ unidadeId: "l1" });
    const c = await prisma.osComentarioExterno.create({ data: { empresaId: "e1", ordemServicoId: o.id, autorNome: "Paula Souza", texto: "Sala 12", doCliente: true, contatoClienteId: "k1" } });
    Object.assign(estado.portal.user, { papel: "LOCAL", locais: ["l1"] });
    expect((await chamar(R.cancelar, "POST", { id: o.id })).status).toBe(404);
    expect((await chamar(R.comentario, "PATCH", { id: o.id, comentarioId: c.id }, { texto: "x" })).status).toBe(404);
    expect((await chamar(R.cancelar, "POST", { id: minha.id })).status).toBe(200);
  });

  it("comentário: o autor corrige em até 15 minutos; o texto anterior fica no histórico, a tela diz Corrigido e a empresa é avisada", async () => {
    const o = await os();
    const nova = (extra: object = {}) => prisma.osComentarioExterno.create({ data: { empresaId: "e1", ordemServicoId: o.id, autorNome: "Paula Souza", texto: "Sala 12", doCliente: true, contatoClienteId: "k1", criadoEm: haMin(14), ...extra } });
    const c = await nova();
    const corrigir = (id: string, texto: unknown) => chamar(R.comentario, "PATCH", { id: o.id, comentarioId: id }, { texto });
    expect((await corrigir(c.id, "Sala 21")).status).toBe(200);
    expect(await prisma.osComentarioExterno.findUnique({ where: { id: c.id } })).toMatchObject({ texto: "Sala 21", editadoEm: expect.any(Date) });
    expect(await historico(o.id)).toEqual(["Resposta do cliente corrigida (portal) | Paula Souza. Antes: Sala 12"]);
    expect(await avisos()).toEqual([`uA|Resposta corrigida pelo cliente: ${o.numero}`]);
    const { comentariosExternosDaOs } = await import("@/lib/os/comentarios-externos-server");
    expect((await comentariosExternosDaOs("e1", o.id, { contatoId: "k1" }))[0]).toMatchObject({ texto: "Sala 21", meu: true, editadoEm: expect.any(String) });
    // igual: nada muda; vazio: recusa
    expect((await corrigir(c.id, "Sala 21")).status).toBe(200);
    expect(await historico(o.id)).toHaveLength(1);
    expect((await corrigir(c.id, "  ")).status).toBe(400);
    // passou do prazo; do escritório; de outro contato
    expect((await corrigir((await nova({ criadoEm: haMin(15.1) })).id, "x")).status).toBe(409);
    expect((await corrigir((await nova({ doCliente: false, contatoClienteId: null, usuarioId: "uA" })).id, "x")).status).toBe(403);
    contato("k2"); expect((await corrigir(c.id, "x")).status).toBe(403);
    contato("k1", "c2"); expect((await corrigir(c.id, "x")).status).toBe(404);
  });

  it("pedido: em conferência, o cliente retira; os serviços seguem aguardando, o histórico registra e a empresa é avisada", async () => {
    const o = await os({ status: "CONCLUIDA" });
    const pedido = (extra: object = {}) => prisma.pedidoCliente.create({ data: { empresaId: "e1", clienteId: "c1", numero: `PO-${++n}`, data: new Date(), origem: "PORTAL", situacao: "CONFERIR", osPropostas: [o.id], ...extra } });
    const p = await pedido();
    expect((await chamar(R.pedido, "DELETE", { id: p.id })).status).toBe(200);
    expect((await prisma.pedidoCliente.findUnique({ where: { id: p.id } })).situacao).toBe("RETIRADO");
    expect(await historico(o.id)).toEqual([`Pedido de compra do portal retirado pelo cliente | nº ${p.numero} · por Paula Souza`]);
    expect((await prisma.ordemServico.findUnique({ where: { id: o.id } })).pedidoClienteId ?? null).toBeNull();
    expect(await avisos()).toEqual([`uA|Pedido retirado pelo cliente: nº ${p.numero}`]);
    // dois cliques: o segundo não repete nada
    expect((await chamar(R.pedido, "DELETE", { id: p.id })).status).toBe(200);
    expect(await historico(o.id)).toHaveLength(1);
    // o escritório não confirma o retirado
    const srv = await import("@/lib/pedido-cliente/server");
    expect(await (srv as any).recusarPedidoDoPortal({ empresaId: "e1", usuarioId: "uA", pedidoId: p.id, motivo: "motivo" }).catch(() => ({ ok: false }))).toMatchObject({ ok: false });
    // já conferido, do escritório ou de outro cliente
    expect((await chamar(R.pedido, "DELETE", { id: (await pedido({ situacao: "CONFIRMADO" })).id })).status).toBe(409);
    expect((await chamar(R.pedido, "DELETE", { id: (await pedido({ origem: "ESCRITORIO" })).id })).status).toBe(404);
    const outro = await pedido();
    contato("k1", "c2"); expect([403, 404]).toContain((await chamar(R.pedido, "DELETE", { id: outro.id })).status);
    expect((await prisma.pedidoCliente.findUnique({ where: { id: outro.id } })).situacao).toBe("CONFERIR");
  });

  /* ───────── 2. chat ───────── */

  it("chat: o autor apaga em até 15 minutos; o texto e a foto saem, a citação mostra Mensagem apagada e a conversa atualiza", async () => {
    const o = await os();
    const msg = (extra: object = {}) => prisma.osComentario.create({ data: { empresaId: "e1", ordemServicoId: o.id, usuarioId: "uA", autorNome: "Ana", origem: "ESCRITORIO", texto: "O preço é 900", paraUsuarioId: "uT", criadoEm: haMin(14), ...extra } });
    const m = await msg({ foto: { create: { empresaId: "e1", tipo: "image/png", tamanho: 3, conteudo: "data:image/png;base64,AAAA", miniatura: "data:image/png;base64,AAAA" } } });
    const resposta = await msg({ usuarioId: "uT", origem: "APP", autorNome: "Técnico", texto: "Certo", paraUsuarioId: null, respostaAId: m.id, criadoEm: haMin(5) });
    await prisma.pushEnvio.create({ data: { empresaId: "e1", usuarioId: "uT", tipo: "OS_COMENTARIO", chave: `comentario:${m.id}`, titulo: "Ana", corpo: "O preço é 900", url: "/x" } });
    const r = await chamar(R.chatEsc, "DELETE", { comentarioId: m.id });
    expect(r).toMatchObject({ status: 200, json: { mensagem: { texto: "Mensagem apagada", apagada: true } } });
    expect(await prisma.osComentario.findUnique({ where: { id: m.id }, include: { foto: true } })).toMatchObject({ texto: "Mensagem apagada", foto: null, apagadaEm: expect.any(Date) });
    // O aviso dela no sino também deixa de mostrar o texto e de contar
    expect(await prisma.pushEnvio.findFirst({ where: { chave: `comentario:${m.id}` } })).toMatchObject({ corpo: "Mensagem apagada", lidoEm: expect.any(Date) });
    expect((await historico(o.id)).join()).toMatch(/Mensagem do chat apagada/);
    expect(JSON.stringify(await historico(o.id))).not.toContain("O preço");
    // o técnico apaga a dele pelo app, e a citação da apagada não traz o texto
    tecnico();
    const doApp = await chamar(R.chatApp, "DELETE", { comentarioId: resposta.id });
    expect(doApp).toMatchObject({ status: 200, json: { mensagem: { apagada: true } } });
    expect(JSON.stringify(doApp.json)).not.toContain("O preço");
    // repetir não dá erro nem grava outra linha
    expect((await chamar(R.chatApp, "DELETE", { comentarioId: resposta.id })).status).toBe(200);
    expect(await historico(o.id)).toHaveLength(2);
  });

  it("chat: a foto que está no relatório segura a mensagem", async () => {
    const o = await os();
    const m = await prisma.osComentario.create({ data: { empresaId: "e1", ordemServicoId: o.id, usuarioId: "uA", autorNome: "Ana", origem: "ESCRITORIO", texto: "Foto do dreno",
      foto: { create: { empresaId: "e1", tipo: "image/png", tamanho: 3, conteudo: "data:image/png;base64,AAAA", miniatura: "data:image/png;base64,AAAA", noRelatorio: true } } } });
    expect(await chamar(R.chatEsc, "DELETE", { comentarioId: m.id })).toMatchObject({ status: 409, json: { erro: expect.stringMatching(/relatório/) } });
    expect(await prisma.osComentario.findUnique({ where: { id: m.id }, include: { foto: true } })).toMatchObject({ texto: "Foto do dreno", apagadaEm: null, foto: { noRelatorio: true } });
  });

  it("chat: depois de 15 minutos, a de outra pessoa e a de outra empresa ficam", async () => {
    const o = await os();
    const msg = (extra: object = {}) => prisma.osComentario.create({ data: { empresaId: "e1", ordemServicoId: o.id, usuarioId: "uA", autorNome: "Ana", origem: "ESCRITORIO", texto: "Fica", criadoEm: new Date(), ...extra } });
    const velha = await msg({ criadoEm: haMin(15.1) }), nova = await msg();
    expect((await chamar(R.chatEsc, "DELETE", { comentarioId: velha.id })).status).toBe(409);
    escritorio("uC"); expect((await chamar(R.chatEsc, "DELETE", { comentarioId: nova.id })).status).toBe(404);
    escritorio("uB", "e2"); expect((await chamar(R.chatEsc, "DELETE", { comentarioId: nova.id })).status).toBe(404);
    expect(await prisma.osComentario.count({ where: { ordemServicoId: o.id, texto: "Fica" } })).toBe(2);
  });

  /* ───────── 3. despesa de campo ───────── */

  const despesa = (extra: object = {}) => prisma.despesaCampo.create({ data: {
    empresaId: "e1", tecnicoId: "tA", usuarioId: "uT", categoria: "COMBUSTIVEL", valor: 100, data: diaCivilDeChave(chaveHojeBR())!, pagamento: "PROPRIO", clientId: `d-${++n}`, foto: { create: { conteudo: "data:image/png;base64,AAAA" } }, ...extra,
  } });
  const corrigir = (id: string, valor: number, categoria = "COMBUSTIVEL", motivo = "Cupom diz outro valor") => chamar(R.corrigir, "POST", { id }, { valor, categoria, motivo });

  it("despesa a aprovar: corrige valor e categoria; o original e o motivo ficam no histórico e o técnico é avisado", async () => {
    const d = await despesa();
    expect((await corrigir(d.id, 80.5, "PEDAGIO")).status).toBe(200);
    const g = await prisma.despesaCampo.findUnique({ where: { id: d.id } });
    expect([Number(g.valor), g.categoria, g.status]).toEqual([80.5, "PEDAGIO", "PENDENTE"]);
    const [h] = await prisma.despesaCampoHistorico.findMany({ where: { despesaId: d.id } });
    expect(h).toMatchObject({ acao: "CORRIGIDA", usuarioId: "uA" });
    expect(h.detalhes.replace(/\u00a0/g, " ")).toMatch(/Tipo: .+ → Pedágio · Valor: R\$ 100,00 → R\$ 80,50 · Motivo: Cupom diz outro valor/);
    expect(await avisos()).toEqual(["uT|Despesa corrigida pelo escritório"]);
    const { listarDespesas } = await import("@/lib/execucao/despesas");
    expect((await listarDespesas("e1", { status: "PENDENTE" })).find((x) => x.id === d.id)).toMatchObject({ valor: 80.5, podeCorrigir: true, correcoes: [], correcoesEscritorio: [{ quem: "Ana" }] });
    // sem mudança, sem motivo, outra empresa, técnico
    expect((await corrigir(d.id, 80.5, "PEDAGIO")).status).toBe(400);
    expect((await corrigir(d.id, 70, "PEDAGIO", " ")).status).toBe(400);
    escritorio("uB", "e2"); expect((await corrigir(d.id, 70)).status).toBe(404);
    tecnico(); expect((await corrigir(d.id, 70)).status).toBe(403);
  });

  it("despesa aprovada do bolso: a conta do reembolso acompanha até ser paga; paga, recusa sem mudar nada", async () => {
    const [a, b] = [await despesa(), await despesa({ valor: 50 })];
    for (const d of [a, b]) expect((await chamar(R.aprovar, "POST", { id: d.id }, {})).status).toBe(200);
    const contaDe = async (id: string) => prisma.contaPagar.findUnique({ where: { id: (await prisma.despesaCampo.findUnique({ where: { id } })).reembolsoContaId } });
    const antes = await contaDe(a.id);
    const soma = Number(antes.valorTotal);
    expect((await corrigir(a.id, 80)).status).toBe(200);
    const depois = await contaDe(a.id);
    expect([Number(depois.valorTotal), Number(depois.saldoRestante)]).toEqual([soma - 20, soma - 20]);
    expect((await chamar(R.pagar, "POST", { id: depois.id }, { valor: Number(depois.valorTotal), dataPagamento: chaveHojeBR(), contaBancariaId: "cb" })).status).toBeLessThan(300);
    expect(await corrigir(a.id, 10)).toMatchObject({ status: 409, json: { erro: expect.stringMatching(/já foi paga/) } });
    expect(Number((await prisma.despesaCampo.findUnique({ where: { id: a.id } })).valor)).toBe(80);
    expect(await prisma.despesaCampoHistorico.count({ where: { despesaId: a.id, acao: "CORRIGIDA" } })).toBe(1);
  });

  it("despesa paga pela empresa já aprovada e despesa recusada não são corrigidas", async () => {
    const e = await despesa({ pagamento: "EMPRESA", pagamentoMeio: "DINHEIRO" });
    expect((await chamar(R.aprovar, "POST", { id: e.id }, { contaBancariaId: "cb" })).status).toBe(200);
    expect((await corrigir(e.id, 10)).status).toBe(409);
    expect((await corrigir((await despesa({ status: "RECUSADA" })).id, 10)).status).toBe(409);
  });
});
