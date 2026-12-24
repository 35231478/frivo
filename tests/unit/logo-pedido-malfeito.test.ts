/**
 * A logo do cliente e a da empresa com pedido malfeito: 400 com o motivo, sem gravar (era erro 500).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";

const h = vi.hoisted(() => ({ gravou: vi.fn() }));
const usuario = { id: "u1", name: "Ana", empresaId: "e1", role: "OPERADOR", permissoes: permissoesTotais() };
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => ({ user: usuario })) }));
vi.mock("@/lib/permissoes-server", () => ({ exigirPermissao: vi.fn(async () => ({ session: { user: usuario } })) }));
vi.mock("@/lib/prisma", () => ({ prisma: { cliente: { findFirst: vi.fn(async () => ({ id: "c1" })), update: h.gravou }, empresa: { update: h.gravou } } }));

const comTexto = () => { const f = new FormData(); f.append("logo", "isto não é um arquivo"); return f; };
const PEDIDOS: [string, () => RequestInit][] = [
  ["corpo em JSON", () => ({ body: "{}", headers: { "Content-Type": "application/json" } })],
  ["sem corpo", () => ({})],
  ["formulário sem o arquivo", () => ({ body: new FormData() })],
  ["texto no lugar do arquivo", () => ({ body: comTexto() })],
];

describe("logo: pedido malfeito responde 400 com o motivo", () => {
  beforeEach(() => h.gravou.mockClear());
  it.each(PEDIDOS)("cliente e empresa: %s", async (_, init) => {
    const pedido = () => new NextRequest("http://localhost/api/x", { method: "PUT", ...init() } as ConstructorParameters<typeof NextRequest>[1]);
    const cliente = await import("@/app/api/clientes/[id]/logo/route");
    const empresa = await import("@/app/api/empresa/logo/route");
    for (const res of [await cliente.PUT(pedido(), { params: Promise.resolve({ id: "c1" }) }), await empresa.PUT(pedido())]) {
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ erro: "Nenhum arquivo enviado." });
    }
    expect(h.gravou).not.toHaveBeenCalled();
  });
});
