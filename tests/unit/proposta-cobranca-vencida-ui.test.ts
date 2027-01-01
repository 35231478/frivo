/**
 * Proposta de contrato: "Vencer sempre no dia" antes da primeira venda mostra o mesmo aviso do contrato direto.
 */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { PROPOSTA_VAZIA, PropostaCampos } from "@/components/orcamento/proposta-campos";
import { MSG_COBRANCA_JA_VENCIDA } from "@/lib/contratos/vencimentos-tela";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, refresh: () => {} }), usePathname: () => "/orcamentos/novo", useSearchParams: () => new URLSearchParams() }));
beforeAll(() => { vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-01-04T15:00:00Z") }); });
afterAll(() => { vi.useRealTimers(); });

const tela = (p: Partial<typeof PROPOSTA_VAZIA>) =>
  renderToStaticMarkup(createElement(PropostaCampos, { proposta: { ...PROPOSTA_VAZIA, ...p }, onChange: () => {}, tecnicos: [], termoTemplates: [], equipamentos: [] }));

it("começa em 15/01 e vence sempre no dia 10: avisa na tela", () => {
  const html = tela({ dataInicioContrato: "2027-01-15", diaFaturamento: "1", diaVencimentoContrato: "10" });
  expect(html).toContain("data-vence-antes");
  expect(html).toContain(MSG_COBRANCA_JA_VENCIDA);
});
it("vence no dia 20, ou no dia da geração: sem aviso", () => {
  expect(tela({ dataInicioContrato: "2027-01-15", diaFaturamento: "1", diaVencimentoContrato: "20" })).not.toContain("data-vence-antes");
  expect(tela({ dataInicioContrato: "2027-01-15", diaFaturamento: "1" })).not.toContain("data-vence-antes");
});
