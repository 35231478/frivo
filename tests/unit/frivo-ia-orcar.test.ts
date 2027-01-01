/** Frivo IA, "Orçamento pela conversa": a fala, a escolha no cadastro e a conta do cartão. Puro, sem banco. */
import { describe, expect, it } from "vitest";
import { PRODUTOS, SERVICOS } from "@/lib/climatizacao/biblioteca";
import { acaoSemPedido } from "@/lib/ia/falhas";
import { comDescricao, comOpcao, faltasDoCartao, MAX_OPCOES_ITEM, montarEdicaoOrcar, orcarValido, textoDaOrigem, totaisDoCartao, valoresDoItem, type FormularioOrcar, type ItemOrcar } from "@/lib/ia/orcar";
import { comoNoCadastro, semCapacidade, semErro } from "@/lib/ia/orcar-fala";
import { acharItens } from "@/lib/ia/orcar-server";
import { propostaValida, semSelo } from "@/lib/ia/proposta";

const FRASE = "instalação de 3 splits de 12 mil na clínica do Dr. João, 5 metros de linha cada";
const s = (id: string, nome: string, tipo: "SERVICO" | "PRODUTO" = "SERVICO") => ({ id, nome, tipo, codigo: null, unidade: "un", valorPadrao: 100 });
const CADASTRO = [
  s("i9", "Instalação de split hi-wall 9.000 BTU/h"), s("i12", "Instalação de split hi-wall 12.000 BTU/h"), s("i18", "Instalação de split hi-wall 18.000 BTU/h"),
  s("d12", "Desinstalação de split hi-wall 12.000 BTU/h"), s("h", "Higienização de split hi-wall"), s("k36", "Instalação de cassete 36.000 BTU/h"),
  s("p12", "Split hi-wall 12.000 BTU/h", "PRODUTO"), s("p18", "Split hi-wall 18.000 BTU/h", "PRODUTO"),
];
const item = (x: Partial<ItemOrcar> = {}): ItemOrcar => ({ chave: "i1", dito: "Instalação de split 12.000", tipo: "SERVICO", catalogoId: "i12", nome: "Instalação de split hi-wall 12.000 BTU/h", quantidade: 3, preco: 650, origem: "CADASTRO", tabela: null, base: null, cadastro: 650, metros: null, materiais: [], opcoes: [], nota: "", ...x });
const cartao = (itens: ItemOrcar[], x: Partial<FormularioOrcar> = {}): FormularioOrcar => ({
  cliente: { id: "c1", nome: "Clínica Vida" }, escolha: "c1", unidadeId: "", locais: [{ id: "l1", nome: "Matriz", iss: 5 }], iss: 0, regra: "INCLUSO", podeAlterarTabela: false, motivoTabela: "", itens,
  prazo: "", garantiaServico: "90 dias", garantiaPecas: "", validade: "2027-01-15", descricao: "", descricaoDigitada: true, condicoes: null, entrada: null, ...x,
});

describe("a fala", () => {
  it("12 mil é a capacidade; com R$, por ou reais é preço", () => {
    expect(comoNoCadastro("instalação de splits de 12 mil")).toBe("instalacao de split de 12000 btu");
    expect(comoNoCadastro("instalar split doze mil btus")).toContain("12000 btu");
    for (const f of ["split de 12 mil", "split 12k", "split 12.000 btu", "split de doze mil"]) expect(semCapacidade(f), f).not.toMatch(/12/);
    for (const f of ["por 12 mil", "r$ 12 mil", "12 mil reais"]) expect(semCapacidade(f), f).toMatch(/12/);
  });

  it("a frase sem verbo nem a palavra orçamento é pedido; pergunta e texto solto não", () => {
    const e = { cliente: "Dr. João", itens: [{ descricao: "instalação de split 12.000", quantidade: 3, metros: 5 }] };
    for (const f of [FRASE, "Limpeza de 4 cassetes no hospital", "o cliente quer a instalação de um split", "monta uma proposta pro hospital", "2 instalações de split na padaria"]) expect(acaoSemPedido("preparar_orcamento", { ...e, itens: [{ descricao: "x" }] }, [f]), f).toBeNull();
    expect(acaoSemPedido("preparar_orcamento", e, [FRASE])).toBeNull();
    for (const f of ["instalação de 3 splits já foi feita?", "ok", "resumo da OS-108"]) expect(acaoSemPedido("preparar_orcamento", e, [f]), f).toMatch(/não pediu/);
  });

  it("abreviação e número sem o mil; prazo, garantia e metros não são preço", () => {
    expect(comoNoCadastro("inst. split 18000btu")).toBe("instalacao split 18000 btu");
    expect(comoNoCadastro("inst split de 12")).toBe("instalacao split de 12000 btu");
    expect(comoNoCadastro("split 12 metros")).toBe("split 12 metros");
    expect(comoNoCadastro("split de 13")).toBe("split de 13");
    const e = (valor: number) => ({ cliente: "Padaria", itens: [{ descricao: "instalação", valor }] });
    expect(acaoSemPedido("preparar_orcamento", e(90), ["orçamento pra padaria de instalação, garantia de 90 dias"])).toMatch(/preço de cada item/);
    expect(acaoSemPedido("preparar_orcamento", e(5), ["orçamento pra padaria de instalação, 5 m de linha"])).toMatch(/preço de cada item/);
    expect(acaoSemPedido("preparar_orcamento", e(90), ["orçamento pra padaria de instalação por 90, prazo de 2 dias"])).toBeNull();
  });

  it("orçamento sem verbo é pedido; consulta a orçamento que já existe não", () => {
    const e = { cliente: "Padaria", itens: [{ descricao: "x" }] };
    for (const f of ["orçamento pro bom preço de pintura", "orc esc horizonte: 5 hig split", "proposta pra padaria, limpeza de 2 splits"]) expect(acaoSemPedido("preparar_orcamento", e, [f]), f).toBeNull();
    for (const f of ["orçamento da padaria", "orçamento 12", "orçamento ORC-12", "orçamento da padaria foi aprovado", "orçamentos pendentes", "orçamento pra padaria foi enviado?"]) expect(acaoSemPedido("preparar_orcamento", e, [f]), f).toMatch(/não pediu/);
  });

  it("o erro de digitação vira a palavra do cadastro só quando uma está perto", () => {
    const v = new Set(["split", "preventiva", "instalacao", "desinstalacao", "cassete"]);
    expect(semErro("manutencao prevetiva de slpit", v)).toBe("manutencao preventiva de split");
    expect(semErro("desistalacao", v)).toBe("desinstalacao");
    expect(semErro("pintura 12000", v)).toBe("pintura 12000");
    expect(semErro("casca", new Set(["casco", "casta"]))).toBe("casca");
  });

  it("preço, metros, prazo e garantia só os ditos: 12 mil BTU não vira R$ 12.000,00", () => {
    const e = (x: object, y: object = {}) => ({ cliente: "Dr. João", itens: [{ descricao: "instalação", ...x }], ...y });
    expect(acaoSemPedido("preparar_orcamento", e({ valor: 12000 }), [FRASE])).toMatch(/preço de cada item/);
    expect(acaoSemPedido("preparar_orcamento", e({ valor: 12000 }), [`${FRASE}, por 12 mil`])).toBeNull();
    expect(acaoSemPedido("preparar_orcamento", e({ metros: 7 }), [FRASE])).toMatch(/metros/);
    expect(acaoSemPedido("preparar_orcamento", e({}, { prazo: "10 dias" }), [FRASE])).toMatch(/Prazo e garantia/);
    expect(acaoSemPedido("preparar_orcamento", e({}, { prazo: "10 dias", garantia: "90 dias" }), [`${FRASE}, prazo de dez dias e garantia de 90 dias`])).toBeNull();
  });
});

describe("o item do cadastro", () => {
  const achar = (descricao: string, produto?: boolean) => { const r = acharItens({ descricao, produto }, CADASTRO); return r.escolhido?.id ?? r.parecidos.map((x) => x.id); };
  it("acha pela capacidade e pelo serviço", () => {
    expect(achar("instalação de split de 12 mil")).toBe("i12");
    expect(achar("instalação de splits 18.000 btu")).toBe("i18");
    expect(achar("instalar k7 de 36 mil")).toBe("k36");
    expect(achar("split de 12 mil", true)).toBe("p12");
    expect(achar("higienização de splits")).toBe("h");
  });
  it("sem a capacidade, não escolhe: os parecidos vão no cartão", () => {
    const r = acharItens({ descricao: "instalação de split" }, CADASTRO);
    expect(r.escolhido).toBeNull();
    expect(r.parecidos.map((x) => x.id)).toEqual(expect.arrayContaining(["i9", "i12", "i18"]));
  });
  it("a lista leva todos os parecidos: a recarga de R-410A aparece, e a capacidade vai em ordem", () => {
    const biblioteca = [...SERVICOS.map((x) => s(x.id, x.nome)), ...PRODUTOS.map((x) => s(x.id, x.nome, "PRODUTO"))];
    const nomes = (descricao: string) => acharItens({ descricao }, biblioteca).parecidos.map((x) => x.nome);
    const cargas = SERVICOS.filter((x) => x.nome.startsWith("Carga de fluido")).map((x) => x.nome);
    expect(cargas.length).toBeGreaterThan(5);
    expect(nomes("recarga de gás")).toEqual(expect.arrayContaining(cargas));
    expect(nomes("recarga de gás").some((n) => n.includes("R-410A"))).toBe(true);
    const splits = nomes("instalação de split").filter((n) => n.startsWith("Instalação de split hi-wall")).map((n) => Number(n.match(/\d+\.\d{3}/)![0].replace(".", "")));
    expect(splits.length).toBeGreaterThan(3);
    expect(splits).toEqual([...splits].sort((x, y) => x - y));
  });
  it("cadastro com mais parecidos do que a lista leva: o item avisa", () => {
    const muitos = Array.from({ length: MAX_OPCOES_ITEM + 1 }, (_, k) => s(`m${k}`, `Instalação de split modelo M${k}`));
    const r = acharItens({ descricao: "instalação de split" }, muitos);
    expect([r.parecidos.length, r.mais]).toEqual([MAX_OPCOES_ITEM, true]);
    expect(acharItens({ descricao: "instalação de split" }, muitos.slice(1)).mais).toBeUndefined();
    const opcoes = r.parecidos.map((x) => ({ id: x.id, tipo: x.tipo, nome: x.nome, preco: null, origem: "SEM" as const, tabela: null, base: null, cadastro: null }));
    const lido = orcarValido(cartao([item({ catalogoId: null, preco: null, origem: "SEM", opcoes, maisOpcoes: true })]))!.itens[0];
    expect(textoDaOrigem(lido)).toBe("Mais de 40 itens parecidos no cadastro. Detalhe o item no pedido ou informe o preço.");
  });
  it("o que não existe no cadastro não vira outra coisa", () => {
    expect(achar("pintura da fachada")).toEqual([]);
    expect(achar("instalação de split de 60 mil")).not.toBe("i12");
  });
});

describe("a conta do cartão", () => {
  it("os metros a mais são de cada unidade", () => {
    const tubo = { descricao: "Tubo", unidade: "m", comportamento: "INCLUSO_NO_SERVICO", quantidade: 3, quantidadePadrao: 3, valorVendaUnit: 40, origem: "KIT", escalaComprimento: true, quantidadePorMetro: 1 } as any;
    const i = item({ metros: { linha: 5, padrao: 3, valor: 80 }, materiais: [tubo] });
    expect(valoresDoItem(i, cartao([i]).regra)).toMatchObject({ metros: 480, total: 3 * 650 + 480 });
    expect(totaisDoCartao([i], cartao([i]).regra, 0).totalGeral).toBe(2430);
  });
  it("o total da edição tem o ISS do local", () => {
    expect(montarEdicaoOrcar(cartao([item()], { unidadeId: "l1" }))!.total).toBe(2047.5);
  });
  it("preço em branco ou zero, quantidade vazia e motivo da tabela seguram o Confirmar, no campo", () => {
    expect(montarEdicaoOrcar(cartao([item({ preco: null, origem: "SEM" })]))).toBeNull();
    expect(faltasDoCartao(cartao([item({ preco: 0, quantidade: null })]))).toEqual({ itens: { i1: { preco: "Informe o preço.", quantidade: "Informe a quantidade." } } });
    const alterado = [item({ tabela: 600 })];
    expect(faltasDoCartao(cartao(alterado))?.motivo).toBe("Informe o motivo da alteração do preço de tabela.");
    expect(montarEdicaoOrcar(cartao(alterado, { motivoTabela: "Negociado com a direção" }))?.motivoTabela).toBe("Negociado com a direção");
  });
  it("a descrição acompanha os itens e o local até a pessoa escrever outra", () => {
    const f = cartao([item({ metros: { linha: 5, padrao: 3, valor: 80 } }), item({ chave: "i2", nome: "Carga de fluido refrigerante", quantidade: 1 })], { unidadeId: "l1", descricaoDigitada: false });
    expect(comDescricao(f).descricao).toBe("3 x Instalação de split hi-wall 12.000 BTU/h, 5 m de linha por unidade; Carga de fluido refrigerante. Local: Matriz.");
    expect(comDescricao({ ...f, descricao: "Outra", descricaoDigitada: true }).descricao).toBe("Outra");
  });
  it("trocar o item leva o preço do cadastro; o preço dito fica, menos quando a tabela trava", () => {
    const o = { id: "i18", tipo: "SERVICO" as const, nome: "Instalação 18.000", preco: 800, origem: "CADASTRO" as const, tabela: null, base: null, cadastro: 800 };
    expect(comOpcao(item(), o, false)).toMatchObject({ catalogoId: "i18", preco: 800, origem: "CADASTRO" });
    expect(comOpcao(item({ origem: "DITO", preco: 700 }), o, false)).toMatchObject({ preco: 700, origem: "DITO" });
    expect(comOpcao(item({ origem: "DITO", preco: 700 }), { ...o, preco: 750, origem: "TABELA", tabela: 750 }, false)).toMatchObject({ preco: 750, origem: "TABELA" });
    expect(comOpcao(item({ faltas: ["Margem padrão"] }), { ...o, preco: 910, origem: "SUGERIDO", cadastro: null }, false)).toMatchObject({ preco: 910, origem: "SUGERIDO", faltas: undefined });
    expect(comOpcao(item(), null, false)).toMatchObject({ catalogoId: null, nome: "Instalação de split 12.000", preco: null, origem: "SEM" });
  });
  it("cada preço diz de onde veio", () => {
    expect(textoDaOrigem(item())).toBe("Preço do cadastro");
    const base = { id: "o1", codigo: "ORC-12", data: "2026-11-10", cliente: "", preco: 620 };
    expect(textoDaOrigem(item({ origem: "ORCAMENTO", base })).replace(/\u00a0/g, " ")).toBe("Preço do orçamento ORC-12, 10/11/2026, mesmo cliente. No cadastro: R$ 650,00");
    expect(textoDaOrigem(item({ origem: "ORCAMENTO", base: { ...base, cliente: "Escola Horizonte", preco: 650 } }))).toBe("Preço do orçamento ORC-12, 10/11/2026, Escola Horizonte");
    expect(textoDaOrigem(item({ origem: "SEM" }))).toBe("Sem preço no cadastro. Informe o preço.");
    expect(textoDaOrigem(item({ origem: "SUGERIDO" }))).toBe("Preço sugerido pela formação de preço do serviço");
    expect(textoDaOrigem(item({ origem: "SEM", faltas: ["Tempo previsto", "Margem padrão", "Custo de Tubo"] }))).toBe("Sem preço no cadastro. Falta para o preço sugerido: tempo previsto e mais 2.");
    expect(textoDaOrigem(item({ origem: "SEM", faltas: ["Margem padrão"] }))).toBe("Sem preço no cadastro. Falta para o preço sugerido: margem padrão.");
    expect(textoDaOrigem(item({ origem: "SEM", catalogoId: null }))).toBe("Item fora do cadastro. Informe o preço.");
  });
});

describe("o cartão que vem do servidor", () => {
  it("só o formato certo passa, sem custo, e só no orçamento novo", () => {
    const f = cartao([item({ materiais: [{ descricao: "Tubo", unidade: "m", comportamento: "INCLUSO_NO_SERVICO", quantidade: 3, quantidadePadrao: 3, valorVendaUnit: 10, custoUnit: 7, origem: "KIT" } as any] })]);
    expect(JSON.stringify(orcarValido(f))).not.toContain("custoUnit");
    expect(orcarValido({ ...f, itens: [] })).toBeNull();
    const p = { tipo: "novo_orcamento", titulo: "Novo orçamento", linhas: ["Cliente: X"], avisos: [], token: "a.b", orcar: f };
    expect(propostaValida(p)?.orcar?.itens).toHaveLength(1);
    expect(propostaValida({ ...p, tipo: "criar_despesa" })?.orcar).toBeUndefined();
    expect(JSON.stringify(semSelo({ proposta: propostaValida(p) }))).not.toContain("orcar");
  });
});
