/**
 * Relatório do jeito do cliente, parte 3 (PostgreSQL real): o modelo que exige responsável técnico só sai revisado e
 * assinado por ele. Link, impressão, PDF, aceite, envio (à mão e automático) e compartilhar esperam a assinatura.
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/frivo_teste npx vitest run tests/unit/relatorio-modelos-rt-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { renderToStaticMarkup } from "react-dom/server";
import { permissoesTotais } from "@/lib/permissoes";
import { MSG_AGUARDA_RT, MSG_RT_MUDOU, MSG_SEM_ASSINATURA_RT, MSG_SO_O_RT } from "@/lib/relatorio-os/revisao-rt";
import { dataUrl, PNG, textoDoPdf } from "./pmoc-pdf-util";

const m = vi.hoisted(() => ({ sessao: null as unknown, emails: [] as unknown[], push: [] as any[] }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => m.sessao) }));
vi.mock("@/lib/auth-portal", () => ({ getPortalSession: vi.fn(async () => null) }));
vi.mock("@/lib/email", async (o) => ({ ...(await o<object>()), emailConfigAtiva: vi.fn(async () => true), baseUrl: () => "https://teste.exemplo", enviarEmail: vi.fn(async (_: string, e: unknown) => { m.emails.push(e); return { ok: true }; }) }));
vi.mock("@/lib/push/servidor", async (o) => ({ ...(await o<object>()), enviarPush: vi.fn(async (p: any) => { m.push.push(p); return null; }) }));
vi.mock("@/lib/mensagens/horario", async (o) => ({ ...(await o<object>()), horarioDeMensagem: () => true }));
vi.mock("next/navigation", async (o) => ({ ...(await o<object>()), useRouter: () => ({ refresh() {}, push() {} }), usePathname: () => "/", useSearchParams: () => new URLSearchParams() }));

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_relrt_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000 });
/** Um PNG de verdade: a gravação da assinatura confere o arquivo */
const ASSINATURA = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABgAAAAKEAIAAABxm9V8AAAAf0lEQVQ4y82UMQ6AIAxFfz0BcAY4IpwBbgobMwx16KJhMEYU/9Q0bd5bWmJmZsZvsq0WWCRUXHHFpZ566iaYYAIREVFFRT2P8gvJNttsY4stNu21115YUktfZsbdCUJP8BOE5uJvC72NvxD6Hn8h9D1+DB1V5AgVFNSKFwQA2AH/5/RbeeVkeQAAAABJRU5ErkJggg==";
const dia = (h: number) => new Date(Date.UTC(2026, 11, 19, h));

describe.skipIf(!URL_PG)("Modelo que exige responsável técnico (PostgreSQL real)", () => {
  let prisma: any, token: string;
  const entrar = (quem: "ana" | "rt") => {
    m.sessao = { user: { id: quem === "rt" ? "urt" : "u1", empresaId: "e1", name: quem, email: `${quem}@x.com`, role: "USER", permissoes: permissoesTotais(), perfilNome: "Teste", tecnicoId: quem === "rt" ? "trt" : null } };
  };
  const props = { params: Promise.resolve({ id: "os1" }) };
  const aba = async () => (await (await import("@/app/api/ordens/[id]/relatorios/route")).GET(new NextRequest("http://localhost/x"), props)).json();
  const assinar = async (marca: string) => {
    const r = await (await import("@/app/api/ordens/[id]/relatorio-rt/route")).POST(new NextRequest("http://localhost/x", { method: "POST", body: JSON.stringify({ marca }) }), props);
    return { status: r.status, json: await r.json() };
  };
  const marca = async () => (await import("@/lib/relatorio-os/revisao-rt-server")).marcaDoConteudo("os1", "e1");
  const pagina = async (modulo: Promise<any>, p: object = { token }) => renderToStaticMarkup(await (await modulo).default({ params: Promise.resolve(p), searchParams: Promise.resolve({}) }));
  const link = () => pagina(import("@/app/(publico)/relatorio/os/[token]/page"));
  const pdf = async () => (await import("@/app/(publico)/relatorio/os/[token]/pdf/route")).GET(new NextRequest(`http://localhost/relatorio/os/${token}/pdf`), { params: Promise.resolve({ token }) });
  const ator = { empresaId: "e1", usuarioId: "u1" };
  const compartilhar = async () => (await import("@/lib/os/compartilhar-server")).linkDaOsNoServidor("e1", "os1");

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Exemplo", cnpj: "12.345.678/0001-90", email: "e1@x.com" } });
    await prisma.configuracao.create({ data: { empresaId: "e1" } });
    for (const [id, nome] of [["u1", "ana"], ["urt", "rt"]]) await prisma.usuario.create({ data: { id, empresaId: "e1", nome, email: `${nome}@x.com`, senha: "x" } });
    await prisma.tecnico.create({ data: { id: "t1", empresaId: "e1", nome: "Rafael Moura", cpf: "1", telefone: "1", email: "rafael@x.com" } });
    await prisma.tecnico.create({ data: { id: "trt", empresaId: "e1", nome: "Beatriz Lemos", cpf: "2", telefone: "1", email: "rt@x.com", tipo: "RESPONSAVEL_TECNICO", crea: "SP-506" } });
    const modelo = await prisma.relatorioModelo.create({ data: { empresaId: "e1", nome: "Com responsável técnico", assinatura: false, exigeRt: true } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Colégio Exemplo", tipoPessoa: "JURIDICA", relatorioModeloId: modelo.id } });
    await prisma.tipoOs.create({ data: { id: "tp1", empresaId: "e1", nome: "Preventiva" } });
    await prisma.ordemServico.create({ data: { id: "os1", empresaId: "e1", numero: "OS-1300", clienteId: "c1", tipoOsId: "tp1", criadoPorId: "u1", descricao: "Preventiva", status: "CONCLUIDA", dataConclusao: dia(14) } });
    await prisma.atividadeOs.create({ data: { id: "a1", empresaId: "e1", ordemServicoId: "os1", titulo: "Visita mensal", tipoOsId: "tp1", tecnicoId: "t1", status: "CONCLUIDA", iniciadaEm: dia(12), concluidaEm: dia(14), observacao: "Limpeza concluída." } });
    await (await import("@/lib/relatorio-server")).gerarRelatoriosDaOs("os1", "e1");
    token = (await prisma.relatorioOs.findFirst({ where: { ordemServicoId: "os1", escopo: "GERAL" } })).tokenPublico;
    entrar("ana");
  }, 120_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`]);
  });

  it("sem responsável técnico definido, a OS diz o que falta; definido, só ele assina", async () => {
    expect((await aba()).revisaoRt).toMatchObject({ situacao: "PENDENTE", assinar: false, texto: expect.stringContaining("Defina o da empresa") });
    await prisma.empresa.update({ where: { id: "e1" }, data: { responsavelTecnicoId: "trt" } });
    expect((await aba()).revisaoRt).toMatchObject({ assinar: false, texto: "Aguarda a revisão e a assinatura de Beatriz Lemos, responsável técnico." });
    // Sem ter como assinar (colaborador inativo ou sem usuário ativo), a OS diz o que conferir
    for (const [tabela, id] of [["tecnico", "trt"], ["usuario", "urt"]]) {
      await prisma[tabela].update({ where: { id }, data: { ativo: false } });
      expect((await aba()).revisaoRt.texto).toContain("sem usuário ativo para assinar");
      await prisma[tabela].update({ where: { id }, data: { ativo: true } });
    }
    expect(await assinar(await marca())).toEqual({ status: 403, json: { erro: MSG_SO_O_RT } });
    entrar("rt");
    expect((await aba()).revisaoRt.assinar).toBe(true);
    expect(await assinar(await marca())).toEqual({ status: 409, json: { erro: MSG_SEM_ASSINATURA_RT } });
    entrar("ana");
  });

  it("antes da assinatura, nada sai: link, impressão, PDF, aceite, compartilhar, copiar, enviar e aprovar", async () => {
    await prisma.osAceite.create({ data: { empresaId: "e1", ordemServicoId: "os1", token: "tk1", situacao: "PENDENTE" } });
    for (const html of [await link(), await pagina(import("@/app/(publico)/relatorio/os/[token]/imprimir/page")), await pagina(import("@/app/(publico)/relatorio/aceite/[token]/page"), { token: "tk1" })]) {
      expect(html).toContain("Relatório em revisão");
      expect(html).not.toContain("Limpeza concluída");
    }
    expect((await pdf()).status).toBe(409);
    expect(await compartilhar()).toEqual({ tipo: "nenhum", motivo: MSG_AGUARDA_RT });
    const envio = await import("@/lib/relatorio-envio/server");
    await expect(envio.linkDeCopiar(ator, "os1", "a1", "https://x")).rejects.toThrow(MSG_AGUARDA_RT);
    await expect(envio.enviarRelatorio(ator, "os1", "a1", { canal: "EMAIL", contatoIds: ["x"] } as never, "https://x")).rejects.toThrow(MSG_AGUARDA_RT);
    const aprovar = await import("@/app/api/publico/relatorios/[token]/aprovar/route");
    const corpo = JSON.stringify({ nome: "Carla Souza", cpf: "529.982.247-25", assinaturaUrl: dataUrl(PNG, "image/png"), aceite: true });
    expect((await aprovar.POST(new NextRequest("http://localhost/x", { method: "POST", body: corpo }), { params: Promise.resolve({ token }) })).status).toBe(409);
  });

  it("na conclusão, o automático espera e o responsável técnico é avisado; na assinatura, o e-mail sai", async () => {
    await prisma.configuracao.update({ where: { empresaId: "e1" }, data: { relatorioEnvioModo: "AUTOMATICO" } });
    await prisma.contatoCliente.create({ data: { id: "ct1", clienteId: "c1", empresaId: "e1", nome: "Carla Souza", email: "carla@x.com" } });
    await prisma.comunicacaoPreferencia.create({ data: { empresaId: "e1", clienteId: "c1", contatoId: "ct1", tipo: "ORDENS", canal: "EMAIL" } });
    await (await import("@/lib/os/ao-concluir-server")).aoConcluirOs("os1", "e1", "u1");
    expect(m.emails).toHaveLength(0);
    expect(m.push.filter((p) => p.chave.startsWith("relatorio-rt:"))).toMatchObject([{ usuarios: ["urt"], mensagem: { titulo: "Relatório para assinar: OS-1300" } }]);

    expect(await (await import("@/lib/tecnico/assinatura-tecnico")).gravarMinhaAssinatura("e1", "trt", ASSINATURA)).toMatchObject({ ok: true });
    entrar("rt");
    expect(await assinar("0".repeat(64))).toEqual({ status: 409, json: { erro: MSG_RT_MUDOU } });
    expect((await assinar(await marca())).status).toBe(200);
    entrar("ana");
    expect(m.emails).toHaveLength(1);
    expect((await aba()).revisaoRt).toMatchObject({ situacao: "ASSINADO", texto: expect.stringMatching(/^Revisado e assinado por Beatriz Lemos, CREA SP-506, em /) });
    expect(await prisma.osHistorico.count({ where: { ordemServicoId: "os1", acao: "Relatório revisado e assinado pelo responsável técnico" } })).toBe(1);
  });

  it("assinado: a página e o PDF trazem a assinatura dele, mesmo num modelo sem assinaturas", async () => {
    const html = await link();
    expect(html).toContain("Limpeza concluída");
    expect(html).toContain("data-assinatura-rt-revisao");
    expect(html).toContain("CREA SP-506");
    const r = await pdf(), texto = await textoDoPdf(new Uint8Array(await r.arrayBuffer()));
    expect(r.status).toBe(200);
    expect(texto).toContain("Beatriz Lemos");
    expect(texto).toContain("Revisado em");
    expect((await compartilhar()).tipo).toBe("relatorio");
  });

  it("o cadastro que muda depois não derruba o assinado; o serviço que muda, sim, e a OS reaberta também", async () => {
    await prisma.cliente.update({ where: { id: "c1" }, data: { nome: "Colégio Exemplo Ltda", relatorioModeloId: null } });
    await prisma.tecnico.update({ where: { id: "trt" }, data: { nome: "Outro nome" } });
    expect(await link()).toContain("Beatriz Lemos");
    await prisma.ordemServico.update({ where: { id: "os1" }, data: { status: "EM_ANDAMENTO" } });
    expect(await link()).toContain("Relatório em revisão");
    await prisma.ordemServico.update({ where: { id: "os1" }, data: { status: "CONCLUIDA" } });
    expect(await link()).toContain("Limpeza concluída");
    await prisma.atividadeOs.update({ where: { id: "a1" }, data: { relatorioTexto: "Limpeza e troca do filtro." } });
    expect(await link()).toContain("Relatório em revisão");
    expect((await aba()).revisaoRt.texto).toContain("mudou depois da assinatura");
    entrar("rt");
    expect((await assinar(await marca())).status).toBe(200);
    expect(await link()).toContain("Limpeza e troca do filtro.");
  });
});
