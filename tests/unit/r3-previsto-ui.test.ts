// @vitest-environment happy-dom
/**
 * Teste de campo 05/12, R3 (5): o quadro "Previsto x executado" no Resumo da OS, curto e sem tabela.
 */
import { afterEach, describe, expect, it } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import fs from "node:fs";
import path from "node:path";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root; let caixa: HTMLDivElement;
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); document.body.innerHTML = ""; });
const texto = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();

async function montar(os: any) {
  const { PrevistoExecutado } = await import("@/components/os/central/previsto-executado");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root.render(createElement(PrevistoExecutado, { os })); });
}
const eq = (id: string, nome: string, patrimonio: string | null = null) => ({ id, nome, marca: null, modelo: null, patrimonio });

describe("Previsto x executado", () => {
  it("números, a lista dos não atendidos e o orçamento de origem; sem tabela", async () => {
    await montar({
      status: "EM_ANDAMENTO",
      atividades: [{ status: "AGENDADA", equipamentos: [
        { feito: true, equipamentoId: "a", equipamento: eq("a", "Split Recepção") },
        { feito: false, equipamentoId: "b", equipamento: eq("b", "Chiller", "CH-02") },
        { feito: false, equipamentoId: "c", equipamento: eq("c", "Fancoil") },
      ] }],
      orcamentoOrigem: { codigo: "ORC-7", servicos: [{ quantidade: 2 }, { quantidade: 1 }], equipamentosCobertos: ["a", "b", "c", "d"] },
    });
    const card = document.querySelector("[data-cartao='previsto-executado']")!;
    expect(texto(card.querySelector("h2, h3"))).toBe("Previsto x executado");
    // A25: a conta dos vinculados (o "Previstos" só aparece com a quantidade informada na OS)
    expect(texto(card.querySelector("[data-pe='vinculados'] dd"))).toBe("3");
    expect(card.querySelector("[data-pe='previsto']")).toBeNull();
    expect(card.querySelector("[data-pe-aviso]")).toBeNull();
    expect(texto(card.querySelector("[data-pe='atendidos'] dd"))).toBe("1");
    expect(texto(card.querySelector("[data-pe='nao-atendidos'] dd"))).toBe("2");
    expect([...card.querySelectorAll("[data-pe-lista-nao-atendidos] li")].map(texto)).toEqual(["Chiller (CH-02)", "Fancoil"]);
    expect(texto(card.querySelector("[data-pe-orcamento]"))).toBe("Orçamento ORC-7: 3 itens de serviço · 4 equipamentos cobertos (1 fora da OS)");
    expect(card.querySelector("table")).toBeNull();
  });

  it("tudo atendido: sem lista; só orçamento sem equipamento: avisa que não há equipamento vinculado", async () => {
    await montar({ status: "CONCLUIDA", atividades: [{ status: "CONCLUIDA", equipamentos: [{ feito: true, equipamentoId: "a", equipamento: eq("a", "Split") }] }] });
    expect(document.querySelector("[data-pe-lista-nao-atendidos]")).toBeNull();
    expect(texto(document.querySelector("[data-pe='nao-atendidos'] dd"))).toBe("0");
    act(() => root.unmount()); caixa.remove();
    await montar({ status: "ABERTA", atividades: [], orcamentoOrigem: { codigo: "ORC-1", servicos: [{ quantidade: 1 }], equipamentosCobertos: [] } });
    expect(texto(document.querySelector("[data-pe-sem-equipamento]"))).toBe("Nenhum equipamento vinculado à OS.");
    expect(texto(document.querySelector("[data-pe-orcamento]"))).toBe("Orçamento ORC-1: 1 item de serviço");
  });

  it("OS sem equipamento e sem orçamento: o quadro não aparece", async () => {
    await montar({ status: "ABERTA", atividades: [] });
    expect(document.querySelector("[data-cartao='previsto-executado']")).toBeNull();
  });

  it("está na aba Serviços, recolhido depois dos itens (OS igual ao Field, parte 4); a página carrega o orçamento de origem e o equipamento principal", () => {
    const raiz = path.resolve(__dirname, "../..");
    const detalhe = fs.readFileSync(path.join(raiz, "components/os/os-detalhe.tsx"), "utf8");
    const secao = detalhe.slice(detalhe.indexOf("servicos: () => ("), detalhe.indexOf("orcamentos: () => ("));
    expect(secao.indexOf("<PrevistoExecutado os={os} />")).toBeGreaterThan(-1);
    expect(secao.indexOf('{itensDaOs("SERVICO")}')).toBeGreaterThan(-1);
    expect(secao.indexOf('{itensDaOs("SERVICO")}')).toBeLessThan(secao.indexOf("<PrevistoExecutado os={os} />"));
    expect(secao).toContain('dados="previsto-executado"');
    const pagina = fs.readFileSync(path.join(raiz, "app/(dashboard)/ordens/[id]/page.tsx"), "utf8");
    expect(pagina).toContain("orcamentoOrigem: { select: { id: true, codigo: true, status: true, diasIndicados: true, periodoIndicado: true, servicos: { select: { quantidade: true } }, equipamentosCobertos: true");
    expect(pagina).toContain("equipamento: { select: { id: true, nome: true, marca: true, modelo: true, patrimonio: true } },");
  });
});
