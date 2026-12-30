// @vitest-environment happy-dom
/**
 * QA-62 (parte operacional): no celular, os ícones de linha das listas do escritório têm 44 px de área de toque.
 *  - um jeito só: lib/listas/alvo-toque (ALVO_TOQUE e ENTRE_ALVOS);
 *  - Clientes (Visualização rápida, Editar e o telefone do cartão), PMOC (Editar, Criar cópia), QR Codes (Imprimir, Vincular/Desvincular,
 *    Inativar) e Orçamentos (PDF, e-mail, WhatsApp) usam essas classes;
 *  - de md em diante (tabela) o tamanho compacto continua.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { readFileSync } from "node:fs";
import path from "node:path";
import { montarPermissoes } from "@/lib/permissoes";
import { ALVO_TOQUE, ENTRE_ALVOS } from "@/lib/listas/alvo-toque";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {}, back: () => {} }),
  usePathname: () => "/clientes", useSearchParams: () => new URLSearchParams(""),
}));

const RAIZ = path.resolve(__dirname, "../..");
const fonte = (rel: string) => readFileSync(path.join(RAIZ, rel), "utf8");

let root: Root | null = null;
let caixa: HTMLDivElement | null = null;
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); root = null; caixa = null; });

describe("QA-62: alvo de toque dos ícones de linha", () => {
  it("o alvo tem 44 px abaixo de md e volta ao compacto de md em diante", () => {
    expect(ALVO_TOQUE).toContain("min-h-[44px]");
    expect(ALVO_TOQUE).toContain("min-w-[44px]");
    expect(ALVO_TOQUE).toContain("md:min-h-0");
    expect(ALVO_TOQUE).toContain("md:min-w-0");
    expect(ENTRE_ALVOS).toContain("gap-1");
  });

  // 23/12 (como no Conta Azul): o menu Ações da linha; no cartão do celular é o ⋮
  it("Clientes: o menu da linha com o alvo de 44 px (o único botão da linha)", async () => {
    const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
    const { ClienteAcoes } = await import("@/components/clientes/cliente-acoes");
    caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
    await act(async () => {
      root!.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes: montarPermissoes({ clientes: ["visualizar", "editar", "excluir"] }),
        children: createElement(ClienteAcoes, { id: "c1", nome: "Cliente Fictício", ativo: true }) }));
    });
    const linha = document.querySelector("[data-acoes-cliente='c1']")!;
    expect(linha.querySelectorAll("a, button")).toHaveLength(1);
    const el = linha.querySelector('[data-acao="menu"]')!;
    for (const cls of ALVO_TOQUE.split(" ")) expect(el.className).toContain(cls);
  });

  it("PMOC, QR Codes e Orçamentos usam as mesmas classes (sem tamanho repetido)", () => {
    for (const arq of [
      "app/(dashboard)/clientes/page.tsx", "components/ui/menu-acoes.tsx", "components/pmoc/pmoc-copiar-botao.tsx", // PMOC: o menu da linha
      "app/(dashboard)/qrcodes/qrcodes-client.tsx", "components/orcamento/acoes-linha-orcamento.tsx",
    ]) {
      const src = fonte(arq);
      expect(src, arq).toContain('from "@/lib/listas/alvo-toque"');
      expect(src, arq).toContain("ALVO_TOQUE");
    }
    expect(fonte("app/(dashboard)/qrcodes/qrcodes-client.tsx")).not.toContain("p-2.5 sm:p-1.5");
  });
});
