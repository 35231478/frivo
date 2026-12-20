/**
 * O "Resumo para o escritório" do Concluir atividade (app do técnico) sai no MESMO formato do resumo do relatório ao
 * cliente, pela MESMA montagem (lib/relatorio-os/resumo-equipamentos), escrita em linhas por bloco e sala:
 *  - a função compartilhada: 2 blocos e várias salas, com atenção, parado, normal, não atendido, sem sala e sem setor;
 *  - a linha de totais (o que é zero some; os não atendidos entram);
 *  - o app monta com o retrato (sem sinal) e chega às MESMAS linhas e grupos do relatório da atividade;
 *  - o limite de 4.000 caracteres: os normais viram uma linha por bloco; ainda longo, "… e mais N.".
 */
import { describe, expect, it } from "vitest";
import {
  LIMITE_RESUMO, ordemDosEquipamentos, resumoDosEquipamentos, textoDoResumo, type EquipamentoDoResumo, type NaoAtendidoDoResumo,
} from "@/lib/relatorio-os/resumo-equipamentos";
import { textoContagem } from "@/lib/relatorio-os/situacao";
import { montarConteudoAtividade } from "@/lib/relatorio-os/conteudo-atividade";
import { equipamentoDoResumo, resumoAutomatico, resumoDoAparelho } from "@/lib/tecnico/conclusao-os";

const item = (texto: string, x: Partial<EquipamentoDoResumo["checklistTipo"][number]["itens"][number]> = {}) =>
  ({ texto, status: "OK" as const, observacao: null, medicao: null, ...x });
const eq = (id: string, sala: string | null, setor: string | null, x: Partial<EquipamentoDoResumo> = {}): EquipamentoDoResumo => ({
  id, local: { principal: sala, complemento: setor, unidade: null }, titulo: `Split ${id}`, descricao: "Split Hi-Wall — 12.000 BTU/h",
  fabricante: "LG S4", tag: null, numeroSerie: null, observacoes: [], checklistTipo: [{ itens: [item("Filtro"), item("Dreno")] }], ...x,
});
const nao = (id: string, sala: string | null, setor: string | null, motivo: string | null): NaoAtendidoDoResumo => ({
  id, local: { principal: sala, complemento: setor, unidade: null }, titulo: `Split ${id}`, descricao: "Split Hi-Wall — 9.000 BTU/h",
  fabricante: "Elgin", tag: null, numeroSerie: null, motivo,
});

// A OS do cenário: Bloco A (3 salas, uma parada e uma em atenção), Bloco B (2 salas), um sem setor, um sem sala nem
// setor e um não atendido
const ATENDIDOS: EquipamentoDoResumo[] = [
  eq("a1", "Sala 101", "Bloco A", { tag: "0042" }),
  eq("a2", "Sala 102", "Bloco A", {
    checklistTipo: [{ itens: [item("Filtro", { status: "ATENCAO", observacao: "Filtro muito sujo." }), item("Dreno", { status: "ATENCAO" })] }],
    necessidade: "Troca do filtro",
  }),
  eq("a3", "Sala 103", "Bloco A", { situacao: "PARADO", necessidade: "Troca do compressor", observacoes: ["Não liga."] }),
  eq("b1", "Sala 201", "Bloco B", { numeroSerie: "SN-9" }),
  eq("b2", "Sala 202", "Bloco B"),
  eq("c1", "Recepção", null),
  eq("c2", null, null, { titulo: "Split da portaria" }),
];
const NAO = [nao("b3", "Sala 203", "Bloco B", "sala trancada")];

describe("a função compartilhada (relatório e Concluir do app)", () => {
  it("totais, grupos por bloco (o pior primeiro; sem setor no fim) e a linha de cada equipamento", () => {
    const r = resumoDosEquipamentos(ATENDIDOS, { naoAtendidos: NAO });
    expect(r.contagem).toBe("7 equipamentos atendidos · 1 em atenção · 1 parado · 1 não atendido");
    expect(r.grupos.map((g) => [g.setor, g.linhas.map((l) => l.id)])).toEqual([
      ["Bloco A", ["a3", "a2", "a1"]], ["Bloco B", ["b1", "b2"]], [null, ["c1", "c2"]],
    ]);
    const [a3, a2] = r.linhas;
    expect(a2).toMatchObject({
      sala: "Sala 102", setor: "Bloco A", equipamento: "Split Hi-Wall 12.000 BTU/h · LG S4", situacao: "COM_RESTRICAO",
      // o texto do técnico, sem prefixo; o item sem texto, o nome dele
      encontrado: ["Filtro muito sujo.", "Dreno"], precisa: "Troca do filtro", defeito: true,
    });
    expect(a3).toMatchObject({ situacao: "PARADO", encontrado: ["Não liga."], precisa: "Troca do compressor" });
    expect(r.naoAtendidos).toEqual([{ id: "b3", sala: "Sala 203", setor: "Bloco B", titulo: "Split b3", equipamento: "Split Hi-Wall 9.000 BTU/h · Elgin", motivo: "sala trancada" }]);
  });

  it("o texto: por BLOCO e SALA, a situação e o que precisa; sem sala, o nome do equipamento; não atendidos no fim", () => {
    expect(textoDoResumo(resumoDosEquipamentos(ATENDIDOS, { naoAtendidos: NAO })).split("\n")).toEqual([
      "7 equipamentos atendidos · 1 em atenção · 1 parado · 1 não atendido",
      "",
      "Bloco A",
      "Sala 103: Split Hi-Wall 12.000 BTU/h · LG S4. Parado: Não liga. Precisa: Troca do compressor.",
      "Sala 102: Split Hi-Wall 12.000 BTU/h · LG S4. Atenção: Filtro muito sujo; Dreno. Precisa: Troca do filtro.",
      "Sala 101: Split Hi-Wall 12.000 BTU/h · LG S4 · TAG 0042. Normal.",
      "",
      "Bloco B",
      "Sala 201: Split Hi-Wall 12.000 BTU/h · LG S4 · S/N SN-9. Normal.",
      "Sala 202: Split Hi-Wall 12.000 BTU/h · LG S4. Normal.",
      "",
      "Sem setor informado",
      "Recepção: Split Hi-Wall 12.000 BTU/h · LG S4. Normal.",
      "Split da portaria: Split Hi-Wall 12.000 BTU/h · LG S4. Normal.",
      "",
      "Não atendido",
      "Sala 203, Bloco B: Split Hi-Wall 9.000 BTU/h · Elgin. Motivo: sala trancada.",
    ]);
  });

  it("o texto do técnico sem o nome do item repetido na frente (nem quando ele o escreveu); sem repetir o mesmo texto", () => {
    const r = resumoDosEquipamentos([eq("d1", "Sala 1", null, {
      checklistTipo: [{ itens: [
        item("Dreno e bandeja", { status: "ATENCAO", observacao: "Dreno e bandeja: bandeja com lodo, limpar" }),
        item("Filtro de ar", { status: "ATENCAO", observacao: "filtro de ar - rasgado" }),
        item("Isolamento", { status: "ATENCAO", observacao: "Isolamento:" }),
      ] }],
      observacoes: ["Bandeja com lodo, limpar."],
    })]);
    // a observação do equipamento igual à do item (só muda a pontuação e a caixa) não se repete
    expect(r.linhas[0].encontrado).toEqual(["bandeja com lodo, limpar", "rasgado", "Isolamento"]);
    expect(textoDoResumo(r)).not.toMatch(/Atenção em|Dreno e bandeja|Filtro de ar/);
  });

  it("um bloco só: o bloco vai no título; blocos misturados com sem setor: o bloco em cada linha", () => {
    const umBloco = resumoDosEquipamentos(ATENDIDOS.filter((e) => e.local.complemento === "Bloco B"));
    expect(textoDoResumo(umBloco).split("\n")).toEqual([
      "2 equipamentos atendidos", "", "Bloco B",
      "Sala 201: Split Hi-Wall 12.000 BTU/h · LG S4 · S/N SN-9. Normal.",
      "Sala 202: Split Hi-Wall 12.000 BTU/h · LG S4. Normal.",
    ]);
    const misturado = resumoDosEquipamentos([ATENDIDOS[3], ATENDIDOS[5]]);
    expect(textoDoResumo(misturado).split("\n")).toEqual([
      "2 equipamentos atendidos", "",
      "Sala 201, Bloco B: Split Hi-Wall 12.000 BTU/h · LG S4 · S/N SN-9. Normal.",
      "Recepção: Split Hi-Wall 12.000 BTU/h · LG S4. Normal.",
    ]);
  });

  it("a linha de totais: zeros somem; só não atendidos também conta; nada, vazio", () => {
    expect(textoContagem({ atendidos: 3, emAtencao: 1, parados: 0, naoAtendidos: 2 })).toBe("3 equipamentos atendidos · 1 em atenção · 2 não atendidos");
    expect(textoContagem({ atendidos: 0, emAtencao: 0, parados: 0, naoAtendidos: 1 })).toBe("1 não atendido");
    expect(textoContagem({ atendidos: 0, emAtencao: 0, parados: 0, naoAtendidos: 0 })).toBe("");
    // o relatório não passa os não atendidos: igual ao de antes
    expect(textoContagem({ atendidos: 2, emAtencao: 0, parados: 0 })).toBe("2 equipamentos atendidos");
    expect(textoDoResumo(resumoDosEquipamentos([]))).toBe("");
  });
});

describe("limite do campo (4.000 caracteres)", () => {
  it("o padrão é o teto do servidor; passou, os normais viram uma linha por bloco", () => {
    expect(LIMITE_RESUMO).toBe(4000);
    const muitos = [
      eq("x0", "Sala 1", "Bloco A", { checklistTipo: [{ itens: [item("Filtro", { status: "ATENCAO", observacao: "muito sujo" })] }] }),
      ...Array.from({ length: 40 }, (_, i) => eq(`x${i + 1}`, `Sala ${i + 2}`, i % 2 ? "Bloco B" : "Bloco A")),
    ];
    const r = resumoDosEquipamentos(muitos);
    expect(textoDoResumo(r).split("\n")).toHaveLength(1 + 2 * 2 + 41);
    const curto = textoDoResumo(r, { limite: 400 });
    expect(curto.length).toBeLessThanOrEqual(400);
    expect(curto.split("\n")).toEqual([
      "41 equipamentos atendidos · 1 em atenção", "",
      "Bloco A", "Sala 1: Split Hi-Wall 12.000 BTU/h · LG S4. Atenção: muito sujo.", "20 equipamentos normais.", "",
      "Bloco B", "20 equipamentos normais.",
    ]);
  });

  it("ainda longo: corta no fim e diz quantos equipamentos ficaram de fora (sem título pendurado)", () => {
    const problemas = Array.from({ length: 30 }, (_, i) => eq(`p${i}`, `Sala ${i + 1}`, i < 15 ? "Bloco A" : "Bloco B", {
      checklistTipo: [{ itens: [item("Filtro", { status: "ATENCAO", observacao: "muito sujo, trocar na próxima visita" })] }],
    }));
    const r = resumoDosEquipamentos(problemas);
    const cortado = textoDoResumo(r, { limite: 900 });
    expect(cortado.length).toBeLessThanOrEqual(900);
    const linhas = cortado.split("\n");
    expect(linhas[0]).toBe("30 equipamentos atendidos · 30 em atenção");
    const ficaram = linhas.filter((l) => l.startsWith("Sala ")).length;
    expect(ficaram).toBeGreaterThan(0);
    expect(linhas.at(-1)).toBe(`… e mais ${30 - ficaram}.`);
    expect(["", "Bloco A", "Bloco B"]).not.toContain(linhas.at(-2));
    // G1: o texto do app (para o cliente) não lista os equipamentos: com 120 em atenção, poucas linhas e no teto
    const x: any = { equipamentos: Array.from({ length: 120 }, (_, i) => tela(`m${i}`, { ambiente: `Sala ${i + 1}`, setor: `Bloco ${i % 3}` }, { i1: resp({ status: "ATENCAO", observacao: "filtro muito sujo, trocar na próxima visita preventiva" }) })), adicionais: [{ descricao: "Troca do capacitor", fotos: [] }], materiais: [], conclusao: { dispensa: null } };
    const texto = resumoAutomatico(x);
    expect(texto.length).toBeLessThanOrEqual(LIMITE_RESUMO);
    expect(texto.split("\n").length).toBeLessThanOrEqual(6);
    expect(texto).toContain("Serviço extra: Troca do capacitor.");
    expect(texto).toMatch(/120 equipamentos em atenção: .+ e mais 117\./);
  });
});

/* ───────── O app: o retrato no aparelho → a mesma estrutura do relatório ───────── */

const ITENS = [
  { id: "i1", texto: "Limpeza dos filtros", tipoResposta: "OK_ATENCAO_NA", unidade: null, ordem: 1, pedirFoto: false, pedirObservacao: false, ativo: true, grandeza: null, valorMin: null, valorMax: null },
  { id: "m1", texto: "Pressão de sucção", tipoResposta: "MEDICAO", unidade: "psi", ordem: 2, pedirFoto: false, pedirObservacao: false, ativo: true, grandeza: null, valorMin: 115, valorMax: 140 },
];
const resp = (r: object) => ({ status: null, observacao: null, valor: null, unidade: null, audio: false, audioId: null, ...r });
function tela(id: string, q: Record<string, unknown>, respostas: Record<string, unknown> = { i1: resp({ status: "OK" }) }, x: Record<string, unknown> = {}): any {
  return {
    vinculoId: `v-${id}`, feito: true, observacao: null, itens: ITENS, respostas, fotos: [], formulario: null, completo: true,
    faltas: { semResposta: [], semFoto: [], semObservacao: [], formulario: null },
    equipamento: {
      id, titulo: `Split ${id}`, descricao: "Split Hi-Wall — 12.000 BTU/h", fabricante: "AGRATTO ECS12", tag: null, numeroSerie: null, local: null, unidade: null, ativo: true,
      tipo: { id: "te", nome: "Split Hi-Wall" }, marca: "AGRATTO", modelo: "ECS12", capacidade: "12000", setor: null, ambiente: null, ...q,
    },
    ...x,
  };
}

describe("no aparelho (sem sinal): o retrato basta e chega ao mesmo resumo do relatório", () => {
  const equipamentos = [
    tela("a1", { ambiente: "Sala 101", setor: "Bloco A", tag: "0042" }),
    tela("a2", { ambiente: "Sala 102", setor: "Bloco A" }, { i1: resp({ status: "ATENCAO", observacao: "filtro rasgado" }), m1: resp({ valor: 95, unidade: "psi" }) }),
    tela("b1", { ambiente: "Sala 201", setor: "Bloco B" }, { i1: resp({ status: "OK" }) }, { situacao: "PARADO", necessidade: "troca do compressor" }),
    tela("b2", { ambiente: "Sala 202", setor: "Bloco B" }, {}, { feito: false, observacao: "sala trancada" }),
    // retrato antigo: só o `local` montado ("sala · setor") e o fabricante pronto
    tela("c1", { ambiente: undefined, setor: undefined, marca: undefined, modelo: undefined, local: "Sala 301 · Bloco A", fabricante: "LG S4" }),
  ];
  const x: any = { atividade: { tipoOs: { id: "t", nome: "Vistoria", cor: "#000", modeloRelatorio: "VISTORIA" } }, equipamentos, adicionais: [], materiais: [{ descricao: "Filtro G4", unidade: "un", quantidade: 2 }], conclusao: { dispensa: null } };

  it("o equipamento como o relatório lê: sala e setor, marca padronizada, medição fora avaliada aqui, situação informada", () => {
    expect(equipamentoDoResumo(equipamentos[1])).toMatchObject({
      local: { principal: "Sala 102", complemento: "Bloco A" }, fabricante: "Agratto ECS12", situacao: null,
      checklistTipo: [{ itens: [{ texto: "Limpeza dos filtros", status: "ATENCAO", observacao: "filtro rasgado" }, { texto: "Pressão de sucção", medicao: { valor: 95, unidade: "psi", fora: true } }] }],
    });
    expect(equipamentoDoResumo(equipamentos[4])).toMatchObject({ local: { principal: "Sala 301", complemento: "Bloco A" }, fabricante: "LG S4" });
    // sem sala: o setor no lugar dela (como no relatório)
    expect(equipamentoDoResumo(tela("s", { setor: "Bloco C" })).local).toEqual({ principal: "Bloco C", complemento: null, unidade: null });
  });

  it("as mesmas linhas, grupos e contagem do relatório da atividade (um jeito só)", () => {
    const app = resumoDoAparelho(x);
    const blocos = equipamentos.filter((e) => e.feito).map((e) => ({ ...equipamentoDoResumo(e), checklist: [], fotos: [], resumoChecklist: { ok: 0, atencao: 0, naoSeAplica: 0, medicoes: 0 } }));
    const relatorio = montarConteudoAtividade({
      tipoOs: { nome: "Vistoria", modeloRelatorio: "VISTORIA" }, atividade: {}, cliente: { cpfCnpj: "" }, unidade: null,
      // na ordem em que o servidor monta os blocos (lib/relatorio-os/dados › blocosAtendidos)
      blocos: [...blocos].sort(ordemDosEquipamentos) as any,
    });
    expect(app.linhas).toEqual(relatorio.linhas);
    expect(app.grupos).toEqual(relatorio.grupos);
    expect(app.contagem).toBe(`${relatorio.contagem} · 1 não atendido`);
  });

  it("G1: o texto do Concluir é para o cliente: o que foi feito e onde, o resultado, os problemas e a recomendação; sem a lista técnica", () => {
    expect(resumoAutomatico(x).split("\n")).toEqual([
      "Vistoria de 4 equipamentos nos locais Bloco A e Bloco B.",
      "2 equipamentos funcionando normalmente após o serviço.",
      // os problemas na ordem do relatório (parados, depois em atenção), com o que o técnico encontrou
      "1 equipamento parado: Sala 201, Bloco B. 1 em atenção: Sala 102, Bloco A (filtro rasgado; pressão de sucção fora do esperado).",
      "1 equipamento não atendido: Sala 202, Bloco B (sala trancada).",
      "Recomendação: troca do compressor (Sala 201, Bloco B).",
    ]);
    // modelo, marca, série, TAG e BTU ficam na tabela do relatório (as mesmas linhas acima); materiais, na seção deles
    expect(resumoAutomatico(x)).not.toMatch(/BTU|Agratto|AGRATTO|ECS12|LG S4|TAG|0042|Hi-Wall|Materiais|Filtro G4/);
    expect(resumoDoAparelho(x).linhas.find((l) => l.id === "a1")!.equipamento).toBe("Split Hi-Wall 12.000 BTU/h · Agratto ECS12 · TAG 0042");
  });
});
