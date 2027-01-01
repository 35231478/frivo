// @vitest-environment happy-dom
/**
 * Configurações › Impressão da OS — a tela num DOM de verdade (happy-dom), API simulada:
 *  - ligar/desligar a seção e escolher "Cliente vê" × "Só interno" muda os contadores das versões;
 *  - seção desligada trava a escolha de quem vê;
 *  - Salvar envia a config inteira; erro da API aparece; "Voltar ao padrão" volta tudo;
 *  - sem permissão de gerenciar: tudo travado, sem Salvar.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { CONFIG_RELATORIO_PADRAO } from "@/lib/relatorio-os/config";

vi.mock("next/navigation", async (original) => ({ ...(await original<typeof import("next/navigation")>()), useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), back: vi.fn() }) }));

vi.mock("@/components/ui/avisos", async (original) => {
  const real = await original<typeof import("@/components/ui/avisos")>();
  return { ...real, toast: vi.fn(real.toast) };
});

let root: Root;
let caixa: HTMLDivElement;
let resposta: { status: number; corpo: unknown };
const enviados: { url: string; metodo: string; corpo: any }[] = [];

beforeEach(() => {
  enviados.length = 0;
  resposta = { status: 200, corpo: {} };
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => {
    enviados.push({ url, metodo: String(init.method), corpo: JSON.parse(String(init.body)) });
    return new Response(JSON.stringify(resposta.corpo), { status: resposta.status, headers: { "Content-Type": "application/json" } });
  }));
});
afterEach(() => { act(() => root.unmount()); caixa.remove(); vi.unstubAllGlobals(); });

async function montar(podeEditar = true, inicial = CONFIG_RELATORIO_PADRAO, mais: object = {}) {
  const { ImpressaoOsClient } = await import("@/components/config/impressao-os-client");
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  await act(async () => { root.render(createElement(ImpressaoOsClient, { inicial, podeEditar, ...mais })); });
}
const $ = <T extends Element = HTMLElement>(sel: string) => caixa.querySelector(sel) as T | null;
const clicar = async (el: Element | null) => { await act(async () => { (el as HTMLElement).click(); }); };
const linha = (id: string) => $(`[data-secao="${id}"]`)!;
const chave = (id: string) => linha(id).querySelector('[role="switch"]') as HTMLButtonElement;
const conta = () => $("[data-conta-secoes]")!.textContent;
const botao = (t: string) => [...caixa.querySelectorAll("button")].find((b) => b.textContent?.trim() === t) ?? null;

describe("tela Impressão da OS", () => {
  // Relatório único (decisão do Edione, 21/12): sem "Cliente vê / Só interno"; um interruptor por seção, um contador
  it("um interruptor por seção atualiza o contador; ligar grava as duas chaves juntas; salvar envia tudo", async () => {
    await montar();
    expect(conta()).toBe("11"); // os padrões "só interno" (previstos, não atendidos e horários) não aparecem
    expect(linha("tempos").querySelector("[data-quem]")).toBeNull();
    expect(chave("tempos").getAttribute("aria-checked")).toBe("false");
    await clicar(chave("tempos"));
    expect(chave("tempos").getAttribute("aria-checked")).toBe("true");
    expect(conta()).toBe("12");
    await clicar(chave("equipe"));
    expect(chave("equipe").getAttribute("aria-checked")).toBe("false");
    expect(conta()).toBe("11");
    await clicar(botao("Salvar"));
    expect(enviados).toEqual([{ url: "/api/configuracoes/impressao-os", metodo: "PUT", corpo: {
      ...CONFIG_RELATORIO_PADRAO,
      tempos: { ativo: true, cliente: true }, equipe: { ativo: false, cliente: false },
      // Leva J: "Mostrar especialidades do técnico" vai junto (padrão ligado)
      mostrarEspecialidadesTecnico: true,
      antes: { ...CONFIG_RELATORIO_PADRAO, mostrarEspecialidadesTecnico: true },
    } }]);
    // Leva 3 da padronização: a confirmação do salvar é o toast (não mais o texto verde na tela)
    const { toast } = await import("@/components/ui/avisos");
    expect(vi.mocked(toast).mock.calls.map((c) => c[0])).toEqual(["Configuração salva. Vale para os próximos relatórios."]);
    expect($('[role="alert"]')).toBeNull();
  });

  it("o valor antigo 'só interno' (ativo sem cliente) aparece desligado; erro da API aparece; restaurar padrão volta tudo", async () => {
    await montar(true, { ...CONFIG_RELATORIO_PADRAO, fotos: { ativo: true, cliente: false } });
    expect(chave("fotos").getAttribute("aria-checked")).toBe("false");
    expect(conta()).toBe("10");
    resposta = { status: 403, corpo: { erro: "Sem permissão para esta ação. Fale com o administrador." } };
    await clicar(botao("Salvar"));
    expect($('[role="alert"]')!.textContent).toBe("Sem permissão para esta ação. Fale com o administrador.");
    await clicar(botao("Voltar ao padrão"));
    expect(conta()).toBe("12"); // o da empresa nova: com "Horários e duração"
    expect(chave("tempos").getAttribute("aria-checked")).toBe("true");
    expect($('[role="alert"]')).toBeNull();
  });

  it("Voltar ao padrão volta também o modelo e as fotos por tipo e o produto e o método; o aviso dos já enviados aparece", async () => {
    await montar(true, CONFIG_RELATORIO_PADRAO, {
      tiposOs: [{ id: "t1", nome: "Higienização", modeloRelatorio: "HIGIENIZACAO", relatorioFotosPorEquipamento: 2 }, { id: "t2", nome: "Corretiva", modeloRelatorio: null, relatorioFotosPorEquipamento: null }],
      higienizacaoInicial: { produto: "Bactericida Fictício", fabricante: "Química Exemplo", registro: "MS 0", metodo: "Pulverização" }, especialidadesInicial: false,
    });
    expect($("[data-vale-nos-proximos]")!.textContent).toBe("Vale para os próximos relatórios. O relatório já emitido não muda.");
    await clicar(botao("Salvar"));
    expect(enviados[0].corpo).toMatchObject({ modelosPorTipo: { t1: "HIGIENIZACAO", t2: null }, fotosPorTipo: { t1: 2, t2: null }, higienizacao: { produto: "Bactericida Fictício" }, mostrarEspecialidadesTecnico: false, tempos: { ativo: true, cliente: false } });
    await clicar(botao("Voltar ao padrão"));
    expect(enviados).toHaveLength(1); // preenche, não grava
    await clicar(botao("Salvar"));
    const { antes: _aberto, ...gravado } = enviados[1].corpo;
    expect(gravado).toEqual({
      ...CONFIG_RELATORIO_PADRAO, tempos: { ativo: true, cliente: true }, mostrarEspecialidadesTecnico: true,
      modelosPorTipo: { t1: null, t2: null }, modelosEmpresaPorTipo: { t1: null, t2: null }, fotosPorTipo: { t1: null, t2: null }, higienizacao: { produto: null, fabricante: null, registro: null, metodo: null },
    });
  });

  it("sem permissão de gerenciar: tudo travado e sem Salvar", async () => {
    await montar(false);
    expect(chave("fotos").disabled).toBe(true);
    expect(botao("Salvar")).toBeNull();
    expect($("[data-somente-leitura]")).not.toBeNull();
    await clicar(chave("fotos"));
    expect(conta()).toBe("11");
  });
});
