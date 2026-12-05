/**
 * App do técnico — a tela da OS: UM botão principal (muda conforme o momento) e UMA faixa de aviso (por prioridade).
 * Regras puras: lib/tecnico/acao-os.
 */
import { describe, expect, it } from "vitest";
import { acaoPrincipalDaOs, faixaDaOs, rotuloConferir, textoAEnviar, type EntradaAcaoOs } from "@/lib/tecnico/acao-os";

const base: EntradaAcaoOs = {
  previa: false, aCaminho: false, avisarCliente: true, aguardandoPedido: false, encerrada: false, naoConcluida: false,
  pausada: false, aConferir: 0, proximoEquipamento: null, podeConcluir: true,
};
const acao = (extra: Partial<EntradaAcaoOs>) => acaoPrincipalDaOs({ ...base, ...extra });

describe("botão principal da OS", () => {
  it("antes de chegar: 'Cheguei' (principal) e, com o aviso ao cliente ainda por tocar, o 'A caminho' ao lado (C1: a ordem do Meu dia)", () => {
    expect(acao({ previa: true })).toEqual({ tipo: "cheguei", aCaminho: true });
    expect(acao({ previa: true, aCaminho: true })).toEqual({ tipo: "cheguei" });
    // sem o aviso ao cliente, o "A caminho" não existe: direto o "Cheguei"
    expect(acao({ previa: true, avisarCliente: false })).toEqual({ tipo: "cheguei" });
  });
  it("antes de chegar, com o pedido do cliente pendente: o botão espera (o escritório informa o pedido)", () => {
    expect(acao({ previa: true, aguardandoPedido: true })).toEqual({ tipo: "aguardando-pedido" });
  });
  it("na execução, pela ordem: Retomar > Conferir fotos > Próximo equipamento > Concluir", () => {
    expect(acao({ pausada: true, aConferir: 2, proximoEquipamento: "e1" })).toEqual({ tipo: "retomar" });
    expect(acao({ aConferir: 2, proximoEquipamento: "e1" })).toEqual({ tipo: "conferir", fotos: 2 });
    expect(acao({ proximoEquipamento: "e1" })).toEqual({ tipo: "proximo", equipamentoId: "e1" });
    expect(acao({})).toEqual({ tipo: "concluir", pronto: true });
    expect(acao({ podeConcluir: false })).toEqual({ tipo: "concluir", pronto: false });
  });
  it("encerrada (concluída/cancelada) ou visita não concluída: sem botão", () => {
    expect(acao({ encerrada: true, proximoEquipamento: "e1" })).toEqual({ tipo: "nenhuma" });
    expect(acao({ naoConcluida: true, previa: true })).toEqual({ tipo: "nenhuma" });
  });
});

describe("faixa da OS: uma por vez", () => {
  const f = (extra: Partial<Parameters<typeof faixaDaOs>[0]>) =>
    faixaDaOs({ previa: false, aguardandoPedido: false, naoConcluida: false, pausada: false, esquecida: false, encerrada: false, aEnviar: 0, ...extra });
  it("prioridade: esquecida > pausa > gravações a enviar", () => {
    expect(f({ esquecida: true, aEnviar: 3 })).toBe("esquecida");
    expect(f({ pausada: true, aEnviar: 3 })).toBe("pausa");
    expect(f({ aEnviar: 3 })).toBe("a-enviar");
    expect(f({})).toBeNull();
  });
  it("pausada, o relógio está parado: a 'esquecida' não vale (D1)", () => {
    expect(f({ pausada: true, esquecida: true })).toBe("pausa");
  });
  it("visita não concluída vence tudo; encerrada: a faixa de só leitura (que já diz se há algo a enviar)", () => {
    expect(f({ naoConcluida: true, encerrada: true, aEnviar: 1 })).toBe("nao-concluida");
    expect(f({ encerrada: true, aEnviar: 2 })).toBe("somente-leitura");
    expect(f({ encerrada: true, esquecida: true })).toBe("somente-leitura");
  });
  it("antes de chegar: o que libera a execução (ou o pedido do cliente que falta)", () => {
    expect(f({ previa: true, aEnviar: 1 })).toBe("antes-de-chegar");
    expect(f({ previa: true, aguardandoPedido: true })).toBe("aguardando-pedido");
  });
});

describe("textos", () => {
  it("conferir e a enviar, no singular e no plural", () => {
    expect([rotuloConferir(1), rotuloConferir(4)]).toEqual(["Conferir 1 foto", "Conferir 4 fotos"]);
    expect([textoAEnviar(1), textoAEnviar(2)]).toEqual(["1 gravação desta OS no aparelho", "2 gravações desta OS no aparelho"]);
  });
});
