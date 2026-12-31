/**
 * A lista de PMOC como a do Field, com o que o Frivo tem a mais: a situação do mês, a ART, o laudo e a localização.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { contagemVazia } from "@/lib/pmoc-cumprimento";
import { artDoPlano, laudoDoPlano, localizacaoDoPlano, situacaoDoMesDoPlano } from "@/lib/pmoc-lista";

const AGORA = new Date("2026-12-24T15:00:00.000Z");
const mes = (c: Partial<ReturnType<typeof contagemVazia>>) => situacaoDoMesDoPlano("2026-12", { ...contagemVazia(), ...c });

describe("PMOC: a situação do mês", () => {
  it("vale o que mais pede ação: atrasada, não realizada, prevista e realizada", () => {
    expect(mes({ devidas: 4, realizadas: 1, atrasadas: 2, naoRealizadas: 1, previstas: 1 })).toEqual({
      situacao: "ATRASADA", texto: "Atrasada", tom: "atrasado", titulo: "Dezembro de 2026: 1 de 5 manutenções realizadas, 2 atrasadas, 1 não realizada, 1 prevista",
    });
    expect(mes({ devidas: 2, realizadas: 1, naoRealizadas: 1, previstas: 3 })).toMatchObject({ texto: "Não realizada", tom: "atencao" });
    expect(mes({ devidas: 1, realizadas: 1, previstas: 3 })).toMatchObject({ texto: "Prevista", tom: "previsto" });
    expect(mes({ devidas: 1, realizadas: 1 })).toMatchObject({ texto: "Realizada", tom: "ok", titulo: "Dezembro de 2026: 1 de 1 manutenção realizada" });
  });
  it("sem manutenção no mês (ou só cancelada), não há situação", () => {
    expect(situacaoDoMesDoPlano("2026-12", null)).toBeNull();
    expect(mes({})).toBeNull();
  });
});

describe("PMOC: a ART na lista", () => {
  const art = (extra = {}) => ({ tipo: "INDIVIDUAL", clienteId: "k1", termino: "2027-06-30", encerradaEm: null, itens: [], ...extra });
  const plano = (a: ReturnType<typeof art> | null, artNumero: string | null = "ART-1020") => artDoPlano({ artNumero, clienteId: "k1", unidadeId: "u1", contratoId: "c1", art: a }, 30, AGORA);
  it("o número, e o aviso em texto quando ela vence", () => {
    expect(plano(null, "")).toBeNull();
    expect(plano(null)).toEqual({ texto: "1020", aviso: null, tom: "previsto", titulo: "ART 1020" });
    expect(plano(art())).toMatchObject({ aviso: null, tom: "previsto" });
    expect(plano(art({ termino: "2027-01-10" }))).toMatchObject({ aviso: "vencendo", tom: "atencao", titulo: "ART 1020: término em 10/01/2027, vence em 17 dias" });
    expect(plano(art({ termino: "2026-12-23" }))).toMatchObject({ aviso: "vencida", tom: "atrasado" });
    expect(plano(art({ encerradaEm: "2026-11-01" }))).toMatchObject({ aviso: "encerrada", tom: "atencao" });
  });
  it("a que não cobre mais nenhum plano vigente não avisa vencimento; na múltipla, olha o item", () => {
    const de = (a: ReturnType<typeof art>, sem: string[]) => artDoPlano({ artId: "a1", artNumero: "1020", clienteId: "k1", unidadeId: "u1", contratoId: "c1", art: a }, 30, AGORA, new Set(sem));
    expect(de(art({ termino: "2026-12-23" }), ["art:a1"])).toEqual({ texto: "1020", aviso: null, tom: "previsto", titulo: "ART 1020: sem plano vigente" });
    expect(de(art({ termino: "2026-12-23" }), ["art:a2"])).toMatchObject({ aviso: "vencida" });
    expect(de(art({ encerradaEm: "2026-11-01" }), ["art:a1"])).toMatchObject({ aviso: "encerrada" });
    const multipla = art({ tipo: "MULTIPLA", itens: [{ id: "i1", clienteId: null, unidadeId: "u1", contratoId: null, termino: "2026-12-01", encerradoEm: null }] });
    expect([de(multipla, ["item:i1"])?.aviso, de(multipla, ["item:i2"])?.aviso]).toEqual([null, "vencida"]);
  });
  it("na múltipla vale o item que cobre o plano: o do contrato, senão o do local, e só do cliente dele; o aberto antes do encerrado", () => {
    const item = (unidadeId: string | null, contratoId: string | null, termino: string, extra = {}) => ({ clienteId: null, unidadeId, contratoId, termino, encerradoEm: null, ...extra });
    expect(plano(art({ tipo: "MULTIPLA", itens: [item("u2", null, "2026-01-01"), item(null, "c1", "2027-01-10"), item("u1", null, "2026-12-01")] }))).toMatchObject({ aviso: "vencendo" });
    expect(plano(art({ tipo: "MULTIPLA", itens: [item("u2", null, "2026-01-01"), item("u1", null, "2026-12-01")] }))).toMatchObject({ aviso: "vencida" });
    expect(plano(art({ tipo: "MULTIPLA", itens: [item(null, null, "2026-12-01", { clienteId: "k2" })] }))).toMatchObject({ aviso: null });
    expect(plano(art({ tipo: "MULTIPLA", itens: [item("u1", null, "2026-12-01", { encerradoEm: "2026-12-01" }), item("u1", null, "2027-06-30")] }))).toMatchObject({ aviso: null });
    expect(plano(art({ tipo: "MULTIPLA", itens: [item("u2", null, "2026-01-01"), item(null, "c1", "2027-01-10")] }))).toMatchObject({ aviso: "vencendo" });
    expect(plano(art({ tipo: "MULTIPLA", itens: [item("u2", null, "2026-01-01")] }))).toMatchObject({ aviso: null });
  });
});

describe("PMOC: o laudo e a localização na lista", () => {
  const laudo = (validade: string, resultado = "CONFORME") => laudoDoPlano({ validade, resultado }, 30, AGORA);
  it("vencido, não conforme, vencendo e vigente", () => {
    expect(laudoDoPlano(undefined, 30, AGORA)).toBeNull();
    expect(laudo("2026-12-23", "NAO_CONFORME")).toMatchObject({ texto: "Vencido", tom: "atrasado", titulo: "Laudo da qualidade do ar: não conforme, venceu em 23/12/2026" });
    expect(laudo("2027-06-30", "NAO_CONFORME")).toMatchObject({ texto: "Não conforme", tom: "atrasado" });
    expect(laudo("2027-01-10")).toMatchObject({ texto: "Vencendo", tom: "atencao" });
    expect(laudo("2027-06-30")).toMatchObject({ texto: "Vigente", tom: "ok", titulo: "Laudo da qualidade do ar: conforme, vale até 30/06/2027" });
  });
  it("a localização sai sem vírgula solta quando falta parte do endereço", () => {
    expect(localizacaoDoPlano({ nome: "Matriz", logradouro: "Av. Exemplo", numero: "100", bairro: "Centro", cidade: "Goiânia", estado: "GO" })).toBe("Matriz · Av. Exemplo, 100, Centro, Goiânia/GO");
    expect(localizacaoDoPlano({ nome: "Matriz", logradouro: null, numero: "100", cidade: "Goiânia", estado: null })).toBe("Matriz · Goiânia");
    expect(localizacaoDoPlano({ nome: "Matriz" })).toBe("Matriz");
  });
});

describe("PMOC: as colunas da lista", () => {
  const f = readFileSync(path.resolve(__dirname, "../../app/(dashboard)/pmoc/page.tsx"), "utf8");
  it("as do Field na ordem dele, depois as nossas, e as ações presas à direita", () => {
    const tabela = f.slice(f.indexOf("colunas={["), f.indexOf("linhas={linhas.map"));
    expect([...tabela.matchAll(/\{ id: "(\w+)", titulo: "([^"]+)"/g)].map((m) => m[2])).toEqual([
      "Selecionar a página", "Nome", "Cliente", "Localização", "Situação", "Data de início", "Data de término",
      "Renovação", "Mês atual", "OS atrasadas", "Cumprido", "Equip.", "RT", "ART", "Laudo", "Ações",
    ]);
    expect(tabela).not.toContain("oculta: true");
    expect(f).toMatch(/titulos: \{\s+nome: p\.nome/);
  });
  it("o cartão do celular tem Ordenar, a situação do mês, RT, ART e laudo", () => {
    const cartao = f.slice(f.indexOf("LugarBarraCartoes tela"), f.indexOf("<TabelaProUrl"));
    for (const x of ["data-mes-card", "data-documentos-card", "Sem RT", "Sem ART", "Sem laudo", "{l.acoes}"]) expect(cartao).toContain(x);
  });
});
