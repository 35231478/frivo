// @vitest-environment happy-dom
/** D-09: o Excluir da linha (fornecedor, centro de custo, modelo de encargos): sem uso apaga; em uso oferece Inativar */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { readFileSync } from "node:fs";
import path from "node:path";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const avisos = vi.hoisted(() => ({ toast: vi.fn(), confirmar: vi.fn(async () => true) }));
const perm = vi.hoisted(() => ({ pode: vi.fn(() => true) }));
vi.mock("@/components/ui/avisos", async (original) => ({ ...(await original<object>()), toast: avisos.toast, confirmar: avisos.confirmar }));
vi.mock("@/components/providers/permissoes-provider", () => ({ usePermissoes: () => ({ pode: perm.pode, permissoes: {}, role: "OPERADOR" }) }));

import { ExcluirSemUso } from "@/components/cadastros/excluir-sem-uso";
import { CADASTROS } from "@/lib/cadastros/registro";

let raiz: Root; let el: HTMLDivElement;
const chamadas: [string, string][] = [];
function responder(rotas: Record<string, unknown>) {
  globalThis.fetch = vi.fn(async (url: string, init?: RequestInit) => {
    const m = init?.method ?? "GET"; chamadas.push([m, url]);
    const corpo = rotas[`${m} ${url}`] ?? { ok: true };
    return new Response(JSON.stringify(corpo), { status: (corpo as any)?.erro ? 409 : 200 });
  }) as any;
}
async function montar(item = { id: "f1", nome: "Refrigeração Sul", ativo: true }) {
  const recarregar = vi.fn();
  await act(async () => { raiz.render(createElement(ExcluirSemUso, { entidade: "fornecedores", item, recarregar })); });
  return recarregar;
}
const clicar = async () => { await act(async () => { el.querySelector<HTMLButtonElement>("[data-excluir-sem-uso]")!.click(); await new Promise((r) => setTimeout(r, 20)); }); };

beforeEach(() => { el = document.createElement("div"); document.body.appendChild(el); raiz = createRoot(el); chamadas.length = 0; vi.clearAllMocks(); perm.pode.mockReturnValue(true); });
afterEach(() => { act(() => raiz.unmount()); el.remove(); });

describe("D-09: Excluir sem uso", () => {
  it("sem uso: pergunta Excluir e apaga de vez", async () => {
    responder({ "GET /api/cadastros/fornecedores/f1/excluir": { podeExcluir: true, usos: [], motivo: null } });
    const recarregar = await montar();
    await clicar();
    expect(avisos.confirmar).toHaveBeenCalledWith(expect.objectContaining({ titulo: "Excluir o fornecedor?", confirmarTexto: "Excluir", perigo: true }));
    expect(chamadas).toContainEqual(["POST", "/api/cadastros/fornecedores/f1/excluir"]);
    expect(avisos.toast).toHaveBeenCalledWith("Fornecedor excluído.");
    expect(recarregar).toHaveBeenCalled();
  });

  it("em uso: diz onde e oferece Inativar, que grava ativo falso", async () => {
    responder({
      "GET /api/cadastros/fornecedores/f1/excluir": { podeExcluir: false, usos: [{ rotulo: "1 conta a pagar", total: 1 }], motivo: "Em uso: 1 conta a pagar. Para tirar o fornecedor das novas escolhas, inative." },
      "GET /api/cadastros/fornecedores/f1/impacto": { bloqueio: null, avisos: [] },
    });
    await montar();
    await clicar();
    expect(avisos.confirmar).toHaveBeenCalledWith(expect.objectContaining({ titulo: "Exclusão não permitida", confirmarTexto: "Inativar", mensagem: expect.stringContaining("Em uso: 1 conta a pagar.") }));
    expect(chamadas).not.toContainEqual(["POST", "/api/cadastros/fornecedores/f1/excluir"]);
    expect(chamadas).toContainEqual(["PATCH", "/api/cadastros/fornecedores/f1"]);
    expect(avisos.toast).toHaveBeenCalledWith("Fornecedor inativado.");
  });

  it("já inativo e em uso: só o motivo; sem a permissão de inativar, nem aparece", async () => {
    responder({ "GET /api/cadastros/fornecedores/f1/excluir": { podeExcluir: false, usos: [{ rotulo: "1 conta a pagar", total: 1 }], motivo: "Em uso: 1 conta a pagar." } });
    await montar({ id: "f1", nome: "X", ativo: false });
    await clicar();
    expect(avisos.confirmar).not.toHaveBeenCalled();
    expect(avisos.toast).toHaveBeenCalledWith("Não foi possível excluir. Em uso: 1 conta a pagar.", "erro");
    perm.pode.mockReturnValue(false);
    await montar();
    expect(el.querySelector("[data-excluir-sem-uso]")).toBeNull();
  });

  it("fornecedores ligam o botão pelo acoesLinha; nos encargos e nos centros o Excluir fica no menu Ações", () => {
    const cadastro = readFileSync(path.resolve(__dirname, "../../components/cadastros/cadastro-padrao.tsx"), "utf8");
    expect(cadastro).toContain("excluirSemUso(entidade, item, () => void carregar())");
    expect(readFileSync(path.resolve(__dirname, "../../components/cadastros/telas/centros-custo.tsx"), "utf8")).toMatch(/entidade="centros-custo"[^\n]* padraoCa/);
    const tela = (t: string) => readFileSync(path.resolve(__dirname, `../../components/cadastros/telas/${t}.tsx`), "utf8");
    expect(tela("fornecedores")).toContain('<ExcluirSemUso entidade="fornecedores" item={item} recarregar={recarregar} />');
    // Modelos de encargos: no padrão do Conta Azul, o Excluir é item do menu Ações da linha
    expect(tela("modelos-encargos")).toContain('excluirSemUso("modelos-encargos", item, recarregar)');
  });

  it("uma lixeira só por linha: quem usa o botão da tela não tem também a do cadastro padrão", () => {
    for (const e of ["fornecedores", "centros-custo", "modelos-encargos"] as const) expect(CADASTROS[e].excluivel).toBeFalsy();
  });
});
