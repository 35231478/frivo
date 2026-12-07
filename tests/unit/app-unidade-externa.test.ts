/**
 * Item 12 (2ª rodada, A30+A31) — as regras PURAS da unidade externa depois do cadastro (lib/tecnico/unidade-externa):
 * as opções do Local por empresa, a etiqueta da condensadora, o formulário, a sugestão (condensadora e evaporadoras),
 * as gravações da fila (esquemas, o que a tela mostra na hora, a recusada não vale, não travam a OS) e a ficha.
 */
import { describe, expect, it } from "vitest";
import {
  LOCAIS_EXTERNA_PADRAO, MAX_FOTOS_EXTERNA, OPS_EXTERNA, aplicarNoEquipamento, btuDe, dadosExternaSchema, donoDaExterna, evaporadorasParaLigar, externaDaEtiqueta,
  externaDoForm, formDaEtiqueta, formDaExterna, fotoExternaSchema, lerLocaisExterna, ligarExternaSchema, locaisNoPadrao, mesclarExterna, mudancasDaExterna,
  preencherDaEtiqueta, separarCapacidade, sugerirCondensadora, sugerirEvaporadoras, unidadeNaTela, FORM_EXTERNA_VAZIO,
} from "@/lib/tecnico/unidade-externa";
import { CONFIG_APP_PADRAO, configAppParaPayload, normalizarConfigApp } from "@/lib/tecnico/config-app";
import { operacaoSchema } from "@/lib/tecnico/sync";
import { NAO_TRAVAM } from "@/lib/tecnico/offline/trava";
import { NAO_VALEM_RECUSADAS } from "@/lib/tecnico/offline/estado";
import { blocoUnidadeExterna } from "@/lib/tecnico/ficha-equipamento";
import { apresentarCadastro, cadastroEquipamentoSchema } from "@/lib/tecnico/cadastro-equipamento";
import { colunasDaExterna, colunasExtrasDaExterna, externaDoCadastro } from "@/lib/equipamento-externa";
import type { EquipamentoInfo, OperacaoFila } from "@/lib/tecnico/offline/tipos";

const eq = (id: string, extra: Partial<EquipamentoInfo> = {}): EquipamentoInfo => ({
  id, titulo: id, descricao: id, fabricante: "", tag: null, numeroSerie: null, local: null, unidade: null, ativo: true, tipo: { id: "te1", nome: "Split" },
  marca: "Marca Fria", modelo: "MF-12", capacidade: "12000 BTU/h", setor: null, ambiente: null, tipoChave: "AR_CONDICIONADO_SPLIT", externa: null, ligadaAId: null, ...extra,
});
const cond = (id: string, extra: Partial<EquipamentoInfo> = {}) => eq(id, { tipo: { id: "teC", nome: "Condensadora" }, tipoChave: "CONDENSADORA", capacidade: "36000 BTU/h", modelo: "CD-36", ...extra });
const naFila = (o: Record<string, unknown>, seq: number, estado = "pendente") => ({ id: `op${seq}`, atividadeId: "a1", em: "", criadoEm: "", tentativas: 0, seq, estado, ...o }) as unknown as OperacaoFila;

describe("o Local com opções rápidas: configuração por empresa, padrão de fábrica", () => {
  it("nulo ou inválido = o padrão; lista vazia = sem opções; repetidas (maiúscula, acento, espaço) saem", () => {
    expect(lerLocaisExterna(null)).toEqual(["Telhado", "Fachada", "Sacada", "Casa de máquinas", "Área técnica"]);
    expect(lerLocaisExterna({ x: 1 })).toEqual([...LOCAIS_EXTERNA_PADRAO]);
    expect(lerLocaisExterna(Array.from({ length: 13 }, (_, i) => `L${i}`))).toEqual([...LOCAIS_EXTERNA_PADRAO]);
    expect(lerLocaisExterna([])).toEqual([]);
    expect(lerLocaisExterna([" Laje ", "laje", "Área  técnica", "AREA TECNICA"])).toEqual(["Laje", "Área técnica"]);
    expect(locaisNoPadrao([...LOCAIS_EXTERNA_PADRAO])).toBe(true);
    expect(locaisNoPadrao(["Telhado"])).toBe(false);
  });
  it("ConfigApp: o padrão de fábrica; a lista da empresa volta igual; igual ao padrão vai nula ao banco", () => {
    expect(CONFIG_APP_PADRAO.locaisExterna).toEqual([...LOCAIS_EXTERNA_PADRAO]);
    expect(normalizarConfigApp({ appLocaisExterna: ["Laje"] }).locaisExterna).toEqual(["Laje"]);
    expect(normalizarConfigApp({ appLocaisExterna: null }).locaisExterna).toEqual([...LOCAIS_EXTERNA_PADRAO]);
    expect(configAppParaPayload(CONFIG_APP_PADRAO).appLocaisExterna).toBeNull();
    expect(configAppParaPayload({ ...CONFIG_APP_PADRAO, locaisExterna: [] }).appLocaisExterna).toEqual([]);
    const c = { ...CONFIG_APP_PADRAO, locaisExterna: ["Laje", "Subsolo"] };
    expect(normalizarConfigApp(configAppParaPayload(c))).toEqual(c);
  });
});

describe("a etiqueta da condensadora (o mesmo leitor do cadastro)", () => {
  it("traz marca, modelo, série, capacidade (com a unidade), fluido e tensão — só o que veio", () => {
    expect(externaDaEtiqueta({ marca: " LG ", modelo: "ARUN", numero_serie: "7A1", capacidade_valor: "48000", capacidade_unidade: "BTU/h", fluido: "R410A", tensao: "380 V", fase: "Trifásico" }))
      .toEqual({ marca: "LG", modelo: "ARUN", numeroSerie: "7A1", capacidade: "48000 BTU/h", fluido: "R410A", tensao: "380 V" });
    expect(externaDaEtiqueta({ capacidade_valor: "5", capacidade_unidade: "TR" })).toEqual({ capacidade: "5 TR" });
    expect(externaDaEtiqueta(null)).toEqual({});
  });
  it("preenche só o que está vazio (o digitado vale) e conta", () => {
    expect(preencherDaEtiqueta({ marca: "Digitada", modelo: "" }, { marca: "LG", modelo: "ARUN", fluido: "R32" })).toEqual({ campos: { marca: "Digitada", modelo: "ARUN" }, n: 1 });
    const r = formDaEtiqueta({ ...FORM_EXTERNA_VAZIO, modelo: "X" }, { modelo: "Y", capacidade: "5 TR", tensao: "220 V" });
    expect(r).toEqual({ form: { ...FORM_EXTERNA_VAZIO, modelo: "X", capacidade: "5", unidadeCap: "TR", tensao: "220 V" }, n: 2 });
  });
});

describe("o formulário (cadastro em campo e tela da unidade externa)", () => {
  it("capacidade em número + unidade; ida e volta", () => {
    expect(separarCapacidade("12000 BTU/h")).toEqual({ valor: "12000", unidade: "BTU/h" });
    expect(separarCapacidade("5 TR")).toEqual({ valor: "5", unidade: "TR" });
    expect(separarCapacidade(null)).toEqual({ valor: "", unidade: "BTU/h" });
    const x = { marca: "LG", modelo: null, numeroSerie: null, local: "Telhado", capacidade: "36000 BTU/h", fluido: "R32", tensao: null };
    expect(externaDoForm(formDaExterna(x))).toEqual({ marca: "LG", modelo: "", numeroSerie: "", capacidade: "36000 BTU/h", fluido: "R32", tensao: "", local: "Telhado" });
  });
  it("só o que mudou vai para a fila; apagar vai vazio", () => {
    const x = { marca: "LG", modelo: null, numeroSerie: null, local: "Telhado" };
    expect(mudancasDaExterna(x, formDaExterna(x))).toEqual({});
    expect(mudancasDaExterna(x, { ...formDaExterna(x), local: "", capacidade: "9000", fluido: " R32 " })).toEqual({ local: "", capacidade: "9000 BTU/h", fluido: "R32" });
    expect(mudancasDaExterna(null, { ...FORM_EXTERNA_VAZIO, tensao: "220 V" })).toEqual({ tensao: "220 V" });
  });
});

describe("a sugestão: um botão, nunca liga sozinha", () => {
  const e = eq("eqA", { ambiente: "Sala 1", setor: "Bloco A" });
  it("pela ordem: série, modelo (da etiqueta ou do cadastro), sala, setor, marca + capacidade compatível", () => {
    const c1 = cond("c1", { numeroSerie: "S-1", modelo: "M-1" }), c2 = cond("c2", { modelo: "M-2", ambiente: "Sala 1" });
    expect(sugerirCondensadora(e, [c1, c2], { numeroSerie: "s-1" })).toEqual({ equipamento: c1, motivo: "Mesma série da etiqueta" });
    expect(sugerirCondensadora(e, [c1, c2], { modelo: "M-2" })?.motivo).toBe("Mesmo modelo da etiqueta");
    expect(sugerirCondensadora({ ...e, externa: { marca: null, modelo: "M-1", numeroSerie: null, local: null } }, [c1, c2])?.motivo).toBe("Mesmo modelo da unidade externa");
    expect(sugerirCondensadora(e, [c1, c2])).toEqual({ equipamento: c2, motivo: "Mesma sala" });
    expect(sugerirCondensadora(e, [cond("c3", { setor: "bloco a" }), cond("c4", { marca: "Outra" })])?.motivo).toBe("Mesmo setor");
    expect(sugerirCondensadora(e, [cond("c5"), cond("c6", { marca: "Outra" })])?.motivo).toBe("Mesma marca, capacidade compatível");
  });
  it("empate no topo, só marca diferente ou capacidade menor: nenhuma; a única sem pista: 'Única condensadora desta unidade'", () => {
    expect(sugerirCondensadora(e, [cond("c5"), cond("c6")])).toBeNull();
    expect(sugerirCondensadora(e, [cond("c7", { marca: "Outra" })])).toBeNull();
    expect(sugerirCondensadora(e, [cond("c8", { capacidade: "9000 BTU/h" }), cond("c9", { capacidade: "7000 BTU/h" })])).toBeNull();
    expect(sugerirCondensadora(e, [cond("c8", { capacidade: null })])).toEqual({ equipamento: expect.objectContaining({ id: "c8" }), motivo: "Única condensadora desta unidade" });
    expect(sugerirCondensadora(e, [])).toBeNull();
    // a atual não é sugerida de novo
    expect(sugerirCondensadora({ ...e, ligadaAId: "c5" }, [cond("c5")])).toBeNull();
  });
  it("btuDe: BTU/h, TR (12.000 por TR) e o que não é número", () => {
    expect(btuDe("12.000 BTU/h")).toBe(12000);
    expect(btuDe("3 TR")).toBe(36000);
    expect(btuDe("grande")).toBeNull();
  });
  it("evaporadoras da condensadora: soltas, com a externa igual a ela, ou mesma marca + capacidade (+ setor)", () => {
    const c = cond("c1", { numeroSerie: "S-1", setor: "Bloco A" });
    const lista = [
      c, cond("c2"),
      eq("e1", { externa: { marca: null, modelo: null, numeroSerie: "S-1", local: null } }),
      eq("e2", { setor: "Bloco A" }),
      eq("e3", { setor: "Bloco B" }),
      eq("e4", { setor: "Bloco A", ligadaAId: "c2" }),
      eq("e5", { externa: { marca: "Outra", modelo: "Z", numeroSerie: null, local: null }, setor: "Bloco A" }),
      eq("e6", { setor: "Bloco A", marca: "Outra" }),
    ];
    expect(evaporadorasParaLigar(lista, "c1").map((x) => x.id)).toEqual(["e1", "e2", "e3", "e4", "e5", "e6"]);
    expect(sugerirEvaporadoras(c, lista).map((s) => [s.equipamento.id, s.motivo])).toEqual([["e1", "Mesma série da unidade externa"], ["e2", "Mesma marca, capacidade compatível"]]);
  });
});

describe("as gravações da fila", () => {
  it("esquemas: ligar (1 a 50, a condensadora não se liga a ela mesma), dados (algo a gravar), foto", () => {
    expect(ligarExternaSchema.safeParse({ condensadoraId: "c1", equipamentoIds: ["e1"] }).success).toBe(true);
    expect(ligarExternaSchema.safeParse({ condensadoraId: null, equipamentoIds: ["e1"] }).success).toBe(true);
    expect(ligarExternaSchema.safeParse({ condensadoraId: "c1", equipamentoIds: ["c1"] }).success).toBe(false);
    expect(ligarExternaSchema.safeParse({ condensadoraId: "c1", equipamentoIds: [] }).success).toBe(false);
    expect(ligarExternaSchema.safeParse({ condensadoraId: "c1", equipamentoIds: ["e1"], outro: 1 }).success).toBe(false);
    expect(dadosExternaSchema.safeParse({}).success).toBe(false);
    expect(dadosExternaSchema.safeParse({ fluido: "R32", tensao: "" }).success).toBe(true);
    expect(fotoExternaSchema.safeParse({ equipamentoId: "e1", clientId: "x1", dataUrl: "data:image/jpeg;base64,xxxxxxxxxxxxxxxxxxxxxxxxx" }).success).toBe(true);
    const base = { id: "7d1f6a52-3b0c-4c8e-9f3a-1b2c3d4e5f61", atividadeId: "a1", em: new Date().toISOString() };
    expect(operacaoSchema.safeParse({ ...base, tipo: "ligarExterna", dados: { condensadoraId: "c1", equipamentoIds: ["e1"] } }).success).toBe(true);
    expect(operacaoSchema.safeParse({ ...base, tipo: "unidadeExterna", equipamentoId: "e1", dados: { local: "Telhado" } }).success).toBe(true);
    expect(operacaoSchema.safeParse({ ...base, tipo: "fotoExterna", dados: { equipamentoId: "e1", clientId: "x1", dataUrl: "data:image/jpeg;base64,xxxxxxxxxxxxxxxxxxxxxxxxx" } }).success).toBe(true);
  });
  it("não travam a OS e a recusada não vale (a tela volta ao do servidor)", () => {
    for (const t of OPS_EXTERNA) { expect(NAO_TRAVAM.has(t)).toBe(true); expect(NAO_VALEM_RECUSADAS.has(t)).toBe(true); }
  });
  it("na tela na hora: liga, desliga, dados mesclados, foto no aparelho (sem repetir); a recusada não vale", () => {
    const r = { equipamentosUnidade: [{ ...eq("e1"), tipoEquipamentoId: null, qr: null }, { ...cond("c1"), tipoEquipamentoId: null, qr: null }] };
    const fila = [
      naFila({ tipo: "ligarExterna", dados: { condensadoraId: "c1", equipamentoIds: ["e1"] } }, 1),
      naFila({ tipo: "unidadeExterna", equipamentoId: "e1", dados: { fluido: "R32" } }, 2),
      naFila({ tipo: "fotoExterna", dados: { equipamentoId: "c1", clientId: "f1", dataUrl: "data:x" } }, 3),
      naFila({ tipo: "fotoExterna", dados: { equipamentoId: "c1", clientId: "f1", dataUrl: "data:x" } }, 4),
      naFila({ tipo: "ligarExterna", dados: { condensadoraId: null, equipamentoIds: ["e1"] } }, 5, "erro"),
    ];
    const [e1, c1] = unidadeNaTela(r, fila);
    expect(e1.ligadaAId).toBe("c1");
    expect(e1.externa).toEqual({ marca: null, modelo: null, numeroSerie: null, local: null, fluido: "R32" });
    expect(c1.fotosExterna).toEqual([{ src: "data:x", clientId: "f1", pendente: true }]);
    expect(unidadeNaTela(r, [])).toBe(r.equipamentosUnidade);
    expect(aplicarNoEquipamento(eq("e9"), fila[0])).toEqual(eq("e9"));
    expect(mesclarExterna({ marca: "LG", modelo: null, numeroSerie: null, local: null }, { marca: "" })).toBeNull();
  });
  it("quem guarda as fotos: a condensadora ligada que o aparelho conhece; senão o próprio", () => {
    const c = cond("c1"), e = eq("e1", { ligadaAId: "c1" });
    expect(donoDaExterna(e, [c]).dono).toBe(c);
    expect(donoDaExterna(e, []).dono).toBe(e);
    expect(MAX_FOTOS_EXTERNA).toBe(5);
  });
});

describe("a ficha e o cadastro em campo", () => {
  it("ficha: capacidade, fluido e tensão da externa só quando preenchidos; a capacidade da condensadora ligada", () => {
    const x = { marca: "LG", modelo: "ARUN", numeroSerie: "S-1", local: "Telhado", capacidade: "36000 BTU/h", fluido: "R410A", tensao: null };
    expect(blocoUnidadeExterna(eq("e1", { externa: x })).linhas.map((l) => l.chave)).toEqual(["externa", "externa-capacidade", "externa-fluido"]);
    expect(blocoUnidadeExterna(eq("e1", { externa: { marca: null, modelo: null, numeroSerie: null, local: null, fluido: "R32" } })).linhas.map((l) => [l.chave, l.valor]))
      .toEqual([["externa-marca", "falta"], ["externa-modelo", "falta"], ["externa-serie", "falta"], ["externa-local", "falta"], ["externa-fluido", "R32"]]);
    const c = cond("c1", { titulo: "Condensadora", local: "Telhado" });
    expect(blocoUnidadeExterna(eq("e1", { ligadaAId: "c1" }), [c]).linhas.map((l) => l.chave)).toContain("ligada-capacidade");
  });
  it("cadastro: fluido e tensão no equipamento; a externa com capacidade, fluido e tensão (sem eles, o objeto de sempre)", () => {
    const base = { id: "7d1f6a52-3b0c-4c8e-9f3a-1b2c3d4e5f60", tipo: "CONDENSADORA" };
    expect(cadastroEquipamentoSchema.safeParse({ ...base, fluido: "R410A", tensao: "380 V" }).success).toBe(true);
    const e = apresentarCadastro({ ...base, tipo: "AR_CONDICIONADO_SPLIT", externa: { marca: "LG", capacidade: "24000 BTU/h" } }, []);
    expect(e.externa).toEqual({ marca: "LG", modelo: null, numeroSerie: null, local: null, capacidade: "24000 BTU/h", fluido: null, tensao: null });
    expect(colunasDaExterna({ capacidade: "1" })).toEqual({ externaMarca: null, externaModelo: null, externaNumeroSerie: null, externaLocal: null }); // o escritório não apaga
    expect(colunasExtrasDaExterna({ fluido: " R32 " })).toEqual({ externaCapacidade: null, externaFluido: "R32", externaTensao: null });
    expect(externaDoCadastro({ externaMarca: null, externaCapacidade: "1 TR" })).toEqual({ marca: null, modelo: null, numeroSerie: null, local: null, capacidade: "1 TR" });
  });
});
