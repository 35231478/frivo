import { describe, expect, it } from "vitest";
import { secaoAbertaAoAbrir, secaoDoItem, secoesDoChecklist } from "@/lib/tecnico/secoes-checklist";
import type { ItemExecucao, RespostaItem } from "@/lib/execucao/pendencias";

const item = (id: string, tipoResposta: ItemExecucao["tipoResposta"], extra: Partial<ItemExecucao> = {}): ItemExecucao => ({
  id, texto: `Item ${id}`, pedirFoto: false, pedirObservacao: false, ativo: true, tipoResposta, unidade: null, ...extra,
}) as ItemExecucao;
const ok = (status: RespostaItem["status"] = "OK"): RespostaItem => ({ status, observacao: null, valor: null, unidade: null }) as RespostaItem;
const medido = (valor: number): RespostaItem => ({ status: null, observacao: null, valor, unidade: "psi" }) as RespostaItem;

describe("direção A: o checklist do equipamento em seções", () => {
  const itens = [item("a", "OK_ATENCAO_NA"), item("m1", "MEDICAO"), item("b", "OK_ATENCAO_NA"), item("m2", "MEDICAO")];

  it("Checklist e Medições, na ordem do primeiro item de cada uma; os itens na ordem do checklist", () => {
    const s = secoesDoChecklist(itens, {}, new Set());
    expect(s.map((x) => x.chave)).toEqual(["checklist", "medicoes"]);
    expect(s.map((x) => x.titulo)).toEqual(["Checklist", "Medições"]);
    expect(s[0].itens.map((i) => i.id)).toEqual(["a", "b"]);
    expect(s[1].itens.map((i) => i.id)).toEqual(["m1", "m2"]);
    expect(secaoDoItem(item("t", "TEXTO_LONGO" as ItemExecucao["tipoResposta"]))).toBe("checklist");
    // medição primeiro no cadastro: a seção dela vem primeiro
    expect(secoesDoChecklist([item("m", "MEDICAO"), item("a", "OK_ATENCAO_NA")], {}, new Set()).map((x) => x.chave)).toEqual(["medicoes", "checklist"]);
  });

  it("a contagem de cada seção é a do progresso (sem os inativos); resolvida = tudo respondido e nada pedido faltando", () => {
    const comInativo = [...itens, item("c", "OK_ATENCAO_NA", { ativo: false })];
    const s = secoesDoChecklist(comInativo, { a: ok(), b: ok("NAO_SE_APLICA"), m1: medido(120) }, new Set());
    expect(s[0]).toMatchObject({ feitos: 2, total: 2, resolvida: true });
    expect(s[1]).toMatchObject({ feitos: 1, total: 2, resolvida: false });
    // respondido, mas com a foto pedida faltando: ainda não está resolvida
    expect(secoesDoChecklist(itens, { a: ok(), b: ok() }, new Set(["Item b"]))[0].resolvida).toBe(false);
  });

  it("ao abrir, só a primeira pendente; tudo resolvido, nenhuma (todas recolhidas)", () => {
    expect(secaoAbertaAoAbrir(secoesDoChecklist(itens, {}, new Set()))).toBe("checklist");
    expect(secaoAbertaAoAbrir(secoesDoChecklist(itens, { a: ok(), b: ok() }, new Set()))).toBe("medicoes");
    expect(secaoAbertaAoAbrir(secoesDoChecklist(itens, { a: ok(), b: ok(), m1: medido(1), m2: medido(2) }, new Set()))).toBeNull();
    expect(secaoAbertaAoAbrir([])).toBeNull();
  });
});
