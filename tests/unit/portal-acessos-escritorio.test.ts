/**
 * Acessos por local (#607, PR 3; PC2-16): as regras do limite e do papel (lib/portal/limite-acessos.ts) e o que a aba
 * Portal da ficha do cliente mostra.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { cabeMaisUm, limitePadrao, locaisEscolhidos, msgLimiteAtingido, situacaoDoLimite, textoDoPapel } from "@/lib/portal/limite-acessos";
import { acessoPortalSchema } from "@/lib/validations";

const fonte = (f: string) => readFileSync(path.resolve(__dirname, "../..", f), "utf8");

describe("o limite de acessos por cliente", () => {
  it("padrão: um por local ativo, mais o Administrador", () => {
    expect([limitePadrao(0), limitePadrao(1), limitePadrao(3)]).toEqual([1, 2, 4]);
  });

  it("só vale com número na ficha ou com alguém com papel (nada muda para os clientes de hoje)", () => {
    const hoje = situacaoDoLimite({ limiteDaFicha: null, locaisAtivos: 1, usados: 7, algumComPapel: false });
    expect([hoje.limite, hoje.valendo, cabeMaisUm(hoje)]).toEqual([2, false, true]);
    const comPapel = situacaoDoLimite({ limiteDaFicha: null, locaisAtivos: 1, usados: 2, algumComPapel: true });
    expect([comPapel.valendo, cabeMaisUm(comPapel)]).toEqual([true, false]);
    const daFicha = situacaoDoLimite({ limiteDaFicha: 10, locaisAtivos: 1, usados: 9, algumComPapel: false });
    expect([daFicha.limite, daFicha.limitePadrao, daFicha.valendo, cabeMaisUm(daFicha)]).toEqual([10, 2, true, true]);
  });

  it("a frase do limite atingido diz o que fazer", () => {
    expect(msgLimiteAtingido(4)).toBe("Limite de 4 acessos atingido. Revogue um acesso ou aumente o limite nesta aba.");
    expect(msgLimiteAtingido(1)).toBe("Limite de 1 acesso atingido. Revogue um acesso ou aumente o limite nesta aba.");
  });
});

describe("o papel e os locais", () => {
  it("a linha do contato na aba Portal", () => {
    expect(textoDoPapel(null, [])).toBe("Todos os locais");
    expect(textoDoPapel("ADMINISTRADOR", [])).toBe("Administrador · todos os locais");
    expect(textoDoPapel("LOCAL", [{ nome: "Unidade Sul" }, { nome: "Unidade Norte", padrao: true }])).toBe("Usuário de local · Unidade Norte, Unidade Sul");
    expect(textoDoPapel("LOCAL", [])).toBe("Usuário de local · nenhum local");
  });

  it("os locais escolhidos: só os do cliente, sem repetir, com o padrão entre eles", () => {
    expect(locaisEscolhidos(["a", "x", "a", "b"], ["a", "b"], "b")).toEqual({ locais: ["a", "b"], padrao: "b" });
    expect(locaisEscolhidos(["b", "a"], ["a", "b"], "x")).toEqual({ locais: ["b", "a"], padrao: "b" });
    expect(locaisEscolhidos(["x"], ["a"], null)).toBeNull();
  });

  it("o pedido do escritório: sem papel, nada de papel; a chave do pedido de compra não some mais", () => {
    const d = acessoPortalSchema.parse({ email: "a@b.test", permissoes: { enviarPedidoCompra: true } });
    expect(d.papel).toBeUndefined();
    expect(d.permissoes.enviarPedidoCompra).toBe(true);
    expect(() => acessoPortalSchema.parse({ email: "a@b.test", papel: "DONO" })).toThrow();
  });
});

describe("a tela (aba Portal da ficha do cliente)", () => {
  const acesso = fonte("components/forms/portal-acesso-contato.tsx");
  const lista = fonte("components/forms/portal-contatos.tsx");

  it("os locais: Todos os locais (Administrador) ou Só alguns locais (Usuário de local), com o local padrão", () => {
    expect(acesso).toContain("Todos os locais");
    expect(acesso).toContain("(Administrador: um por cliente)");
    expect(acesso).toContain("Só alguns locais");
    expect(acesso).toContain("(Usuário de local)");
    expect(acesso).toContain("Local padrão do chamado");
    // o papel só vai no pedido quando alguém mexe na escolha: salvar o contato de hoje não dá papel a ninguém
    expect(acesso).toMatch(/const papel = mexeuNoPapel && alcance \?/);
  });

  it("o Usuário de local não tem as permissões do Administrador, e a tela diz isso", () => {
    expect(acesso).toContain("PERMISSOES_SO_DO_ADMINISTRADOR");
    expect(acesso).toContain("Faturas, boletos, valores, aprovação de medições e pedido de compra ficam só com o Administrador.");
  });

  it("trocar o Administrador: quem salva escolhe o que acontece com o atual", () => {
    expect(acesso).toContain("Passa a Usuário de local");
    expect(acesso).toContain("Revogar o acesso");
  });

  it("o limite: N de M acessos em uso, o número com o padrão de exemplo e o aviso de limite atingido", () => {
    expect(lista).toContain("em uso");
    expect(lista).toContain("Padrão: ${acessos.limitePadrao}");
    expect(lista).toContain("Limite atingido. Revogue um acesso ou aumente o limite.");
    expect(lista).toContain("textoDoPapel(");
  });
});
