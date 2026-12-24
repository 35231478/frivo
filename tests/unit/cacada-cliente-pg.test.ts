/**
 * CAÇADA DO CLIENTE (rodada 5) — o que o cliente faz pelo link, pelo portal e pelo QR, com a resposta perdida no caminho,
 * pelas rotas reais num PostgreSQL real: nada duplica, a segunda tentativa diz o que já aconteceu, e a empresa é avisada.
 *   PG_TESTE_URL="postgresql://frivo:frivo@localhost:5432/postgres" npx vitest run tests/unit/cacada-cliente-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";
import { armazenamentoEmMemoria } from "@/lib/arquivos/memoria";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_cacada_cliente_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => null) }));
const portal = vi.hoisted(() => ({ sessao: null as any }));
vi.mock("@/lib/auth-portal", () => ({ getPortalSession: vi.fn(async () => portal.sessao) }));
const envios = vi.hoisted(() => [] as { tipo: string; alcance: string; chave: string; mensagem: any }[]);
vi.mock("@/lib/push/servidor", async (orig) => ({ ...(await orig<object>()), usuariosComAparelho: async () => ["uGestor"], usuariosDaEmpresa: async () => ["uGestor"], enviarPush: async (p: any) => { envios.push(p); return null; } }));
vi.mock("next/server", async (orig) => ({ ...(await orig<object>()), after: (fn: () => unknown) => { pendentes.push(Promise.resolve(fn())); } }));
const pendentes = vi.hoisted(() => [] as Promise<unknown>[]);
vi.setConfig({ testTimeout: 90_000 });

const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
const assinatura = { nome: "Paula Souza", cpf: "529.982.247-25", assinaturaUrl: PNG };
const foto = (nome = "ar.png") => ({ nome, tipo: "image/png", tamanho: 68, conteudo: PNG });

const ROTAS: Record<string, () => Promise<any>> = {
  "publico/orcamentos/[token]/aprovar": () => import("@/app/api/publico/orcamentos/[token]/aprovar/route"),
  "publico/orcamentos/[token]/recusar": () => import("@/app/api/publico/orcamentos/[token]/recusar/route"),
  "publico/medicoes/[token]/aprovar": () => import("@/app/api/publico/medicoes/[token]/aprovar/route"),
  "publico/relatorios/[token]/aprovar": () => import("@/app/api/publico/relatorios/[token]/aprovar/route"),
  "portal/chamados": () => import("@/app/api/portal/chamados/route"),
  "portal/chamados/[id]/comentarios": () => import("@/app/api/portal/chamados/[id]/comentarios/route"),
  "portal/reclamacoes": () => import("@/app/api/portal/reclamacoes/route"),
  "portal/definir-senha": () => import("@/app/api/portal/definir-senha/route"),
  "qr/[token]/chamado": () => import("@/app/api/qr/[token]/chamado/route"),
};

describe.skipIf(!URL_PG)("O cliente com a resposta perdida (PostgreSQL real)", () => {
  let prisma: any;
  const chamar = async (rota: string, params: Record<string, string>, corpo: unknown, metodo = "POST") => {
    const m = await ROTAS[rota]();
    const req = corpo instanceof FormData ? new NextRequest("http://x/api", { method: metodo, body: corpo }) : new NextRequest("http://x/api", { method: metodo, body: JSON.stringify(corpo) });
    const r = await m[metodo](req, { params: Promise.resolve(params) });
    await Promise.all(pendentes.splice(0));
    return { status: r.status, json: await r.json() };
  };
  const contato = (extra: Record<string, unknown> = {}) => ({ user: { id: "k1", name: "Paula Souza", clienteId: "c1", clienteNome: "Escola Modelo", empresaId: "e1", papel: "ADMINISTRADOR", permissoes: { verOS: true, abrirChamados: true }, ...extra } });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Total", cnpj: "12.345.678/0001-90", email: "e@x.com" } });
    await prisma.usuario.create({ data: { id: "uGestor", empresaId: "e1", nome: "Gabi", email: "g@x.com", senha: "x", role: "ADMIN" } });
    await prisma.cliente.createMany({ data: [{ id: "c1", empresaId: "e1", nome: "Escola Modelo", cpfCnpj: "11222333000181", portalAtivo: true }, { id: "c2", empresaId: "e1", nome: "Outro", cpfCnpj: "22333444000181", portalAtivo: true }] });
    await prisma.unidade.createMany({ data: [{ id: "un1", empresaId: "e1", clienteId: "c1", nome: "Matriz" }, { id: "un2", empresaId: "e1", clienteId: "c1", nome: "Filial" }] });
    await prisma.equipamento.create({ data: { id: "eq1", empresaId: "e1", unidadeId: "un1", nome: "Split recepção", tipo: "AR_CONDICIONADO_SPLIT", marca: "Gree", modelo: "G1" } });
    await prisma.qrcode.create({ data: { id: "qr1", empresaId: "e1", equipamentoId: "eq1", codigo: "QR-1", tokenPublico: "tokqr", ativo: true } });
    await prisma.contatoCliente.createMany({ data: [{ id: "k1", empresaId: "e1", clienteId: "c1", nome: "Paula Souza", email: "paula@escola.ficticio" }, { id: "k2", empresaId: "e1", clienteId: "c1", nome: "Rui Lima", email: "rui@escola.ficticio" }] });
  }, 180_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });
  beforeEach(async () => { envios.length = 0; portal.sessao = contato(); await prisma.tentativaAcesso?.deleteMany?.({}); });

  /* ───────── aprovar e recusar ───────── */
  const orcamento = (status = "ENVIADO") => prisma.orcamento.create({ data: { empresaId: "e1", clienteId: "c1", codigo: `ORC-${Math.random().toString(36).slice(2, 8)}`, nome: "Limpeza", status, validadeEm: new Date(Date.now() + 5 * 86_400_000), tokenPublico: `t${Math.random().toString(36).slice(2)}`, criadoPorId: "uGestor" } });
  it("orçamento: o segundo envio diz que já foi aprovado (ou recusado), sem repetir nada", async () => {
    const o = await orcamento();
    expect((await chamar("publico/orcamentos/[token]/aprovar", { token: o.tokenPublico }, assinatura)).status).toBe(200);
    expect(await chamar("publico/orcamentos/[token]/aprovar", { token: o.tokenPublico }, assinatura)).toEqual({ status: 409, json: { erro: "Este orçamento já foi aprovado.", jaRespondido: true } });
    expect(await chamar("publico/orcamentos/[token]/recusar", { token: o.tokenPublico }, { nome: "Paula", motivo: "Preço alto" })).toMatchObject({ status: 409, json: { jaRespondido: true } });
    expect(await prisma.orcamentoEvento.count({ where: { orcamentoId: o.id, tipo: "APROVADO" } })).toBe(1);
    const r = await orcamento();
    await chamar("publico/orcamentos/[token]/recusar", { token: r.tokenPublico }, { nome: "Paula", motivo: "Preço alto" });
    expect((await chamar("publico/orcamentos/[token]/aprovar", { token: r.tokenPublico }, assinatura)).json.erro).toBe("Este orçamento já foi recusado.");
    const c = await orcamento("CANCELADO");
    expect(await chamar("publico/orcamentos/[token]/aprovar", { token: c.tokenPublico }, assinatura)).toMatchObject({ status: 400, json: { erro: "Este orçamento não está aberto para aprovação. Fale com a empresa." } });
  });

  it("fatura: a empresa recebe o aviso com cliente, valor e quem aprovou; o segundo envio diz que já foi aprovada; o sino mostra", async () => {
    // O link do e-mail, sem a sessão do portal (com a sessão de um contato sem "Aprovar faturas", o link recusa: P4-1)
    portal.sessao = null;
    const m = await prisma.medicao.create({ data: { empresaId: "e1", clienteId: "c1", numero: "MED-0007", tipo: "FATURA_UNICA", status: "AGUARDANDO_APROVACAO", valorTotal: 360, valorLiquido: 360, tokenPublico: "tokmed", linkEnviadoEm: new Date() } });
    const { contarSino } = await import("@/lib/alertas/sino-server");
    const quem = { id: "uGestor", empresaId: "e1", role: "ADMIN", permissoes: permissoesTotais() };
    const sino = async () => { const c = (await contarSino({ empresaId: "e1", usuarioId: "uGestor", escopo: { medicoes: true } as any, filtroTecnico: {} as any, quem: quem as any })) as any; return [c.faturasAprovadas, c.faturaAprovadaId]; };
    expect(await sino()).toEqual([0, null]);
    expect((await chamar("publico/medicoes/[token]/aprovar", { token: "tokmed" }, assinatura)).status).toBe(200);
    expect(envios).toHaveLength(1);
    expect(envios[0]).toMatchObject({ tipo: "FATURA_APROVADA", alcance: "escritorio", chave: `fatura-aprovada:${m.id}`, mensagem: { url: `/financeiro/faturas/${m.id}` } });
    expect(envios[0].mensagem.corpo.replace(/\s/g, " ")).toBe("Escola Modelo · R$ 360,00 · por Paula Souza");
    expect(await chamar("publico/medicoes/[token]/aprovar", { token: "tokmed" }, assinatura)).toEqual({ status: 409, json: { erro: "Esta fatura já foi aprovada. Atualize a página.", jaRespondido: true } });
    expect(envios).toHaveLength(1);
    expect(await prisma.contaReceber.count({ where: { medicaoId: m.id } })).toBe(1);
    expect(await sino()).toEqual([1, m.id]);
    await prisma.medicao.update({ where: { id: m.id }, data: { status: "NF_EMITIDA" } }); // a nota saiu: o aviso some
    expect(await sino()).toEqual([0, null]);
  });

  it("relatório: aprovar avisa o escritório e deixa a linha no Histórico da OS", async () => {
    await prisma.ordemServico.create({ data: { id: "osRel", empresaId: "e1", clienteId: "c1", numero: "OS-900", descricao: "x", status: "CONCLUIDA", criadoPorId: "uGestor" } });
    await prisma.relatorioOs.create({ data: { id: "rel1", empresaId: "e1", ordemServicoId: "osRel", tokenPublico: "tokrel", numero: "REL-1", mesReferencia: 7, anoReferencia: 2026 } });
    expect((await chamar("publico/relatorios/[token]/aprovar", { token: "tokrel" }, assinatura)).status).toBe(200);
    expect(envios.map((e) => [e.tipo, e.mensagem.titulo])).toContainEqual(["ACEITE", "Relatório aprovado: OS-900"]);
    // Quem só vê as próprias OS não recebe o aviso das outras: o envio confere pelo registro
    expect(envios.find((e) => e.chave === "relatorio-aprovado:rel1")).toMatchObject({ registro: { tipo: "ordem", id: "osRel" } });
    expect(await prisma.osHistorico.findFirst({ where: { ordemServicoId: "osRel", acao: "Relatório aprovado pelo cliente" } })).toMatchObject({ detalhes: "Paula Souza" });
    expect(await chamar("publico/relatorios/[token]/aprovar", { token: "tokrel" }, assinatura)).toMatchObject({ status: 409, json: { jaRespondido: true } });
  });

  /* ───────── chamado, resposta, reclamação, QR ───────── */
  it("chamado do portal: reenviar (e tocar duas vezes juntas) devolve o mesmo; outro local ou outro contato abre outro", async () => {
    const corpo = { unidadeId: "un1", descricao: "Ar parado na recepção", urgencia: "NORMAL", fotos: [foto()] };
    const a = await chamar("portal/chamados", {}, corpo);
    expect(a.status, JSON.stringify(a.json)).toBe(201);
    expect(await chamar("portal/chamados", {}, corpo)).toEqual({ status: 200, json: { id: a.json.id, chamadoNumero: a.json.chamadoNumero, repetido: true } });
    const juntos = await Promise.all([1, 2, 3].map(() => chamar("portal/chamados", {}, { ...corpo, descricao: "Vazando na sala 2" })));
    expect(new Set(juntos.map((j) => j.json.id)).size).toBe(1);
    expect(juntos.map((j) => j.status).sort()).toEqual([200, 200, 201]);
    expect((await chamar("portal/chamados", {}, { ...corpo, unidadeId: "un2" })).status).toBe(201);
    expect((await chamar("portal/chamados", {}, { ...corpo, fotos: [foto(), foto("outra.png")] })).status).toBe(201); // foto a mais: outro pedido
    portal.sessao = contato({ id: "k2", name: "Rui Lima" });
    expect((await chamar("portal/chamados", {}, corpo)).status).toBe(201);
    // passou da janela: o mesmo texto é um chamado novo
    await prisma.ordemServico.updateMany({ where: { contatoOrigemId: "k2" }, data: { criadoEm: new Date(Date.now() - 11 * 60_000) } });
    expect((await chamar("portal/chamados", {}, corpo)).status).toBe(201);
  });

  it("resposta no chamado: a repetida não entra de novo; depois da resposta da equipe, o mesmo texto entra", async () => {
    await prisma.ordemServico.create({ data: { id: "osR", empresaId: "e1", clienteId: "c1", numero: "OS-R901", descricao: "x", status: "AGENDADA", criadoPorId: "uGestor" } });
    const mandar = () => { const f = new FormData(); f.set("texto", "Pode vir"); return chamar("portal/chamados/[id]/comentarios", { id: "osR" }, f); };
    const a = await mandar(), b = await mandar();
    expect([a.status, b.status, b.json.repetido, b.json.comentario.id === a.json.comentario.id]).toEqual([201, 200, true, true]);
    expect(envios.filter((e) => e.chave.startsWith("portal-resposta"))).toHaveLength(1);
    await prisma.osComentarioExterno.create({ data: { empresaId: "e1", ordemServicoId: "osR", usuarioId: "uGestor", autorNome: "Gabi", texto: "Confirma?" } });
    expect((await mandar()).status).toBe(201);
  });

  it("reclamação: a repetida devolve a mesma, e o erro de digitação não gasta o limite", async () => {
    const corpo = { unidadeId: "un1", descricao: "Técnico não apareceu" };
    const a = await chamar("portal/reclamacoes", {}, corpo);
    expect(a.status, JSON.stringify(a.json)).toBe(201);
    expect(await chamar("portal/reclamacoes", {}, corpo)).toEqual({ status: 200, json: { id: a.json.id, repetido: true } });
    for (let i = 0; i < 16; i++) expect((await chamar("portal/reclamacoes", {}, { descricao: "x" })).status).toBe(400);
    expect((await chamar("portal/reclamacoes", {}, { ...corpo, descricao: "Barulho de noite" })).status).toBe(201);
  });

  it("QR Code: a empresa recebe o aviso e o segundo envio devolve o mesmo protocolo", async () => {
    portal.sessao = null;
    const corpo = { tipo: "CHAMADO", nome: "Zelador José", telefone: "11999990000", descricao: "Pingando na recepção", fotos: [] };
    const a = await chamar("qr/[token]/chamado", { token: "tokqr" }, corpo);
    expect(a.status, JSON.stringify(a.json)).toBe(201);
    expect(envios.map((e) => [e.tipo, e.mensagem.titulo])).toEqual([["SOLICITACAO_PORTAL", `Chamado novo pelo QR Code: ${a.json.chamadoNumero}`]]);
    expect(await chamar("qr/[token]/chamado", { token: "tokqr" }, corpo)).toEqual({ status: 200, json: { chamadoNumero: a.json.chamadoNumero, repetido: true } });
    expect(envios).toHaveLength(1);
  });

  it("senha pelo convite: o segundo toque com a mesma senha confirma; com outra, o link já foi usado", async () => {
    const { gerarTokenSenhaPortal } = await import("@/lib/portal/recuperacao");
    await prisma.contatoCliente.update({ where: { id: "k1" }, data: { senha: "sem-senha" } });
    process.env.AUTH_SECRET ??= "segredo-de-teste";
    const token = gerarTokenSenhaPortal({ id: "k1", senha: "sem-senha", email: "paula@escola.ficticio" }, Date.now(), true);
    expect((await chamar("portal/definir-senha", {}, { token, senha: "Senha2026a" })).status).toBe(200);
    expect((await chamar("portal/definir-senha", {}, { token, senha: "Senha2026a" })).status).toBe(200);
    expect((await chamar("portal/definir-senha", {}, { token, senha: "Outra2026b" })).status).toBe(400);
  });

  it("convite aberto com o portal de outro contato logado: a sessão do outro é encerrada neste aparelho", async () => {
    const { gerarTokenSenhaPortal } = await import("@/lib/portal/recuperacao");
    await prisma.contatoCliente.update({ where: { id: "k2" }, data: { senha: "sem-senha" } });
    const token = gerarTokenSenhaPortal({ id: "k2", senha: "sem-senha", email: "rui@escola.ficticio" }, Date.now(), true);
    const { POST } = await import("@/app/api/portal/definir-senha/route");
    const r = await POST(new NextRequest("http://x/api", { method: "POST", body: JSON.stringify({ token, senha: "Senha2026a" }), headers: { cookie: "frivo.portal-session-token=do-outro; tema=claro" } }));
    expect(r.status).toBe(200);
    expect(r.cookies.getAll().map((c) => [c.name, c.value, c.maxAge])).toEqual([["frivo.portal-session-token", "", 0]]);
  });

  /* ───────── vídeo ───────── */
  describe("vídeo do chamado", () => {
    const PARTE = 3 * 1024 * 1024;
    const bytes = (n: number, marca = "isom") => { const b = new Uint8Array(n).fill(7); b.set([0, 0, 0, 24, ...Buffer.from(`ftyp${marca}`)]); return b; };
    const parte = async (os: string, v: Uint8Array, n: number, partes: number, envio = "envio-0000-0000-0001") => {
      const { POST } = await import("@/app/api/portal/chamados/[id]/video/route");
      const r = await POST(new NextRequest(`http://x/api/v?envio=${envio}&parte=${n}&partes=${partes}&nome=ar.mp4`, { method: "POST", body: v.slice(n * PARTE, (n + 1) * PARTE) }), { params: Promise.resolve({ id: os }) });
      await Promise.all(pendentes.splice(0));
      return { status: r.status, json: await r.json() };
    };
    let guarda: ReturnType<typeof armazenamentoEmMemoria>;
    beforeAll(async () => {
      await prisma.ordemServico.createMany({ data: [
        { id: "osV", empresaId: "e1", clienteId: "c1", unidadeId: "un1", numero: "OS-910", descricao: "x", status: "AGENDADA", criadoPorId: "uGestor" },
        { id: "osOutro", empresaId: "e1", clienteId: "c2", numero: "OS-911", descricao: "x", status: "AGENDADA", criadoPorId: "uGestor" },
        { id: "osFilial", empresaId: "e1", clienteId: "c1", unidadeId: "un2", numero: "OS-912", descricao: "x", status: "AGENDADA", criadoPorId: "uGestor" },
        { id: "osCanc", empresaId: "e1", clienteId: "c1", numero: "OS-913", descricao: "x", status: "CANCELADA", criadoPorId: "uGestor" },
      ] });
    });
    beforeEach(async () => { await prisma.portalVideoEnvio.deleteMany(); await prisma.configuracao.deleteMany({ where: { empresaId: "e1" } }); guarda = armazenamentoEmMemoria(); (await import("@/lib/arquivos/armazenamento")).definirArmazenamento(guarda); });
    afterAll(async () => { (await import("@/lib/arquivos/armazenamento")).definirArmazenamento(undefined); });

    it("em partes, com parte e fim repetidos: um anexo só, as partes somem, a empresa é avisada e o cliente assiste", async () => {
      const v = bytes(PARTE + 5000);
      expect((await parte("osV", v, 0, 2)).json).toEqual({ recebida: 0 });
      expect((await parte("osV", v, 0, 2)).json).toEqual({ recebida: 0 });
      const fim = await parte("osV", v, 1, 2);
      expect(fim.status, JSON.stringify(fim.json)).toBe(201);
      expect(await parte("osV", v, 1, 2)).toEqual({ status: 200, json: { id: fim.json.id, repetido: true } });
      const a = await prisma.osAnexo.findMany({ where: { ordemServicoId: "osV" } });
      expect(a).toHaveLength(1);
      expect(a[0]).toMatchObject({ tipo: "video/mp4", tamanho: v.length, nome: "ar.mp4", conteudo: "", legenda: "Vídeo enviado por Paula Souza" });
      expect([...guarda.arquivos.keys()]).toEqual([a[0].chaveArquivo]);
      expect(Buffer.from(guarda.arquivos.get(a[0].chaveArquivo)!.bytes).equals(Buffer.from(v))).toBe(true);
      expect(envios.map((e) => e.mensagem.corpo)).toEqual(["Escola Modelo · Enviou um vídeo"]);
      expect(await prisma.osComentarioExterno.findMany({ where: { ordemServicoId: "osV" }, select: { texto: true, doCliente: true } })).toEqual([{ texto: "Enviou um vídeo.", doCliente: true }]);
      const { GET } = await import("@/app/api/portal/chamados/[id]/video/route");
      const ver = (os: string, id: string) => GET(new NextRequest(`http://x/api/v?anexo=${id}`), { params: Promise.resolve({ id: os }) });
      expect((await ver("osV", a[0].id)).status).toBe(302);
      const interno = await prisma.osAnexo.create({ data: { ordemServicoId: "osV", nome: "interno.mp4", tipo: "video/mp4", tamanho: 1, conteudo: "" } });
      expect((await ver("osV", interno.id)).status).toBe(404);
    });
    const limites = (portalVideosPorChamado: number, portalVideosPorDia: number) =>
      prisma.configuracao.upsert({ where: { empresaId: "e1" }, create: { empresaId: "e1", portalVideosPorChamado, portalVideosPorDia }, update: { portalVideosPorChamado, portalVideosPorDia } });
    const novaOs = (id: string, clienteId = "c1") => prisma.ordemServico.create({ data: { id, empresaId: "e1", clienteId, unidadeId: clienteId === "c1" ? "un1" : null, numero: id, descricao: "x", status: "AGENDADA", criadoPorId: "uGestor" } });
    const n = (i: number) => `envio-limite-${String(i).padStart(6, "0")}`;
    it("limite por chamado: conta os prontos e o que está pela metade; o parado libera a vaga depois de uma hora", async () => {
      await novaOs("osL1"); await limites(2, 50);
      const curto = bytes(500), longo = bytes(PARTE + 500);
      expect((await parte("osL1", curto, 0, 1, n(1))).status).toBe(201);
      expect((await parte("osL1", longo, 0, 2, n(2))).status).toBe(200);
      const cheio = await parte("osL1", curto, 0, 1, n(3));
      expect(cheio).toMatchObject({ status: 429, json: { erro: expect.stringContaining("2 vídeos por chamado") } });
      // O que já tinha a vaga recomeça e termina
      expect((await parte("osL1", longo, 0, 2, n(2))).status).toBe(200);
      await prisma.portalVideoEnvio.updateMany({ where: { clientId: { endsWith: n(2) } }, data: { criadoEm: new Date(Date.now() - 2 * 3_600_000) } });
      expect((await parte("osL1", curto, 0, 1, n(3))).status).toBe(201);
      expect((await parte("osL1", curto, 0, 1, n(4))).status).toBe(429);
      expect(await prisma.osAnexo.count({ where: { ordemServicoId: "osL1" } })).toBe(2);
    });
    it("limite por dia: soma os chamados do cliente e os envios que não terminam; o outro cliente e o dia seguinte têm o próprio", async () => {
      await novaOs("osD1"); await novaOs("osD2"); await novaOs("osD3", "c2"); await limites(50, 2);
      const longo = bytes(PARTE + 500);
      expect((await parte("osD1", longo, 0, 2, n(11))).status).toBe(200);
      expect((await parte("osD2", longo, 0, 2, n(12))).status).toBe(200);
      expect(await parte("osD2", longo, 0, 2, n(13))).toMatchObject({ status: 429, json: { erro: expect.stringContaining("por dia") } });
      // Outro contato do mesmo cliente não abre outra conta
      portal.sessao = contato({ id: "k2", name: "Rui Lima" });
      expect((await parte("osD1", longo, 0, 2, n(14))).status).toBe(429);
      portal.sessao = contato({ clienteId: "c2", clienteNome: "Outro" });
      expect((await parte("osD3", longo, 0, 2, n(15))).status).toBe(200);
      portal.sessao = contato();
      await prisma.portalVideoEnvio.updateMany({ where: { clienteId: "c1" }, data: { criadoEm: new Date(Date.now() - 25 * 3_600_000) } });
      expect((await parte("osD2", longo, 0, 2, n(16))).status).toBe(200);
    });
    it("parte sem o começo, com outro total ou de envio vencido não é guardada", async () => {
      await novaOs("osP1");
      const longo = bytes(2 * PARTE + 500);
      expect(await parte("osP1", longo, 1, 3, n(21))).toMatchObject({ status: 409, json: { recomecar: true } });
      expect(guarda.arquivos.size).toBe(0);
      expect((await parte("osP1", longo, 0, 3, n(21))).status).toBe(200);
      expect((await parte("osP1", longo, 1, 4, n(21))).status).toBe(409);
      expect((await parte("osP1", longo, 1, 3, n(21))).status).toBe(200);
      await prisma.portalVideoEnvio.updateMany({ data: { criadoEm: new Date(Date.now() - 25 * 3_600_000) } });
      expect((await parte("osP1", longo, 2, 3, n(21))).status).toBe(409);
      expect(guarda.arquivos.size).toBe(2);
    });
    it("oito envios ao mesmo tempo não passam do limite", async () => {
      await novaOs("osC1"); await limites(3, 50);
      const r = await Promise.all(Array.from({ length: 8 }, (_, i) => parte("osC1", bytes(PARTE + 500), 0, 2, n(30 + i))));
      expect(r.filter((x) => x.status === 200)).toHaveLength(3);
      expect(r.filter((x) => x.status === 429)).toHaveLength(5);
    });
    it("falta uma parte: pede para recomeçar; não é vídeo: recusa; chamado de outro cliente, de outro local ou cancelado: não entra", async () => {
      const v = bytes(PARTE + 10);
      expect(await parte("osV", v, 1, 2, "envio-0000-0000-0002")).toMatchObject({ status: 409, json: { recomecar: true } });
      expect((await parte("osV", new Uint8Array(Buffer.from("<html>nada de vídeo aqui</html>")), 0, 1, "envio-0000-0000-0003")).status).toBe(400);
      expect((await parte("osOutro", v, 0, 2)).status).toBe(404);
      expect((await parte("osCanc", v, 0, 2)).status).toBe(409);
      expect((await parte("osV", v, 0, 50)).status).toBe(413);
      portal.sessao = contato({ id: "k2", papel: "LOCAL", locais: ["un1"], unidadeIds: ["un1"] });
      const { locaisDoContato } = await import("@/lib/portal/escopo-local");
      expect(locaisDoContato(portal.sessao.user)).toEqual(["un1"]);
      expect((await parte("osFilial", v, 0, 2)).status).toBe(404);
    });
    it("sem o armazenamento: diz que vídeo não é aceito, sem gravar no banco", async () => {
      (await import("@/lib/arquivos/armazenamento")).definirArmazenamento(null);
      expect(await parte("osV", bytes(100), 0, 1, "envio-0000-0000-0004")).toEqual({ status: 409, json: { erro: "Vídeo não é aceito aqui. Envie fotos do problema." } });
    });
  });
});
