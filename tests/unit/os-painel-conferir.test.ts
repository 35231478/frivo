/**
 * Ficha da OS, parte 5c — o painel Conferir: as regras puras (lib/os/painel-conferir) e o link da Pendências.
 */
import { describe, expect, it } from "vitest";
import {
  bloqueiamAprovacao, conferirEFaturar, faltaAntesDeAprovar, faturadaPorInteiro, painelConferir, quemLancou, rotuloParaOlhar, urlConferirOs,
  type EntradaPainel,
} from "@/lib/os/painel-conferir";
import { itemPendencia } from "@/lib/alertas/pendencias";
import { URL_MATERIAIS_A_CONFERIR } from "@/lib/materiais/regras";

const entrada = (extra: Partial<EntradaPainel> = {}): EntradaPainel => ({ itens: [], adicionais: [], lancados: [], destaques: [], ...extra });
const lancado = (id: string, produtoId: string | null, quantidade = 1) => ({ id, produtoId, descricao: `Material ${id}`, unidade: "un", quantidade, tecnico: "Rafael Souza", corrigido: false });

describe("painelConferir: as linhas", () => {
  it("o serviço executado já vem aprovado; o não executado fica fora e não soma", () => {
    const r = painelConferir(entrada({
      itens: [
        { id: "s1", descricao: "Manutenção", tipo: "SERVICO", quantidade: 1, valorUnitario: 650, valorTotal: 650, executado: true },
        { id: "p1", descricao: "Filtro", tipo: "PRODUTO", quantidade: 2, valorUnitario: 30, valorTotal: 60, executado: false },
      ],
    }));
    expect(r.linhas.map((l) => [l.chave, l.origem, l.estado])).toEqual([["item:s1", "servico", "aprovado"], ["item:p1", "produto", "fora"]]);
    expect(r.aCobrar).toBe(650);
    expect(r.paraOlhar).toBe(0);
    expect(r.aprovadas).toBe(1);
  });

  it("o material de campo a conferir: olhar, com Aprovar e Corrigir (preço); o lançado dele aparece uma vez só, na linha do item", () => {
    const r = painelConferir(entrada({
      itens: [{ id: "c1", descricao: "Mangueira", tipo: "PRODUTO", quantidade: 1.5, valorUnitario: 40, valorTotal: 0, conferirCampo: true, materialCampoId: "l1" }],
      lancados: [lancado("l1", "pM", 1.5)],
      destaques: [{ tipo: "FORA_DO_PREVISTO", texto: "Mangueira acima do previsto", produtoId: "pM" }],
    }));
    expect(r.linhas).toHaveLength(1);
    const [l] = r.linhas;
    expect(l).toMatchObject({ chave: "item:c1", origem: "campo", estado: "olhar", unidade: "un", total: 60, acoes: { aprovar: true, corrigirPreco: true } });
    expect(l.detalhe).toContain("lançado por Rafael Souza");
    expect(l.destaques.map((d) => d.tipo)).toEqual(["FORA_DO_PREVISTO"]);
    // o total é o de agora (quantidade x preço), não o gravado
    expect(r.aCobrar).toBe(60);
  });

  it("o material de campo já conferido: aprovado, com o total gravado", () => {
    const r = painelConferir(entrada({
      itens: [{ id: "c1", descricao: "Mangueira", quantidade: 1, valorUnitario: 40, valorTotal: 42.5, conferirCampo: false, materialCampoId: "l1" }],
      lancados: [lancado("l1", "pM")],
    }));
    expect(r.linhas[0]).toMatchObject({ origem: "campo", estado: "aprovado", total: 42.5, acoes: {} });
  });

  it("os adicionais: A avaliar e Cobrar sem preço pedem decisão; Cobrar com preço aprovado; Não cobrar fora", () => {
    const r = painelConferir(entrada({
      adicionais: [
        { id: "a1", descricao: "A", statusCobranca: "A_AVALIAR" },
        { id: "a2", descricao: "B", statusCobranca: "COBRAR", valor: 180 },
        { id: "a3", descricao: "C", statusCobranca: "COBRAR", valor: null },
        { id: "a4", descricao: "D", statusCobranca: "NAO_COBRAR", valor: 90 },
      ],
    }));
    expect(r.linhas.map((l) => [l.id, l.estado, !!l.acoes.decidir])).toEqual([["a1", "olhar", true], ["a2", "aprovado", false], ["a3", "olhar", true], ["a4", "fora", false]]);
    expect(r.aCobrar).toBe(180);
  });

  it("o lançado incluso no serviço: só Corrigir a quantidade; olhar quando tem destaque do produto, sem total", () => {
    const r = painelConferir(entrada({
      lancados: [lancado("l1", "pA"), lancado("l2", "pB"), lancado("l3", null)],
      destaques: [
        { tipo: "ESTOQUE_NEGATIVO", texto: "estoque", produtoId: "pB" },
        { tipo: "SEM_MATERIAL", texto: "Não usei material" },
      ],
    }));
    expect(r.linhas.map((l) => [l.chave, l.estado])).toEqual([["lancado:l1", "aprovado"], ["lancado:l2", "olhar"], ["lancado:l3", "aprovado"]]);
    expect(r.linhas.every((l) => l.acoes.corrigirQuantidade && !l.acoes.aprovar && l.total == null)).toBe(true);
    // o destaque sem produto fica no alto do painel, não numa linha
    expect(r.destaquesDaOs.map((d) => d.texto)).toEqual(["Não usei material"]);
    expect(r.aCobrar).toBe(0);
  });
});

describe("painelConferir: o que segura a aprovação", () => {
  it("o material de campo e o adicional a olhar seguram; o lançado com destaque não (aprovar é o visto dele)", () => {
    const r = painelConferir(entrada({
      itens: [{ id: "c1", descricao: "M", quantidade: 1, valorUnitario: 10, valorTotal: 10, conferirCampo: true }],
      adicionais: [{ id: "a1", descricao: "A", statusCobranca: "A_AVALIAR" }],
      lancados: [lancado("l1", "pB")],
      destaques: [{ tipo: "ESTOQUE_NEGATIVO", texto: "estoque", produtoId: "pB" }],
    }));
    expect(r.paraOlhar).toBe(3);
    expect(bloqueiamAprovacao(r).map((l) => l.chave)).toEqual(["item:c1", "adicional:a1"]);
    expect(faltaAntesDeAprovar(r)).toBe("Falta 2 linhas antes de aprovar");
  });
  it("uma linha: singular; nenhuma: sem texto", () => {
    expect(faltaAntesDeAprovar(painelConferir(entrada({ adicionais: [{ id: "a1", descricao: "A", statusCobranca: "A_AVALIAR" }] })))).toBe("Falta 1 linha antes de aprovar");
    expect(faltaAntesDeAprovar(painelConferir(entrada({ lancados: [lancado("l1", "p")] })))).toBeNull();
  });
  it("a frase do alto: quem lançou as linhas (sem nome, os técnicos da OS), no singular ou no plural", () => {
    const l = (tecnico: string | null) => ({ tecnico });
    expect(quemLancou([l("Rafael Moura"), l("Rafael Moura")], ["Thiago Barros"])).toBe("Rafael Moura lançou em campo. Aprove ou corrija aqui: nada precisa ser digitado de novo.");
    expect(quemLancou([l("Ana"), l("Beto"), l("Caio")], [])).toMatch(/^Ana, Beto e Caio lançaram em campo\. /);
    expect(quemLancou([l(null)], ["Thiago Barros", "Igor Nogueira"])).toMatch(/^Thiago Barros e Igor Nogueira lançaram em campo\. /);
    expect(quemLancou([], [])).toBe("Aprove ou corrija aqui: nada precisa ser digitado de novo.");
  });
  it("o rótulo do alto", () => {
    expect(rotuloParaOlhar(0)).toBe("Tudo como lançado");
    expect(rotuloParaOlhar(1)).toBe("1 para olhar");
    expect(rotuloParaOlhar(4)).toBe("4 para olhar");
  });
});

describe("Pacote G: a OS que veio de orçamento com desconto", () => {
  // ORC-1: 3 × 250,00 com 10% e 2 × 890,00 menos 35,00
  const itens = [
    { id: "s1", descricao: "Manutenção", tipo: "SERVICO", quantidade: 3, valorUnitario: 250, valorTotal: 750, executado: true },
    { id: "p1", descricao: "Gás", tipo: "PRODUTO", quantidade: 2, valorUnitario: 890, valorTotal: 1780, executado: true },
  ];
  const precosAprovados = { s1: { valorUnitario: 225, valorTotal: 675 }, p1: { valorUnitario: 872.5, valorTotal: 1745 } };
  it("o A cobrar é o da fatura (preço aprovado), não o de lista", () => {
    const r = painelConferir(entrada({ itens, precosAprovados }));
    expect(r.aCobrar).toBe(2420);
    expect(r.linhas.map((l) => [l.valorUnitario, l.total])).toEqual([[225, 675], [872.5, 1745]]);
  });
  it("o que já está em fatura sai do A cobrar (inteira: zero; em parte: o saldo)", () => {
    expect(painelConferir(entrada({ itens, precosAprovados, faturado: 2420 })).aCobrar).toBe(0);
    expect(painelConferir(entrada({ itens, precosAprovados, faturado: 1000 })).aCobrar).toBe(1420);
  });
  it("faturada por inteiro não oferece faturar de novo; a faturada em parte ainda oferece", () => {
    expect(faturadaPorInteiro({ fatura: { id: "m" }, faturamento: { saldo: 0 } })).toBe(true);
    expect(faturadaPorInteiro({ fatura: { id: "m" }, faturamento: null })).toBe(true);
    expect(faturadaPorInteiro({ fatura: { id: "m" }, faturamento: { saldo: 10 } })).toBe(false);
    expect(faturadaPorInteiro({ fatura: null })).toBe(false);
    const c = { conferir: true, faturar: true, concluir: true };
    expect(conferirEFaturar(c, { contrato: false, nadaACobrar: false, jaFaturada: true })).toBe(false);
  });
  it("o material de campo a conferir segue pelo preço lançado, o que a linha corrige", () => {
    const r = painelConferir(entrada({ itens: [{ ...itens[1], conferirCampo: true }], precosAprovados }));
    expect(r.linhas[0].total).toBe(1780);
  });
});

describe("conferirEFaturar: quando o painel termina em faturar", () => {
  const TUDO = { conferir: true, faturar: true, concluir: true };
  const AVULSA = { contrato: false, nadaACobrar: false };
  it("só quem confere, fatura e opera a OS; a OS avulsa com algo a cobrar", () => {
    expect(conferirEFaturar(TUDO, AVULSA)).toBe(true);
    // o perfil Administrativo (confere e fatura, não conclui)
    expect(conferirEFaturar({ ...TUDO, concluir: false }, AVULSA)).toBe(false);
    expect(conferirEFaturar({ ...TUDO, conferir: false }, AVULSA)).toBe(false);
    expect(conferirEFaturar({ ...TUDO, faturar: false }, AVULSA)).toBe(false);
    expect(conferirEFaturar(TUDO, { ...AVULSA, contrato: true })).toBe(false);
    expect(conferirEFaturar(TUDO, { ...AVULSA, nadaACobrar: true })).toBe(false);
  });
  it("o link que abre a OS com o painel aberto", () => {
    expect(urlConferirOs("os9")).toBe("/ordens/os9?conferir=1");
  });
});

describe("Pendências: OS a conferir", () => {
  it("uma OS só: o link abre o painel dela; várias: a fila", () => {
    const um = itemPendencia("conferenciaMateriais", { materiaisAConferir: 1, materialAConferirOsId: "os9" } as never);
    expect(um).toMatchObject({ rotulo: "OS a conferir", valor: 1, href: "/ordens/os9?conferir=1" });
    expect(itemPendencia("conferenciaMateriais", { materiaisAConferir: 3, materialAConferirOsId: null } as never).href).toBe(URL_MATERIAIS_A_CONFERIR);
  });
});
