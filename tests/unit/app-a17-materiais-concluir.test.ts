/**
 * A17 — Materiais no Concluir: as regras PURAS (as mesmas no aparelho e no servidor).
 *  - o modo do tipo de OS (Obrigatório / Opcional / Não usa; vazio = Opcional) e o padrão do tipo novo;
 *  - a TRAVA da conclusão nos três modos;
 *  - o PREVISTO: material padrão × equipamentos ATENDIDOS pela capacidade; a composição do serviço; a atividade sem
 *    equipamento (composição × quantidade da linha da OS);
 *  - o + e o − com fração nas unidades contínuas (L, m, kg…), sem chegar a zero;
 *  - o leitor de código (GTIN ou código do produto);
 *  - a fila do aparelho: "Não usei material" vale na tela, material novo desmarca, recusado não vale;
 *  - o cadastro do tipo de OS (o campo novo pelo registro).
 */
import { describe, expect, it } from "vitest";
import {
  MSG_TRAVA_MATERIAIS, estadoDoPasso, maisMenos, materiaisAoConcluirPadrao, modoMateriais, mostraPassoMateriais, passoDaUnidade, previstoAoConcluir,
  previstosQueTravam, semMaterialSchema, textoSemMaterial, travaMateriais, unidadeContinua,
} from "@/lib/tecnico/materiais-concluir";
import { produtoDoCodigo, aplicarMaterial, materialSchema, type ProdutoCatalogo } from "@/lib/tecnico/materiais";
import type { MaterialPadraoRetrato } from "@/lib/tecnico/material-padrao";
import { NAO_VALEM_RECUSADAS, estadoDaAtividade } from "@/lib/tecnico/offline/estado";
import { operacaoSchema } from "@/lib/tecnico/sync";
import type { OperacaoFila, RetratoAtividade } from "@/lib/tecnico/offline/tipos";

const MP: MaterialPadraoRetrato = {
  regras: [
    { servicoId: "s1", produtoId: "pFita", nome: "Fita PVC", unidade: "un", quantidade: 1, capacidadeMin: null, capacidadeMax: null },
    { servicoId: "s1", produtoId: "pGas", nome: "Gás R410A", unidade: "kg", quantidade: 0.5, capacidadeMin: 9000, capacidadeMax: 12000 },
    { servicoId: "s1", produtoId: "pGas", nome: "Gás R410A", unidade: "kg", quantidade: 1.2, capacidadeMin: 18000, capacidadeMax: 30000 },
    // A composição de outro serviço da OS (sem material por equipamento): vale por equipamento atendido
    { servicoId: "s2", produtoId: "pDet", nome: "Detergente", unidade: "L", quantidade: 0.25, capacidadeMin: null, capacidadeMax: null, origem: "COMPOSICAO" },
  ],
  capacidades: { eq9: 9000, eq24: 24000, eqSem: null },
};

describe("o modo do tipo de OS", () => {
  it("o gravado vale; vazio (OS sem tipo, ou antes do preenchimento) ou inválido = Opcional; o tipo novo segue a aba Materiais", () => {
    expect(modoMateriais({ materiaisAoConcluir: "OBRIGATORIO" })).toBe("OBRIGATORIO");
    expect(modoMateriais({ materiaisAoConcluir: "NAO_USA" })).toBe("NAO_USA");
    expect(modoMateriais({ materiaisAoConcluir: null })).toBe("OPCIONAL");
    expect(modoMateriais({ materiaisAoConcluir: "SIM" })).toBe("OPCIONAL");
    expect(modoMateriais(null)).toBe("OPCIONAL");
    expect(materiaisAoConcluirPadrao(true)).toBe("OBRIGATORIO");
    expect(materiaisAoConcluirPadrao(false)).toBe("NAO_USA");
    expect([mostraPassoMateriais("OBRIGATORIO"), mostraPassoMateriais("OPCIONAL"), mostraPassoMateriais("NAO_USA")]).toEqual([true, true, false]);
  });
});

describe("a trava da conclusão nos três modos", () => {
  it("Obrigatório: trava sem material e sem 'Não usei material'; qualquer um dos dois libera", () => {
    expect(travaMateriais({ modo: "OBRIGATORIO", materiais: 0, semMaterial: false })).toBe(MSG_TRAVA_MATERIAIS);
    expect(travaMateriais({ modo: "OBRIGATORIO", materiais: 2, semMaterial: false })).toBeNull();
    expect(travaMateriais({ modo: "OBRIGATORIO", materiais: 0, semMaterial: true })).toBeNull();
  });
  it("Opcional sem material previsto e Não usa: não travam", () => {
    for (const modo of ["OPCIONAL", "NAO_USA"] as const) expect(travaMateriais({ modo, materiais: 0, semMaterial: false })).toBeNull();
    expect(travaMateriais({ modo: "NAO_USA", materiais: 0, semMaterial: false, previstos: 3 })).toBeNull();
  });
  it("QA-22 — Opcional com material previsto: trava até confirmar ou 'Não usei material'", () => {
    expect(travaMateriais({ modo: "OPCIONAL", materiais: 0, semMaterial: false, previstos: 1 })).toBe(MSG_TRAVA_MATERIAIS);
    expect(travaMateriais({ modo: "OPCIONAL", materiais: 1, semMaterial: false, previstos: 1 })).toBeNull();
    expect(travaMateriais({ modo: "OPCIONAL", materiais: 0, semMaterial: true, previstos: 1 })).toBeNull();
  });
  it("QA-22 — o previsto só conta com 'Opcional' gravado no tipo; sem valor gravado ninguém passa a travar", () => {
    expect(previstosQueTravam({ materiaisAoConcluir: "OPCIONAL" }, 2)).toBe(2);
    expect(previstosQueTravam({ materiaisAoConcluir: null }, 2)).toBe(0);
    expect(previstosQueTravam(null, 2)).toBe(0);
    expect(previstosQueTravam({ materiaisAoConcluir: "OBRIGATORIO" }, 2)).toBe(0);
  });
  it("o estado do passo: material prevalece sobre a marca", () => {
    expect(estadoDoPasso({ materiais: 0, semMaterial: false })).toBe("a-confirmar");
    expect(estadoDoPasso({ materiais: 0, semMaterial: true })).toBe("sem-material");
    expect(estadoDoPasso({ materiais: 1, semMaterial: true })).toBe("confirmado");
    expect(MSG_TRAVA_MATERIAIS).not.toMatch(/[\u{1F300}-\u{1FAFF}]/u);
  });
});

describe("o previsto", () => {
  const equips = [
    { id: "eq9", titulo: "Split Sala 1", feito: true },
    { id: "eq24", titulo: "Split Salão", feito: true },
    { id: "eqX", titulo: "Split Copa", feito: false },
    { id: "eqSem", titulo: "Split sem placa", feito: true },
  ];
  it("por capacidade × equipamentos atendidos (o não atendido fica fora; sem capacidade, só o que não tem faixa); composição por equipamento", () => {
    const l = previstoAoConcluir(MP, equips);
    expect(l.map((x) => `${x.equipamentoId}:${x.produtoId}:${x.quantidade}`)).toEqual([
      "eq9:pFita:1", "eq9:pGas:0.5", "eq9:pDet:0.25",
      "eq24:pFita:1", "eq24:pGas:1.2", "eq24:pDet:0.25",
      "eqSem:pFita:1", "eqSem:pDet:0.25",
    ]);
    expect(l.every((x) => x.equipamentoId !== "eqX")).toBe(true);
    expect(l[0]).toMatchObject({ chave: "eq9|pFita", equipamento: "Split Sala 1", nome: "Fita PVC", unidade: "un" });
  });
  it("nenhum equipamento atendido: nada; sem material padrão: nada", () => {
    expect(previstoAoConcluir(MP, equips.map((e) => ({ ...e, feito: false })))).toEqual([]);
    expect(previstoAoConcluir(null, equips)).toEqual([]);
  });
  it("a atividade SEM equipamento: o previsto geral (composição × quantidade da linha da OS), sem linha zerada", () => {
    const mp: MaterialPadraoRetrato = { regras: [], capacidades: {}, semEquipamento: [
      { produtoId: "pCabo", nome: "Cabo PP", unidade: "m", quantidade: 7.5 }, { produtoId: "pZero", nome: "Nada", unidade: "un", quantidade: 0 },
    ] };
    expect(previstoAoConcluir(mp, [])).toEqual([{ chave: "geral|pCabo", equipamentoId: null, equipamento: null, produtoId: "pCabo", nome: "Cabo PP", unidade: "m", quantidade: 7.5 }]);
    // com equipamento na atividade, o geral não entra (é o previsto por equipamento que vale)
    expect(previstoAoConcluir(mp, [{ id: "eq1", titulo: "x", feito: true }])).toEqual([]);
  });
});

describe("+ e − com fração", () => {
  it("unidades contínuas andam de meio em meio; as outras de um em um", () => {
    for (const u of ["L", "l", "litro", "m", "M", "metros", "kg", "m²", "ml"]) expect(unidadeContinua(u)).toBe(true);
    for (const u of ["un", "pç", "cx", "par", ""]) expect(unidadeContinua(u)).toBe(false);
    expect(passoDaUnidade("L")).toBe(0.5);
    expect(passoDaUnidade("un")).toBe(1);
  });
  it("o + soma o passo; o − tira sem chegar a zero (tirar é o outro botão)", () => {
    expect(maisMenos(1, "L", 1)).toBe(1.5);
    expect(maisMenos(1.5, "m", -1)).toBe(1);
    expect(maisMenos(0.5, "kg", -1)).toBe(0.5);
    expect(maisMenos(0.25, "L", -1)).toBe(0.25);
    expect(maisMenos(0.75, "L", -1)).toBe(0.25);
    expect(maisMenos(2, "un", -1)).toBe(1);
    expect(maisMenos(1, "un", -1)).toBe(1);
    expect(maisMenos(Number.NaN, "un", 1)).toBe(1);
    expect(maisMenos(0.1 + 0.2, "L", 1)).toBe(0.8);
  });
});

describe("o leitor de código e o 'Do cliente' na fila", () => {
  const cat: ProdutoCatalogo[] = [
    { id: "p1", codigo: 12, nome: "Fita PVC", unidade: "un", gtin: "7891234567895" },
    { id: "p2", codigo: 7891234567895, nome: "Código igual ao GTIN de outro", unidade: "un" },
    { id: "p3", codigo: 30, nome: "Gás", unidade: "kg" },
  ];
  it("pelo GTIN primeiro, depois pelo código; espaço não atrapalha; fora do catálogo = nada", () => {
    expect(produtoDoCodigo(cat, " 7891234567895 ")?.id).toBe("p1");
    expect(produtoDoCodigo(cat, "30")?.id).toBe("p3");
    expect(produtoDoCodigo(cat, "999")).toBeNull();
    expect(produtoDoCodigo(cat, "  ")).toBeNull();
  });
  it("'Do cliente' vai na mesma gravação de material: nova marca, correção troca, ausente não mexe", () => {
    expect(materialSchema.safeParse({ clientId: "c1", produtoId: "p1", quantidade: 1, doCliente: true }).success).toBe(true);
    expect(materialSchema.safeParse({ clientId: "c1", produtoId: "p1", quantidade: 1, doCliente: "sim" }).success).toBe(false);
    let l = aplicarMaterial([], { clientId: "c1", produtoId: "p1", descricao: "Fita", quantidade: 1, doCliente: true });
    expect(l[0].doCliente).toBe(true);
    l = aplicarMaterial(l, { clientId: "c1", quantidade: 2 });
    expect(l[0]).toMatchObject({ quantidade: 2, doCliente: true });
    l = aplicarMaterial(l, { clientId: "c1", quantidade: 2, doCliente: false });
    expect(l[0].doCliente).toBe(false);
    expect("doCliente" in aplicarMaterial([], { clientId: "c2", descricao: "Fita", quantidade: 1 })[0]).toBe(false);
  });
});

describe("'Não usei material' na fila do aparelho", () => {
  const retrato = (o: { materiais?: unknown[] } = {}) => ({
    execucao: {
      atividade: { id: "aA", titulo: "Preventiva", status: "EM_ANDAMENTO", tipoOs: { id: "t1", nome: "Preventiva", materiaisAoConcluir: "OBRIGATORIO" } },
      os: { id: "osA" }, bloqueada: false, adicionais: [], materiais: o.materiais ?? [], comentarios: [], equipamentos: [],
      conclusao: { ok: true, semEquipamento: false, pendencias: [], atendidos: 0, naoAtendidos: 0, mensagem: null, dispensa: null },
    },
  }) as unknown as RetratoAtividade;
  const op = (seq: number, o: Record<string, unknown>) => ({ seq, criadoEm: "2026-11-12T15:00:00.000Z", estado: "pendente", tentativas: 0, id: `o${seq}`, atividadeId: "aA", ...o }) as unknown as OperacaoFila;
  const marca = (seq: number, marcar = true, extra: Record<string, unknown> = {}) => op(seq, { tipo: "semMaterial", em: "2026-11-12T15:02:00.000Z", dados: { marcar }, ...extra });

  it("a op é válida na fila do servidor (só marcar: boolean)", () => {
    const id = "6f1c2d3e-4a5b-4c6d-8e7f-9a0b1c2d3e4f";
    expect(operacaoSchema.safeParse({ id, tipo: "semMaterial", atividadeId: "aA", dados: { marcar: true } }).success).toBe(true);
    expect(operacaoSchema.safeParse({ id, tipo: "semMaterial", atividadeId: "aA", dados: { marcar: true, por: "u1" } }).success).toBe(false);
    expect(semMaterialSchema.safeParse({}).success).toBe(false);
  });
  it("vale já na tela (quem = o próprio aparelho, quando = a hora do toque); desmarcar limpa", () => {
    const x = estadoDaAtividade(retrato(), [marca(1)]);
    expect(x.semMaterial).toEqual({ por: null, em: "2026-11-12T15:02:00.000Z", pendente: true });
    expect(estadoDaAtividade(retrato(), [marca(1), marca(2, false)]).semMaterial).toBeNull();
  });
  it("material novo desmarca; com material, marcar não vale (o material prevalece, como no servidor)", () => {
    const material = op(2, { tipo: "material", dados: { clientId: "c1", descricao: "Fita", quantidade: 1 } });
    expect(estadoDaAtividade(retrato(), [marca(1), material]).semMaterial ?? null).toBeNull();
    const lancado = { id: "m1", clientId: "c0", produtoId: null, descricao: "Fita", unidade: "un", quantidade: 1, equipamentoId: null, meu: true, criadoPor: null };
    expect(estadoDaAtividade(retrato({ materiais: [lancado] }), [marca(1)]).semMaterial ?? null).toBeNull();
  });
  it("recusado pelo servidor não vale na tela (o passo volta a pedir a confirmação)", () => {
    expect(NAO_VALEM_RECUSADAS.has("semMaterial")).toBe(true);
    expect(estadoDaAtividade(retrato(), [marca(1, true, { estado: "erro" })]).semMaterial ?? null).toBeNull();
  });
  it("o texto de quem e quando", () => {
    expect(textoSemMaterial({ por: "Ana Souza", em: "2026-11-12T17:32:00.000Z" })).toBe("Ana Souza 14:32");
    expect(textoSemMaterial({ por: null, em: "2026-11-12T17:32:00.000Z" })).toBe("14:32");
  });
});

describe("o cadastro do tipo de OS (registro)", () => {
  it("o campo 'Materiais ao concluir' no grupo do app; vazio = null (o padrão é gravado ao salvar); valor fora da lista é recusado", async () => {
    const { CADASTROS } = await import("@/lib/cadastros/registro");
    const t = CADASTROS["tipos-os"];
    const campo = t.campos.find((c) => c.key === "materiaisAoConcluir")!;
    expect(campo).toMatchObject({ tipo: "select", label: "Materiais ao concluir" });
    expect(campo.opcoes!.map((o) => o.label)).toEqual(["Padrão pela aba Materiais", "Obrigatório", "Opcional", "Não usa"]);
    expect(campo.grupo).toBe(t.campos.find((c) => c.key === "abaMateriais")!.grupo);
    expect((t.schemaCriar.parse({ nome: "Instalação" }) as any).materiaisAoConcluir).toBeNull();
    expect((t.schemaCriar.parse({ nome: "Instalação", materiaisAoConcluir: "" }) as any).materiaisAoConcluir).toBeNull();
    expect((t.schemaCriar.parse({ nome: "Instalação", materiaisAoConcluir: "OPCIONAL" }) as any).materiaisAoConcluir).toBe("OPCIONAL");
    expect(t.schemaCriar.safeParse({ nome: "Instalação", materiaisAoConcluir: "TALVEZ" }).success).toBe(false);
  });
});
