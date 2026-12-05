/**
 * R1 (teste de campo 05/12), item 8 — os itens "Foto antes" / "Foto depois" do checklist do tipo.
 * Causa: não existe item do tipo "foto" (TipoRespostaChecklist é OK/Atenção/Não se aplica ou medição); o técnico tira
 * as fotos na etapa Antes/Depois (fotos_atendimento com momento) e o item do checklist fica como "Não se aplica", que o
 * relatório imprimia acima das fotos. Regra do dono: com foto de antes (depois) no bloco, o item "Foto antes" ("Foto
 * depois") sai do relatório e da contagem; sem a foto correspondente, o item fica como está.
 */
import { describe, expect, it } from "vitest";
import { blocosAtendidos, momentosDoItemFoto, type AtividadeParaBlocos } from "@/lib/relatorio-os/dados";

const EQ = { id: "eq1", tipo: "AR_CONDICIONADO_SPLIT", marca: "Daikin", modelo: "FTX", numeroSerie: null, patrimonio: null, nome: "Split da recepção", capacidade: null, setor: null, localizacao: null };
const resp = (texto: string, status: string | null, ordem: number) => ({ equipamentoId: "eq1", status, observacao: null, textoItem: texto, item: { ordem } });
const foto = (id: string, momento: "ANTES" | "DEPOIS" | null, item: string | null = null) =>
  ({ id, equipamentoId: "eq1", url: `data:image/jpeg;base64,${id}`, momento, legenda: null, item: item ? { texto: item } : null });

function atividade(fotos: ReturnType<typeof foto>[], itens = [resp("Foto antes", "NAO_SE_APLICA", 1), resp("Limpeza do filtro", "OK", 2), resp("Foto depois", "NAO_SE_APLICA", 3)]): AtividadeParaBlocos {
  return {
    id: "a1", titulo: "Preventiva", status: "CONCLUIDA", criadoEm: new Date("2026-12-05T12:00:00Z"), dataAgendada: null, duracaoMin: null, observacao: null, resumo: null,
    respostas: [], respostasEquipamento: [], equipamentos: [{ feito: true, equipamento: EQ }],
    checklistRespostas: itens, fotosAtendimento: fotos,
  };
}
const bloco = (a: AtividadeParaBlocos) => blocosAtendidos([a], null).blocos[0];
const textos = (a: AtividadeParaBlocos) => bloco(a).checklistTipo.flatMap((g) => g.itens.map((i) => i.texto));

describe("item 8: 'Foto antes' / 'Foto depois' do checklist", () => {
  it("com foto de antes e de depois, os dois itens saem do checklist e da contagem; as fotos ficam nas faixas", () => {
    const a = atividade([foto("f1", "ANTES"), foto("f2", "DEPOIS")]);
    expect(textos(a)).toEqual(["Limpeza do filtro"]);
    expect(bloco(a).resumoChecklist).toMatchObject({ ok: 1, atencao: 0, naoSeAplica: 0 });
    expect(bloco(a).fotos.map((f) => [f.ref, f.momento])).toEqual([["fa:f1", "ANTES"], ["fa:f2", "DEPOIS"]]);
  });

  it("só com foto de antes: sai só 'Foto antes'; 'Foto depois' fica como está (Não se aplica, contado)", () => {
    const a = atividade([foto("f1", "ANTES")]);
    expect(textos(a)).toEqual(["Limpeza do filtro", "Foto depois"]);
    expect(bloco(a).checklistTipo[0].itens[1].status).toBe("NAO_SE_APLICA");
    expect(bloco(a).resumoChecklist).toMatchObject({ ok: 1, naoSeAplica: 1 });
  });

  it("sem foto de antes nem de depois, nada muda (o item continua no relatório)", () => {
    const a = atividade([foto("f9", null, "Limpeza do filtro")]);
    expect(textos(a)).toEqual(["Foto antes", "Limpeza do filtro", "Foto depois"]);
    expect(bloco(a).resumoChecklist).toMatchObject({ ok: 1, naoSeAplica: 2 });
  });

  it("foto tirada NO item 'Foto antes' (sem momento) vale como antes: vai para a faixa de antes, com a legenda da faixa, e o item sai", () => {
    const a = atividade([foto("f3", null, "Foto antes")]);
    expect(textos(a)).toEqual(["Limpeza do filtro", "Foto depois"]);
    expect(bloco(a).fotos).toEqual([expect.objectContaining({ ref: "fa:f3", momento: "ANTES", legenda: "Antes do serviço" })]);
  });

  it("variações de escrita reconhecidas; item que fala de outra coisa, não", () => {
    for (const t of ["Foto antes", "FOTO ANTES", "Fotos antes do serviço", "Foto do antes", "Fotografia antes da limpeza", "Registro fotográfico antes", "foto - antes"]) expect(momentosDoItemFoto(t)).toEqual(["ANTES"]);
    for (const t of ["Foto depois", "Fotos depois do serviço", "Foto depois da manutenção"]) expect(momentosDoItemFoto(t)).toEqual(["DEPOIS"]);
    expect(momentosDoItemFoto("Fotos antes e depois")).toEqual(["ANTES", "DEPOIS"]);
    for (const t of ["Foto do dreno antes da limpeza", "Verificar antes de ligar", "Foto da placa", "Antes", "", null]) expect(momentosDoItemFoto(t)).toEqual([]);
  });

  it("'Fotos antes e depois' só sai quando há as duas", () => {
    const itens = [resp("Fotos antes e depois", "OK", 1), resp("Limpeza do filtro", "OK", 2)];
    expect(textos(atividade([foto("f1", "ANTES")], itens))).toEqual(["Fotos antes e depois", "Limpeza do filtro"]);
    expect(textos(atividade([foto("f1", "ANTES"), foto("f2", "DEPOIS")], itens))).toEqual(["Limpeza do filtro"]);
  });

  it("foto de antes de OUTRO equipamento não tira o item deste", () => {
    const a = atividade([{ ...foto("f1", "ANTES"), equipamentoId: "eq2" }]);
    expect(textos(a)).toContain("Foto antes");
  });
});
