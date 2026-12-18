// @vitest-environment happy-dom
/**
 * Teste de campo 05/12, R3 (4): o modal "Emitir NFS-e" mostra em cada nota onde o serviço foi prestado, e se o ISS
 * veio da regra da cidade ou do cadastro do serviço.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { montarPermissoes } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {}, back: () => {} }),
  usePathname: () => "/x", useSearchParams: () => new URLSearchParams(),
}));

const FISCAL = montarPermissoes({ financeiro: ["visualizar", "medicoes", "fiscal"] });
const grupo = (chave: string, extra: Record<string, unknown>) => ({
  chave, rotulo: `Código 140101 (LC 116 14.01)`, codigoLc116: "14.01", codigoTributacao: "140101", aliquota: 5, retido: false,
  valorServicos: 100, valorDesconto: 0, discriminacao: "Manutenção", itens: [{ id: `i-${chave}`, descricao: "Manutenção", quantidade: 1, valorTotal: 100, desconto: 0 }],
  ...extra,
});
const PREVIA = {
  medicao: { id: "m1", numero: "MED-1", status: "PC_RECEBIDO" }, ambiente: "HOMOLOGACAO", ambienteLabel: "Homologação (testes)",
  tomador: { nome: "Rede Exemplo", cpfCnpj: "11222333000181" }, pendencias: [], itensSemServico: [], jaEmNota: 0, produtos: { quantidade: 0, valor: 0 },
  grupos: [
    grupo("g1", { municipio: "Senador Canedo/GO", aliquota: 2, retido: true, locais: ["Senador Canedo/GO"] }),
    grupo("g2", { municipio: null, locais: ["Goiânia/GO"] }),
    grupo("g3", { municipio: null, locais: [] }),
  ],
};
// 17/12, item 2: com o município de incidência (Termofrio: Senador Canedo, serviço em Goiânia)
const PREVIA_INCIDENCIA = {
  ...PREVIA,
  grupos: [
    grupo("g1", { municipio: null, locais: ["Goiânia/GO"], incidencia: { tipo: "PRESTADOR", cidade: "Senador Canedo", uf: "GO", motivo: null } }),
    grupo("g2", { municipio: "Goiânia/GO", aliquota: 2.5, locais: ["Goiânia/GO"], incidencia: { tipo: "LOCAL", cidade: "Goiânia", uf: "GO", motivo: "servico" } }),
  ],
};
let previa: unknown = PREVIA;

let root: Root; let caixa: HTMLDivElement;
beforeEach(() => {
  previa = PREVIA;
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    const u = new URL(url, "http://localhost");
    const json = (corpo: unknown) => new Response(JSON.stringify(corpo), { status: 200, headers: { "Content-Type": "application/json" } });
    if (u.pathname === "/api/fiscal/notas") return json({ medicaoId: "m1", podeEmitir: true, notas: [], previa });
    return json([]);
  }));
});
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); vi.unstubAllGlobals(); document.body.innerHTML = ""; });
const esperar = () => act(async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0)); });

describe("Emitir NFS-e: local da prestação em cada nota", () => {
  it("mostra a cidade do local; sem regra da cidade, avisa que o ISS é o do serviço; sem local, o campo vazio", async () => {
    const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
    const { EmitirNfseModal } = await import("@/components/fiscal/nfse-notas");
    caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
    await act(async () => {
      root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes: FISCAL, children: createElement(EmitirNfseModal, { medicaoId: "m1", origem: "MEDICAO", onFechar: () => {}, onEmitido: () => {} }) }));
    });
    await esperar();
    const linhas = [...document.querySelectorAll("[data-local-prestacao]")].map((e) => (e.textContent ?? "").replace(/\s+/g, " ").trim());
    expect(linhas).toEqual([
      "Município de prestação do serviço *Senador Canedo/GO",
      "Município de prestação do serviço *Goiânia/GOISS do cadastro do serviço",
      "Município de prestação do serviço *—", // sem local: o campo fica vazio, como no Conta Azul
    ]);
    // o tomador continua o cliente
    expect(document.body.textContent).toContain("Rede Exemplo");
  });

  it("17/12, item 2: cada nota diz onde o ISS é devido; o local vai como informação", async () => {
    previa = PREVIA_INCIDENCIA;
    const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
    const { EmitirNfseModal } = await import("@/components/fiscal/nfse-notas");
    caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
    await act(async () => {
      root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes: FISCAL, children: createElement(EmitirNfseModal, { medicaoId: "m1", origem: "MEDICAO", onFechar: () => {}, onEmitido: () => {} }) }));
    });
    await esperar();
    const t = (sel: string) => [...document.querySelectorAll(sel)].map((e) => (e.textContent ?? "").replace(/\s+/g, " ").trim());
    expect(t("[data-incidencia]")).toEqual([
      "Município de incidência do ISSSenador Canedo (GO)ISS devido em Senador Canedo/GO (município do prestador) · ISS do cadastro do serviço",
      "Município de incidência do ISSGoiânia (GO)ISS devido em Goiânia/GO (local da prestação: exceção marcada no serviço)",
    ]);
    expect(t("[data-local-prestacao]")).toEqual([
      "Município de prestação do serviço *Goiânia/GOVai na nota como informação",
      "Município de prestação do serviço *Goiânia/GOVai na nota como informação",
    ]);
  });
});
