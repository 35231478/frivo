/**
 * App do técnico (PR4) — a tela Concluir: resumo automático, resumo em números, horários e a próxima parada.
 * Regras puras: lib/tecnico/conclusao-os.
 */
import { describe, expect, it } from "vitest";
import { LINHAS_RESUMO_RECOLHIDO, duracaoCurta, horariosDaConclusao, linhasDoResumo, numerosDaConclusao, proximaParada, resumoAutomatico, resumoLongo } from "@/lib/tecnico/conclusao-os";

const vazio = { semResposta: [], semFoto: [], semObservacao: [], formulario: null };
const MEDICAO = { id: "m1", texto: "Pressão de sucção", tipoResposta: "MEDICAO", unidade: "psi", ordem: 1, pedirFoto: false, pedirObservacao: false, ativo: true, grandeza: null, valorMin: 115, valorMax: 140 };
const OKNA = { id: "i1", texto: "Dreno e bandeja", tipoResposta: "OK_ATENCAO_NA", unidade: null, ordem: 2, pedirFoto: false, pedirObservacao: false, ativo: true, grandeza: null, valorMin: null, valorMax: null };
const resp = (r: object) => ({ status: null, observacao: null, valor: null, unidade: null, audio: false, audioId: null, ...r });
const eq = (id: string, titulo: string, extra: object = {}) => ({
  vinculoId: `v-${id}`, feito: true, observacao: null, itens: [MEDICAO, OKNA], respostas: {}, fotos: [], formulario: null, faltas: vazio, completo: true,
  equipamento: { id, titulo, descricao: "", fabricante: "", tag: null, numeroSerie: null, local: null, unidade: null, ativo: true, tipo: null },
  ...extra,
});
const conclusao = (atendidos: number, naoAtendidos = 0) => ({ ok: true, semEquipamento: false, dispensa: null, pendencias: [], atendidos, naoAtendidos, mensagem: null });

describe("resumo automático da conclusão (G1: escrito para o cliente)", () => {
  // G1 (teste de campo 19/12): o que foi feito e onde, o resultado, os problemas e a recomendação, em poucas linhas;
  // sem a lista de equipamentos (fica na tabela do relatório). Sem sala (retrato sem local), o nome do equipamento
  it("todos atendidos e nada fora do normal, sem a situação informada: não diz 'funcionando', diz que nada foi registrado", () => {
    const x: any = { equipamentos: [eq("a", "Split Sala 1"), eq("b", "Split Sala 2")], adicionais: [], materiais: [], conclusao: conclusao(2) };
    expect(resumoAutomatico(x).split("\n")).toEqual(["2 equipamentos atendidos.", "Nenhum problema registrado."]);
  });

  it("junta o que o cliente precisa saber: extras, o resultado, a atenção com o que foi encontrado e o não atendido com o motivo; sem materiais", () => {
    const x: any = {
      equipamentos: [
        eq("a", "Split Sala 1", { respostas: { m1: resp({ valor: 95, unidade: "psi" }), i1: resp({ status: "ATENCAO", observacao: "bandeja com lodo" }) } }),
        eq("b", "Split Sala 2", { respostas: { m1: resp({ valor: 120, unidade: "psi" }) } }),
        eq("c", "Split Sala 3", { feito: false, observacao: "sala trancada" }),
      ],
      adicionais: [{ descricao: "Troca do capacitor", fotos: [] }],
      materiais: [{ descricao: "Filtro G4", unidade: "un", quantidade: 2 }, { descricao: "Gás R410A", unidade: "kg", quantidade: 1.5 }],
      conclusao: conclusao(2, 1),
    };
    expect(resumoAutomatico(x).split("\n")).toEqual([
      "2 equipamentos atendidos.",
      "Serviço extra: Troca do capacitor.",
      "1 equipamento sem problema registrado.",
      // na ordem do checklist, a medição fora da faixa (como o relatório escreve) e o texto do técnico
      "1 equipamento em atenção: Split Sala 1 (pressão de sucção fora do esperado; bandeja com lodo).",
      "1 equipamento não atendido: Split Sala 3 (sala trancada).",
    ]);
    // os materiais estão na seção deles no relatório
    expect(resumoAutomatico(x)).not.toMatch(/Materiais|Filtro G4/);
  });

  it("serviço sem equipamento (dispensa): diz isso; sem nada registrado: vazio", () => {
    expect(resumoAutomatico({ equipamentos: [], adicionais: [], materiais: [], conclusao: { ...conclusao(0), dispensa: { motivo: "TIPO" } }, atividade: { titulo: "Reparo do duto", tipoOs: { nome: "Elétrica e dutos" } } } as any)).toBe("Serviço realizado: reparo do duto.");
    expect(resumoAutomatico({ equipamentos: [], adicionais: [], materiais: [], conclusao: conclusao(0) } as any)).toBe("");
  });
});

describe("resumo em números e horários", () => {
  it("números: atendidos sempre; o resto só quando há", () => {
    const x: any = { equipamentos: [eq("a", "A", { fotos: [{}, {}] })], adicionais: [{ descricao: "x", fotos: [{}] }], materiais: [{}], fotosServico: [{}], conclusao: conclusao(1, 1) };
    expect(numerosDaConclusao(x)).toEqual(["1 atendido", "1 não atendido", "1 serviço extra", "1 material", "4 fotos"]);
    expect(numerosDaConclusao({ equipamentos: [], adicionais: [], conclusao: conclusao(3) } as any)).toEqual(["3 atendidos"]);
  });

  it("horários sem digitar: início gravado, término agora e a duração", () => {
    // 13:00Z = 10:00 em Brasília
    expect(horariosDaConclusao("2026-11-12T13:00:00.000Z", Date.parse("2026-11-12T15:28:00.000Z"))).toEqual({ inicio: "10:00", termino: "12:28", duracao: "2h28" });
    expect(horariosDaConclusao(null, Date.parse("2026-11-12T15:00:00.000Z"))).toEqual({ inicio: null, termino: "12:00", duracao: null });
    // OS reaberta: começou em outro dia, e a espera até a retomada não é serviço
    const espera = [{ inicio: "2026-11-11T16:00:00.000Z", fim: "2026-11-12T14:58:00.000Z" }];
    expect(horariosDaConclusao("2026-11-11T14:45:00.000Z", Date.parse("2026-11-12T15:28:00.000Z"), espera)).toEqual({ inicio: "11/11 11:45", termino: "12:28", duracao: "1h45", pausas: "22h58" });
    expect(horariosDaConclusao("2026-11-08T14:45:00.000Z", Date.parse("2026-11-12T15:28:00.000Z"), [{ ...espera[0], inicio: "2026-11-08T16:00:00.000Z" }]).pausas).toBe("3 dias");
    expect([duracaoCurta(45 * 60_000), duracaoCurta(120 * 60_000), duracaoCurta(-5)]).toEqual(["45 min", "2h", "0 min"]);
  });

  // Detalhe do T4: uma linha por equipamento ocupa mais: recolhido em até 14 linhas (antes 8). Com o título de cada
  // bloco e a linha em branco entre eles (o formato do relatório), até 16: uma OS de 4 equipamentos em 2 blocos
  // aparece inteira; passou, "Ver tudo"
  it("o campo do resumo cresce para mostrar o texto inteiro (de 3 a 16 linhas recolhido)", () => {
    expect(LINHAS_RESUMO_RECOLHIDO).toBe(16);
    expect(linhasDoResumo("")).toBe(3);
    expect(linhasDoResumo("2 equipamentos atendidos.\n" + "x".repeat(100))).toBe(5);
    expect(linhasDoResumo("x\n".repeat(20))).toBe(16);
    expect(resumoLongo("x\n".repeat(14))).toBe(false);
    expect(resumoLongo("x\n".repeat(15))).toBe(true);
  });
});

describe("próxima parada", () => {
  const c = (atividadeId: string, s: string) => ({ atividadeId, s } as any);
  const ir = (atividades: any[], atual: string, anteriores: any[] = [], s = (q: any) => q.s) => proximaParada({ atividades, anteriores }, atual, s)?.atividadeId ?? null;
  it("a primeira do dia que não é esta e não está encerrada (na ordem da lista)", () => {
    const lista = [c("a1", "encerrada"), c("a2", "andamento"), c("a3", "a-fazer"), c("a4", "encerrada")];
    expect(ir(lista, "a2")).toBe("a3");
    expect(ir(lista, "a3")).toBe("a2");
    // a situação do aparelho manda (concluída aqui, ainda a enviar)
    expect(ir(lista, "a2", [], (q) => (q.atividadeId === "a3" ? "encerrada" : q.s))).toBeNull();
  });
  it("31/12: a pausada às 13h e a parada de outro dia não passam à frente da OS das 16h30", () => {
    const hoje = [c("13h", "pausada"), c("15h30", "andamento"), c("16h30", "a-fazer")], antes = [c("ontem", "pausada")];
    expect(ir(hoje, "15h30", antes)).toBe("16h30");
    // sem mais nada de hoje por fazer: a pausada de hoje, e depois a de outro dia
    expect(ir(hoje.slice(0, 2), "15h30", antes)).toBe("13h");
    expect(ir([hoje[1]], "15h30", antes)).toBe("ontem");
  });
});
