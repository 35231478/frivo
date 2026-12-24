/**
 * SEG-28 (varredura de segurança 18/12) — link de senha do portal não amarrado ao e-mail; /api/portal/definir-senha
 * sem limite.
 *
 * Antes:
 *  - o link de criar/recuperar a senha do portal levava só o contato e a impressão da senha: se a empresa trocava o
 *    e-mail do contato depois do envio (e-mail digitado errado, pessoa que saiu), o link que foi para o e-mail antigo
 *    continuava criando a senha do acesso;
 *  - `POST /api/portal/definir-senha` aceitava links recusados sem limite.
 * Agora:
 *  - o link leva a impressão do e-mail (assinada): trocou o e-mail, o link antigo é "Link inválido". O link emitido
 *    antes desta mudança (sem a marca) vale até expirar, como sempre;
 *  - o mesmo limite do /definir-senha do sistema: 20 links recusados por hora por IP; depois, 429.
 *   PG_TESTE_URL=... npx vitest run tests/unit/seg-portal-link-senha-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createHmac } from "node:crypto";
import bcrypt from "bcryptjs";
import { NextRequest } from "next/server";
import { URL_PG, bancoDeTeste } from "../util/modulos-pg";

vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => null) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
vi.setConfig({ testTimeout: 60_000 });

const SEGREDO = "segredo-de-teste-seg28-0123456789abcdef";
const banco = bancoDeTeste("teste_seg28");

async function definir(token: string, ip = "203.0.113.7") {
  const { POST } = await import("@/app/api/portal/definir-senha/route");
  const req = new NextRequest("http://localhost/api/portal/definir-senha", {
    method: "POST", headers: { "Content-Type": "application/json", "x-forwarded-for": ip }, body: JSON.stringify({ token, senha: "SenhaNova2027" }),
  });
  const r: Response = await POST(req);
  return { status: r.status, json: await r.json().catch(() => null) };
}

describe.skipIf(!URL_PG)("SEG-28 — link de senha do portal amarrado ao e-mail e com limite (PostgreSQL real)", () => {
  let prisma: any;
  let rec: typeof import("@/lib/portal/recuperacao");
  const contato = (id: string) => prisma.contatoCliente.findUnique({ where: { id } });

  beforeAll(async () => {
    process.env.AUTH_SECRET = SEGREDO;
    process.env.NEXTAUTH_SECRET = SEGREDO;
    prisma = await banco.subir();
    rec = await import("@/lib/portal/recuperacao");
    await import("@/app/api/portal/definir-senha/route");
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Fictício Ltda", cnpj: "12.345.678/0001-90", email: "e@exemplo.test" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Cliente Fictício", cpfCnpj: "11.222.333/0001-81", portalAtivo: true } });
    const senha = await bcrypt.hash("provisoria-1", 4);
    await prisma.contatoCliente.createMany({ data: [
      { id: "ct1", empresaId: "e1", clienteId: "c1", nome: "Trocou de e-mail", email: "antigo@exemplo.test", senha, trocarSenha: true, ativo: true },
      { id: "ct2", empresaId: "e1", clienteId: "c1", nome: "Mesmo e-mail", email: "maria@exemplo.test", senha, trocarSenha: true, ativo: true },
      { id: "ct3", empresaId: "e1", clienteId: "c1", nome: "Link de antes", email: "joao@exemplo.test", senha, trocarSenha: true, ativo: true },
    ] });
  }, 240_000);

  afterAll(() => banco.descer());

  it("a empresa troca o e-mail do contato: o link que foi para o e-mail antigo deixa de valer", async () => {
    const c = await contato("ct1");
    const token = rec.gerarTokenSenhaPortal({ id: c.id, senha: c.senha, email: c.email }, Date.now(), true);
    await prisma.contatoCliente.update({ where: { id: "ct1" }, data: { email: "novo@exemplo.test" } });
    const r = await definir(token, "198.51.100.1");
    expect([r.status, r.json?.erro]).toEqual([400, rec.MENSAGEM_ERRO_TOKEN_PORTAL.invalido]);
    expect((await contato("ct1")).senha).toBe(c.senha);
  });

  it("a empresa do link aparece também com ele vencido ou usado (só a marca); adulterado, nenhuma", async () => {
    const c = await contato("ct2");
    const dados = { id: c.id, senha: c.senha, email: c.email };
    const vencido = rec.gerarTokenSenhaPortal(dados, Date.now() - 100 * 3600_000, true);
    const usado = rec.gerarTokenSenhaPortal({ ...dados, senha: "outra" });
    expect(await rec.verificarTokenPortal(vencido)).toEqual({ ok: false, erro: "convite_expirado" });
    expect(await rec.verificarTokenPortal(usado)).toEqual({ ok: false, erro: "usado" });
    for (const t of [vencido, usado]) expect(await rec.empresaDoLinkPortal(t)).toBe("e1");
    const falso = `${Buffer.from(JSON.stringify({ u: "ct2", e: Date.now() + 1e6, f: "x", p: "pc" })).toString("base64url")}.${"a".repeat(43)}`;
    for (const t of [falso, `${vencido}x`, "", null, "abc"]) expect(await rec.empresaDoLinkPortal(t)).toBeNull();
  });

  it("com o e-mail de sempre, o link cria a senha como antes; o link emitido antes da marca também", async () => {
    const c = await contato("ct2");
    expect((await definir(rec.gerarTokenSenhaPortal({ id: c.id, senha: c.senha, email: c.email }, Date.now(), true), "198.51.100.2")).status).toBe(200);
    expect(await bcrypt.compare("SenhaNova2027", (await contato("ct2")).senha)).toBe(true);
    // link de antes desta mudança: sem a impressão do e-mail
    const d = await contato("ct3");
    const corpo = Buffer.from(JSON.stringify({ u: d.id, e: Date.now() + 3600_000, f: (await import("@/lib/acesso/impressao-senha")).impressaoDaSenha(d.senha), p: "pc", c: 1 })).toString("base64url");
    const legado = `${corpo}.${createHmac("sha256", SEGREDO).update(corpo).digest("base64url")}`;
    expect((await definir(legado, "198.51.100.3")).status).toBe(200);
  });

  it("links recusados: 20 por hora por IP; depois, 429 (nem o link é conferido); outro IP segue", async () => {
    const ip = "192.0.2.50";
    for (let i = 0; i < 20; i++) expect((await definir(`lixo${i}.assinatura`, ip)).status).toBe(400);
    const parado = await definir("mais.um", ip);
    expect(parado.status).toBe(429);
    expect(parado.json.erro).toMatch(/Muitas tentativas com links inválidos/);
    expect((await definir("de.outro", "192.0.2.51")).status).toBe(400);
  });
});
