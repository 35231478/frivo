/**
 * Item 16 (2ª rodada do app) — FOTOS MÍNIMAS POR EQUIPAMENTO, as regras puras (aparelho sem sinal e servidor):
 *  - a regra do tipo de OS (padrão de fábrica 1 e 1; 0 desliga; vistoria, sem tipo e retrato antigo ficam de fora);
 *  - o que falta em cada equipamento (só as fotos do grupo Antes/Depois contam) e o texto curto;
 *  - o CONTADOR: o equipamento só conta como concluído com o mínimo (a barra, a aba, o bloco e o chip);
 *  - a lista das salas sem foto (atendidas; o não atendido fica de fora; a atividade concluída não é reavaliada);
 *  - a permissão nova no catálogo e o padrão de fábrica por perfil;
 *  - o campo da API do tipo de OS.
 */
import { describe, expect, it } from "vitest";
import {
  FOTOS_MINIMAS_PADRAO, comFaltaDeFotos, detalheHistoricoFotos, faltaFotos, fotosMinimasDoTipo, fotosMinimoSchema, listaSalas, msgSemPermissaoFotos,
  regraDeFotos, salasSemFotos, textoFaltaFotos, textoRegra, textoPedidoFotos, DICA_FOTOS_MINIMAS, DICA_SEM_PERMISSAO_FOTOS, ROTULO_TIRAR_AS_FOTOS,
} from "@/lib/tecnico/fotos-minimas";
import { contarAndamento } from "@/lib/tecnico/topo-os";
import { estadoDoEquipamento, faltaNoAtendido } from "@/lib/tecnico/estado-do-equipamento";
import { estadoDaAtividade, recalcular } from "@/lib/tecnico/offline/estado";
import { MODULOS, PRESETS, pode, permissoesDoUsuario } from "@/lib/permissoes";
import { CADASTROS } from "@/lib/cadastros/registro";
import type { EquipamentoTela, ExecucaoTela, FotoTela, RetratoAtividade } from "@/lib/tecnico/offline/tipos";

const foto = (momento: FotoTela["momento"], itemId: string | null = null): FotoTela => ({ id: `f${Math.random()}`, clientId: null, itemId, momento });
const equip = (id: string, sala: string, o: Partial<EquipamentoTela> = {}): EquipamentoTela => ({
  vinculoId: `v${id}`, feito: true, observacao: null,
  equipamento: { id, titulo: `Split ${sala}`, descricao: "Split", fabricante: "", tag: null, numeroSerie: null, local: null, unidade: null, ativo: true, tipo: null, ambiente: sala, setor: "Bloco A" },
  itens: [], respostas: {}, fotos: [], formulario: null, faltas: { semResposta: [], semFoto: [], semObservacao: [], formulario: null }, completo: true, ...o,
});
const HIG = { id: "t1", nome: "Higienização", cor: "#000", etapasEquipamento: "ANTES_DEPOIS" as const, abaMateriais: true, checklistGeral: true, fotosMinimas: { antes: 1, depois: 1 } };
const tela = (equipamentos: EquipamentoTela[], tipoOs: ExecucaoTela["atividade"]["tipoOs"] = HIG, status = "EM_ANDAMENTO"): ExecucaoTela => ({
  atividade: { id: "a1", titulo: "Higienização", status, tipoOs }, os: { id: "os1", numero: "OS-1", status: "EM_EXECUCAO", clienteId: "c1", unidadeId: null },
  bloqueada: status === "CONCLUIDA", equipamentos, adicionais: [],
  conclusao: { ok: true, semEquipamento: false, dispensa: null, pendencias: [], atendidos: equipamentos.length, naoAtendidos: 0, mensagem: null },
});

describe("a regra do tipo de OS", () => {
  it("padrão de fábrica 1 e 1; o gravado vale; o estranho fica no padrão", () => {
    expect(FOTOS_MINIMAS_PADRAO).toEqual({ antes: 1, depois: 1 });
    expect(fotosMinimasDoTipo({ fotosAntesMinimo: 0, fotosDepoisMinimo: 3 })).toEqual({ antes: 0, depois: 3 });
    expect(fotosMinimasDoTipo({})).toEqual({ antes: 1, depois: 1 });
    expect(fotosMinimasDoTipo({ fotosAntesMinimo: -1, fotosDepoisMinimo: 2.5 })).toEqual({ antes: 1, depois: 1 });
    expect(fotosMinimasDoTipo({ fotosAntesMinimo: 99, fotosDepoisMinimo: 1 })).toEqual({ antes: 10, depois: 1 });
  });
  it("vale no tipo com antes e depois (automático ou em abas); fora: vistoria, sem tipo, 0 e 0, retrato antigo", () => {
    expect(regraDeFotos(HIG)).toEqual({ antes: 1, depois: 1 });
    expect(regraDeFotos({ ...HIG, etapasEquipamento: "ANTES_DEPOIS_ABAS" })).toEqual({ antes: 1, depois: 1 });
    expect(regraDeFotos({ ...HIG, fotosMinimas: { antes: 0, depois: 2 } })).toEqual({ antes: 0, depois: 2 });
    expect(regraDeFotos({ ...HIG, etapasEquipamento: "FOTOS" })).toBeNull();
    expect(regraDeFotos(null)).toBeNull();
    expect(regraDeFotos({ ...HIG, fotosMinimas: { antes: 0, depois: 0 } })).toBeNull();
    const { fotosMinimas: _f, ...antigo } = HIG;
    expect(regraDeFotos(antigo)).toBeNull();
  });
  it("o campo da API: inteiro de 0 a 10; vazio = 1; texto do formulário vira número; o resto recusa", () => {
    expect(fotosMinimoSchema.parse("")).toBe(1);
    expect(fotosMinimoSchema.parse(undefined)).toBe(1);
    expect(fotosMinimoSchema.parse("0")).toBe(0);
    expect(fotosMinimoSchema.parse(3)).toBe(3);
    for (const v of [-1, 11, 1.5, "dois"]) expect(fotosMinimoSchema.safeParse(v).success).toBe(false);
  });
  it("o cadastro do tipo de OS (API) aceita os dois campos e cria com 1 e 1; o formulário do escritório tem os dois", () => {
    const def = CADASTROS["tipos-os"];
    expect(def.schemaCriar.parse({ nome: "Instalação" })).toMatchObject({ fotosAntesMinimo: 1, fotosDepoisMinimo: 1 });
    expect(def.schemaEditar.parse({ fotosAntesMinimo: "0", fotosDepoisMinimo: 2 })).toEqual({ fotosAntesMinimo: 0, fotosDepoisMinimo: 2 });
    // A edição que não manda os campos não mexe neles
    expect(def.schemaEditar.parse({ nome: "Instalação" })).toEqual({ nome: "Instalação" });
    expect(def.campos.filter((c) => /^fotos/.test(c.key)).map((c) => c.label)).toEqual(["Fotos de antes por equipamento (mínimo)", "Fotos de depois por equipamento (mínimo)"]);
  });
});

describe("o que falta no equipamento", () => {
  const r11 = { antes: 1, depois: 1 };
  it("conta só as fotos do grupo Antes/Depois (a do item do checklist não conta)", () => {
    expect(faltaFotos([foto("ANTES"), foto("DEPOIS")], r11)).toBeNull();
    expect(faltaFotos([foto("ANTES"), foto(null, "item1"), foto("DEPOIS", "item1")], r11)).toEqual({ antes: { tem: 1, minimo: 1 }, depois: { tem: 0, minimo: 1 } });
    expect(faltaFotos([], null)).toBeNull();
    expect(faltaFotos([foto("ANTES")], { antes: 1, depois: 0 })).toBeNull();
  });
  it("o texto curto (com 1 e 1, o mesmo do aviso de antes)", () => {
    expect(textoFaltaFotos(faltaFotos([], r11)!)).toBe("Sem foto de antes e de depois");
    expect(textoFaltaFotos(faltaFotos([foto("DEPOIS")], r11)!)).toBe("Sem foto de antes");
    expect(textoFaltaFotos(faltaFotos([foto("ANTES")], r11)!)).toBe("Sem foto de depois");
    expect(textoFaltaFotos(faltaFotos([foto("ANTES"), foto("DEPOIS")], { antes: 2, depois: 1 })!)).toBe("Falta 1 foto de antes");
    expect(textoFaltaFotos(faltaFotos([foto("DEPOIS")], { antes: 1, depois: 3 })!)).toBe("Sem foto de antes e faltam 2 fotos de depois");
    expect(textoRegra({ antes: 1, depois: 1 })).toBe("1 de antes e 1 de depois por equipamento");
    expect(textoRegra({ antes: 0, depois: 2 })).toBe("2 de depois por equipamento");
  });
  it("g2-38: o (i) curto do aviso e o botão de quem não pode pular", () => {
    expect(textoPedidoFotos({ antes: 1, depois: 1 })).toBe("1 foto de antes e 1 de depois");
    expect(textoPedidoFotos({ antes: 0, depois: 2 })).toBe("2 fotos de depois");
    expect(textoPedidoFotos({ antes: 2, depois: 0 })).toBe("2 fotos de antes");
    expect(DICA_FOTOS_MINIMAS({ antes: 1, depois: 1 })).toBe("Este tipo de OS pede 1 foto de antes e 1 de depois.");
    expect(DICA_SEM_PERMISSAO_FOTOS).toBe("Concluir sem elas pede a permissão “Concluir sem as fotos mínimas”.");
    expect(ROTULO_TIRAR_AS_FOTOS).toBe("Tirar as fotos");
  });
});

describe("o contador: P-18, o atendido abaixo do mínimo conta e a falta fica à parte (no aparelho, com a fila)", () => {
  it("recalcular marca quem está abaixo; o contador, o chip e o completo do checklist", () => {
    const x = recalcular(tela([
      equip("e1", "Sala 101", { fotos: [foto("ANTES"), foto("DEPOIS")] }),
      equip("e2", "Sala 102", { fotos: [foto("DEPOIS")] }),
      equip("e3", "Sala 103"),
    ]));
    expect(x.equipamentos.map((e) => !!e.fotosFaltam)).toEqual([false, true, true]);
    // A trava do checklist não muda (o completo é o mesmo): só o contador
    expect(x.equipamentos.every((e) => e.completo)).toBe(true);
    // P-18: os atendidos abaixo do mínimo CONTAM no "N de M"; quantos são vai para a linha embaixo (a regra do
    // "completo" não muda)
    expect(contarAndamento(x.equipamentos)).toEqual({ comecados: 3, completos: 3, comPendencia: 0, semFotos: 2 });
    expect(x.equipamentos.map(estadoDoEquipamento)).toEqual(["feito", "andamento", "andamento"]);
    // g2-01: o que falta, já calculado, para o chip da lista
    expect(x.equipamentos.map(faltaNoAtendido)).toEqual([[], ["Sem foto de antes"], ["Sem foto de antes e de depois"]]);
  });
  it("mínimo 0 (empresa desligou), vistoria, sem tipo e retrato antigo: conta como antes", () => {
    const eqs = [equip("e1", "Sala 101"), equip("e2", "Sala 102")];
    for (const tipoOs of [{ ...HIG, fotosMinimas: { antes: 0, depois: 0 } }, { ...HIG, etapasEquipamento: "FOTOS" as const }, null, { id: "t", nome: "Antigo", cor: "#000" }]) {
      const x = recalcular(tela(eqs, tipoOs));
      expect(contarAndamento(x.equipamentos)).toEqual({ comecados: 2, completos: 2, comPendencia: 0, semFotos: 0 });
      expect(x.equipamentos.every((e) => !e.fotosFaltam)).toBe(true);
    }
  });
  it("a atividade concluída não é reavaliada (o contador fica como estava)", () => {
    const x = recalcular(tela([equip("e1", "Sala 101"), equip("e2", "Sala 102")], HIG, "CONCLUIDA"));
    expect(contarAndamento(x.equipamentos).completos).toBe(2);
  });
  it("a foto tirada sem sinal (na fila) já conta", () => {
    const r = { execucao: tela([equip("e1", "Sala 101", { fotos: [foto("ANTES")] })]), equipamentosUnidade: [], checklistsPorTipo: {} } as unknown as RetratoAtividade;
    const semFoto = estadoDaAtividade(r, []);
    expect(textoFaltaFotos(semFoto.equipamentos[0].fotosFaltam!)).toBe("Sem foto de depois");
    expect(contarAndamento(semFoto.equipamentos)).toMatchObject({ completos: 1, semFotos: 1 });
    const fila = [{ id: "o1", tipo: "foto", atividadeId: "a1", equipamentoId: "e1", dados: { dataUrl: "data:image/jpeg;base64,xx", clientId: "c1", momento: "DEPOIS" }, criadoEm: new Date().toISOString(), estado: "pendente", tentativas: 0, seq: 1 }];
    const comFoto = estadoDaAtividade(r, fila as never);
    expect(comFoto.equipamentos[0].fotosFaltam ?? null).toBeNull();
    expect(contarAndamento(comFoto.equipamentos)).toEqual({ comecados: 1, completos: 1, comPendencia: 0, semFotos: 0 });
  });
  it("o não atendido fica de fora", () => {
    const [e] = comFaltaDeFotos([equip("e1", "Sala 101", { feito: false, observacao: "Sala trancada" })], HIG, "EM_ANDAMENTO");
    expect(e.fotosFaltam ?? null).toBeNull();
  });
});

describe("as salas sem foto do aviso", () => {
  const eqs = [
    equip("e3", "Sala 103"),
    equip("e1", "Sala 101", { fotos: [foto("ANTES"), foto("DEPOIS")] }),
    equip("e2", "Sala 102", { fotos: [foto("DEPOIS")] }),
    equip("e4", "Sala 104", { feito: false }),
    equip("e5", "Sala 105", { feito: false, observacao: "Trancada" }),
  ];
  it("as atendidas abaixo do mínimo, na ordem da lista; o aberto entra no Próximo; o não atendido nunca", () => {
    expect(salasSemFotos(eqs, { antes: 1, depois: 1 }).map((s) => s.sala)).toEqual(["Sala 102", "Sala 103"]);
    expect(salasSemFotos(eqs, { antes: 1, depois: 1 }, "e4").map((s) => s.sala)).toEqual(["Sala 102", "Sala 103", "Sala 104"]);
    expect(salasSemFotos(eqs, { antes: 1, depois: 1 }, "e5")).toHaveLength(2);
    expect(salasSemFotos(eqs, null)).toEqual([]);
  });
  it("as mensagens: a recusa sem a permissão e o histórico (quem pulou é o usuário da linha)", () => {
    const salas = salasSemFotos(eqs, { antes: 1, depois: 1 });
    expect(listaSalas(salas)).toBe("Sala 102 e Sala 103");
    expect(listaSalas([1, 2, 3, 4, 5, 6, 7].map((n) => ({ sala: `S${n}` })))).toBe("S1, S2, S3, S4, S5 e mais 2");
    expect(msgSemPermissaoFotos(salas)).toBe("Faltam fotos em Sala 102 e Sala 103: tire as fotos para concluir. Concluir sem elas é de quem tem a permissão “Concluir sem as fotos mínimas”.");
    expect(detalheHistoricoFotos("Higienização", { antes: 1, depois: 1 }, salas))
      .toBe("\"Higienização\": concluída no app sem as fotos mínimas do tipo de OS (1 de antes e 1 de depois por equipamento). 2 equipamentos: Sala 102 (sem foto de antes); Sala 103 (sem foto de antes e de depois)");
    expect(detalheHistoricoFotos("X", { antes: 1, depois: 1 }, Array.from({ length: 80 }, () => salas[1])).length).toBeLessThanOrEqual(1000);
  });
});

describe("a permissão “Concluir sem as fotos mínimas”", () => {
  it("está no catálogo de OS; padrão de fábrica: administrador sempre, Supervisor novo com ela, Técnico e Auxiliar sem", () => {
    expect(MODULOS.find((m) => m.id === "ordens")!.acoes).toContain("concluirSemFotos");
    expect(pode(PRESETS.ADMINISTRADOR, "ordens", "concluirSemFotos")).toBe(true);
    expect(pode(PRESETS.SUPERVISOR, "ordens", "concluirSemFotos")).toBe(true);
    expect(pode(PRESETS.TECNICO, "ordens", "concluirSemFotos")).toBe(false);
    expect(pode(PRESETS.AUXILIAR, "ordens", "concluirSemFotos")).toBe(false);
    expect(pode({}, "ordens", "concluirSemFotos", "ADMIN")).toBe(true);
  });
  it("perfil gravado antes (sem a chave) não a ganha: nenhum UPDATE em perfis", () => {
    const antigo = permissoesDoUsuario({ role: "OPERADOR", perfilAcesso: { ativo: true, permissoes: { ordens: { visualizar: true, concluir: true } } } });
    expect(pode(antigo, "ordens", "concluirSemFotos", "OPERADOR")).toBe(false);
  });
});
