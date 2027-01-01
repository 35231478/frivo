// @vitest-environment happy-dom
/**
 * O dia do técnico (01/01): o app fechou entre o Concluir e a assinatura. De volta, o Meu dia mostrava só "Concluída",
 * embora o relatório do cliente mostre a assinatura: a falta só aparecia no escritório.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("@/components/tecnico/contexto", async (orig) => ({
  ...(await orig<typeof import("@/components/tecnico/contexto")>()),
  useTecnico: () => ({ config: { exibirDadosCliente: true, oQueLevar: false }, usuario: { podeGravar: true }, estado: {}, motor: null }),
}));
import { CartaoCompacto } from "@/components/tecnico/inicio-dia";
import { guardadoDoRetrato } from "@/lib/tecnico/chegada";
import type { CartaoTela, OperacaoFila, RetratoAtividade } from "@/lib/tecnico/offline/tipos";

const ACEITE = { situacao: null, nome: null, confirmadoEm: null, osConcluida: false, ultimaDaOs: true, noRelatorio: true };
const retrato = (aceite: object | null) => ({
  cartao: { atividadeId: "a1", osId: "os1", osNumero: "OS-0001" }, aceite: aceite && { ...ACEITE, ...aceite },
  execucao: {
    atividade: { id: "a1", titulo: "Preventiva", status: "EM_ANDAMENTO", tipoOs: null }, os: { id: "os1", numero: "OS-0001", status: "EM_EXECUCAO", clienteId: "c1", unidadeId: null },
    bloqueada: false, equipamentos: [], adicionais: [], fotosServico: [], conclusao: { ok: true, semEquipamento: false, dispensa: null, pendencias: [], atendidos: 0, naoAtendidos: 0, mensagem: null },
  },
  equipamentosUnidade: [], checklistsPorTipo: {}, geradoEm: "2026-11-12T12:00:00.000Z",
}) as unknown as RetratoAtividade;
const op = (seq: number, tipo: string, dados: object) => ({ seq, id: `o${seq}`, tipo, atividadeId: "a1", dados, criadoEm: "2026-11-12T14:00:00.000Z", estado: "pendente" }) as unknown as OperacaoFila;
const CONCLUIR = op(1, "concluir", { resumo: "Feito" });
const falta = (aceite: object | null, ...fila: OperacaoFila[]) => !!guardadoDoRetrato(retrato(aceite), Date.parse("2026-11-12T12:00:00Z"), fila).faltaAssinatura;

describe("a OS concluída sem a assinatura que o relatório mostra", () => {
  it("falta: concluída neste celular, sem assinatura nem motivo (sem sinal também)", () => {
    expect(falta({}, CONCLUIR)).toBe(true);
  });
  it("não falta: em andamento, assinada, com o motivo, já confirmada, ou relatório sem assinatura", () => {
    expect(falta({})).toBe(false);
    expect(falta({}, CONCLUIR, op(2, "aceite", { nome: "Paulo Reis", assinatura: "x" }))).toBe(false);
    expect(falta({}, CONCLUIR, op(2, "aceiteRecusado", { motivo: "Ninguém no local" }))).toBe(false);
    expect(falta({ recusa: { motivo: "Ninguém no local", em: "2026-11-12T14:00:00.000Z" } }, CONCLUIR)).toBe(false);
    expect(falta({ situacao: "CONFIRMADO", nome: "Paulo Reis" }, CONCLUIR)).toBe(false);
    expect(falta({ noRelatorio: undefined }, CONCLUIR)).toBe(false);
    expect(falta(null, CONCLUIR)).toBe(false);
  });
});

describe("o cartão em Concluídas", () => {
  let raiz: Root; let caixa: HTMLDivElement;
  beforeEach(() => { caixa = document.createElement("div"); document.body.appendChild(caixa); raiz = createRoot(caixa); });
  afterEach(() => { act(() => raiz.unmount()); caixa.remove(); });
  const c = { atividadeId: "a1", osId: "os1", osNumero: "OS-0001", titulo: "Preventiva", status: "EM_ANDAMENTO", hora: "11:30", cliente: "Hospital Exemplo", unidade: null, endereco: null, rota: null, equipamentos: 0, atendidos: 0 } as unknown as CartaoTela;
  const estado = async (...fila: OperacaoFila[]) => {
    await act(async () => { raiz.render(createElement(CartaoCompacto, { c, fila, guardado: guardadoDoRetrato(retrato({}), Date.parse("2026-11-12T12:00:00Z"), fila) })); });
    return [...caixa.querySelectorAll("[data-estado-linha] > span")].map((e) => e.textContent);
  };
  it("diz o que falta, até a assinatura", async () => {
    expect(await estado(CONCLUIR)).toEqual(["Concluída", "Falta a assinatura do cliente"]);
    expect(await estado(CONCLUIR, op(2, "aceite", { nome: "Paulo Reis", assinatura: "x" }))).toEqual(["Concluída"]);
  });
});
