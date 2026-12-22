// @vitest-environment happy-dom
/**
 * N2 (decisão do Edione, app do técnico): com "lançar despesas" desligado, o técnico continua vendo as despesas que já
 * lançou — situação, aprovação e reembolso — SÓ PARA LEITURA:
 *  - o Perfil mantém a linha Despesas (com o pendente à direita);
 *  - "Minhas despesas": a lista, sem Lançar, sem Corrigir e sem Excluir, com o rótulo "só leitura";
 *  - a regra pura (`podeCorrigirDespesa`) diz não com o lançamento desligado; ligado, nada muda.
 * O servidor (editar/excluir recusados com o lançamento desligado) está em decisoes-g1-pg.test.ts. Dados fictícios.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { EstadoSync } from "@/lib/tecnico/offline/motor";
import { CONFIG_APP_PADRAO } from "@/lib/tecnico/config-app";
import { permissoesTotais } from "@/lib/permissoes";
import { podeCorrigirDespesa, ROTULO_DESPESAS_SO_LEITURA, type DespesaTela } from "@/lib/tecnico/despesas";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next-auth/react", () => ({ signOut: vi.fn(), useSession: () => ({ data: null, update: vi.fn() }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), usePathname: () => "/tecnico", useSearchParams: () => new URLSearchParams() }));

let root: Root | undefined; let caixa: HTMLDivElement;
beforeEach(() => {
  try { localStorage.clear(); } catch { /* sem armazenamento */ }
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ ativo: false }), { status: 200, headers: { "content-type": "application/json" } })));
});
afterEach(() => { if (root) act(() => root!.unmount()); root = undefined; caixa?.remove(); vi.unstubAllGlobals(); window.history.replaceState(null, "", "/"); });

const esperar = async (n = 6) => { for (let i = 0; i < n; i++) await act(async () => { await new Promise((r) => setTimeout(r, 3)); }); };
const texto = (el: Element | null | undefined) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const $ = (sel: string) => caixa.querySelector<HTMLElement>(sel);
const $$ = (sel: string) => [...caixa.querySelectorAll<HTMLElement>(sel)];

const estado = (): EstadoSync => ({ situacao: "sincronizado", pendentes: 0, erros: 0, ultimoSync: null, versao: 0 });
const motorFalso = (guardadas: DespesaTela[]) => ({
  assinar: (fn: (e: EstadoSync) => void) => { fn(estado()); return () => {}; },
  baixarLista: async () => ({ dados: { despesas: guardadas } }),
  banco: { fila: async () => [], retratos: async () => [], ler: async () => ({ dados: { despesas: guardadas } }) },
}) as any;
const despesa = (o: Partial<DespesaTela>): DespesaTela => ({ id: "s1", clientId: "c1", categoria: "COMBUSTIVEL", valor: 10, data: "2026-12-04", pagamento: "PROPRIO", descricao: null, osNumero: null, situacao: "PENDENTE", motivoRecusa: null, ...o });
const DESPESAS = [
  despesa({ clientId: "pend", valor: 42.5 }),
  despesa({ id: "s2", clientId: "aprov", situacao: "APROVADA", valor: 30, previsao: "Reembolso previsto para 10/12" }),
  despesa({ id: "s3", clientId: "recus", situacao: "RECUSADA", motivoRecusa: "Sem cupom legível" }),
];

async function abrir(vista: "perfil" | "despesas", lancarDespesas: boolean, podeGravar = true) {
  window.history.replaceState(null, "", `/tecnico?ver=${vista}`);
  const { ProvedorTecnico } = await import("@/components/tecnico/contexto");
  const { PerfilTecnico } = await import("@/components/tecnico/perfil");
  const { VistaDespesas } = await import("@/components/tecnico/despesas");
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  const perfilInicial = { nome: "Ana Lima", email: "ana@ficticia.test", avatar: null, empresaNome: "Clima Fictícia", perfilNome: null, cargo: "Técnico" } as any;
  await act(async () => {
    root!.render(createElement(PermissoesProvider, {
      role: "OPERADOR", permissoes: permissoesTotais(),
      children: createElement(ProvedorTecnico, {
        usuario: { id: "uT", nome: "Ana Lima", email: "ana@ficticia.test", empresaNome: "Clima Fictícia", podeGravar } as any,
        config: { ...CONFIG_APP_PADRAO, lancarDespesas }, motorPronto: motorFalso(DESPESAS),
        children: vista === "perfil" ? createElement(PerfilTecnico, { perfilInicial }) : createElement(VistaDespesas),
      }),
    }));
  });
  await esperar();
}

describe("N2 — despesas com o lançamento desligado: só leitura", () => {
  it("regra pura: desligado, nenhuma despesa se corrige nem se exclui; ligado, a pendente sim (como antes)", () => {
    expect(podeCorrigirDespesa(despesa({}), false)).toBe(false);
    expect(podeCorrigirDespesa(despesa({}), true)).toBe(true);
    expect(podeCorrigirDespesa(despesa({}))).toBe(true);
    expect(podeCorrigirDespesa(despesa({ situacao: "APROVADA" }), true)).toBe(false);
  });

  it("Perfil: a linha Despesas fica, com o que espera aprovação à direita", async () => {
    await abrir("perfil", false);
    const linha = $("[data-linha-perfil='despesas']");
    expect(linha).toBeTruthy();
    expect(texto(linha!.querySelector("[data-valor-linha]"))).toMatch(/^R\$\s42,50\s?aguardando aprovação$/);
  });

  it("Minhas despesas: a lista com situação, aprovação e reembolso; sem Lançar, sem Corrigir, sem Excluir", async () => {
    await abrir("despesas", false);
    expect($$("[data-lista-despesas] > li").map((li) => li.getAttribute("data-despesa"))).toEqual(["PENDENTE", "APROVADA", "RECUSADA"]);
    expect(texto($("[data-previsao-reembolso]"))).toBe("Reembolso previsto para 10/12");
    expect(texto($("[data-motivo-recusa]"))).toBe("Motivo: Sem cupom legível");
    expect($("[data-lancar-despesa]")).toBeNull();
    expect($("[data-acoes-despesa]")).toBeNull();
    expect($("[data-corrigir-despesa]")).toBeNull();
    expect($("[data-excluir-despesa]")).toBeNull();
    expect(texto($("[data-despesas-so-leitura]"))).toBe(ROTULO_DESPESAS_SO_LEITURA);
  });

  it("lançamento ligado: nada muda (Lançar, e Corrigir/Excluir na pendente)", async () => {
    await abrir("despesas", true);
    expect($("[data-lancar-despesa]")).toBeTruthy();
    expect($("[data-corrigir-despesa='pend']")).toBeTruthy();
    expect($("[data-excluir-despesa='pend']")).toBeTruthy();
    expect($("[data-despesas-so-leitura]")).toBeNull();
  });

  // Segunda rodada da varredura (decisão do Edione, 22/12): "o que o servidor recusa não aparece". Quem só consulta OS
  // (sem Editar nem Concluir) não lança despesa (a fila recusa): a linha some do Perfil. E, se abrir a lista por outro
  // caminho, nada de Corrigir, Excluir ou Reenviar (o servidor recusaria do mesmo jeito)
  it("só consulta OS: sem a linha Despesas no Perfil; a lista, se aberta, fica só para leitura", async () => {
    await abrir("perfil", true, false);
    expect($("[data-linha-perfil='despesas']")).toBeNull();
    if (root) act(() => root!.unmount()); root = undefined; caixa.remove();
    await abrir("despesas", true, false);
    expect($("[data-lancar-despesa]")).toBeNull();
    expect($("[data-corrigir-despesa]")).toBeNull();
    expect($("[data-excluir-despesa]")).toBeNull();
    expect($("[data-reenviar-despesa]")).toBeNull();
  });
});
