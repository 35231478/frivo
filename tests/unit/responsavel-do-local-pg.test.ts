/**
 * Contatos por local e por canal, e o responsável de cada local. PostgreSQL real, sem envio.
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/responsavel-do-local-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { causaDoAvisoNaoSaiu, MOTIVO_CLIENTE_SEM_EMAIL, MOTIVO_LOCAL_SEM_CONTATO } from "@/lib/os/aviso-chegada";
import { aplicarPrivacidade } from "@/lib/tecnico/cartao";
import { detalhesDaOs } from "@/lib/tecnico/topo-os";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_resp_local_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000 });
const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: async () => sessao.atual }));

describe("o que a tela mostra (puro)", () => {
  it("local sem contato não é o mesmo que cliente sem e-mail", () => {
    const a = (avisoDetalhe: string) => causaDoAvisoNaoSaiu({ evento: "CHEGOU", avisoStatus: "SEM_DESTINO", avisoDetalhe });
    expect(a(MOTIVO_LOCAL_SEM_CONTATO)).toBe("LOCAL_SEM_CONTATO");
    expect(a(MOTIVO_CLIENTE_SEM_EMAIL)).toBe("CLIENTE_SEM_EMAIL");
  });
  it("no aplicativo, o nome do responsável segue \"Exibir dados do cliente\"", () => {
    const c: any = { cliente: "Rede", telefone: "1", unidade: "Sul", endereco: "", rota: null, descricao: "", prioridade: "MEDIA", responsavelLocal: "Rui" };
    expect(detalhesDaOs(c, { verDados: true })).toContainEqual({ rotulo: "Contato no local", valor: "Rui" });
    expect(detalhesDaOs(c, { verDados: false }).map((d) => d.rotulo)).not.toContain("Contato no local");
    expect(aplicarPrivacidade(c, { exibirDadosCliente: false, exibirContatosCliente: true }).responsavelLocal).toBeNull();
    expect(aplicarPrivacidade(c, { exibirDadosCliente: true, exibirContatosCliente: false }).responsavelLocal).toBe("Rui");
  });
});

describe.skipIf(!URL_PG)("responsável do local (PostgreSQL real)", () => {
  let prisma: any;
  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Fictício", cnpj: "12.345.678/0001-90", email: "e@x.test" } });
    await prisma.usuario.create({ data: { id: "us1", empresaId: "e1", nome: "Dono", email: "d@x.test", senha: "x", role: "ADMIN" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Rede Fictícia", email: "rede@x.test", celular: "11900000000" } });
    await prisma.contatoCliente.createMany({ data: [
      // Rui atende só o Sul e é o contato principal do cadastro
      { id: "rui", empresaId: "e1", clienteId: "c1", nome: "Rui", email: "rui@x.test", whatsapp: "11911110001", papelPortal: "LOCAL", senha: "x", principal: true },
      { id: "nina", empresaId: "e1", clienteId: "c1", nome: "Nina", email: "nina@x.test", whatsapp: "11911110002" },
    ] });
    await prisma.unidade.createMany({ data: [
      { id: "uS", empresaId: "e1", clienteId: "c1", nome: "Sul" },
      { id: "uN", empresaId: "e1", clienteId: "c1", nome: "Norte", contatoResponsavelId: "nina" },
      { id: "uL", empresaId: "e1", clienteId: "c1", nome: "Leste" },
    ] });
    await prisma.contatoClienteLocal.create({ data: { empresaId: "e1", contatoId: "rui", unidadeId: "uS", padrao: true } });
    await prisma.comunicacaoPreferencia.createMany({ data: ["ORDENS", "FINANCEIRO"].map((tipo) => ({ empresaId: "e1", clienteId: "c1", contatoId: "rui", tipo, canal: "AMBOS" })) });
    sessao.atual = { user: { id: "us1", empresaId: "e1", role: "ADMIN", permissoes: {} } };
  }, 240_000);
  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  it("cobrança nunca vai para quem só atende um local, nos dois canais", async () => {
    const { emailContatoPrincipal, whatsappContatoPrincipal } = await import("@/lib/cliente/cobranca-destino");
    const { destinatariosWhatsapp } = await import("@/lib/financeiro/regua-whatsapp-server");
    const { getEmailsCobranca } = await import("@/lib/email");
    expect(await emailContatoPrincipal("c1", "rede@x.test")).toBe("rede@x.test");
    expect(await whatsappContatoPrincipal("c1", "11900000000")).toBe("11900000000");
    expect(await destinatariosWhatsapp({ id: "c1" })).toEqual([]);
    expect(await getEmailsCobranca({ id: "c1", email: "rede@x.test" })).toEqual(["rede@x.test"]);
  });

  it("WhatsApp da OS: o contato do local, depois o responsável, nunca quem atende só outro local", async () => {
    const { destinoDoWhatsapp } = await import("@/lib/execucao/aviso-cliente");
    const os = async (unidadeId: string) => ({ clienteId: "c1", unidadeId, cliente: { celular: "11900000000" }, contatoOrigem: null,
      unidade: await prisma.unidade.findUnique({ where: { id: unidadeId }, select: { contatoResponsavel: { select: { nome: true, whatsapp: true, ativo: true } } } }) });
    expect(await destinoDoWhatsapp(await os("uS"))).toEqual({ whatsapp: "11911110001", nome: "Rui" });
    expect(await destinoDoWhatsapp(await os("uN"))).toEqual({ whatsapp: "11911110002", nome: "Nina" });
    expect(await destinoDoWhatsapp(await os("uL"))).toEqual({ whatsapp: "11900000000", nome: null });
  });

  it("o link de confirmação da OS também sai para o responsável do local", async () => {
    await prisma.ordemServico.create({ data: { id: "osN", empresaId: "e1", clienteId: "c1", unidadeId: "uN", numero: "ACEITE-1", descricao: "Limpeza", status: "CONCLUIDA", criadoPorId: "us1" } });
    const { pedirAceite } = await import("@/lib/os/aceite-server");
    const r = await pedirAceite({ empresaId: "e1", usuarioId: "us1", restrito: false }, "osN", "https://x.test", new Date(), "whatsapp");
    expect(r.whatsappUrl).toContain("11911110002");
    expect(r.mensagem).toContain("Nina");
  });

  it("e-mail da OS num local sem contato: o motivo certo", async () => {
    const { destinatariosDaOs } = await import("@/lib/execucao/aviso-cliente");
    const cliente = { id: "c1", emailReceberOs: true, emailsCopia: [] };
    expect(await destinatariosDaOs({ unidadeId: "uL", cliente, contatoOrigem: null })).toEqual({ motivo: MOTIVO_LOCAL_SEM_CONTATO });
    expect(await destinatariosDaOs({ unidadeId: "uS", cliente, contatoOrigem: null })).toMatchObject({ para: "rui@x.test" });
  });

  it("orçamento: o A/C sugerido é o responsável pelo local, não o principal de outro", async () => {
    const { destinatarioSugerido } = await import("@/lib/orcamentos/padroes-server");
    expect((await destinatarioSugerido("e1", "c1", [], "uN")).contatoClienteId).toBe("nina");
    expect((await destinatarioSugerido("e1", "c1", [], "uL")).contatoClienteId).toBe("nina");
    expect((await destinatarioSugerido("e1", "c1", [], "uS")).contatoClienteId).toBe("rui");
    expect((await destinatarioSugerido("e1", "c1", [])).contatoClienteId).toBe("rui");
  });

  it("orçamento: o cliente com um local ativo já vem com ele; com vários, ou com a escolha em branco, não", async () => {
    const { destinatarioSugerido } = await import("@/lib/orcamentos/padroes-server");
    await prisma.cliente.create({ data: { id: "c9", empresaId: "e1", nome: "Padaria Fictícia" } });
    expect((await destinatarioSugerido("e1", "c9", [])).unidadeId).toBeNull();
    await prisma.unidade.createMany({ data: [{ id: "u9", empresaId: "e1", clienteId: "c9", nome: "Principal" }, { id: "u8", empresaId: "e1", clienteId: "c9", nome: "Antigo", ativo: false }] });
    expect((await destinatarioSugerido("e1", "c9", [])).unidadeId).toBe("u9");
    expect((await destinatarioSugerido("e1", "c1", [])).unidadeId).toBeNull();
  });

  it("responsável inativado não trava a edição do local; escolher um inativo continua recusado", async () => {
    await prisma.contatoCliente.update({ where: { id: "nina" }, data: { ativo: false } });
    const { PUT } = await import("@/app/api/unidades/[id]/route");
    const salvar = (id: string, corpo: object) => PUT(new Request("http://x", { method: "PUT", body: JSON.stringify(corpo) }) as any, { params: Promise.resolve({ id }) });
    expect((await salvar("uN", { clienteId: "c1", nome: "Norte 2", contatoResponsavelId: "nina" })).status).toBe(200);
    expect(await prisma.unidade.findUnique({ where: { id: "uN" }, select: { nome: true, contatoResponsavelId: true } })).toEqual({ nome: "Norte 2", contatoResponsavelId: "nina" });
    expect((await salvar("uL", { clienteId: "c1", nome: "Leste", contatoResponsavelId: "nina" })).status).toBe(400);
  });
});
