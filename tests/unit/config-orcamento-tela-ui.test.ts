// @vitest-environment happy-dom
/**
 * Configurações › Orçamentos e propostas, na tela: número vazio ou fora da faixa é erro no campo e nada vai ao servidor;
 * no limite, salva; ISS acima de 5% avisa e não impede; "Formação de preço" volta ao padrão e aparece com ou sem a Frivo IA.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { permissoesTotais } from "@/lib/permissoes";
import { avisoIssAlto } from "@/lib/fiscal/aviso-iss";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {}, back: () => {} }), usePathname: () => "/x", useSearchParams: () => new URLSearchParams(),
}));
const servidor = vi.hoisted(() => ({ ia: true }));
vi.mock("@/lib/auth", () => ({ auth: async () => ({ user: { id: "u1", empresaId: "e1", role: "ADMIN", permissoes: permissoesTotais() } }) }));
vi.mock("@/lib/prisma", () => ({ prisma: { configuracao: { upsert: async () => ({ orcamentoValidadeDias: 10, orcamentoNormas: [], issAliquota: 0 }) } } }));
vi.mock("@/lib/modulos/servidor", async (orig) => ({ ...(await orig<object>()), temModulo: async (_e: string, m: string) => m === "frivoIa" && servidor.ia }));
vi.mock("@/lib/ia/orcamento/preco-server", () => ({ lerConfigPreco: async () => ({ margemPct: 30, impostosPct: 10, custoKm: 2, custoVisita: 40, custoHora: null, kmVisita: null }), custoHoraDaEquipe: async () => ({ custoHora: 38.5, pessoas: 2 }) }));

let root: Root, caixa: HTMLDivElement, enviados: any[];
beforeEach(() => {
  enviados = [];
  vi.stubGlobal("fetch", vi.fn(async (_u: string, init?: RequestInit) => { if (init?.method === "PUT") enviados.push(JSON.parse(String(init.body))); return new Response("{}", { status: 200 }); }));
});
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); vi.unstubAllGlobals(); document.body.innerHTML = ""; });
const montar = async (el: ReactElement) => {
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root.render(el); });
};
const $ = <T extends Element = HTMLInputElement>(s: string) => document.querySelector(s) as T | null;
const digitar = (s: string, v: string) => act(() => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call($(s), v);
  $(s)!.dispatchEvent(new Event("input", { bubbles: true }));
});
const clicar = (s: string) => act(async () => { $<HTMLButtonElement>(s)!.click(); await new Promise((r) => setTimeout(r, 20)); });
const erro = (nome: string) => $(`[data-campo-nome="${nome}"] [data-erro-campo]`)?.textContent ?? null;

describe("Orçamentos e propostas", () => {
  const abrir = async () => {
    const { OrcamentoPadroesClient } = await import("@/components/config/orcamento-padroes-client");
    await montar(createElement(OrcamentoPadroesClient, { podeEditar: true, inicial: { orcamentoValidadeDias: 10, orcamentoGarantiaServico: null, orcamentoGarantiaPecas: null, orcamentoNaoIncluso: null, orcamentoNormas: [] } }));
  };
  it("vazio e fora da faixa: erro no campo, com o limite, e nada vai ao servidor; no limite, salva", async () => {
    await abrir();
    digitar("[data-validade-dias]", ""); digitar("[data-dias-pedido-cliente]", "91"); digitar("[data-dias-orcamento-a-fazer]", "0");
    await clicar("[data-salvar-padroes-orcamento]");
    expect(enviados).toHaveLength(0);
    expect([erro("orcamentoValidadeDias"), erro("pedidoClienteDiasAlerta"), erro("orcamentoPendenciaDias")]).toEqual(["Informe de 1 a 365 dias.", "Informe de 1 a 90 dias.", "Informe de 1 a 30 dias úteis."]);
    digitar("[data-validade-dias]", "365"); digitar("[data-dias-pedido-cliente]", "90"); digitar("[data-dias-orcamento-a-fazer]", "1");
    await clicar("[data-salvar-padroes-orcamento]");
    expect(enviados).toEqual([expect.objectContaining({ orcamentoValidadeDias: "365", pedidoClienteDiasAlerta: "90", orcamentoPendenciaDias: "1" })]);
  });
  it("ISS: 5% sem aviso; acima avisa e salva; a linha de apoio diz que rege a nota e a retenção", async () => {
    await abrir();
    expect($("[data-iss-alcance]")!.textContent).toMatch(/NFS-e.*retenção/);
    digitar("[data-iss-orcamento]", "5");
    expect($("[data-aviso-iss-alto]")).toBeNull();
    digitar("[data-iss-orcamento]", "50");
    expect($("[data-aviso-iss-alto]")!.textContent).toContain("ISS de 50%: acima do teto de 5%");
    await clicar("[data-salvar-padroes-orcamento]");
    expect(enviados[0].issAliquota).toBe("50");
    expect([avisoIssAlto("5,00"), avisoIssAlto(""), avisoIssAlto("abc"), avisoIssAlto(null)]).toEqual([null, null, null, null]);
    expect(avisoIssAlto("5,01")).toContain("5,01%");
  });
});

describe("Formação de preço", () => {
  it("Voltar ao padrão preenche e só grava no Salvar", async () => {
    const { PrecoCustoConfig } = await import("@/components/config/preco-custo-config");
    await montar(createElement(PrecoCustoConfig, { podeEditar: true, inicial: { margemPct: 30, impostosPct: 10, custoKm: 2, custoVisita: 40, custoHora: null, kmVisita: null } }));
    await clicar("[data-voltar-ao-padrao]");
    expect(enviados).toHaveLength(0);
    await clicar("[data-salvar-preco-custo]");
    // `antes` é o que a tela leu, para o servidor conferir a mudança de outra pessoa
    expect(enviados.map(({ antes: _lido, ...corpo }) => corpo)).toEqual([{ margemPct: 0, impostosPct: 0, custoKm: null, custoVisita: null, custoHora: null, kmVisita: null }]);
  });
  it("aparece com a Frivo IA ligada ou desligada (o cadastro do serviço usa), com a hora do Custo de pessoal como referência", async () => {
    const { TelaOrcamento } = await import("@/components/config/telas/orcamento");
    servidor.ia = true;
    expect(renderToStaticMarkup(await TelaOrcamento())).toContain("data-preco-custo-config");
    servidor.ia = false;
    const html = renderToStaticMarkup(await TelaOrcamento());
    expect(html).toContain("data-preco-custo-config");
    expect(html).toMatch(/38,50 \(Custo de pessoal\)/);
    expect(html).toContain("data-padroes-orcamento");
  });
});

describe("E-mails automáticos", () => {
  it("sem a opção que não agia; as que ficam continuam", async () => {
    const { OPCOES_CONFIG } = await import("@/lib/navegacao/opcoes-config");
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ ativo: true, notifOrcamentoEnviado: true }), { status: 200 })));
    const { EmailConfigClient } = await import("@/components/config/email-config-client");
    const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
    await montar(createElement(PermissoesProvider, { role: "ADMIN", permissoes: permissoesTotais(), children: createElement(EmailConfigClient) }));
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    expect(caixa.textContent).toContain("Enviar boleto ao emitir");
    expect(caixa.textContent).not.toContain("Orçamento enviado");
    expect(OPCOES_CONFIG.email).not.toContain("Orçamento enviado");
  });
});
