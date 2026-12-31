/**
 * AVISOS POR LOCAL (#607, item g; PC2-16 e PC2-17). PostgreSQL real.
 *  - o aviso de algo com local (OS, "A caminho", "Cheguei", relatório, confirmação do serviço, orçamento) vai para os
 *    contatos do assunto: o Usuário de local só se o local é um dos dele; o Administrador e o contato sem papel, como
 *    sempre;
 *  - aviso financeiro nunca vai para Usuário de local; o que é do cliente inteiro (medição, pacote de documentos)
 *    também não;
 *  - a aba Comunicação configurada continua valendo, mesmo quando o filtro deixa a lista vazia (não cai no legado);
 *  - o roteamento legado (sem a aba Comunicação) passa pelo mesmo filtro;
 *  - quem abriu o chamado recebe sempre (é o contato da OS);
 *  - quem saiu (acesso por local inativado ou bloqueado) não recebe nada, nem o do chamado que abriu;
 *  - cliente sem ninguém com papel: tudo exatamente como antes.
 *
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/avisos-por-local-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { acessoEncerrado, recebeAvisoDoLocal } from "@/lib/portal/avisos-local";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_avisos_local_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

vi.setConfig({ testTimeout: 60_000 });

describe("a regra (pura)", () => {
  it("sem papel e Administrador recebem tudo; Usuário de local só o do local dele, e nada financeiro ou do cliente inteiro", () => {
    for (const papelPortal of [null, "ADMINISTRADOR"]) {
      expect(recebeAvisoDoLocal({ papelPortal }, "FINANCEIRO")).toBe(true);
      expect(recebeAvisoDoLocal({ papelPortal }, "ORDENS", { unidadeId: "uN" })).toBe(true);
    }
    const rui = { papelPortal: "LOCAL", locais: ["uS"] };
    expect(recebeAvisoDoLocal(rui, "ORDENS", { unidadeId: "uS" })).toBe(true);
    expect(recebeAvisoDoLocal(rui, "ORCAMENTOS", { unidadeId: "uS" })).toBe(true);
    expect(recebeAvisoDoLocal(rui, "ORDENS", { unidadeId: "uN" })).toBe(false);
    expect(recebeAvisoDoLocal(rui, "ORDENS", { unidadeId: null })).toBe(false);
    expect(recebeAvisoDoLocal(rui, "ORDENS")).toBe(false);
    expect(recebeAvisoDoLocal(rui, "FINANCEIRO", { unidadeId: "uS" })).toBe(false);
    expect(recebeAvisoDoLocal({ papelPortal: "LOCAL" }, "ORDENS", { unidadeId: "uS" })).toBe(false);
  });

  it("quem saiu: só o Usuário de local sem senha ou bloqueado; o contato sem papel segue pelo que a empresa marcou", () => {
    expect(acessoEncerrado({ papelPortal: "LOCAL", senha: null })).toBe(true);
    expect(acessoEncerrado({ papelPortal: "LOCAL", senha: "hash", acessoBloqueadoEm: new Date() })).toBe(true);
    expect(acessoEncerrado({ papelPortal: "LOCAL", senha: "hash", acessoBloqueadoEm: null })).toBe(false);
    for (const papelPortal of [null, "ADMINISTRADOR"]) expect(acessoEncerrado({ papelPortal, senha: null })).toBe(false);
    expect(recebeAvisoDoLocal({ papelPortal: "LOCAL", locais: ["uS"], saiu: true }, "ORDENS", { unidadeId: "uS" })).toBe(false);
  });

  it("cada envio passa o local do assunto (o filtro fica num lugar só, em lib/email)", () => {
    const ler = (f: string) => readFileSync(path.join(RAIZ, f), "utf8");
    // O orçamento e os lembretes dele: a mesma lista de quem recebe, com o local
    expect(ler("lib/email.ts").match(/TipoComunicacao\.ORCAMENTOS/g)).toHaveLength(1);
    expect(ler("lib/email.ts")).toContain("TipoComunicacao.ORCAMENTOS, { unidadeId: o.unidadeId })");
    expect(ler("lib/email.ts").match(/const dest = await destinatariosDoOrcamento\(o\);/g)).toHaveLength(2);
    expect(ler("lib/execucao/aviso-cliente.ts")).toContain("TipoComunicacao.ORDENS, { unidadeId: os.unidadeId })], os.cliente)");
    expect(ler("lib/execucao/aviso-cliente.ts")).toContain("getContatosComunicacao(os.clienteId, TipoComunicacao.ORDENS, { unidadeId: os.unidadeId })");
    expect(ler("lib/relatorio-envio/server.ts")).toContain("getContatosComunicacao(cliente.id, TipoComunicacao.ORDENS, { unidadeId })");
    // As OS lidas pelos envios trazem o local
    expect(ler("lib/os/aceite-server.ts")).toMatch(/SELECT_OS_PEDIDO = \{\n\s+id: true, numero: true, chamadoNumero: true, status: true, clienteId: true, unidadeId: true,/);
    expect(ler("lib/os/compartilhar-server.ts")).toMatch(/clienteId: true, unidadeId: true,/);
  });
});

describe.skipIf(!URL_PG)("avisos por local (PostgreSQL real)", () => {
  let prisma: any;
  let email: typeof import("@/lib/email");

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    email = await import("@/lib/email");

    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Fictício", cnpj: "12.345.678/0001-90", email: "e@x.test" } });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Colégio Fictício", cpfCnpj: "11222333000181", email: "colegio@x.test", celular: "1133334444" },
      { id: "c2", empresaId: "e1", nome: "Loja sem aba Comunicação", cpfCnpj: "11222333000262", email: "loja@x.test" },
      { id: "c3", empresaId: "e1", nome: "Padaria de hoje", cpfCnpj: "11222333000343", email: "padaria@x.test" },
    ] });
    await prisma.unidade.createMany({ data: [
      { id: "uN", empresaId: "e1", clienteId: "c1", nome: "Unidade Norte" },
      { id: "uS", empresaId: "e1", clienteId: "c1", nome: "Unidade Sul" },
      { id: "lN", empresaId: "e1", clienteId: "c2", nome: "Loja Norte" },
      { id: "lS", empresaId: "e1", clienteId: "c2", nome: "Loja Sul" },
    ] });
    await prisma.contatoCliente.createMany({ data: [
      // Colégio: Carlos (Administrador), Paula (sem papel), Rui (Sul), Nina (Norte), Vera (Sul, só orçamentos)
      { id: "ctCarlos", empresaId: "e1", clienteId: "c1", nome: "Carlos", email: "carlos@x.test", whatsapp: "11911110000", papelPortal: "ADMINISTRADOR", principal: true },
      { id: "ctPaula", empresaId: "e1", clienteId: "c1", nome: "Paula", email: "paula@x.test" },
      { id: "ctRui", empresaId: "e1", clienteId: "c1", nome: "Rui", email: "rui@x.test", whatsapp: "11922220000", papelPortal: "LOCAL", senha: "hash" },
      { id: "ctNina", empresaId: "e1", clienteId: "c1", nome: "Nina", email: "nina@x.test", whatsapp: "11933330000", papelPortal: "LOCAL", senha: "hash" },
      { id: "ctVera", empresaId: "e1", clienteId: "c1", nome: "Vera", email: "vera@x.test", papelPortal: "LOCAL", senha: "hash" },
      // Loja, sem a aba Comunicação (roteamento legado por tipo de contato)
      { id: "ctLeo", empresaId: "e1", clienteId: "c2", nome: "Leo", email: "leo@x.test", tipo: "OPERACIONAL", papelPortal: "LOCAL", senha: "hash" },
      { id: "ctLia", empresaId: "e1", clienteId: "c2", nome: "Lia", email: "lia@x.test", tipo: "OPERACIONAL" },
      { id: "ctLuz", empresaId: "e1", clienteId: "c2", nome: "Luz", email: "luz@x.test", tipo: "FINANCEIRO", papelPortal: "LOCAL", senha: "hash" },
      // Padaria: ninguém com papel (como todos os clientes de hoje)
      { id: "ctAna", empresaId: "e1", clienteId: "c3", nome: "Ana", email: "ana@x.test", whatsapp: "11944440000" },
    ] });
    await prisma.contatoClienteLocal.createMany({ data: [
      { empresaId: "e1", contatoId: "ctRui", unidadeId: "uS", padrao: true },
      { empresaId: "e1", contatoId: "ctNina", unidadeId: "uN", padrao: true },
      { empresaId: "e1", contatoId: "ctVera", unidadeId: "uS", padrao: true },
      { empresaId: "e1", contatoId: "ctLeo", unidadeId: "lN", padrao: true },
      { empresaId: "e1", contatoId: "ctLuz", unidadeId: "lN", padrao: true },
    ] });
    const pref = (contatoId: string, clienteId: string, tipo: string, canal = "EMAIL") => ({ empresaId: "e1", clienteId, contatoId, tipo, canal });
    await prisma.comunicacaoPreferencia.createMany({ data: [
      pref("ctCarlos", "c1", "ORDENS"), pref("ctPaula", "c1", "ORDENS"), pref("ctRui", "c1", "ORDENS", "AMBOS"), pref("ctNina", "c1", "ORDENS", "AMBOS"),
      pref("ctCarlos", "c1", "FINANCEIRO"), pref("ctRui", "c1", "FINANCEIRO"),
      pref("ctVera", "c1", "ORCAMENTOS"),
      pref("ctAna", "c3", "ORDENS", "AMBOS"),
    ] });
  }, 240_000);

  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  it("OS: cada Usuário de local recebe só a do local dele; o Administrador e o sem papel recebem todas", async () => {
    expect((await email.getEmailsComunicacao("c1", "ORDENS", { unidadeId: "uS" })).sort()).toEqual(["carlos@x.test", "paula@x.test", "rui@x.test"]);
    const norte = await email.getEmailsComunicacao("c1", "ORDENS", { unidadeId: "uN" });
    expect(norte).toContain("nina@x.test");
    expect(norte).not.toContain("rui@x.test");
    // sem local (OS sem local, ou algo do cliente inteiro): nenhum Usuário de local
    for (const alvo of [{ unidadeId: null }, undefined]) {
      expect((await email.getEmailsComunicacao("c1", "ORDENS", alvo)).sort()).toEqual(["carlos@x.test", "paula@x.test"]);
    }
  });

  it("financeiro nunca vai para Usuário de local, nem com o local certo", async () => {
    expect(await email.getEmailsComunicacao("c1", "FINANCEIRO", { unidadeId: "uS" })).toEqual(["carlos@x.test"]);
    expect(await email.getEmailsCobranca({ id: "c1", email: "colegio@x.test" })).toEqual(["carlos@x.test"]);
  });

  it("a aba Comunicação vale mesmo vazia depois do filtro: o orçamento do Norte não cai no legado", async () => {
    expect(await email.getEmailsComunicacao("c1", "ORCAMENTOS", { unidadeId: "uS" })).toEqual(["vera@x.test"]);
    expect(await email.getEmailsComunicacao("c1", "ORCAMENTOS", { unidadeId: "uN" })).toEqual([]);
  });

  it("sem a aba Comunicação (legado por tipo de contato), o mesmo filtro", async () => {
    expect((await email.getEmailsComunicacao("c2", "ORDENS", { unidadeId: "lN" })).sort()).toEqual(["leo@x.test", "lia@x.test"]);
    expect(await email.getEmailsComunicacao("c2", "ORDENS", { unidadeId: "lS" })).toEqual(["lia@x.test"]);
    // o único do financeiro é Usuário de local: vai para o e-mail do cadastro do cliente, como quando não há contato
    expect(await email.getEmailsComunicacao("c2", "FINANCEIRO", { unidadeId: "lN" })).toEqual(["loja@x.test"]);
  });

  it("A caminho, Cheguei e confirmação: quem abriu o chamado recebe sempre; o WhatsApp segue o local", async () => {
    const { destinatariosDaOs, whatsappParaAviso } = await import("@/lib/execucao/aviso-cliente");
    const cliente = { id: "c1", emailReceberOs: true, emailsCopia: [], celular: "1133334444" };
    // Nina (Norte) abriu um chamado no Sul pelo QR: recebe por ter aberto; o Rui, por ser do Sul
    const sul = await destinatariosDaOs({ unidadeId: "uS", cliente, contatoOrigem: { email: "nina@x.test", ativo: true } });
    expect(sul).toMatchObject({ para: "nina@x.test" });
    expect("cc" in sul && sul.cc).toEqual(expect.arrayContaining(["carlos@x.test", "paula@x.test", "rui@x.test"]));
    const norte = await destinatariosDaOs({ unidadeId: "uN", cliente, contatoOrigem: null });
    expect(JSON.stringify(norte)).not.toContain("rui@x.test");
    expect(await whatsappParaAviso({ clienteId: "c1", unidadeId: "uS", cliente, contatoOrigem: null })).toBe("11922220000");
    expect(await whatsappParaAviso({ clienteId: "c1", unidadeId: "uN", cliente, contatoOrigem: null })).toBe("11933330000");
  });

  it("quem saiu não recebe: nem os avisos do local, nem o do chamado que abriu; reativado, volta a receber", async () => {
    const { destinatariosDaOs, whatsappParaAviso } = await import("@/lib/execucao/aviso-cliente");
    const { SELECT_ACESSO_DO_AVISO } = await import("@/lib/portal/avisos-local");
    const cliente = { id: "c1", emailReceberOs: true, emailsCopia: [], celular: "1133334444" };
    const lidos = async () => {
      const rui = await prisma.contatoCliente.findUnique({ where: { id: "ctRui" }, select: { email: true, whatsapp: true, ativo: true, ...SELECT_ACESSO_DO_AVISO } });
      const os = { unidadeId: "uS", cliente, contatoOrigem: rui };
      return { emails: JSON.stringify(await destinatariosDaOs(os)), zap: await whatsappParaAviso({ ...os, clienteId: "c1" }) };
    };
    expect((await lidos()).emails).toContain("rui@x.test");
    for (const saida of [{ senha: null }, { senha: "hash", acessoBloqueadoEm: new Date() }]) {
      await prisma.contatoCliente.update({ where: { id: "ctRui" }, data: saida });
      const r = await lidos();
      expect(r.emails).not.toContain("rui@x.test");
      expect(r.emails).toContain("carlos@x.test");
      expect(r.zap).not.toBe("11922220000");
    }
    await prisma.contatoCliente.update({ where: { id: "ctRui" }, data: { senha: "hash", acessoBloqueadoEm: null } });
    expect((await lidos()).zap).toBe("11922220000");
  });

  it("relatório: a lista de quem recebe segue o local da OS", async () => {
    const { destinatariosDoRelatorio } = await import("@/lib/relatorio-envio/server");
    const ids = async (u: string | null) => (await destinatariosDoRelatorio({ id: "c1", emailReceberRelatorios: true }, u)).map((d) => d.contatoId).sort();
    expect(await ids("uS")).toEqual(["ctCarlos", "ctPaula", "ctRui"]);
    expect(await ids("uN")).toEqual(["ctCarlos", "ctNina", "ctPaula"]);
    expect(await ids(null)).toEqual(["ctCarlos", "ctPaula"]);
  });

  it("cliente sem ninguém com papel: tudo como antes, com e sem local", async () => {
    for (const alvo of [{ unidadeId: "qualquer" }, { unidadeId: null }, undefined]) {
      expect(await email.getEmailsComunicacao("c3", "ORDENS", alvo)).toEqual(["ana@x.test"]);
      expect((await email.getContatosComunicacao("c3", "ORDENS", alvo)).map((c) => c.contatoId)).toEqual(["ctAna"]);
    }
  });
});
