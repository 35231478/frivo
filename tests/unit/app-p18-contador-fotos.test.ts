/**
 * P-18 (varredura do app, g2-02; aprovada pelo Edione 08/12): o "N de M" da aba Equipamentos e do bloco conta o
 * equipamento atendido mesmo com foto faltando; a pendência (a foto que falta) aparece embaixo do contador.
 *  - a regra do "completo" (checklist) não muda: o atendido com item faltando continua fora do "N de M";
 *  - o chip do cartão continua dizendo qual foto falta (não vira "Feito");
 *  - a trava do Concluir não afrouxa: as salas sem as fotos mínimas continuam na lista do Concluir (salasSemFotos), e o
 *    "Próximo" não muda.
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { comFaltaDeFotos, salasContadasSemFotos, salasSemFotos, textoSemFotos } from "@/lib/tecnico/fotos-minimas";
import { contarAndamento } from "@/lib/tecnico/topo-os";
import { estadoDoEquipamento, faltaNoAtendido } from "@/lib/tecnico/estado-do-equipamento";
import { aFazer, proximoEquipamento, recalcular } from "@/lib/tecnico/offline/estado";
import type { EquipamentoTela, ExecucaoTela, FotoTela } from "@/lib/tecnico/offline/tipos";

const RAIZ = path.resolve(__dirname, "../..");
const foto = (momento: FotoTela["momento"]): FotoTela => ({ id: `f${Math.random()}`, clientId: null, itemId: null, momento });
const vazio = { semResposta: [], semFoto: [], semObservacao: [], formulario: null };
const equip = (id: string, sala: string, o: Partial<EquipamentoTela> = {}): EquipamentoTela => ({
  vinculoId: `v${id}`, feito: true, observacao: null,
  equipamento: { id, titulo: `Split ${sala}`, descricao: "Split", fabricante: "", tag: null, numeroSerie: null, local: null, unidade: null, ativo: true, tipo: null, ambiente: sala, setor: "Bloco A" },
  itens: [], respostas: {}, fotos: [], formulario: null, faltas: vazio, completo: true, ...o,
});
const HIG = { id: "t1", nome: "Higienização", cor: "#000", etapasEquipamento: "ANTES_DEPOIS" as const, abaMateriais: true, checklistGeral: true, fotosMinimas: { antes: 1, depois: 1 } };
const tela = (equipamentos: EquipamentoTela[], status = "EM_ANDAMENTO"): ExecucaoTela => ({
  atividade: { id: "a1", titulo: "Higienização", status, tipoOs: HIG }, os: { id: "os1", numero: "OS-1", status: "EM_EXECUCAO", clienteId: "c1", unidadeId: null },
  bloqueada: status === "CONCLUIDA", equipamentos, adicionais: [],
  conclusao: { ok: true, semEquipamento: false, dispensa: null, pendencias: [], atendidos: equipamentos.length, naoAtendidos: 0, mensagem: null },
} as unknown as ExecucaoTela);

describe("P-18: o contador conta o atendido sem foto; a falta fica embaixo", () => {
  // Sala 101 com as duas fotos; 102 só com a de depois; 103 sem nenhuma; 104 a fazer; 105 atendida com item faltando
  const x = recalcular(tela([
    equip("e1", "Sala 101", { fotos: [foto("ANTES"), foto("DEPOIS")] }),
    equip("e2", "Sala 102", { fotos: [foto("DEPOIS")] }),
    equip("e3", "Sala 103"),
    equip("e4", "Sala 104", { feito: false }),
    equip("e5", "Sala 105", { itens: [{ id: "i1", texto: "Dreno", tipoResposta: "OK_ATENCAO_NA", ativo: true, pedirFoto: false, pedirObservacao: false, ordem: 1 }] as never }),
  ]));

  it("o 'N de M' conta as salas atendidas e completas, com ou sem as fotos (3 de 5); o item faltando continua fora", () => {
    expect(x.equipamentos.map((e) => [e.completo, !!e.fotosFaltam])).toEqual([[true, false], [true, true], [true, true], [true, true], [false, true]]);
    expect(contarAndamento(x.equipamentos)).toEqual({ comecados: 4, completos: 3, comPendencia: 1, semFotos: 2 });
  });

  it("embaixo do contador: as salas contadas sem as fotos, na ordem da lista (a a fazer e a com item faltando ficam fora)", () => {
    const salas = salasContadasSemFotos(x.equipamentos);
    expect(salas.map((s) => s.sala)).toEqual(["Sala 102", "Sala 103"]);
    expect(textoSemFotos(salas)).toBe("Sem as fotos mínimas: Sala 102 e Sala 103");
    expect(textoSemFotos(salas.slice(0, 1))).toBe("Sem as fotos mínimas: Sala 102");
    expect(textoSemFotos([])).toBe("");
    expect(textoSemFotos(["A", "B", "C", "D", "E", "F", "G"].map((s) => ({ sala: `Sala ${s}` })))).toBe("Sem as fotos mínimas: Sala A, Sala B, Sala C, Sala D, Sala E e mais 2");
  });

  it("o chip continua dizendo qual foto falta (não vira 'Feito'); o Próximo e o 'a fazer' não mudam", () => {
    expect(x.equipamentos.slice(0, 3).map(estadoDoEquipamento)).toEqual(["feito", "andamento", "andamento"]);
    expect(x.equipamentos.slice(1, 3).map(faltaNoAtendido)).toEqual([["Sem foto de antes"], ["Sem foto de antes e de depois"]]);
    expect(x.equipamentos.map(aFazer)).toEqual([false, false, false, true, true]);
    expect(proximoEquipamento(x, null)).toBe("e4");
  });

  it("a trava do Concluir não afrouxa: as salas sem as fotos mínimas continuam na lista do Concluir", () => {
    expect(salasSemFotos(x.equipamentos, HIG.fotosMinimas).map((s) => s.sala)).toEqual(["Sala 102", "Sala 103", "Sala 105"]);
  });

  it("sem regra de fotos, atividade concluída e não atendido: nada embaixo do contador", () => {
    const concluida = recalcular(tela([equip("e1", "Sala 101"), equip("e2", "Sala 102")], "CONCLUIDA"));
    expect(salasContadasSemFotos(concluida.equipamentos)).toEqual([]);
    const [na] = comFaltaDeFotos([equip("e1", "Sala 101", { feito: false, observacao: "Sala trancada" })], HIG, "EM_ANDAMENTO");
    expect(salasContadasSemFotos([na])).toEqual([]);
  });

  it("a tela mostra a linha embaixo do contador, em texto escuro (aviso, sem cor de alerta)", () => {
    const tela = fs.readFileSync(path.join(RAIZ, "components/tecnico/execucao.tsx"), "utf8");
    expect(tela).toContain('<p className="text-sm font-semibold text-ink" data-sem-fotos-contador={semFotosNoContador.length}>{textoSemFotos(semFotosNoContador)}</p>');
  });
});
