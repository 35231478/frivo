/**
 * SEG-08 (docs/varredura/seguranca-18-12.md): a calculadora pública (/calculadora) chama uma server action que, a cada
 * envio, cria um cliente e um orçamento e manda e-mail. Antes, dava para chamar em laço, a resposta trazia os ids
 * internos (orçamento, cliente, empresa) e o mesmo telefone já cadastrado virava outro cliente.
 *
 * PostgreSQL real, a server action de verdade:
 *  - a resposta traz só o código do pedido, sem ids;
 *  - 5 pedidos por hora por IP e 3 por e-mail: o seguinte é recusado SEM criar cliente nem orçamento;
 *  - dados inválidos não gastam o limite;
 *  - o telefone já cadastrado (com máscara, sem máscara, com o 55) junta no mesmo cliente;
 *  - quem pede uma vez continua pedindo como sempre (o cliente novo e o orçamento "Lead do site").
 *
 *   PG_TESTE_URL="postgresql://frivo:frivo@localhost:5432/frivo_qa" npx vitest run tests/unit/seg-calculadora-lead-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { URL_PG, bancoDeTeste } from "../util/modulos-pg";

const req = vi.hoisted(() => ({ ip: "203.0.113.1" }));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ "x-forwarded-for": req.ip }), cookies: async () => new Map() }));
vi.setConfig({ testTimeout: 60_000 });

const banco = bancoDeTeste("teste_seg_calculadora");
let n = 0;
/** Um pedido válido; cada um com e-mail e telefone próprios, a não ser que o teste diga */
const pedido = (over: Record<string, unknown> = {}) => {
  n++;
  return {
    nome: "Maria Fictícia", whatsapp: `(62) 9${String(80000000 + n).slice(0, 8)}`, email: `maria${n}@exemplo.test`, cidade: "Goiânia",
    ambientes: [{ nome: "Sala", areaM2: 20, btuCalculado: 13860, btuRecomendado: 18000, tipoEquipamento: "Split Hi-Wall Inverter", justificativa: "" }],
    preOrcamento: { totalMin: 3200, totalMax: 4500 }, ...over,
  };
};

describe.skipIf(!URL_PG)("SEG-08: calculadora pública com limite, sem ids e juntando o cliente (PostgreSQL real)", () => {
  let prisma: any;
  let enviarLead: typeof import("@/app/(publico)/calculadora/acao").enviarLead;
  const orcamentos = () => prisma.orcamento.count({ where: { empresaId: "e1" } });
  const clientes = () => prisma.cliente.count({ where: { empresaId: "e1" } });

  beforeAll(async () => {
    process.env.TERMOFRIO_EMPRESA_ID = "e1";
    delete process.env.TERMOFRIO_EMAIL_NOTIFICACAO;
    prisma = await banco.subir();
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Fictício Ltda", cnpj: "12.345.678/0001-90", email: "e@exemplo.test" } });
    await prisma.usuario.create({ data: { id: "u1", empresaId: "e1", nome: "Ana (fictícia)", email: "a@exemplo.test", senha: "x", role: "ADMIN" } });
    // um cliente de verdade, com o celular com máscara, e outro com o telefone com o 55
    await prisma.cliente.createMany({ data: [
      { id: "cReal", empresaId: "e1", nome: "Padaria Fictícia", cpfCnpj: "11.222.333/0001-81", celular: "(11) 98765-4321" },
      { id: "cFixo", empresaId: "e1", nome: "Oficina Fictícia", cpfCnpj: "22.333.444/0001-92", telefone: "+55 21 3333-4444" },
    ] });
    ({ enviarLead } = await import("@/app/(publico)/calculadora/acao"));
  }, 180_000);
  afterAll(() => banco.descer());
  beforeEach(async () => { await prisma.tentativaAcesso.deleteMany({}); });

  it("quem pede uma vez: o pedido entra como sempre e a resposta traz só o código (nada de ids)", async () => {
    req.ip = "203.0.113.10";
    const antes = await orcamentos();
    const r = await enviarLead(pedido({ email: "uma.vez@exemplo.test" }));
    expect(r.ok).toBe(true);
    expect(Object.keys(r).sort()).toEqual(["codigo", "ok"]);
    expect(await orcamentos()).toBe(antes + 1);
    const o = await prisma.orcamento.findFirst({ where: { codigo: (r as { codigo: string }).codigo }, include: { cliente: true } });
    expect(o.nome).toBe("Lead do site — Maria Fictícia");
    expect(o.cliente.email).toBe("uma.vez@exemplo.test");
  });

  it("5 pedidos por hora do mesmo IP: o 6º é recusado e não cria nada", async () => {
    req.ip = "203.0.113.20";
    for (let i = 0; i < 5; i++) expect((await enviarLead(pedido())).ok).toBe(true);
    const [o, c] = [await orcamentos(), await clientes()];
    const r = await enviarLead(pedido());
    expect(r).toEqual({ ok: false, erro: expect.stringContaining("Tente de novo em") });
    expect([await orcamentos(), await clientes()]).toEqual([o, c]);
    // outro IP continua pedindo
    req.ip = "203.0.113.21";
    expect((await enviarLead(pedido())).ok).toBe(true);
  });

  it("3 pedidos por hora do mesmo e-mail, mesmo trocando de IP: o 4º é recusado", async () => {
    for (let i = 0; i < 3; i++) {
      req.ip = `198.51.100.${i + 1}`;
      expect((await enviarLead(pedido({ email: "laco@exemplo.test" }))).ok).toBe(true);
    }
    req.ip = "198.51.100.99";
    const o = await orcamentos();
    expect((await enviarLead(pedido({ email: "LACO@exemplo.test" }))).ok).toBe(false);
    expect(await orcamentos()).toBe(o);
  });

  it("dados inválidos não gastam o limite", async () => {
    req.ip = "203.0.113.30";
    for (let i = 0; i < 8; i++) expect((await enviarLead(pedido({ ambientes: [] }))).ok).toBe(false);
    expect((await enviarLead(pedido())).ok).toBe(true);
  });

  it("o telefone já cadastrado junta no mesmo cliente (com máscara, sem máscara, com o 55)", async () => {
    req.ip = "203.0.113.40";
    const c = await clientes();
    const r1 = await enviarLead(pedido({ whatsapp: "11987654321", email: "outro1@exemplo.test" }));
    const r2 = await enviarLead(pedido({ whatsapp: "+55 (21) 3333-4444", email: "outro2@exemplo.test" }));
    expect(r1.ok && r2.ok).toBe(true);
    expect(await clientes()).toBe(c);
    const doLead = async (r: any) => (await prisma.orcamento.findFirst({ where: { codigo: r.codigo } })).clienteId;
    expect(await doLead(r1)).toBe("cReal");
    expect(await doLead(r2)).toBe("cFixo");
  });
});
