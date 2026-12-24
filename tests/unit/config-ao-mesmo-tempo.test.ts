/** 41ª volta: a conferência de duas pessoas na mesma configuração ou cadastro, sem banco. */
import { describe, expect, it } from "vitest";
import { juntarConfig, lerEnvio } from "@/lib/ao-mesmo-tempo/config";
import { conferirEdicaoDoCadastro } from "@/lib/cadastros/ao-mesmo-tempo";
import { CADASTROS } from "@/lib/cadastros/registro";

const conferir = (aberto: object | null, salvo: object, gravado: object, rotulos: Record<string, string> = {}, extra: object = {}) => {
  const envio = lerEnvio({ ...salvo, ...(aberto && { antes: aberto }), ...extra });
  return juntarConfig({ envio, lido: envio.corpo as Record<string, unknown>, gravado, rotulos });
};

describe("juntarConfig", () => {
  it("o que a tela abriu e a confirmação não entram no que é gravado", () => {
    expect(lerEnvio({ a: 1, antes: { a: 0 }, gravarPorCima: true })).toEqual({ corpo: { a: 1 }, antes: { a: 0 }, porCima: true });
    expect(lerEnvio(null)).toEqual({ corpo: null, antes: null, porCima: false });
  });
  it("sem `antes`, grava como sempre", () => {
    expect(conferir(null, { dias: 5, texto: "x" }, { dias: 9, texto: "y" })).toEqual({ dados: { dias: 5, texto: "x" }, fica: [], mudou: null });
  });
  it("o que esta pessoa não mexeu fica como a outra deixou; o que ela mudou, grava", () => {
    const r = conferir({ dias: 5, texto: "Oi", liga: false }, { dias: 7, texto: "Oi", liga: false }, { dias: 5, texto: "Olá", liga: true });
    expect(r).toEqual({ dados: { dias: 7, texto: "Olá", liga: true }, fica: ["texto", "liga"], mudou: null });
  });
  it("as duas mudaram para valores diferentes: recusa com o nome do campo e o valor de agora", () => {
    const r = conferir({ dias: 5 }, { dias: 7 }, { dias: 9 }, { dias: "Dias de aviso" });
    expect(r.mudou).toMatchObject({ mudou: true, erro: expect.stringContaining("Dias de aviso: 9") });
    expect(conferir({ dias: 5 }, { dias: 7 }, { dias: 9 }, { dias: "Dias de aviso" }, { gravarPorCima: true })).toMatchObject({ dados: { dias: 7 }, mudou: null });
  });
  it("as duas mudaram para o mesmo valor: não pergunta", () => {
    expect(conferir({ dias: 5 }, { dias: 7 }, { dias: 7 }).mudou).toBeNull();
  });
  it("10 e \"10\", vazio e nulo, e a ordem das partes não são mudança", () => {
    const r = conferir({ dias: "10", obs: "", regra: { b: 2, a: "1" } }, { dias: 10, obs: null, regra: { a: 1, b: "2" } }, { dias: 10, obs: null, regra: { a: 1, b: 2, c: null } });
    expect(r).toMatchObject({ fica: [], mudou: null });
  });
  it("código, vínculo e lista saem só com o nome do campo; o dia, como se lê", () => {
    const frase = (de: unknown, para: unknown, agora: unknown) => conferir({ x: de }, { x: para }, { x: agora }, { x: "Campo" }).mudou!.erro;
    expect(frase("NA_OS", "NUNCA", "NA_APROVACAO")).not.toContain("NA_APROVACAO");
    expect(frase(null, "cmxyjb0hh00007dz7dxuxwig9", "cmxyjcxeo00m27dacn1hum16c")).not.toContain("cmxy");
    expect(frase([{ a: 1 }], [{ a: 2 }], [{ a: 3 }])).not.toMatch(/[[{]/);
    expect(frase("2026-01-01", "2026-01-02", "2026-01-03")).toContain("03/01/2026");
  });
  it("o endereço vale junto: rua de uma com número da outra pergunta", () => {
    const envio = lerEnvio({ rua: "A", numero: "20", antes: { rua: "A", numero: "10" } });
    const r = juntarConfig({ envio, lido: envio.corpo as object, gravado: { rua: "B", numero: "10" }, rotulos: { rua: "Rua" }, juntos: [["rua", "numero"]] });
    expect(r.mudou?.erro).toContain("Rua: B");
  });
});

describe("conferirEdicaoDoCadastro", () => {
  const perfil = CADASTROS["perfis-acesso"], encargos = CADASTROS["modelos-encargos"], produtos = CADASTROS.produtos;
  const p = (financeiro: boolean) => ({ financeiro: { visualizar: financeiro }, os: { visualizar: true } });

  it("as permissões que a outra pessoa mudou ficam quando esta só trocou o nome", () => {
    const r = conferirEdicaoDoCadastro(perfil, { nome: "Escritório 2", permissoes: p(true), antes: { nome: "Escritório", permissoes: p(true) } }, { nome: "Escritório", permissoes: p(false) });
    expect(r).toEqual({ campos: { nome: "Escritório 2" }, mudou: null });
  });
  it("as duas mexeram nas permissões: pergunta, sem mostrar a lista", () => {
    const envio = { permissoes: { ...p(true), os: { visualizar: false } }, antes: { permissoes: p(true) } };
    const r = conferirEdicaoDoCadastro(perfil, envio, { permissoes: p(false) });
    expect(r.mudou?.erro).toContain("Permissões");
    expect(r.mudou?.erro).not.toMatch(/visualizar|[{}]/);
    expect(conferirEdicaoDoCadastro(perfil, { ...envio, gravarPorCima: true }, { permissoes: p(false) })).toEqual({ campos: { permissoes: envio.permissoes }, mudou: null });
  });
  it("a linha do banco com id e número é a mesma da tela com vírgula", () => {
    const banco = (v: number) => [{ id: "i1", nome: "INSS", percentual: v }];
    const r = conferirEdicaoDoCadastro(encargos, { nome: "CLT B", itens: [{ nome: "INSS", percentual: "10,5" }], antes: { nome: "CLT", itens: banco(10.5) } }, { nome: "CLT", itens: banco(20) });
    expect(r).toEqual({ campos: { nome: "CLT B" }, mudou: null });
    // sem ninguém mudar, nada muda no envio
    const igual = conferirEdicaoDoCadastro(encargos, { itens: [], antes: { itens: banco(10.5) } }, { itens: banco(10.5) });
    expect(igual).toEqual({ campos: { itens: [] }, mudou: null });
  });
  it("o preço: 60,80 da tela é 60.8 do banco; mudado pelas duas, sai em reais", () => {
    expect(conferirEdicaoDoCadastro(produtos, { valorPadrao: "60,80", antes: { valorPadrao: "50" } }, { valorPadrao: "60.8" }).mudou).toBeNull();
    const r = conferirEdicaoDoCadastro(produtos, { valorPadrao: "60,80", antes: { valorPadrao: "50" } }, { valorPadrao: "70" });
    expect(r.mudou?.erro.replace(/\s/g, " ")).toContain("R$ 70,00");
  });
  it("a tabela de preços junta os itens por conta própria", () => {
    const envio = { itens: [{ servicoId: "s", valorFixo: 2 }], itensAntes: [{ servicoId: "s", valorFixo: 1 }], antes: { itens: [{ servicoId: "s", valorFixo: 1 }] } };
    expect(conferirEdicaoDoCadastro(CADASTROS["tabelas-preco"], envio, { itens: [{ servicoId: "s", valorFixo: 3 }] })).toEqual({ campos: { itens: envio.itens, itensAntes: envio.itensAntes }, mudou: null });
  });
});
