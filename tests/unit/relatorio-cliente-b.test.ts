// @vitest-environment happy-dom
/**
 * Revisão do relatório ao cliente (REL-4453), o que faltava: as regras puras e o editor.
 *  - R13 a conclusão e o próximo passo automáticos (das situações; o escritório vence campo a campo);
 *  - R16 o QR na linha do resumo; R15 as linhas do contrato (as mesmas na página e no PDF);
 *  - R18 quem é o Responsável técnico (RT do contrato/PMOC, quem executou, o técnico da atividade) e a assinatura só
 *    a capturada;
 *  - R12 o "Produto aplicado": fora da higienização, só o que é da atividade;
 *  - o editor: o automático como sugestão no campo e "Editar o automático".
 * Com banco real: relatorio-cliente-b-pg.test.ts.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { conclusaoAutomatica, MAX_ITENS_CONCLUSAO } from "@/lib/relatorio-os/conclusao-automatica";
import { resumoDosEquipamentos, type LinhaResumo } from "@/lib/relatorio-os/resumo-equipamentos";
import { linhasContrato, responsavelTecnico } from "@/lib/relatorio-os/responsavel-tecnico";
import { montarConteudoAtividade } from "@/lib/relatorio-os/conteudo-atividade";
import type { BlocoEquipamento } from "@/lib/relatorio-os/dados";
import type { ExecutorRelatorio } from "@/lib/relatorio-os/executado-por";
import { CONFIG_RELATORIO_PADRAO } from "@/lib/relatorio-os/config";

vi.mock("@/components/ui/avisos", () => ({ toast: vi.fn() }));
(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const HIG = ["equipamento higienizado", "equipamentos higienizados"] as const;
const linha = (id: string, situacao: LinhaResumo["situacao"], x: Partial<LinhaResumo> = {}): LinhaResumo => ({
  id, sala: `Sala ${id}`, setor: null, equipamento: "Split", qr: null, situacao, encontrado: [], precisa: null, defeito: situacao === "PARADO" || situacao === "COM_RESTRICAO", ...x,
});

describe("R13: a conclusão automática", () => {
  it("o exemplo do REL-4453: 31 funcionando e 1 parado com o que ele tem; próximo passo, o orçamento de reparo", () => {
    const ls = [linha("p", "PARADO", { sala: "Sala dos professores", encontrado: ["Elétrica desativada."] }), ...Array.from({ length: 31 }, (_, i) => linha(`n${i}`, "FUNCIONANDO"))];
    expect(conclusaoAutomatica(ls, {}, HIG)).toEqual({
      texto: "31 equipamentos higienizados e funcionando. 1 parado: Sala dos professores, elétrica desativada.",
      proximoPasso: "orçamento de reparo do equipamento parado",
    });
  });

  it("todos normais: só a frase do total e nenhum próximo passo; sem situação, só o total; sem linhas, null", () => {
    expect(conclusaoAutomatica([linha("1", "FUNCIONANDO")], {}, HIG)).toEqual({ texto: "1 equipamento higienizado e funcionando.", proximoPasso: null });
    expect(conclusaoAutomatica([linha("1", null), linha("2", null)], {}, HIG)).toEqual({ texto: "2 equipamentos higienizados.", proximoPasso: null });
    expect(conclusaoAutomatica([], {}, HIG)).toBeNull();
  });

  it("parados e em atenção, cada um com o lugar e o achado (sem achado, o que precisa; sem sala, o nome); muitos viram 'e mais N'", () => {
    const r = conclusaoAutomatica([
      linha("1", "PARADO", { sala: null, precisa: "Troca do compressor" }),
      linha("2", "COM_RESTRICAO", { encontrado: ["CO2 alto"] }),
      linha("3", "COM_RESTRICAO"),
    ], { 1: "Split da cozinha" }, HIG)!;
    expect(r.texto).toBe("3 equipamentos higienizados. 1 parado: Split da cozinha, troca do compressor. 2 em atenção: Sala 2, CO2 alto; Sala 3.");
    expect(r.proximoPasso).toBe("orçamento de reparo dos 3 equipamentos com pendência");
    const muitos = Array.from({ length: MAX_ITENS_CONCLUSAO + 2 }, (_, i) => linha(String(i), "PARADO"));
    expect(conclusaoAutomatica(muitos, {}, HIG)!.texto).toMatch(/Sala 4; e mais 2\.$/);
  });

  it("no conteúdo: o escritório vence campo a campo; em branco, o automático; a seção desligada some com os dois", () => {
    const bloco = (id: string, situacao: BlocoEquipamento["situacao"]): BlocoEquipamento => ({
      id, local: { principal: `Sala ${id}`, complemento: null, unidade: null }, titulo: `Split ${id}`, descricao: "Split", fabricante: "LG", tag: null, numeroSerie: null,
      checklist: [], observacoes: [], fotos: [], resumoChecklist: { ok: 0, atencao: 0, naoSeAplica: 0, medicoes: 0 }, checklistTipo: [], situacao,
    });
    const c = (atividade: Record<string, unknown>, config?: any) => montarConteudoAtividade({
      tipoOs: { nome: "Higienização", modeloRelatorio: "HIGIENIZACAO" }, atividade, cliente: { cpfCnpj: "1" }, unidade: null,
      blocos: [bloco("1", "FUNCIONANDO"), bloco("2", "PARADO")], config,
    });
    expect(c({}).conclusao).toEqual({
      texto: "1 equipamento higienizado e funcionando. 1 parado: Sala 2.", proximoPasso: "orçamento de reparo do equipamento parado",
      automatica: { texto: true, proximoPasso: true },
    });
    expect(c({ relatorioProximoPasso: "Visita do eletricista na segunda." }).conclusao).toMatchObject({
      proximoPasso: "Visita do eletricista na segunda.", automatica: { texto: true, proximoPasso: false },
    });
    expect(c({}, { ...CONFIG_RELATORIO_PADRAO, conclusao: { ativo: false, cliente: false } }).conclusao).toBeNull();
  });
});

describe("R16 e R15", () => {
  it("o QR na linha do resumo (o código da etiqueta, sem 'QR QR-')", () => {
    const b = { id: "1", local: { principal: "Auditório", complemento: null, unidade: null }, titulo: "Split", descricao: "Split", fabricante: "LG", tag: null, numeroSerie: null,
      checklistTipo: [], observacoes: [] as string[], situacao: null, necessidade: null };
    const { linhas } = resumoDosEquipamentos([{ ...b, qr: "QR-1525" }, { ...b, id: "2", qr: "1526" }, { ...b, id: "3", qr: null }]);
    expect(linhas.map((l) => l.qr)).toEqual(["QR-1525", "QR 1526", null]);
  });

  it("o contrato, o plano PMOC, a ART e o RT (a mesma regra do cabeçalho)", () => {
    expect(linhasContrato({ contrato: { numero: " CT-77/2026 ", artNumero: "ART-1", responsavelTecnico: { nome: "Lúcia", crea: "SP-506" } } })).toEqual([
      { rotulo: "Contrato", valor: "CT-77/2026" }, { rotulo: "ART", valor: "ART-1" }, { rotulo: "Resp. técnico", valor: "Lúcia (CREA SP-506)" },
    ]);
    expect(linhasContrato({})).toEqual([]);
    expect(linhasContrato({ pmoc: { nome: "PMOC Escola", rtNome: null, rtCrea: null, artNumero: "ART-9" } })).toEqual([{ rotulo: "PMOC", valor: "PMOC Escola" }, { rotulo: "ART", valor: "ART-9" }]);
  });
});

describe("R18: o Responsável técnico", () => {
  const exec = (x: Partial<ExecutorRelatorio> = {}): ExecutorRelatorio => ({
    tecnicoId: "t1", nome: "Rafael Moura", funcao: "Técnico de campo", registro: "CFT 123", concluidoEm: new Date("2026-12-04T18:31:00Z"), assinatura: null, ...x,
  });

  it("com RT no contrato: o RT, com o registro e a ART; a assinatura só se ele executou e tem a capturada", () => {
    const contrato = { numero: "CT-1", artNumero: "ART-5", responsavelTecnico: { nome: "Lúcia Engenheira", crea: "CREA-PE 1234" } };
    expect(responsavelTecnico({ contrato, executores: [exec({ assinatura: "data:image/png;base64,AA" })] })).toEqual({
      nome: "Lúcia Engenheira", detalhe: "CREA-PE 1234 · ART ART-5", conclusao: "Concluído em 04/12/2026 às 15:31", assinatura: null,
    });
    expect(responsavelTecnico({ contrato, executores: [exec(), exec({ nome: "lucia engenheira", assinatura: "data:image/png;base64,BB" })] })!.assinatura).toBe("data:image/png;base64,BB");
  });

  it("sem RT: quem executou (função, registro, a assinatura capturada); sem o 'Executado por', o técnico da atividade; ninguém, null", () => {
    expect(responsavelTecnico({ executores: [exec({ assinatura: "data:image/png;base64,AA" })] })).toMatchObject({ nome: "Rafael Moura", detalhe: "Técnico de campo · CFT 123", assinatura: "data:image/png;base64,AA" });
    expect(responsavelTecnico({ executores: [], tecnico: { nome: "Diego" }, concluidaEm: "2026-12-04T18:31:00Z" })).toEqual({ nome: "Diego", detalhe: null, conclusao: "Concluído em 04/12/2026 às 15:31", assinatura: null });
    expect(responsavelTecnico({ executores: [] })).toBeNull();
  });
});

describe("R12: o Produto aplicado fora da higienização", () => {
  const conteudo = (modeloRelatorio: string | null, materiais: { nome: string; fabricante?: string; registro?: string }[]) => montarConteudoAtividade({
    tipoOs: { nome: "Corretiva", modeloRelatorio }, atividade: {}, cliente: { cpfCnpj: "1" }, unidade: null, blocos: [],
    higienizacaoPadrao: { produto: "Padrão", fabricante: null, registro: null, metodo: "Método padrão" }, materiaisLancados: materiais,
  }).higienizacao;

  it("o material lançado com registro sai em qualquer tipo; o padrão da empresa, só na higienização", () => {
    expect(conteudo(null, [{ nome: "Bactericida", fabricante: "Química", registro: "3.0000" }])).toEqual({ produto: "Bactericida", fabricante: "Química", registro: "3.0000", metodo: null });
    expect(conteudo(null, [{ nome: "Fita PVC" }])).toBeNull();
    expect(conteudo("HIGIENIZACAO", [])).toMatchObject({ produto: "Padrão", metodo: "Método padrão" });
  });
});

describe("o editor: o automático como sugestão e 'Editar o automático'", () => {
  let el: HTMLElement, raiz: Root | null = null;
  beforeEach(() => { el = document.createElement("div"); document.body.appendChild(el); });
  afterEach(() => { if (raiz) act(() => raiz!.unmount()); raiz = null; el.remove(); vi.unstubAllGlobals(); });

  it("em branco, o campo mostra o automático; 'Editar o automático' traz o texto para o campo e salva", async () => {
    const { ConteudoRelatorioAtividade } = await import("@/components/os/conteudo-relatorio-atividade");
    const gravado = {
      acompanhanteNome: null, acompanhanteFuncao: null, relatorioConclusao: null, relatorioProximoPasso: null,
      higienizacaoProduto: null, higienizacaoFabricante: null, higienizacaoRegistro: null, higienizacaoMetodo: null, modelo: null,
      higienizacaoPadrao: { produto: "Padrão", fabricante: null, registro: null, metodo: null }, equipamentos: [],
      conclusaoAutomatica: { texto: "2 equipamentos atendidos e funcionando.", proximoPasso: null },
    };
    const puts: any[] = [];
    vi.stubGlobal("fetch", vi.fn(async (_u: string, init?: RequestInit) => {
      if (init?.method === "PUT") puts.push(JSON.parse(String(init.body)));
      return new Response(JSON.stringify(gravado), { status: 200 });
    }));
    raiz = createRoot(el);
    await act(async () => raiz!.render(createElement(ConteudoRelatorioAtividade, { osId: "os1", atividadeId: "a1" })));
    await act(async () => { el.querySelector<HTMLElement>("[data-editar-conteudo-relatorio]")!.click(); });
    const modal = document.querySelector<HTMLElement>("[data-modal-conteudo-relatorio]")!;
    const campo = modal.querySelector<HTMLTextAreaElement>("[data-campo='relatorioConclusao']")!;
    expect(campo.placeholder).toBe("2 equipamentos atendidos e funcionando.");
    // sem material com registro e fora da higienização: nada de "Produto aplicado" no editor
    expect(modal.querySelector("[data-higienizacao-atividade]")).toBeNull();
    // o próximo passo sem automático: o exemplo de sempre e nenhum botão
    expect(modal.querySelector("[data-editar-automatico='relatorioProximoPasso']")).toBeNull();
    await act(async () => { modal.querySelector<HTMLButtonElement>("[data-editar-automatico='relatorioConclusao']")!.click(); });
    expect(campo.value).toBe("2 equipamentos atendidos e funcionando.");
    expect(modal.querySelector("[data-editar-automatico='relatorioConclusao']")).toBeNull();
    await act(async () => { modal.querySelector<HTMLButtonElement>("[data-salvar-conteudo-relatorio]")!.click(); });
    expect(puts[0]).toMatchObject({ relatorioConclusao: "2 equipamentos atendidos e funcionando." });
    expect(puts[0]).not.toHaveProperty("higienizacaoProduto");
  });
});
