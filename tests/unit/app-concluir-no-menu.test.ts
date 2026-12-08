/**
 * Item 14 (D3, 2ª rodada do app) — "FALTAM N" AO CONCLUIR PELO MENU, as regras puras (no aparelho, sem sinal: retrato +
 * fila, recalculados por lib/tecnico/offline/estado):
 *  - N conta os equipamentos a fazer com a MESMA regra do "Próximo equipamento" (estado › aFazer), na ordem da lista;
 *  - o marcado como não atendido e o atendido completo ficam de fora; o mexido sem o "atendido" entra;
 *  - fora da lista: OS só para leitura, OS dispensada de equipamento e nenhum atendido (a trava sem equipamento);
 *  - P-07: com o atendido incompleto (a trava), os a fazer entram na mesma folha ("Antes de concluir"); o incompleto não
 *    se repete entre eles (está em "Falta para concluir");
 *  - com as fotos mínimas (item 16): as duas listas nunca se cruzam (aqui, quem não foi atendido; lá, só atendido);
 *  - P-07: as contas da folha (o que abre a folha, o que trava, o botão de seguir), as mesmas regras de antes.
 */
import { describe, expect, it } from "vitest";
import {
  DICA_FALTAM_AO_CONCLUIR, ROTULO_SEGUIR_PARA_CONCLUIR, TITULO_ANTES_DE_CONCLUIR, pedeFolhaAntes, pendentesAoConcluir, seguirDaFolha, soFotosTravam, travaAntes,
  type AntesDeConcluir,
} from "@/lib/tecnico/faltam-ao-concluir";
import { aFazer, equipamentosAFazer, proximoEquipamento, recalcular, sobraAFazer } from "@/lib/tecnico/offline/estado";
import { regraDeFotos, salasSemFotos } from "@/lib/tecnico/fotos-minimas";
import { textoFaltam } from "@/lib/tecnico/contagem-equipamento";
import { ETAPAS_ANTES_DEPOIS_AUTO, ETAPAS_EQUIPAMENTO, ETAPAS_VISTORIA, etapaDasFotos } from "@/lib/tecnico/etapas-equipamento";
import { estadoDoEquipamento } from "@/lib/tecnico/estado-do-equipamento";
import type { EquipamentoTela, ExecucaoTela, FotoTela, ItemTela } from "@/lib/tecnico/offline/tipos";

const foto = (momento: FotoTela["momento"]): FotoTela => ({ id: `f${Math.random()}`, clientId: null, itemId: null, momento });
const ITEM: ItemTela = { id: "i1", texto: "Limpeza do filtro", tipoResposta: "OK_ATENCAO_NA", unidade: null, ordem: 1, pedirFoto: false, pedirObservacao: false, ativo: true } as ItemTela;
const equip = (id: string, sala: string, o: Partial<EquipamentoTela> = {}, bloco = "Bloco A"): EquipamentoTela => ({
  vinculoId: `v${id}`, feito: true, observacao: null,
  equipamento: { id, titulo: `Split ${sala}`, descricao: "Split", fabricante: "", tag: null, numeroSerie: null, local: null, unidade: null, ativo: true, tipo: null, ambiente: sala, setor: bloco },
  itens: [], respostas: {}, fotos: [], formulario: null, faltas: { semResposta: [], semFoto: [], semObservacao: [], formulario: null }, completo: true, ...o,
});
const HIG = { id: "t1", nome: "Higienização", cor: "#000", etapasEquipamento: "ANTES_DEPOIS" as const, abaMateriais: true, checklistGeral: true, fotosMinimas: { antes: 1, depois: 1 } };
/** A tela como o aparelho a calcula (recalcular: faltas, completo, fotos mínimas e a conclusão) */
const tela = (equipamentos: EquipamentoTela[], o: Partial<ExecucaoTela> = {}): ExecucaoTela => recalcular({
  atividade: { id: "a1", titulo: "Preventiva", status: "EM_ANDAMENTO", tipoOs: null }, os: { id: "os1", numero: "OS-1", status: "EM_EXECUCAO", clienteId: "c1", unidadeId: null },
  bloqueada: false, equipamentos, adicionais: [], dispensaEquipamento: null,
  conclusao: { ok: true, semEquipamento: false, dispensa: null, pendencias: [], atendidos: 0, naoAtendidos: 0, mensagem: null }, ...o,
});
const ids = (l: readonly EquipamentoTela[]) => l.map((e) => e.equipamento.id);

describe("quem conta no Faltam N", () => {
  // 101 atendida e completa; 102 a fazer; 103 marcada como não atendida; 104 mexida em outro aparelho, sem o "atendido";
  // 001 a fazer no Bloco B (a ordem é a da lista: bloco e sala)
  const x = tela([
    equip("e101", "Sala 101"),
    equip("e102", "Sala 102", { feito: false }),
    equip("e103", "Sala 103", { feito: false, observacao: "Sala trancada" }),
    equip("e104", "Sala 104", { feito: false, fotos: [foto("ANTES")] }),
    equip("e001", "Sala 001", { feito: false }, "Bloco B"),
  ]);
  it("os a fazer, na ordem da lista; fora o atendido completo e o não atendido", () => {
    expect(x.conclusao.ok).toBe(true);
    expect(ids(pendentesAoConcluir(x))).toEqual(["e102", "e104", "e001"]);
  });
  it("a MESMA regra do Próximo equipamento e do 'sobra a fazer'", () => {
    expect(ids(equipamentosAFazer(x))).toEqual(ids(pendentesAoConcluir(x)));
    expect(x.equipamentos.filter(aFazer)).toHaveLength(3);
    expect(proximoEquipamento(x, null)).toBe("e102");
    expect(sobraAFazer(x, null)).toBe(true);
    // Nada a fazer: o Próximo some (o botão principal vira "Concluir") e o Faltam N também
    const pronta = tela([equip("e101", "Sala 101"), equip("e103", "Sala 103", { feito: false, observacao: "Sala trancada" })]);
    expect(proximoEquipamento(pronta, null)).toBeNull();
    expect(sobraAFazer(pronta, null)).toBe(false);
    expect(pendentesAoConcluir(pronta)).toEqual([]);
  });
  it("o chip de cada um na folha: o intocado sem checklist é 'A fazer' (não 'Feito'); o mexido, 'Em andamento'", () => {
    const chip = (id: string) => estadoDoEquipamento(x.equipamentos.find((e) => e.equipamento.id === id)!);
    expect(x.equipamentos.find((e) => e.equipamento.id === "e102")!.completo).toBe(true); // sem checklist, nada falta
    expect(chip("e102")).toBe("a-fazer");
    expect(chip("e104")).toBe("andamento");
    expect(chip("e101")).toBe("feito");
    expect(chip("e103")).toBe("nao-atendido");
  });
  it("P-07: o título é 'Antes de concluir' (antes, 'Faltam N'); seguir e o (i) curtos", () => {
    expect(TITULO_ANTES_DE_CONCLUIR).toBe("Antes de concluir");
    // O "Faltam N" continua o texto do resto do app (lista da OS e rodapé do equipamento)
    expect(textoFaltam(3)).toBe("Faltam 3");
    expect(textoFaltam(1)).toBe("Falta 1");
    // g2-39
    expect(ROTULO_SEGUIR_PARA_CONCLUIR).toBe("Continuar");
    expect(DICA_FALTAM_AO_CONCLUIR).toBe("Entram no relatório como não atendidos. Toque num deles para abrir.");
  });
});

describe("quando a folha não aparece (o Concluir abre direto)", () => {
  const aFazer2 = [equip("e101", "Sala 101"), equip("e102", "Sala 102", { feito: false })];
  it("OS só para leitura (concluída, cancelada, encerrada)", () => {
    expect(pendentesAoConcluir(tela(aFazer2, { bloqueada: true }))).toEqual([]);
  });
  it("OS dispensada de equipamento (o tipo não exige, sem tipo, sem o módulo, justificada): nada 'falta'", () => {
    for (const motivo of ["TIPO", "SEM_TIPO", "MODULO", "RECORRENTE", "JUSTIFICADA"] as const) {
      expect(pendentesAoConcluir(tela(aFazer2, { dispensaEquipamento: { motivo, texto: "Dispensada" } })), motivo).toEqual([]);
    }
  });
  it("P-07: atendido incompleto (a trava) — os a fazer entram na mesma folha, sem repetir o incompleto; nenhum atendido (a trava sem equipamento): vazio", () => {
    const incompleto = tela([equip("e101", "Sala 101", { itens: [ITEM] }), equip("e102", "Sala 102", { feito: false })]);
    expect(incompleto.conclusao.ok).toBe(false);
    expect(incompleto.conclusao.pendencias.map((p) => p.equipamentoId)).toEqual(["e101"]);
    expect(ids(equipamentosAFazer(incompleto))).toEqual(["e101", "e102"]);
    expect(ids(pendentesAoConcluir(incompleto))).toEqual(["e102"]);
    const nenhum = tela([equip("e101", "Sala 101", { feito: false }), equip("e102", "Sala 102", { feito: false })]);
    expect(nenhum.conclusao.semEquipamento).toBe(true);
    expect(pendentesAoConcluir(nenhum)).toEqual([]);
  });
  it("tudo atendido e completo (ou o resto marcado como não atendido): vazio", () => {
    expect(pendentesAoConcluir(tela([equip("e101", "Sala 101")]))).toEqual([]);
  });
});

describe("com as fotos mínimas do item 16: duas folhas, nunca a mesma lista", () => {
  // 101 com as fotos; 102 atendida SEM foto (o Faltam fotos dela); 103 e 104 a fazer (o Faltam N)
  const x = tela([
    equip("e101", "Sala 101", { fotos: [foto("ANTES"), foto("DEPOIS")] }),
    equip("e102", "Sala 102"),
    equip("e103", "Sala 103", { feito: false }),
    equip("e104", "Sala 104", { feito: false }),
  ], { atividade: { id: "a1", titulo: "Higienização", status: "EM_ANDAMENTO", tipoOs: HIG } });
  it("o atendido sem foto não volta a ser 'a fazer' (o aviso dele é o das fotos); o a fazer não entra no das fotos", () => {
    const regra = regraDeFotos(x.atividade.tipoOs);
    expect(x.equipamentos.find((e) => e.equipamento.id === "e102")!.fotosFaltam).toBeTruthy();
    const faltamN = ids(pendentesAoConcluir(x));
    const faltamFotos = salasSemFotos(x.equipamentos, regra).map((s) => s.equipamentoId);
    expect(faltamN).toEqual(["e103", "e104"]);
    expect(faltamFotos).toEqual(["e102"]);
    expect(faltamN.filter((id) => faltamFotos.includes(id))).toEqual([]);
  });
  it("só as fotos faltando (todos atendidos): sem o Faltam N, o Concluir mostra só o Faltam fotos", () => {
    const so = tela([equip("e101", "Sala 101", { fotos: [foto("ANTES"), foto("DEPOIS")] }), equip("e102", "Sala 102")],
      { atividade: { id: "a1", titulo: "Higienização", status: "EM_ANDAMENTO", tipoOs: HIG } });
    expect(pendentesAoConcluir(so)).toEqual([]);
    expect(salasSemFotos(so.equipamentos, regraDeFotos(HIG)).map((s) => s.equipamentoId)).toEqual(["e102"]);
  });
});

describe("P-07: as contas da folha 'Antes de concluir' (as regras de antes, juntas)", () => {
  const nada: AntesDeConcluir = { incompletos: 0, semEquipamento: false, naoAtendidos: 0, fotos: 0, materiais: false, podePularFotos: false };
  const com = (o: Partial<AntesDeConcluir>): AntesDeConcluir => ({ ...nada, ...o });
  it("abre com equipamento, a fazer ou foto faltando; só o material a confirmar não abre (o passo já é o Concluir)", () => {
    expect(pedeFolhaAntes(nada)).toBe(false);
    expect(pedeFolhaAntes(com({ materiais: true }))).toBe(false);
    for (const o of [{ incompletos: 1 }, { semEquipamento: true }, { naoAtendidos: 2 }, { fotos: 1 }]) expect(pedeFolhaAntes(com(o)), JSON.stringify(o)).toBe(true);
  });
  it("o que trava: o incompleto e o sem equipamento para todos; as fotos só sem a permissão; o a fazer e o material não", () => {
    expect(travaAntes(com({ incompletos: 1, podePularFotos: true }))).toBe(true);
    expect(travaAntes(com({ semEquipamento: true, podePularFotos: true }))).toBe(true);
    expect(travaAntes(com({ fotos: 2 }))).toBe(true);
    expect(travaAntes(com({ fotos: 2, podePularFotos: true }))).toBe(false);
    expect(travaAntes(com({ naoAtendidos: 3, materiais: true }))).toBe(false);
  });
  it("o botão de seguir: 'Concluir mesmo assim' só com a permissão; 'Continuar' com só o aviso; nenhum quando trava", () => {
    expect(seguirDaFolha(com({ fotos: 1, naoAtendidos: 1, podePularFotos: true }))).toBe("mesmo-assim");
    expect(seguirDaFolha(com({ fotos: 1, naoAtendidos: 1 }))).toBeNull();
    expect(seguirDaFolha(com({ naoAtendidos: 1 }))).toBe("continuar");
    expect(seguirDaFolha(com({ naoAtendidos: 1, incompletos: 1, podePularFotos: true }))).toBeNull();
    expect(seguirDaFolha(com({ fotos: 1, incompletos: 1, podePularFotos: true }))).toBeNull();
    // "Tirar as fotos" (g2-38): só quando as fotos são o que trava
    expect(soFotosTravam(com({ fotos: 1 }))).toBe(true);
    expect(soFotosTravam(com({ fotos: 1, podePularFotos: true }))).toBe(false);
    expect(soFotosTravam(com({ fotos: 1, incompletos: 1 }))).toBe(false);
  });
  it("o atalho das fotos abre na etapa da foto: em abas, Antes (faltando) ou Depois; no automático e na vistoria, Fotos", () => {
    expect(etapaDasFotos(ETAPAS_EQUIPAMENTO, true)).toBe("antes");
    expect(etapaDasFotos(ETAPAS_EQUIPAMENTO, false)).toBe("depois");
    expect(etapaDasFotos(ETAPAS_ANTES_DEPOIS_AUTO, true)).toBe("antesDepois");
    expect(etapaDasFotos(ETAPAS_VISTORIA, false)).toBe("fotos");
    expect(etapaDasFotos([], true)).toBeNull();
  });
});
