/**
 * A mesma fala no app e no Serviço já feito: hora e quantidade não viram medição, palavra parecida não responde item, a
 * peça dita entra nos materiais, e o que foi dito de verdade é lido.
 */
import { describe, expect, it } from "vitest";
import { contarPelaRegra, validarDoModelo, type ContextoContar, type ItemContar } from "@/lib/ia/contar";
import { materiaisDaFala } from "@/lib/os/ja-feita/ler-server";

const ok = (id: string, texto: string): ItemContar => ({ id, texto, tipoResposta: "OK_ATENCAO_NA", ativo: true, unidade: null });
const medir = (id: string, texto: string, unidade: string, grandeza: string): ItemContar => ({ id, texto, tipoResposta: "MEDICAO", ativo: true, unidade, grandeza });
const ITENS = [
  ok("gas", "Carga de gás refrigerante e verificação de vazamentos"), ok("filtro", "Limpeza dos filtros de ar"), ok("capacitor", "Capacitor"), ok("aterramento", "Aterramento"),
  medir("succao", "Pressão de sucção", "psi", "SUCCAO"), medir("corrente", "Corrente do compressor", "A", "CORRENTE_COMPRESSOR"),
];
const contexto = (): ContextoContar => ({ atualId: "e", pmoc: false, equipamentos: [{ id: "e", nome: "Salão", apelidos: [], itens: ITENS, respostas: {} }] });
const ler = (fala: string) => {
  const c = contexto(), regra = contarPelaRegra(fala, c);
  // O pior modelo: responde todos os itens com qualquer número da fala
  const numeros = [...fala.matchAll(/\d+(?:,\d+)?/g)].map((x) => Number(x[0].replace(",", ".")));
  const chute = { itens: numeros.flatMap((valor) => ITENS.filter((i) => i.tipoResposta === "MEDICAO").map((i) => ({ equipamentoId: "e", itemId: i.id, valor, trecho: fala }))) };
  return [regra, validarDoModelo(chute, fala, c, regra)].map((r) => Object.fromEntries(r.equipamentos.flatMap((e) => e.itens).map((i) => [i.itemId, i.valor ?? i.status])));
};

describe("fala do técnico: medição, palavra parecida e material juntos", () => {
  it.each([
    ["Hoje das 13h às 13h30 troquei 1 capacete e gastei 45 reais", {}, ["capacete"]],
    ["Cheguei às 14h, usei 3 metros de tubo e deixei na entrada do terraço, tudo certo", {}, ["tubo"]],
    ["Das 8h às 9h30 limpei os filtros, ok, e a pressão de sucção deu 120 psi", { filtro: "OK", succao: 120 }, []],
    ["Troquei o capacitor, ok, e a corrente do compressor ficou em 6,5 amperes", { capacitor: "OK", corrente: 6.5 }, ["capacitor"]],
  ])("%s", (fala, esperado, materiais) => {
    expect(ler(fala)).toEqual([esperado, esperado]);
    const lidos = materiaisDaFala(fala).map((m) => m.descricao.toLowerCase());
    for (const m of materiais) expect(lidos.join("|")).toContain(m);
    expect(lidos.join("|")).not.toMatch(/hora|entrada|psi|reais/);
  });
});
