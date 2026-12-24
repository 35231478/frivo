// @vitest-environment happy-dom
/**
 * Câmara fria com temperatura fora da faixa do CADASTRO dela (24/12, dados fictícios): a regra, o cadastro e o aviso no
 * Concluir do app. O aviso nunca impede a conclusão.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { avisoFaixa, avaliarFaixa, textoFaixa } from "@/lib/checklist/faixas";
import { camarasForaDaFaixa, itemNaFaixaDoEquipamento, lerTemperatura, medeTemperaturaInterna, temFaixaDeTemperatura } from "@/lib/equipamento/temperatura";
import { equipamentoSchema } from "@/lib/validations";
import { errosDaTemperatura } from "@/components/equipamentos/campos-temperatura";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), usePathname: () => "/tecnico", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/components/tecnico/contexto", async (orig) => ({
  ...(await orig<typeof import("@/components/tecnico/contexto")>()),
  useTecnico: () => ({ config: { conclusaoObrigatoria: false }, motor: null, usuario: { id: "uT", nome: "João" } }),
}));

const med = (texto: string, unidade: string | null = "°C") => ({ texto, unidade, tipoResposta: "MEDICAO" });
const FAIXA = { temperaturaMin: -22, temperaturaMax: -18 };

describe("a regra", () => {
  it("só a temperatura interna recebe a faixa do cadastro (não o ajuste, nem o ar, nem outra unidade)", () => {
    const sim = ["Temperatura medida na câmara", "Temperatura da câmara ao chegar", "Temperatura da câmara ao sair", "Temperatura interna da câmara", "Temperatura interna após a retomada"];
    const nao = ["Setpoint da câmara", "Temperatura ajustada no controlador", "Temperatura do ar externo", "Temperatura de insuflamento"];
    expect(sim.filter((t) => medeTemperaturaInterna(med(t)))).toEqual(sim);
    expect(nao.filter((t) => medeTemperaturaInterna(med(t)))).toEqual([]);
    expect(medeTemperaturaInterna(med("Temperatura da câmara", "psi"))).toBe(false);
    expect(medeTemperaturaInterna({ ...med("Temperatura da câmara"), tipoResposta: "TEXTO_LONGO" })).toBe(false);
  });
  it("entra no lugar da faixa do checklist, na unidade do item; sem faixa no cadastro, o item fica como é", () => {
    const item = { ...med("Temperatura da câmara ao sair"), valorMin: 0, valorMax: 5 };
    expect(itemNaFaixaDoEquipamento(item, FAIXA)).toMatchObject({ valorMin: -22, valorMax: -18 });
    expect(itemNaFaixaDoEquipamento({ ...item, unidade: "°F" }, { temperaturaMax: -18 })).toMatchObject({ valorMin: null, valorMax: expect.closeTo(-0.4, 5) });
    expect(itemNaFaixaDoEquipamento(item, { temperaturaMin: null, temperaturaMax: null })).toBe(item);
    const f = { min: -22, max: -18 };
    expect(avisoFaixa(avaliarFaixa(-8, f), f, "°C")).toBe("Acima do esperado (-22 a -18 °C)");
    expect(textoFaixa({ min: 115, max: 140 }, "psi")).toBe("115–140 psi"); // as demais seguem como eram
  });
  it("no cadastro: aparece na câmara; vírgula, sinal, limite e ordem", () => {
    expect([temFaixaDeTemperatura({ chave: "CAMARA_FRIA" }), temFaixaDeTemperatura({ chave: "custom:1", nome: "Câmara de congelados" }), temFaixaDeTemperatura({ chave: "VRF", nome: "VRF/VRV" })]).toEqual([true, true, false]);
    expect([lerTemperatura("-18,5"), lerTemperatura(""), lerTemperatura("frio"), lerTemperatura("-300")]).toEqual([-18.5, null, NaN, NaN]);
    expect(errosDaTemperatura({ temperaturaMin: "-18", temperaturaMax: "-22" })).toEqual({ temperaturaMax: "A temperatura máxima deve ser maior que a mínima." });
    expect(errosDaTemperatura({ temperaturaMin: "", temperaturaMax: "-18" })).toEqual({});
    const campos = equipamentoSchema.pick({ temperaturaMin: true, temperaturaMax: true });
    expect(campos.parse({ temperaturaMin: "", temperaturaMax: "-18,5" })).toEqual({ temperaturaMin: null, temperaturaMax: -18.5 });
    expect(campos.parse({})).toEqual({}); // quem não manda não apaga
    expect(campos.safeParse({ temperaturaMax: "-300" }).success).toBe(false);
  });
});

const camara = (chegou: number | null, saiu: number | null, feito = true): any => ({
  feito, equipamento: { id: "c1", titulo: "Câmara de congelados" }, fotos: [], completo: true, faltas: [],
  itens: [["i1", "Temperatura da câmara ao chegar"], ["i2", "Setpoint da câmara"], ["i3", "Temperatura da câmara ao sair"]].map(([id, t], ordem) => ({ id, ordem, ativo: true, ...itemNaFaixaDoEquipamento({ ...med(t), valorMin: null, valorMax: null }, FAIXA) })),
  respostas: { ...(chegou !== null && { i1: { valor: chegou, unidade: "°C" } }), i2: { valor: 20, unidade: "°C" }, ...(saiu !== null && { i3: { valor: saiu, unidade: "°C" } }) },
});

describe("o aviso no Concluir", () => {
  it("vale a última medição: a que chegou quente e saiu fria não avisa", () => {
    expect(camarasForaDaFaixa([camara(-5, -19)])).toEqual([]);
    expect(camarasForaDaFaixa([camara(-19, -8.5)]).map((c) => c.texto)).toEqual(["Câmara de congelados: temperatura alta, -8,5 °C (esperado -22 a -18 °C)"]);
    expect(camarasForaDaFaixa([camara(-8, null)])).toHaveLength(1);
    expect(camarasForaDaFaixa([camara(-30, null)])[0].texto).toContain("temperatura baixa, -30 °C");
    expect(camarasForaDaFaixa([camara(null, null), camara(-8, -8, false)])).toEqual([]);
  });

  let root: Root | null = null;
  afterEach(() => { if (root) act(() => root!.unmount()); root = null; document.body.innerHTML = ""; });
  it("aparece na tela e a conclusão segue num toque", async () => {
    const { ModalConcluir } = await import("@/components/tecnico/execucao");
    const x: any = {
      atividade: { id: "aA", titulo: "Corretiva", status: "EM_ANDAMENTO", tipoOs: null }, os: { id: "osA", numero: "OS-1" }, adicionais: [], equipamentos: [camara(-19, -8)],
      conclusao: { ok: true, semEquipamento: false, pendencias: [], atendidos: 1, naoAtendidos: 0, mensagem: null },
    };
    const onConcluir = vi.fn();
    const caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
    await act(async () => { root!.render(createElement(ModalConcluir, { x, onFechar() {}, onConcluir })); });
    await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
    expect(document.querySelector("[data-camaras-fora]")?.textContent?.replace(/\u00a0/g, " ")).toBe("Câmara de congelados: temperatura alta, -8 °C (esperado -22 a -18 °C)");
    await act(async () => { (document.querySelector("[data-confirmar-conclusao]") as HTMLElement).click(); });
    await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
    expect(onConcluir).toHaveBeenCalledOnce();
  });
});
