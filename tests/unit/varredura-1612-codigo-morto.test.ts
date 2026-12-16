/**
 * Varredura 16/12, código morto (IN-21, CO-19, EQ-16): o que saiu não volta, e a lista de orçamentos pergunta uma vez só
 * se a empresa usa o pedido do cliente.
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const RAIZ = path.resolve(__dirname, "../..");
const fonte = (f: string) => fs.readFileSync(path.join(RAIZ, f), "utf8");
const existe = (f: string) => fs.existsSync(path.join(RAIZ, f));

describe("código morto da varredura 16/12", () => {
  it("CO-19: a lista de orçamentos lê usaPedidoCliente uma vez e usa a mesma resposta para o resumo", () => {
    const src = fonte("app/(dashboard)/orcamentos/page.tsx");
    expect(src.match(/usaPedidoCliente\(/g)).toHaveLength(1);
  });

  it("CO-19: Gerar OS do orçamento só grava (POST); a OS que o orçamento já tem a página lê do banco", () => {
    const src = fonte("app/api/orcamentos/[id]/gerar-os/route.ts");
    expect(src).toMatch(/export async function POST\(/);
    expect(src).not.toMatch(/export async function GET\(/);
  });

  it("os arquivos sem uso não voltam", () => {
    for (const f of [
      "app/api/clientes/[id]/interacoes/route.ts", "app/api/clientes/[id]/contratos/route.ts", "components/forms/cliente-contratos.tsx",
      "components/clientes/importar-clientes.tsx", "lib/orcamentos/numero-server.ts", "app/api/contratos/[id]/gerar-os/route.ts",
      "components/equipes/equipes-view.tsx",
    ]) expect(existe(f), f).toBe(false);
  });

  it("IN-21: a ficha do cliente não carrega as interações antigas (nenhuma tela as mostra)", () => {
    expect(fonte("lib/clientes/ficha-server.ts")).not.toMatch(/interacoes:/);
    expect(fonte("app/api/clientes/[id]/route.ts")).not.toMatch(/interacoes:/);
  });
});
