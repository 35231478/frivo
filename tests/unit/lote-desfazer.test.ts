// @vitest-environment happy-dom
/**
 * Ações em lote: Desfazer no resultado (Inativar ↔ Reativar) e no aviso de Arquivar formulários.
 *  - só para o que mudou agora: o que já estava assim fica fora;
 *  - só para o que volta inteiro: férias, manutenção, demissão e equipamento tirado de OS ficam fora;
 *  - só com a permissão da ação contrária; o Desfazer não oferece outro Desfazer.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { readFileSync } from "node:fs";
import { montarPermissoes, type Permissoes } from "@/lib/permissoes";
import { ENTIDADE, type AcaoItem } from "@/lib/acoes-massa/acoes";
import { okSemVolta, ok, falha, voltaInteiro } from "@/lib/acoes-massa/regras";
import { BarraAcoesMassa } from "@/components/acoes-massa/barra";
import { SelecaoMassaProvider } from "@/components/acoes-massa/selecao";
import { PermissoesProvider } from "@/components/providers/permissoes-provider";

vi.mock("@/lib/prisma", () => ({ prisma: {} }));
(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const nav = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, refresh: nav.refresh, replace: () => {} }), usePathname: () => "/veiculos", useSearchParams: () => new URLSearchParams() }));

let root: Root;
let responder: (corpo: any) => { status?: number; corpo: unknown };
const chamadas: any[] = [];
const esperar = () => act(async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0)); });
const $ = (s: string) => document.querySelector(s) as HTMLElement | null;
const clicar = async (s: string) => { expect($(s), s).toBeTruthy(); await act(async () => { $(s)!.click(); }); await esperar(); };

beforeEach(() => {
  chamadas.length = 0; nav.refresh.mockClear();
  vi.stubGlobal("fetch", vi.fn(async (_u: string, i: RequestInit) => {
    const c = JSON.parse(String(i.body)); chamadas.push(c);
    const r = responder(c);
    return new Response(JSON.stringify(r.corpo), { status: r.status ?? 200 });
  }));
});
afterEach(async () => { await act(async () => root.unmount()); document.body.innerHTML = ""; });

async function abrir(permissoes: Permissoes, ids: string[], acao: AcaoItem = "inativar") {
  const caixa = document.body.appendChild(document.createElement("div"));
  root = createRoot(caixa);
  const barra = createElement(BarraAcoesMassa as any, { pedido: { acao, ids } });
  await act(async () => { root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes, children:
    createElement(SelecaoMassaProvider, { entidade: "veiculos", total: ids.length, filtro: "", children: barra } as any) } as any)); });
  await esperar();
  await clicar('[data-acao="confirmar-massa"]');
}
const TUDO = montarPermissoes({ veiculos: ["visualizar", "editar", "excluir", "gerenciar"] });
const DESFAZER = '[data-acao="desfazer-massa"]';

describe("Resultado do lote com Desfazer", () => {
  it("desfaz só o que mudou agora e volta inteiro, e atualiza a lista ao fechar", async () => {
    responder = (c) => ({ corpo: { resultados: c.acao === "inativar"
      ? [{ id: "a", rotulo: "AAA", ok: true, desfaz: true }, { id: "b", rotulo: "BBB", ok: true, detalhe: "Já estava inativo" }, { id: "c", rotulo: "CCC", ok: true }, { id: "d", rotulo: "DDD", ok: false, motivo: "Em uso" }]
      : c.ids.map((id: string) => ({ id, rotulo: id, ok: true, desfaz: true })) } });
    await abrir(TUDO, ["a", "b", "c", "d"]);
    expect($(DESFAZER)!.textContent).toContain("Desfazer 1");
    await clicar(DESFAZER);
    expect(chamadas).toHaveLength(2);
    expect(chamadas[1]).toMatchObject({ acao: "reativar", ids: ["a"] });
    expect(chamadas[1].motivo).toBeUndefined();
    expect($("[data-resultado-massa]")!.textContent).toContain("1 desfeita");
    expect($(DESFAZER)).toBeNull();
    await clicar('[data-acao="fechar-resultado"]');
    expect(nav.refresh).toHaveBeenCalledTimes(1);
  });

  it("nada que volte inteiro: sem Desfazer", async () => {
    responder = (c) => ({ corpo: { resultados: c.ids.map((id: string) => ({ id, rotulo: id, ok: true })) } });
    await abrir(TUDO, ["a"]);
    expect($(DESFAZER)).toBeNull();
  });

  it("sem a permissão da ação contrária: sem Desfazer", async () => {
    responder = (c) => ({ corpo: { resultados: c.ids.map((id: string) => ({ id, rotulo: id, ok: true, desfaz: true })) } });
    await abrir(montarPermissoes({ veiculos: ["visualizar", "excluir"] }), ["a"]);
    expect($(DESFAZER)).toBeNull();
  });

  it("o Desfazer recusado mostra o motivo, e a lista atualiza mesmo assim", async () => {
    responder = (c) => (c.acao === "inativar" ? { corpo: { resultados: [{ id: "a", rotulo: "AAA", ok: true, desfaz: true }] } }
      : { corpo: { resultados: [{ id: "a", rotulo: "AAA", ok: false, codigo: "bloqueado", motivo: "Plano sem vaga" }] } });
    await abrir(TUDO, ["a"]);
    await clicar(DESFAZER);
    expect($("[data-resultado-massa]")!.textContent).toContain("Plano sem vaga");
    await clicar('[data-acao="fechar-resultado"]');
    expect(nav.refresh).toHaveBeenCalledTimes(1);
  });
});

describe("Quem oferece Desfazer", () => {
  beforeEach(() => { root = createRoot(document.createElement("div")); });
  it("os cadastros têm o par nos dois sentidos; OS, orçamento, contrato e etiqueta não", () => {
    for (const e of ["clientes", "veiculos", "colaboradores", "equipamentos", "produtos", "servicos", "marcas", "cargos", "tabelas-preco", "kits-material", "centros-custo"] as const) {
      expect(ENTIDADE[e].acoes.inativar!.reversa, e).toBe("reativar");
      expect(ENTIDADE[e].acoes.reativar!.reversa, e).toBe("inativar");
    }
    for (const e of ["ordens", "orcamentos", "contratos", "qrcodes"] as const) for (const a of Object.values(ENTIDADE[e].acoes)) expect(a!.reversa, e).toBeUndefined();
  });
  it("a regra do item: mudou agora e volta inteiro", () => {
    const def = { reversa: "reativar" };
    expect(voltaInteiro(def, ok())).toBe(true);
    expect(voltaInteiro(def, ok("Já estava inativo"))).toBe(false);
    expect(voltaInteiro(def, okSemVolta("Saiu de 2 OS"))).toBe(false);
    expect(voltaInteiro(def, falha("bloqueado", "Em uso"))).toBe(false);
    expect(voltaInteiro({}, ok())).toBe(false);
  });
  it("Formulários: o aviso de arquivar em lote traz Desfazer uma vez", () => {
    const tela = readFileSync("components/config/telas/formularios.tsx", "utf8");
    expect(tela).toContain('desfazendo ? undefined : { rotulo: "Desfazer"');
  });
});
