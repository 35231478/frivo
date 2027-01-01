import { describe, expect, it } from "vitest";
import { CARTAO_VAZIO, type CartaoJaFeita } from "@/lib/os/ja-feita/cartao";
import { faltas, foiQuemEscreve, juntar, lerFoto, lerJaFeito, linhasDoJaFeito, pedeJaFeito, perguntar, opcaoDita, pareceServico, textoDoJaFeito, textoDoRegistro, type DadosJaFeito } from "@/lib/whatsapp/comando/ja-feito";
import { CORPO_MAX, pedidosDaFala } from "@/lib/whatsapp/comando/regras";
import { escolhaTexto } from "@/lib/whatsapp/comando/opcoes";

const AGORA = new Date("2026-12-15T13:00:00Z");
const cartao = (v: Partial<CartaoJaFeita> = {}): CartaoJaFeita => ({
  ...CARTAO_VAZIO, clienteId: "c", tipoOsId: "t", descricao: "Limpeza dos filtros", tecnicos: [{ id: "x", nome: "Rafael Lima" }], responsavelId: "x", dia: "2026-12-14", inicio: "14:00", fim: "15:30", diaFim: "2026-12-14",
  nomes: { c: "Padaria Pão Quente", t: "Preventiva" }, ...v,
});
const d = (valor: string) => ({ valor, trecho: valor });

describe("a mensagem conta um serviço feito", () => {
  it.each([
    "Fiz ontem a preventiva na padaria das 14h às 15h30", "serviço feito hoje no hospital", "já fizemos a limpeza na escola", "foi feita a recarga na clínica",
    "limpei o split da recepção ontem das 9h às 10h", "troquei o capacitor da padaria hoje das 8h às 9h",
  ])("sim: %s", (t) => expect(pedeJaFeito(t)).toBe(true));
  it.each([
    "abre uma OS de corretiva pra padaria", "fecha a OS 120, troquei o capacitor", "faz um orçamento de limpeza", "fiz o pagamento do fornecedor ontem", "emite a nota fiscal do serviço feito ontem",
    "gera o boleto do que foi feito", "fiz a cobrança da padaria", "quanto fiz de serviço? abre o caixa", "bom dia", "o split da padaria não gela", "limpei o split da recepção", "OS 455 foi feita",
  ])("não: %s", (t) => expect(pedeJaFeito(t)).toBe(false));
  it("só o verbo, sem hora: vale quando as fotos já chegaram", () => {
    expect(pedeJaFeito("limpei o split da recepção", true)).toBe(true);
    expect(pedeJaFeito("abre uma OS para a padaria", true)).toBe(false);
  });
  it("os pedidos de abrir, fechar e orçar seguem com quem já cuidava deles", () => {
    for (const t of ["abre uma OS de corretiva pra padaria", "fecha a OS 120, troquei o capacitor", "faz um orçamento de limpeza para a padaria"]) { expect(pedidosDaFala([t]).length).toBeGreaterThan(0); expect(pedeJaFeito(t)).toBe(false); }
  });
  it("a resposta solta só vira a descrição do serviço quando parece uma", () => {
    expect(["limpeza dos filtros", "ok", "muito obrigado", "bom dia", "não sei dizer"].map(pareceServico)).toEqual([true, false, false, false, false]);
  });
  it("fiz é de quem escreve; fizemos não diz quem", () => {
    expect([foiQuemEscreve("Fiz ontem"), foiQuemEscreve("eu limpei"), foiQuemEscreve("fizemos ontem"), foiQuemEscreve("serviço feito ontem")]).toEqual([true, true, false, false]);
  });
});

describe("a conversa", () => {
  it("a resposta completa e corrige; outro cliente leva junto o local e o equipamento", () => {
    const antes = { leitura: { cliente: d("Padaria"), local: d("Centro"), equipamentos: [d("split")], tecnico: d("Rafael"), outros: [d("Ana")], tipo: d("preventiva") }, escolhas: { local: "Centro", executor: "Rafael Lima" } };
    expect(juntar(antes, { tecnico: d("Bruno") })).toEqual({ leitura: { cliente: d("Padaria"), local: d("Centro"), equipamentos: [d("split")], tipo: d("preventiva"), tecnico: d("Bruno") }, escolhas: { local: "Centro" } });
    expect(juntar(antes, { cliente: d("Escola") })).toEqual({ leitura: { cliente: d("Escola"), tecnico: d("Rafael"), outros: [d("Ana")], tipo: d("preventiva") }, escolhas: { executor: "Rafael Lima" } });
    expect(antes.leitura.local).toEqual(d("Centro"));
  });
  it("escolhe pelo número ou por palavra que só uma tem; senão não escolhe", () => {
    const o = ["Santa Clara · Bloco A", "Santa Clara · Bloco B"];
    expect(["2", "opção 1", "bloco b", "3", "santa clara", "0", "bloco c", "ontem"].map((t) => escolhaTexto(t, o))).toEqual([o[1], o[0], o[1], null, null, null, null, null]);
    expect(opcaoDita("1", undefined)).toBeNull();
  });
  it("pergunta um campo por vez, com até dez opções", () => {
    const p = perguntar({ tipo: ["A", "B"], cliente: Array.from({ length: 12 }, (_, i) => `Cliente ${i + 1}`) })!;
    expect(p.pergunta).toMatchObject({ campo: "cliente" });
    expect(p.pergunta.opcoes).toHaveLength(10);
    expect(perguntar({})).toBeNull();
  });
  it("diz o que falta e o que não vale", () => {
    expect(faltas(cartao(), AGORA)).toEqual({ dizer: [], recusas: [] });
    expect(faltas(cartao({ tipoOsId: "", tecnicos: [], responsavelId: "" }), AGORA).dizer).toEqual(["tipo de OS", "quem fez"]);
    const futura = faltas(cartao({ dia: "2026-12-15", diaFim: "2026-12-15" }), AGORA);
    expect(futura.dizer).toEqual([]);
    expect(futura.recusas.length).toBeGreaterThan(0);
  });
});

describe("o texto", () => {
  it("o serviço que passa da meia-noite diz o dia do fim", () => {
    expect(linhasDoJaFeito(cartao({ inicio: "22:00", fim: "01:30", diaFim: "2026-12-15" }))).toContain("Quando: 14/12, das 22:00 às 01:30 de 15/12");
  });
  it("cabe no limite da Meta sem cortar o aviso do fim", () => {
    const t = textoDoJaFeito(Array.from({ length: 40 }, (_, i) => `Linha ${i} ${"x".repeat(60)}`), { fotos: 2, fim: ["O cliente não é avisado."] });
    expect(textoDoJaFeito([], { fotos: 20, fim: [] })).toContain("Fotos: 20, o limite por pedido. As outras ficam de fora.");
    expect(t.length).toBeLessThanOrEqual(CORPO_MAX);
    expect(t.endsWith("Fotos: 2. As enviadas antes do Confirmar também entram.\nO cliente não é avisado.")).toBe(true);
  });
  it("o que não entrou é dito, com o motivo", () => {
    const base = { tipo: "ja_feito", fotos: [1, 2].map((i) => ({ id: `${i}`, clientId: `${i}`, midiaId: `${i}` })), fotosForaDaOs: 1 } as unknown as DadosJaFeito;
    const os = { id: "o", numero: "OS-0101", atividadeId: "a" };
    expect(textoDoRegistro({ ...base, envio: { os, concluida: true, avisos: [] } })).toBe("OS-0101 registrada e concluída, com 1 foto. 1 foto não entrou. Anexar pela OS.");
    expect(textoDoRegistro({ ...base, fotosForaDaOs: 0, envio: { os, concluida: false, avisos: ["Falta a medição de Pressão de sucção."] } })).toBe("OS-0101 registrada. A OS não foi concluída. Falta a medição de Pressão de sucção.");
  });
  it("o que está guardado só é lido pelo tipo", () => {
    expect([lerFoto(null), lerFoto({ tipo: "ja_feito" }), lerJaFeito({ tipo: "foto" }), lerJaFeito("x")]).toEqual([null, null, null, null]);
  });
});
