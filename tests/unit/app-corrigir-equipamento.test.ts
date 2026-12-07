/**
 * A24 (segunda rodada, item 11) — corrigir os dados do equipamento pela ficha: as regras PURAS (as mesmas no aparelho,
 * sem sinal também, e no servidor). Dados fictícios.
 */
import { describe, expect, it } from "vitest";
import {
  CORRECAO_PADRAO, ROTULO_CORRECAO, aplicarCorrecaoNaTela, avisoMesmoModelo, camposQueValem, correcaoEquipamentoSchema, dadosDaCorrecao, linhaDasMudancas,
  modoCorrecao, modoEfetivo, montarCorrecao, separarCapacidade, valoresDoEquipamento, type CorrecaoEquipamento,
} from "@/lib/tecnico/corrigir-equipamento";
import { CONFIG_APP_PADRAO, configAppParaPayload, normalizarConfigApp } from "@/lib/tecnico/config-app";
import { REGRAS_TIPO_PADRAO, chaveModelo, type ConhecimentoTipos } from "@/lib/tecnico/tipo-sugestao";
import { NAO_TRAVAM } from "@/lib/tecnico/offline/trava";
import { NAO_VALEM_RECUSADAS, estadoDaAtividade } from "@/lib/tecnico/offline/estado";
import { operacaoSchema } from "@/lib/tecnico/sync";
import { travaAtividade } from "@/lib/tecnico/offline/motor";
import { enderecoDaCapa } from "@/lib/execucao/ficha-equipamento";
import type { EquipamentoInfo, OperacaoFila, RetratoAtividade } from "@/lib/tecnico/offline/tipos";

const TIPOS = [
  { valor: "AR_CONDICIONADO_SPLIT", nome: "Split", tipoEquipamentoId: "te1" },
  { valor: "CASSETE", nome: "Cassete", tipoEquipamentoId: "te2" },
  { valor: "custom:tc9", nome: "Fancolete", tipoEquipamentoId: "tc9" },
];
const eq = (extra: Partial<EquipamentoInfo> = {}): EquipamentoInfo => ({
  id: "e1", titulo: "Split 12.000 BTU/h", descricao: "Split 12.000 BTU/h", fabricante: "Marca Fria MF-12", tag: null, numeroSerie: "SER-A", local: "Sala 1", unidade: "Matriz", ativo: true,
  tipo: { id: "te1", nome: "Split" }, tipoChave: "AR_CONDICIONADO_SPLIT", marca: "Marca Fria", modelo: "MF-12", capacidade: "12000 BTU/h", setor: null, ambiente: "Sala 1", ...extra,
});
const ok = (d: unknown) => correcaoEquipamentoSchema.safeParse(d).success;

describe("o modo da empresa (ConfigApp, padrão de fábrica seguro)", () => {
  it("padrão de fábrica: só sugere; valor estranho volta ao padrão; os três modos", () => {
    expect(CORRECAO_PADRAO).toBe("SUGERIR");
    expect(CONFIG_APP_PADRAO.corrigirEquipamento).toBe("SUGERIR");
    expect(normalizarConfigApp(null).corrigirEquipamento).toBe("SUGERIR");
    expect(normalizarConfigApp({ appCorrigirEquipamento: "QUALQUER" }).corrigirEquipamento).toBe("SUGERIR");
    expect(normalizarConfigApp({ appCorrigirEquipamento: "CONFERENCIA" }).corrigirEquipamento).toBe("CONFERENCIA");
    expect(normalizarConfigApp({ appCorrigirEquipamento: "NAO" }).corrigirEquipamento).toBe("NAO");
    expect(configAppParaPayload({ ...CONFIG_APP_PADRAO, corrigirEquipamento: "NAO" }).appCorrigirEquipamento).toBe("NAO");
    expect(modoCorrecao(undefined)).toBe("SUGERIR");
    expect(Object.keys(ROTULO_CORRECAO)).toEqual(["CONFERENCIA", "SUGERIR", "NAO"]);
  });

  it("o servidor vale o mais restrito entre a empresa (agora) e o que o aparelho mostrou", () => {
    expect(modoEfetivo("CONFERENCIA", "CONFERENCIA")).toBe("CONFERENCIA");
    expect(modoEfetivo("CONFERENCIA", "SUGERIR")).toBe("SUGESTAO");
    // a empresa passou a só sugerir com o técnico sem sinal: a correção vira sugestão (não muda o cadastro)
    expect(modoEfetivo("SUGERIR", "CONFERENCIA")).toBe("SUGESTAO");
    expect(modoEfetivo("NAO", "CONFERENCIA")).toBeNull();
    expect(modoEfetivo("NAO", "SUGERIR")).toBeNull();
  });
});

describe("o que se corrige (e o que nunca)", () => {
  it("só tipo, sala, setor, marca, modelo, capacidade, série e fotos; unidade, PMOC, contrato e QR são recusados", () => {
    expect(ok({ modo: "CONFERENCIA", campos: { ambiente: { antes: "Sala 1", depois: "Sala 2" } } })).toBe(true);
    for (const campo of ["unidade", "unidadeId", "pmoc", "contrato", "qr", "qrcode", "tag", "clienteId"]) {
      expect(ok({ modo: "CONFERENCIA", campos: { [campo]: { antes: null, depois: "x" } } })).toBe(false);
    }
    expect(ok({ modo: "CONFERENCIA", campos: {}, unidadeId: "u2" })).toBe(false);
    expect(ok({ modo: "NAO", campos: { ambiente: { antes: null, depois: "x" } } })).toBe(false);
    // nada a corrigir, ou o tipo vazio: recusado
    expect(ok({ modo: "SUGERIR", campos: {} })).toBe(false);
    expect(ok({ modo: "SUGERIR", campos: { tipo: { antes: "CASSETE", depois: " " } } })).toBe(false);
    // fotos: no máximo 3 novas; a identificação da foto tirada é o id ou o md5
    expect(ok({ modo: "SUGERIR", campos: {}, fotos: { novas: [], remover: ["a".repeat(32)] } })).toBe(true);
    expect(ok({ modo: "SUGERIR", campos: {}, fotos: { novas: [], remover: [`md5:${"b".repeat(32)}`] } })).toBe(true);
    expect(ok({ modo: "SUGERIR", campos: {}, fotos: { novas: [], remover: ["../x"] } })).toBe(false);
    expect(ok({ modo: "SUGERIR", campos: {}, fotos: { novas: Array(4).fill(`data:image/jpeg;base64,${"A".repeat(30)}`), remover: [] } })).toBe(false);
  });

  it("os valores do cadastro como o aparelho mostra (tipo pelo seletor: padrão ou personalizado)", () => {
    expect(valoresDoEquipamento(eq(), TIPOS)).toEqual({ tipo: "AR_CONDICIONADO_SPLIT", ambiente: "Sala 1", setor: null, marca: "Marca Fria", modelo: "MF-12", capacidade: "12000 BTU/h", numeroSerie: "SER-A" });
    expect(valoresDoEquipamento(eq({ tipo: { id: "tc9", nome: "Fancolete" }, tipoChave: "OUTRO" }), TIPOS).tipo).toBe("custom:tc9");
    expect(separarCapacidade("12000 BTU/h")).toEqual({ valor: "12000", unidade: "BTU/h" });
    expect(separarCapacidade("5 TR")).toEqual({ valor: "5", unidade: "TR" });
    expect(separarCapacidade(null)).toEqual({ valor: "", unidade: "BTU/h" });
  });

  it("montar: só o que ficou diferente, com o antes que a tela mostrava; nada mudou = null", () => {
    const atuais = valoresDoEquipamento(eq(), TIPOS);
    expect(montarCorrecao("CONFERENCIA", atuais, { ambiente: " Sala 1 " })).toBeNull();
    expect(montarCorrecao("CONFERENCIA", atuais, { ambiente: "Sala 2", setor: "", tipo: "" })).toEqual({ modo: "CONFERENCIA", campos: { ambiente: { antes: "Sala 1", depois: "Sala 2" } } });
    expect(montarCorrecao("SUGERIR", atuais, { numeroSerie: "" })).toEqual({ modo: "SUGERIR", campos: { numeroSerie: { antes: "SER-A", depois: null } } });
    expect(montarCorrecao("SUGERIR", atuais, {}, { novas: ["data:x"], remover: [] })).toEqual({ modo: "SUGERIR", campos: {}, fotos: { novas: ["data:x"], remover: [] } });
  });

  it("o campo que o escritório mudou depois do que o técnico via não é trocado (vale o do escritório)", () => {
    const atuais = valoresDoEquipamento(eq({ ambiente: "Sala do escritório" }), TIPOS);
    const d = { campos: { ambiente: { antes: "Sala 1", depois: "Sala 2" }, marca: { antes: "Marca Fria", depois: "Outra Marca" }, modelo: { antes: "X", depois: "MF-12" } } };
    // o modelo já está como o técnico quer (o escritório fez o mesmo): nada a fazer, nem é recusa
    expect(camposQueValem(atuais, d)).toEqual({ vale: { marca: "Outra Marca" }, ignorados: ["ambiente"] });
  });
});

describe("na tela do aparelho (sem sinal também)", () => {
  const retrato = (correcao: RetratoAtividade["correcao"]) => ({
    atividadeId: "a1",
    execucao: { atividade: { id: "a1", status: "EM_ANDAMENTO" }, os: { id: "o1", numero: "OS-1", status: "EM_EXECUCAO" }, equipamentos: [{ vinculoId: "v1", feito: false, observacao: null, equipamento: eq(), itens: [], respostas: {}, fotos: [], formulario: null, faltas: { semResposta: [], semFoto: [], semObservacao: [], formulario: null }, completo: false }], adicionais: [] },
    equipamentosUnidade: [], checklistsPorTipo: {}, cadastro: null, correcao,
  }) as unknown as RetratoAtividade;
  const op = (seq: number, dados: CorrecaoEquipamento, estado = "pendente") => ({ seq, id: `op${seq}`, estado, atividadeId: "a1", tipo: "corrigirEquipamento", equipamentoId: "e1", em: "2026-12-07T13:00:00.000Z", dados }) as unknown as OperacaoFila;

  it("com conferência: o tipo, a sala e a capacidade novos já valem (título, descrição e local refeitos)", () => {
    const r = retrato({ modo: "CONFERENCIA", tipos: TIPOS });
    const x = estadoDaAtividade(r, [op(1, { modo: "CONFERENCIA", campos: { tipo: { antes: "AR_CONDICIONADO_SPLIT", depois: "CASSETE" }, ambiente: { antes: "Sala 1", depois: "Sala 2" }, capacidade: { antes: "12000 BTU/h", depois: "18000 BTU/h" } } })]);
    const e = x.equipamentos[0].equipamento;
    expect(e).toMatchObject({ tipo: { id: "te2", nome: "Cassete" }, tipoChave: "CASSETE", ambiente: "Sala 2", local: "Sala 2", capacidade: "18000 BTU/h" });
    expect(e.descricao).toContain("Cassete");
    expect(e.titulo).toBe(e.descricao); // sem nome próprio, o título é a descrição (a regra do servidor)
    expect(e.correcaoLocal).toMatchObject({ modo: "CONFERENCIA", campos: ["Tipo", "Sala", "Capacidade"] });
  });

  it("só sugere: o cadastro fica como está (só a marca de que foi enviada)", () => {
    const x = estadoDaAtividade(retrato({ modo: "SUGERIR", tipos: TIPOS }), [op(1, { modo: "SUGERIR", campos: { ambiente: { antes: "Sala 1", depois: "Sala 2" } } })]);
    expect(x.equipamentos[0].equipamento).toMatchObject({ ambiente: "Sala 1", local: "Sala 1", correcaoLocal: { modo: "SUGERIR", campos: ["Sala"] } });
  });

  it("a fila: aceita a operação, não trava a OS se recusada, e a recusada não vale na tela", () => {
    const base = { id: "11111111-1111-4111-8111-111111111111", atividadeId: "a1", tipo: "corrigirEquipamento", equipamentoId: "e1" };
    expect(operacaoSchema.safeParse({ ...base, dados: { modo: "CONFERENCIA", campos: { setor: { antes: null, depois: "Térreo" } } } }).success).toBe(true);
    expect(operacaoSchema.safeParse({ ...base, dados: { modo: "CONFERENCIA", campos: { unidade: { antes: null, depois: "Outra" } } } }).success).toBe(false);
    expect(operacaoSchema.safeParse({ ...base, equipamentoId: undefined, dados: { modo: "CONFERENCIA", campos: { setor: { antes: null, depois: "Térreo" } } } }).success).toBe(false);
    expect(NAO_TRAVAM.has("corrigirEquipamento")).toBe(true);
    expect(travaAtividade({ estado: "erro", tipo: "corrigirEquipamento" })).toBe(false);
    expect(NAO_VALEM_RECUSADAS.has("corrigirEquipamento")).toBe(true);
    const x = estadoDaAtividade(retrato({ modo: "CONFERENCIA", tipos: TIPOS }), [op(1, { modo: "CONFERENCIA", campos: { ambiente: { antes: "Sala 1", depois: "Sala 2" } } }, "erro")]);
    expect(x.equipamentos[0].equipamento.ambiente).toBe("Sala 1");
  });

  it("os tipos: os do cadastro em campo; sem ele, os que vieram para a correção", () => {
    expect(dadosDaCorrecao({ cadastro: { tipos: TIPOS, sugestaoTipo: null } as never, correcao: { modo: "SUGERIR" } }).tipos).toBe(TIPOS);
    expect(dadosDaCorrecao({ cadastro: null, correcao: { modo: "SUGERIR", tipos: TIPOS } }).tipos).toBe(TIPOS);
    expect(dadosDaCorrecao({ cadastro: null, correcao: null })).toEqual({ tipos: [], conhecimento: null });
  });

  it("a ficha leva todas as fotos: a data URL antiga pela posição", () => {
    expect(enderecoDaCapa("e1", { arquivo: null, dataUrl: true, versao: "0123456789abcdef" }, 2)).toBe("/api/tecnico/equipamentos/e1/foto?i=2&v=0123456789ab");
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

  it("a linha do histórico (antes → depois)", () => {
    expect(linhaDasMudancas([
      { rotulo: "Tipo", antesTexto: "Split", depoisTexto: "Cassete" },
      { rotulo: "Sala", antesTexto: null, depoisTexto: "Sala 2" },
    ])).toBe("Tipo: Split → Cassete; Sala: vazio → Sala 2");
  });
});
