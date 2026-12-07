/**
 * A24 (segunda rodada, item 11) — corrigir os dados do equipamento pela ficha do app: as regras PURAS do aparelho
 * (sem sinal também), sobre o modelo do #461 (lib/equipamento/alteracoes-campo: campos, schema da operação, modos e a
 * regra do que mudou). Dados fictícios.
 */
import { describe, expect, it } from "vitest";
import {
  CAMPOS_DA_FOLHA, aplicarCorrecaoNaTela, avisoMesmoModelo, dadosDaCorrecao, montarCorrecao, separarCapacidade, temCampoDaFolha, tiposDaFolha,
  valorDoTipo, valoresDoEquipamento,
} from "@/lib/tecnico/corrigir-equipamento";
import { CAMPOS_CORRIGIVEIS, MODOS_CORRECAO, correcaoEquipamentoSchema, type CorrecaoEquipamento } from "@/lib/equipamento/alteracoes-campo";
import { CONFIG_APP_PADRAO, normalizarConfigApp } from "@/lib/tecnico/config-app";
import { REGRAS_TIPO_PADRAO, chaveModelo, type ConhecimentoTipos } from "@/lib/tecnico/tipo-sugestao";
import { NAO_TRAVAM } from "@/lib/tecnico/offline/trava";
import { NAO_VALEM_RECUSADAS, estadoDaAtividade } from "@/lib/tecnico/offline/estado";
import { operacaoSchema } from "@/lib/tecnico/sync";
import { travaAtividade } from "@/lib/tecnico/offline/motor";
import type { EquipamentoInfo, OperacaoFila, RetratoAtividade } from "@/lib/tecnico/offline/tipos";

const TIPOS = [
  { valor: "AR_CONDICIONADO_SPLIT", nome: "Split", tipoEquipamentoId: "te1" },
  { valor: "CASSETE", nome: "Cassete", tipoEquipamentoId: "te2" },
  { valor: "custom:tc9", nome: "Fancolete", tipoEquipamentoId: "tc9" },
  // tipo padrão ainda sem cadastro na empresa: a operação leva o id do cadastro, então a folha não o oferece
  { valor: "JANELA", nome: "Janela", tipoEquipamentoId: null },
];
const eq = (extra: Partial<EquipamentoInfo> = {}): EquipamentoInfo => ({
  id: "e1", titulo: "Split 12.000 BTU/h", descricao: "Split 12.000 BTU/h", fabricante: "Marca Fria MF-12", tag: null, numeroSerie: "SER-A", local: "Sala 1", unidade: "Matriz", ativo: true,
  tipo: { id: "te1", nome: "Split" }, tipoChave: "AR_CONDICIONADO_SPLIT", marca: "Marca Fria", modelo: "MF-12", capacidade: "12000 BTU/h", setor: null, ambiente: "Sala 1", ...extra,
});
const ok = (d: unknown) => correcaoEquipamentoSchema.safeParse(d).success;

describe("o modo da empresa: os nomes e o padrão do #461", () => {
  it("CONFERENCIA (padrão de fábrica), SUGERE e NAO; valor estranho volta ao padrão", () => {
    expect([...MODOS_CORRECAO]).toEqual(["CONFERENCIA", "SUGERE", "NAO"]);
    expect(CONFIG_APP_PADRAO.corrigirEquipamento).toBe("CONFERENCIA");
    expect(normalizarConfigApp({ appCorrigirEquipamento: "SUGERIR" }).corrigirEquipamento).toBe("CONFERENCIA");
    expect(normalizarConfigApp({ appCorrigirEquipamento: "SUGERE" }).corrigirEquipamento).toBe("SUGERE");
  });
});

describe("o que a folha corrige (os nomes de campo do cadastro) e o que nunca", () => {
  it("os campos da folha são do CAMPOS_CORRIGIVEIS: a Sala é `localizacao`, o Tipo é `tipoEquipamentoId`", () => {
    expect(CAMPOS_DA_FOLHA.map((c) => c.campo)).toEqual(["tipoEquipamentoId", "localizacao", "setor", "marca", "modelo", "capacidade", "numeroSerie"]);
    for (const c of CAMPOS_DA_FOLHA) expect(c.campo in CAMPOS_CORRIGIVEIS).toBe(true);
    expect(CAMPOS_DA_FOLHA.find((c) => c.campo === "localizacao")?.rotulo).toBe("Sala");
  });

  it("a operação leva só campos do cadastro; unidade, PMOC, contrato, QR e fotos são recusados", () => {
    expect(ok({ campos: { localizacao: "Sala 2" } })).toBe(true);
    for (const campo of ["unidade", "unidadeId", "pmoc", "contrato", "qr", "qrcode", "clienteId", "fotos", "ambiente", "tipo"]) {
      expect(ok({ campos: { [campo]: "x" } })).toBe(false);
    }
    expect(ok({ campos: { localizacao: "Sala 2" }, fotos: { novas: [], remover: [] } })).toBe(false);
    expect(ok({ campos: { localizacao: "Sala 2" }, modo: "CONFERENCIA" })).toBe(false);
    expect(ok({ campos: {} })).toBe(false);
  });

  it("os valores do cadastro como o aparelho mostra; a capacidade em número e unidade", () => {
    expect(valoresDoEquipamento(eq())).toEqual({ tipoEquipamentoId: "te1", localizacao: "Sala 1", setor: null, marca: "Marca Fria", modelo: "MF-12", capacidade: "12000 BTU/h", numeroSerie: "SER-A" });
    expect(valoresDoEquipamento(eq({ tipo: null })).tipoEquipamentoId).toBeNull();
    expect(separarCapacidade("12000 BTU/h")).toEqual({ valor: "12000", unidade: "BTU/h" });
    expect(separarCapacidade("5 TR")).toEqual({ valor: "5", unidade: "TR" });
    expect(separarCapacidade(null)).toEqual({ valor: "", unidade: "BTU/h" });
  });

  it("montar: só o que muda pela regra do servidor (maiúscula, acento e espaço não contam; marca, modelo e tipo não ficam vazios)", () => {
    const atuais = valoresDoEquipamento(eq());
    expect(montarCorrecao(atuais, { localizacao: " sala  1 " })).toBeNull();
    expect(montarCorrecao(atuais, { localizacao: "Sala 2", setor: "", tipoEquipamentoId: "", marca: "" })).toEqual({ campos: { localizacao: "Sala 2" } });
    expect(montarCorrecao(atuais, { numeroSerie: "" })).toEqual({ campos: { numeroSerie: null } });
    expect(montarCorrecao(atuais, { tipoEquipamentoId: "te2", capacidade: "18000 BTU/h" })).toEqual({ campos: { tipoEquipamentoId: "te2", capacidade: "18000 BTU/h" } });
    expect(ok(montarCorrecao(atuais, { tipoEquipamentoId: "te2", localizacao: "Sala 2", capacidade: "18000 BTU/h" }))).toBe(true);
  });

  it("os tipos da folha: só os que têm cadastro (a operação leva o id); o valor do seletor do A16 para o aviso", () => {
    expect(tiposDaFolha(TIPOS).map((t) => t.tipoEquipamentoId)).toEqual(["te1", "te2", "tc9"]);
    expect(valorDoTipo("te2", TIPOS)).toBe("CASSETE");
    expect(valorDoTipo("tc9", TIPOS)).toBe("custom:tc9");
    expect(valorDoTipo("zz", TIPOS)).toBe("custom:zz");
    expect(valorDoTipo(null, TIPOS)).toBeNull();
  });
});

describe("na tela do aparelho (sem sinal também)", () => {
  const retrato = (correcao: RetratoAtividade["correcao"]) => ({
    atividadeId: "a1",
    execucao: { atividade: { id: "a1", status: "EM_ANDAMENTO" }, os: { id: "o1", numero: "OS-1", status: "EM_EXECUCAO" }, equipamentos: [{ vinculoId: "v1", feito: false, observacao: null, equipamento: eq(), itens: [], respostas: {}, fotos: [], formulario: null, faltas: { semResposta: [], semFoto: [], semObservacao: [], formulario: null }, completo: false }], adicionais: [] },
    equipamentosUnidade: [], checklistsPorTipo: {}, cadastro: null, correcao,
  }) as unknown as RetratoAtividade;
  // O modo de quando o técnico salvou vai na gravação (`correcaoNaTela`, o mesmo da unidade externa): a folha marca na
  // conferência
  const op = (seq: number, dados: CorrecaoEquipamento, estado = "pendente", naTela = false) => ({ seq, id: `op${seq}`, estado, atividadeId: "a1", tipo: "corrigirEquipamento", equipamentoId: "e1", em: "2026-12-07T13:00:00.000Z", dados, ...(naTela && { correcaoNaTela: true }) }) as unknown as OperacaoFila;

  it("com conferência: o tipo, a sala e a capacidade novos já valem (título, descrição e local refeitos)", () => {
    const r = retrato({ modo: "CONFERENCIA", tipos: TIPOS });
    const x = estadoDaAtividade(r, [op(1, { campos: { tipoEquipamentoId: "te2", localizacao: "Sala 2", capacidade: "18000 BTU/h" } }, "pendente", true)]);
    const e = x.equipamentos[0].equipamento;
    expect(e).toMatchObject({ tipo: { id: "te2", nome: "Cassete" }, tipoChave: "CASSETE", ambiente: "Sala 2", local: "Sala 2", capacidade: "18000 BTU/h" });
    expect(e.descricao).toContain("Cassete");
    expect(e.titulo).toBe(e.descricao); // sem nome próprio, o título é a descrição (a regra do servidor)
    expect(e.correcaoLocal).toMatchObject({ modo: "CONFERENCIA", campos: ["Tipo", "Sala", "Capacidade"] });
  });

  it("com conferência, o que não muda de fato (mesma grafia) não entra", () => {
    const x = estadoDaAtividade(retrato({ modo: "CONFERENCIA", tipos: TIPOS }), [op(1, { campos: { localizacao: "SALA 1", setor: "Térreo" } }, "pendente", true)]);
    expect(x.equipamentos[0].equipamento).toMatchObject({ ambiente: "Sala 1", setor: "Térreo", correcaoLocal: { campos: ["Setor"] } });
  });

  it("só sugere: o cadastro fica como está (só a marca de que foi enviada)", () => {
    const x = estadoDaAtividade(retrato({ modo: "SUGERE", tipos: TIPOS }), [op(1, { campos: { localizacao: "Sala 2" } })]);
    expect(x.equipamentos[0].equipamento).toMatchObject({ ambiente: "Sala 1", local: "Sala 1", correcaoLocal: { modo: "SUGERE", campos: ["Sala"] } });
  });

  it("vale o modo de quando o técnico salvou, não o do retrato de agora (um jeito só com a unidade externa)", () => {
    for (const c of [null, undefined, { modo: "SUGERE" as const, tipos: TIPOS }]) {
      const com = estadoDaAtividade(retrato(c), [op(1, { campos: { localizacao: "Sala 2" } }, "pendente", true)]).equipamentos[0].equipamento;
      expect(com).toMatchObject({ ambiente: "Sala 2", correcaoLocal: { modo: "CONFERENCIA", campos: ["Sala"] } });
    }
    const sem = estadoDaAtividade(retrato({ modo: "CONFERENCIA", tipos: TIPOS }), [op(1, { campos: { localizacao: "Sala 2" } })]).equipamentos[0].equipamento;
    expect(sem).toMatchObject({ ambiente: "Sala 1", correcaoLocal: { modo: "SUGERE", campos: ["Sala"] } });
  });

  it("a correção da unidade externa (item 12) não marca a ficha; a que leva os dois mostra os dois", () => {
    expect(temCampoDaFolha({ campos: { externaFluido: "R-410A" } })).toBe(false);
    expect(temCampoDaFolha({ campos: { setor: null } })).toBe(true);
    const r = retrato({ modo: "CONFERENCIA", tipos: TIPOS });
    const so = estadoDaAtividade(r, [op(1, { campos: { externaFluido: "R-410A" } }, "pendente", true)]).equipamentos[0].equipamento;
    expect(so.correcaoLocal).toBeUndefined();
    expect(so.externa).toMatchObject({ fluido: "R-410A" });
    const os2 = estadoDaAtividade(r, [op(1, { campos: { localizacao: "Sala 2", externaFluido: "R-410A" } }, "pendente", true)]).equipamentos[0].equipamento;
    expect(os2).toMatchObject({ ambiente: "Sala 2", externa: { fluido: "R-410A" }, correcaoLocal: { campos: ["Sala"] } });
  });

  it("aplicarCorrecaoNaTela direto: a segunda correção soma os rótulos", () => {
    const e1 = aplicarCorrecaoNaTela(eq(), { campos: { setor: "Térreo" } }, "CONFERENCIA", TIPOS, "t1");
    const e2 = aplicarCorrecaoNaTela(e1, { campos: { marca: "Outra" } }, "CONFERENCIA", TIPOS, "t2");
    expect(e2).toMatchObject({ setor: "Térreo", marca: "Outra", correcaoLocal: { campos: ["Setor", "Marca"], em: "t2" } });
  });

  it("a fila: aceita a operação do #461, não trava a OS se recusada, e a recusada não vale na tela", () => {
    const base = { id: "11111111-1111-4111-8111-111111111111", atividadeId: "a1", tipo: "corrigirEquipamento", equipamentoId: "e1" };
    expect(operacaoSchema.safeParse({ ...base, dados: { campos: { setor: "Térreo" } } }).success).toBe(true);
    expect(operacaoSchema.safeParse({ ...base, dados: { campos: { unidade: "Outra" } } }).success).toBe(false);
    expect(operacaoSchema.safeParse({ ...base, equipamentoId: undefined, dados: { campos: { setor: "Térreo" } } }).success).toBe(false);
    expect(NAO_TRAVAM.has("corrigirEquipamento")).toBe(true);
    expect(travaAtividade({ estado: "erro", tipo: "corrigirEquipamento" })).toBe(false);
    expect(NAO_VALEM_RECUSADAS.has("corrigirEquipamento")).toBe(true);
    const x = estadoDaAtividade(retrato({ modo: "CONFERENCIA", tipos: TIPOS }), [op(1, { campos: { localizacao: "Sala 2" } }, "erro", true)]);
    expect(x.equipamentos[0].equipamento.ambiente).toBe("Sala 1");
  });

  it("os tipos: os do cadastro em campo; sem ele, os que vieram para a correção", () => {
    expect(dadosDaCorrecao({ cadastro: { tipos: TIPOS, sugestaoTipo: null } as never, correcao: { modo: "SUGERE" } }).tipos).toBe(TIPOS);
    expect(dadosDaCorrecao({ cadastro: null, correcao: { modo: "SUGERE", tipos: TIPOS } }).tipos).toBe(TIPOS);
    expect(dadosDaCorrecao({ cadastro: null, correcao: null })).toEqual({ tipos: [], conhecimento: null });
  });
});

describe("'Mesmo modelo cadastrado como outro tipo' (A16: os equipamentos da empresa e a correção guardada)", () => {
  const k = chaveModelo("Marca Fria", "MF-12")!;
  const saber = (modelos: ConhecimentoTipos["modelos"]): ConhecimentoTipos => ({ regras: REGRAS_TIPO_PADRAO, uso: {}, modelos });
  const original = { marca: "Marca Fria", modelo: "MF-12", tipo: "AR_CONDICIONADO_SPLIT" };

  it("o mesmo modelo com outro tipo na empresa (o próprio equipamento não conta)", () => {
    const c = saber([{ ...k, tipos: { AR_CONDICIONADO_SPLIT: 1, CASSETE: 4 } }]);
    expect(avisoMesmoModelo(c, TIPOS, original, { ...original, tipo: "custom:tc9" })).toBe("Mesmo modelo já cadastrado como Cassete (4).");
    // só ele era Split: trocar para Cassete não avisa nada
    expect(avisoMesmoModelo(c, TIPOS, original, { ...original, tipo: "CASSETE" })).toBeNull();
    // o modelo corrigido para um que a empresa tem como Split (sem contar o próprio, que era de outro modelo)
    expect(avisoMesmoModelo(c, TIPOS, { ...original, modelo: "OUTRO-1" }, { ...original, tipo: "custom:tc9" })).toBe("Mesmo modelo já cadastrado como Cassete (4) e Split (1).");
  });

  it("a correção guardada por modelo também; sem modelo que identifique ou desligado: nada", () => {
    expect(avisoMesmoModelo(saber([{ ...k, tipos: {}, corrigido: "CASSETE" }]), TIPOS, original, original)).toBe("Mesmo modelo corrigido antes como Cassete.");
    expect(avisoMesmoModelo(saber([{ ...k, tipos: { CASSETE: 3 } }]), TIPOS, original, { ...original, modelo: "X" })).toBeNull();
    expect(avisoMesmoModelo(null, TIPOS, original, { ...original, tipo: "CASSETE" })).toBeNull();
  });
});
