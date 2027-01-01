/** Memória da empresa, as regras puras: o que pode virar regra, as três correções seguidas, os valores e a lista */
import { describe, expect, it } from "vitest";
import {
  doClienteId, formatoDoValor, gatilhoDoNome, MANTIDO, nomeQuePodeAprender, oQueAprendeu, PENDENTE, perguntaValida, textoDaPergunta, textoDoValor, TIPOS_MEMORIA, TODOS,
  vencimentoDaRegra, vencimentoEscolhido, type Correcao,
} from "@/lib/ia/memoria";
import { filtrarMemoria, lerAbaMemoria } from "@/lib/ia/memoria-lista";
import type { LinhaMemoria } from "@/lib/ia/memoria-server";

const c = (valor: string, cliente = "c1", gatilho = doClienteId(cliente)): Correcao => ({ gatilho, valor, clienteId: cliente });
const nome = (valor: string, gatilho = "marlene"): Correcao => ({ gatilho, valor, clienteId: null });

describe("memória da empresa: o que nunca se aprende", () => {
  it("a lista de tipos é fechada e não tem preço, senha, conta nem banco", () => {
    expect([...TIPOS_MEMORIA].sort()).toEqual(["cliente", "equipe", "forma_pagamento", "produto", "vencimento"]);
  });
  it.each(["a senha do portal", "chave pix da loja", "conta 12345", "agência centro", "12.345.678/0001-90", "11 99999-8888", "ana@x.com", "R$ 50 o tubo", "tubo de 45,90", "cartão final", "123456", "x", "", "a".repeat(61)])(
    "%s é descartado", (dito) => expect(nomeQuePodeAprender(dito)).toBe(false));
  it.each(["marlene", "Seu João da padaria", "tubo 1/4", "capacitor 35", "loja 12", "K7"])("%s pode virar regra", (dito) => expect(nomeQuePodeAprender(dito)).toBe(true));
  it("o nome dito perde o artigo, o acento e a maiúscula", () => {
    expect(gatilhoDoNome("a Marlene")).toBe("marlene");
    expect(gatilhoDoNome("do João")).toBe("joao");
  });
  it("valor fora do formato não passa", () => {
    expect(formatoDoValor("vencimento", "150,00")).toBe(false);
    expect(formatoDoValor("vencimento", "dia:31")).toBe(false);
    expect(formatoDoValor("vencimento", "dias:999")).toBe(false);
    expect(formatoDoValor("forma_pagamento", "FIADO")).toBe(false);
    expect(formatoDoValor("equipe", "x'; drop")).toBe(false);
    expect(formatoDoValor("forma_pagamento", "PIX")).toBe(true);
  });
});

describe("memória da empresa: três correções iguais seguidas", () => {
  it("duas não bastam; a terceira igual pergunta", () => {
    expect(oQueAprendeu("forma_pagamento", [c("PIX"), c("PIX")])).toBeNull();
    expect(oQueAprendeu("forma_pagamento", [c("PIX"), c("PIX"), c("PIX")])).toEqual({ gatilho: "cliente:c1", valores: ["PIX"] });
  });
  it("manter o valor do cartão ou escolher outro recomeça a conta", () => {
    expect(oQueAprendeu("forma_pagamento", [c("PIX"), c("PIX"), c(MANTIDO), c("PIX")])).toBeNull();
    expect(oQueAprendeu("forma_pagamento", [c("PIX"), c("BOLETO"), c("PIX"), c("PIX")])).toBeNull();
    expect(oQueAprendeu("forma_pagamento", [c(MANTIDO), c("PIX"), c("PIX"), c("PIX")])).toBeNull();
  });
  it("o que foi feito para outro cliente não interrompe a conta deste", () => {
    expect(oQueAprendeu("equipe", [c("eq1"), c("eq2", "c2"), c("eq1"), c("eq1")])).toEqual({ gatilho: "cliente:c1", valores: ["eq1"] });
  });
  it("três clientes diferentes com a mesma correção viram a pergunta de todos", () => {
    expect(oQueAprendeu("forma_pagamento", [c("PIX", "c1"), c("PIX", "c2"), c("PIX", "c3")])).toEqual({ gatilho: TODOS, valores: ["PIX"] });
    expect(oQueAprendeu("forma_pagamento", [c("PIX", "c1"), c("PIX", "c2"), c("PIX", "c1")])).toBeNull();
  });
  it("nome dito nunca vira regra de todos, e o que ficou sem resposta não conta", () => {
    expect(oQueAprendeu("cliente", [nome("k1", "a1"), nome("k1", "a2"), nome("k1", "a3")])).toBeNull();
    expect(oQueAprendeu("cliente", [nome("k1"), nome(PENDENTE), nome("k1"), nome("k1")])).toEqual({ gatilho: "marlene", valores: ["k1"] });
    expect(oQueAprendeu("cliente", [nome(PENDENTE), nome("k1"), nome("k1"), nome("k1")])).toBeNull();
  });
  it("vencimento: os mesmos dias, o mesmo dia do mês, ou os dois para a pessoa escolher", () => {
    expect(oQueAprendeu("vencimento", [c("30/14"), c("30/9"), c("30/2")])?.valores).toEqual(["dias:30"]);
    expect(oQueAprendeu("vencimento", [c("12/10"), c("20/10"), c("5/10")])?.valores).toEqual(["dia:10"]);
    expect(oQueAprendeu("vencimento", [c("30/10"), c("30/10"), c("30/10")])?.valores).toEqual(["dias:30", "dia:10"]);
    expect(oQueAprendeu("vencimento", [c("12/31"), c("20/31"), c("5/31")])).toBeNull();
    expect(oQueAprendeu("vencimento", [c("12/10"), c("20/11"), c("5/12")])).toBeNull();
  });
});

describe("memória da empresa: vencimento", () => {
  it("dias depois da fatura e o próximo dia do mês, sem nascer vencido", () => {
    expect(vencimentoDaRegra("dias:30", "2026-12-31")).toBe("2027-01-30");
    expect(vencimentoDaRegra("dia:10", "2026-12-31")).toBe("2027-01-10");
    expect(vencimentoDaRegra("dia:10", "2026-12-10")).toBe("2026-12-10");
    expect(vencimentoDaRegra("150", "2026-12-10")).toBeNull();
  });
  it("o escolhido guarda os dias e o dia do mês; antes de hoje, nada", () => {
    expect(vencimentoEscolhido("2027-01-30", "2026-12-31")).toBe("30/30");
    expect(vencimentoEscolhido("2026-12-30", "2026-12-31")).toBeNull();
    expect(vencimentoEscolhido("lixo", "2026-12-31")).toBeNull();
  });
});

describe("memória da empresa: a pergunta", () => {
  it("o texto diz o que muda e para quem", () => {
    expect(textoDaPergunta({ tipo: "cliente", valores: ["k"], dito: "marlene", nome: "Condomínio Primavera" })).toBe('Usar Condomínio Primavera quando a frase disser "marlene"?');
    expect(textoDaPergunta({ tipo: "equipe", valores: ["e"], cliente: "Santa Clara", nome: "Equipe Norte" })).toBe("Usar Equipe Norte nas próximas OS de Santa Clara?");
    expect(textoDaPergunta({ tipo: "vencimento", valores: ["dias:30"], cliente: "Santa Clara" })).toBe("Vencer 30 dias depois da fatura nas próximas de Santa Clara?");
    expect(textoDaPergunta({ tipo: "vencimento", valores: ["dia:10"] })).toBe("Vencer todo dia 10 nas próximas faturas de todos os clientes?");
    expect(textoDaPergunta({ tipo: "vencimento", valores: ["dias:30", "dia:10"], cliente: "Santa Clara" })).toBe("Qual vencimento usar nas próximas faturas de Santa Clara?");
    expect(textoDoValor("vencimento", "dias:0")).toBe("No dia da fatura");
  });
  it("a pergunta guardada passa só com os campos conhecidos", () => {
    const p = { tipo: "equipe", gatilho: "cliente:c1", texto: "Usar?", opcoes: [{ valor: "e1", rotulo: "Sim", x: 1 }], y: 2 };
    expect(perguntaValida(p)).toEqual({ tipo: "equipe", gatilho: "cliente:c1", texto: "Usar?", opcoes: [{ valor: "e1", rotulo: "Sim" }] });
    expect(perguntaValida({ ...p, tipo: "preco" })).toBeNull();
    expect(perguntaValida({ ...p, opcoes: [{ valor: "", rotulo: "Sim" }] })).toBeNull();
  });
});

describe("memória da empresa: a lista", () => {
  const l = (x: Partial<LinhaMemoria>): LinhaMemoria => ({ id: "1", tipo: "cliente", rotulo: "Outro nome do cliente", quando: '"marlene"', dito: "marlene", usa: "Condomínio Primavera", valor: "k", onde: "", situacao: "ATIVA", parada: false, por: "Ana", em: "2026-12-30", usos: 0, ultimoUso: null, ...x });
  const linhas = [l({}), l({ id: "2", tipo: "equipe", rotulo: "Equipe", quando: "Santa Clara", dito: null, usa: "Equipe Norte", por: "Lia", usos: 4 }), l({ id: "3", situacao: "RECUSADA", usa: "Outro" })];
  const f = { q: "", tipos: "", por: "", aba: "ativas" as const, ordem: "", dir: "asc" as const };
  it("abas, pesquisa sem acento, filtros e ordem", () => {
    expect(filtrarMemoria(linhas, f).contagem).toEqual({ ativas: 2, recusadas: 1, todas: 3 });
    expect(filtrarMemoria(linhas, { ...f, q: "condominio" }).linhas.map((x) => x.id)).toEqual(["1"]);
    expect(filtrarMemoria(linhas, { ...f, tipos: "equipe,lixo" }).linhas.map((x) => x.id)).toEqual(["2"]);
    expect(filtrarMemoria(linhas, { ...f, por: "Lia" }).contagem.todas).toBe(1);
    expect(filtrarMemoria(linhas, { ...f, ordem: "usos", dir: "desc" }).linhas.map((x) => x.id)).toEqual(["2", "1"]);
    expect(lerAbaMemoria("x")).toBe("ativas");
  });
});
