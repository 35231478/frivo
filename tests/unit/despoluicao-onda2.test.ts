// @vitest-environment happy-dom
/**
 * Despoluição — Onda 2 (Contratos): o que a onda garante além do ratchet.
 *  - contrato-form usa o toast da casa (sem toast local, sem "!") e o texto do reajuste é impessoal;
 *  - lista de contratos: cartões de resumo neutros; cor só nos alertas e só quando há o que alertar;
 *    botão "Novo contrato" em caixa de frase;
 *  - relatório: as cores do donut e da legenda são os tokens de status (nenhum hex solto).
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { acento, status } from "@/lib/ui/tokens";
import { PermissoesProvider } from "@/components/providers/permissoes-provider";
import { permissoesTotais } from "@/lib/permissoes";

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/contratos",
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {} }),
}));
vi.mock("@/components/acoes-massa/selecao", () => ({
  useAcoesMassaDisponiveis: () => false,
  CheckboxLinha: () => null,
  CheckboxPagina: () => null,
}));

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const RAIZ = path.resolve(__dirname, "../..");
const ler = (rel: string) => readFileSync(path.join(RAIZ, rel), "utf8");

let root: Root, caixa: HTMLDivElement;
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); });
// As telas de contrato ficam dentro do provider de permissões: "Novo contrato" e "Gerar OS" passaram
// a sair da tela de quem não pode (leva 6A). Aqui o assunto é a pintura, não a permissão.
async function montar(el: any) {
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => {
    root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes: permissoesTotais(), children: el }));
  });
}
const $ = (sel: string) => caixa.querySelector(sel) as HTMLElement | null;

describe("contrato-form", () => {
  const src = ler("components/forms/contrato-form.tsx");
  it("toast da casa, sem toast local e sem exclamação", () => {
    expect(src).toContain('import { toast } from "@/components/ui/avisos";');
    expect(src).not.toMatch(/setToast|mostrarToast|fixed top-5 right-5/);
    expect(src).toContain('isEditing ? "Contrato salvo." : "Contrato criado."');
    expect(src).not.toMatch(/toast\([^)]*!["'`]/);
  });
  it("reajuste: descrição e dica impessoais, sem 'você' nem 'pra'; a dica guarda as regras", () => {
    const dica = src.match(/label="Reajuste anual"\s+description="([^"]+)"\s+dica="([^"]+)"/)!;
    expect(dica, "ToggleSwitch do reajuste").toBeTruthy();
    const [, descricao, texto] = dica;
    expect(descricao).toBe("No aniversário, o sistema sugere o valor novo; a aplicação é manual.");
    for (const regra of ["Contratos › Reajustes", "sino", "manual", "já cobrado não muda", "12 meses"]) expect(texto).toContain(regra);
    expect(`${descricao} ${texto}`).not.toMatch(/(?<![\wÀ-ú])(?:você|pra)(?![\wÀ-ú])/i);
  });
  it("o local sugerido do cliente é uma caixa neutra (sem acento de orientação)", () => {
    const caixaLocal = src.match(/<div className="([^"]+)" data-local-pendente>/)![1];
    expect(caixaLocal).toContain("border-surface-border");
    expect(caixaLocal).not.toMatch(/primary|acento/);
  });
});

describe("lista de contratos", () => {
  const base = { contratos: [], total: 0, pagina: 1, porPagina: 25, somaMensalFiltrada: 0, somaAnualFiltrada: 0, opcoesClientes: [] };
  it("quadros do alto na cor da situação, com R$, como no Conta Azul; o aviso de vencidos só quando há; 'Novo contrato' em caixa de frase", async () => {
    const { ContratosListaClient } = await import("@/components/contratos/contratos-lista-client");
    await montar(createElement(ContratosListaClient, { ...base, resumo: { ativos: 3, valorMensalTotal: 1000, valorAnualTotal: 12000, vencendo: 0, vencidos: 0, diasAviso: 30 } } as any));
    const valor = (id: string) => $(`[data-card="${id}"] [data-card-valor]`)!;
    expect(valor("ativos").textContent).toMatch(/^R\$\s1\.000,00$/);
    expect(valor("vencendo").getAttribute("class")).toContain("atencao");
    expect(valor("encerrados").getAttribute("class")).toContain("atrasado");
    expect($("[data-ver-vencidos]")).toBeNull();
    expect(caixa.textContent).toContain("Novo contrato");
    expect(caixa.textContent).not.toContain("Novo Contrato");
    act(() => root.unmount()); caixa.remove();
    await montar(createElement(ContratosListaClient, { ...base, resumo: { ativos: 3, valorMensalTotal: 1000, valorAnualTotal: 12000, vencendo: 2, vencidos: 1, diasAviso: 30 } } as any));
    expect($('[data-card="vencendo"]')!.textContent).toContain("Próximos do término (2)");
    expect(valor("vencendo").getAttribute("class")).toContain("atencao");
    expect($("[data-ver-vencidos]")!.getAttribute("class")).toContain("atrasado");
  });
});

describe("relatório de contratos", () => {
  it("donut e legenda com os tokens de status (sem hex solto no componente)", async () => {
    expect(ler("components/contratos/relatorio-contratos-client.tsx")).not.toMatch(/#[0-9A-Fa-f]{6}/);
    const { RelatorioContratosClient } = await import("@/components/contratos/relatorio-contratos-client");
    const item = (id: string, statusMes: string) => ({ contratoId: id, numero: `CT-${id}`, cliente: "Cliente", clienteId: "c", periodicidade: "MENSAL", valorMensal: 100, statusMes, progresso: 0, dataAgendada: new Date().toISOString(), os: null, ultimaManutencao: null });
    await montar(createElement(RelatorioContratosClient, { mes: 11, ano: 2026, itens: [item("1", "CONCLUIDO"), item("2", "EM_ANDAMENTO"), item("3", "PENDENTE"), item("4", "ATRASADO")], tecnicos: [], clientes: [] } as any));
    const cores = [...caixa.querySelectorAll("span.w-3.h-3.rounded-sm")].map((e) => (e.getAttribute("style") ?? "").toLowerCase());
    expect(cores).toHaveLength(4);
    const esperadas = [status.ok.DEFAULT, acento.DEFAULT, status.atencao.DEFAULT, status.atrasado.DEFAULT].map((c) => c.toLowerCase());
    esperadas.forEach((cor, i) => expect(cores[i], `legenda ${i}`).toContain(cor));
  });

  it("contrato de vários locais: \"1 de 2 locais\" na linha e, aberto, a situação de cada um com a OS", async () => {
    const { RelatorioContratosClient } = await import("@/components/contratos/relatorio-contratos-client");
    const dia = "2026-11-25T15:00:00.000Z", os = { id: "o1", numero: "OS-10", status: "CONCLUIDA", previsaoConclusao: dia, tecnicoId: "t1", tecnicoNome: "Lia" };
    const item = { contratoId: "k", numero: "CT-1", cliente: "Rede", clienteId: "c", periodicidade: "MENSAL", valorMensal: 100, statusMes: "EM_ANDAMENTO", progresso: 50, dataAgendada: dia, os, ultimaManutencao: null, locaisFeitos: 1,
      locais: [{ unidadeId: "u1", nome: "Loja 01", statusMes: "CONCLUIDO", dataAgendada: dia, os }, { unidadeId: "u2", nome: "Loja 02", statusMes: "PENDENTE", dataAgendada: dia, os: null }] };
    await montar(createElement(RelatorioContratosClient, { mes: 11, ano: 2026, itens: [item], tecnicos: [], clientes: [] } as any));
    expect(caixa.querySelector("[data-locais-feitos]")!.textContent).toBe("1 de 2 locais");
    await act(async () => { (caixa.querySelector("[data-locais-feitos]")!.closest("button") as HTMLElement).click(); });
    expect([...caixa.querySelectorAll("[data-local-do-mes]")].map((l) => l.getAttribute("data-local-do-mes"))).toEqual(["CONCLUIDO", "PENDENTE"]);
    expect(caixa.querySelector('[data-locais-do-mes] a')!.getAttribute("href")).toBe("/ordens/o1");
  });
});
