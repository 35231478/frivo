// @vitest-environment happy-dom
/**
 * VO-30 (achado do robô, ROBO-05): o nome do cliente não tinha teto e a API aceitava 5.000 letras, que iam
 * inteiras para a lista e os PDFs. Agora a razão social (ou nome) e o nome fantasia aceitam até 200
 * caracteres: a API recusa com a mensagem no campo e o campo da tela não deixa passar disso.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesTotais } from "@/lib/permissoes";
import { clienteSchema, NOME_CLIENTE_MAX } from "@/lib/validations";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("@/components/ui/avisos", async (orig) => ({ ...(await orig<typeof import("@/components/ui/avisos")>()), toast: () => {} }));
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(), usePathname: () => "/",
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {}, back: () => {} }),
}));

const base = { tipoPessoa: "JURIDICA", cpfCnpj: "11222333000181" } as const;
const erroDoCampo = (r: ReturnType<typeof clienteSchema.safeParse>, campo: string) =>
  r.success ? undefined : r.error.issues.find((i) => i.path[0] === campo)?.message;

describe("VO-30: o teto do nome do cliente", () => {
  it("200 caracteres passam; 201 voltam com a mensagem no campo", () => {
    expect(NOME_CLIENTE_MAX).toBe(200);
    expect(clienteSchema.safeParse({ ...base, nome: "a".repeat(200) }).success).toBe(true);
    expect(erroDoCampo(clienteSchema.safeParse({ ...base, nome: "a".repeat(201) }), "nome")).toBe("Use até 200 caracteres");
    expect(erroDoCampo(clienteSchema.safeParse({ ...base, nome: "a".repeat(5000) }), "nome")).toBe("Use até 200 caracteres");
  });

  it("o nome fantasia tem o mesmo teto e segue opcional", () => {
    expect(clienteSchema.safeParse({ ...base, nome: "Polar Clima" }).success).toBe(true);
    expect(erroDoCampo(clienteSchema.safeParse({ ...base, nome: "Polar Clima", nomeFantasia: "b".repeat(201) }), "nomeFantasia"))
      .toBe("Use até 200 caracteres");
  });

  describe("na tela", () => {
    let root: Root; let caixa: HTMLDivElement;
    afterEach(async () => { await act(async () => root?.unmount()); caixa?.remove(); document.body.innerHTML = ""; });

    it("os campos de nome e nome fantasia param em 200 caracteres", async () => {
      globalThis.fetch = vi.fn(async () => new Response("{}", { status: 200, headers: { "Content-Type": "application/json" } })) as any;
      const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
      const { ClienteForm } = await import("@/components/forms/cliente-form");
      caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
      await act(async () => { root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes: permissoesTotais(), children: createElement(ClienteForm, {}) })); });
      for (const nome of ["nome", "nomeFantasia"]) {
        const campo = caixa.querySelector(`input[name="${nome}"]`) as HTMLInputElement;
        expect(campo, nome).toBeTruthy();
        expect(campo.maxLength, nome).toBe(200);
      }
    });
  });
});
