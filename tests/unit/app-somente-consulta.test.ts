/**
 * Técnico só com OS › Visualizar (varredura do app do técnico, 22/12). O servidor recusa toda gravação desse acesso
 * (a fila exige OS › Editar ou OS › Concluir); antes, a tela da OS oferecia "Cheguei", "A caminho", "Retomar" e
 * "Concluir", e só abrir a OS já punha uma gravação recusada na fila ("Não enviado (1)" para sempre). Agora a OS é
 * só consulta: no lugar do botão, a linha que diz o porquê.
 */
import { describe, expect, it } from "vitest";
import { acaoPrincipalDaOs, MSG_EXECUCAO_SEM_PERMISSAO, type EntradaAcaoOs } from "@/lib/tecnico/acao-os";

const base: EntradaAcaoOs = {
  previa: true, aCaminho: false, avisarCliente: true, aguardandoPedido: false, encerrada: false, naoConcluida: false,
  pausada: false, aConferir: 0, proximoEquipamento: null, podeConcluir: false,
};

describe("a OS para quem só consulta", () => {
  it("antes de chegar, pausada, com equipamento a fazer ou pronta: nenhum botão de execução", () => {
    for (const e of [base, { ...base, previa: false, pausada: true }, { ...base, previa: false, proximoEquipamento: "e1" }, { ...base, previa: false, podeConcluir: true }]) {
      expect(acaoPrincipalDaOs({ ...e, somenteConsulta: true })).toEqual({ tipo: "consulta" });
    }
  });
  it("quem grava continua com os botões de sempre; a encerrada continua sem nada", () => {
    expect(acaoPrincipalDaOs(base)).toEqual({ tipo: "cheguei", aCaminho: true });
    expect(acaoPrincipalDaOs({ ...base, previa: false, pausada: true })).toEqual({ tipo: "retomar" });
    expect(acaoPrincipalDaOs({ ...base, encerrada: true, somenteConsulta: true })).toEqual({ tipo: "nenhuma" });
  });
  it("a linha diz a permissão que falta, no tom do chat e das despesas", () => {
    expect(MSG_EXECUCAO_SEM_PERMISSAO).toBe("Somente consulta. Para registrar a execução é preciso a permissão OS › Editar ou OS › Concluir.");
  });
});
