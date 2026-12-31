/** O fim da experiência: as contas de dia e o painel da tela Admissões. */
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { fimDaExperiencia, textoFaltam } from "@/lib/admissao/experiencia";
import { PainelExperiencia } from "@/components/admissao/painel-experiencia";

const dia = (s: string) => new Date(`${s}T00:00:00Z`);
const as = (s: string) => new Date(`${s}T15:00:00Z`);
const P = { experienciaDias: 45, experienciaProrrogacaoDias: 45 };
const curto = (f: ReturnType<typeof fimDaExperiencia>) => f && [f.periodo, f.dias, f.fim.toISOString().slice(0, 10), f.faltam];

describe("quando termina", () => {
  it("o dia da admissão conta: 45 dias a partir de 01/03 terminam em 14/04, e 90 em 29/05", () => {
    expect(curto(fimDaExperiencia(dia("2027-03-01"), P, as("2027-04-10")))).toEqual(["EXPERIENCIA", 45, "2027-04-14", 4]);
    expect(curto(fimDaExperiencia(dia("2027-03-01"), P, as("2027-05-29")))).toEqual(["PRORROGACAO", 90, "2027-05-29", 0]);
  });
  it("entra 15 dias antes, nem um a mais; no dia seguinte ao fim, sai", () => {
    expect(fimDaExperiencia(dia("2027-03-01"), P, as("2027-03-29"))).toBeNull();
    expect(fimDaExperiencia(dia("2027-03-01"), P, as("2027-03-30"))?.faltam).toBe(15);
    expect(fimDaExperiencia(dia("2027-03-01"), P, as("2027-04-14"))?.faltam).toBe(0);
    expect(fimDaExperiencia(dia("2027-03-01"), P, as("2027-04-15"))).toBeNull();
    expect(fimDaExperiencia(dia("2027-03-01"), P, as("2027-05-30"))).toBeNull();
  });
  it("vale o dia de Brasília: às 22h do último dia ainda é hoje", () => {
    expect(fimDaExperiencia(dia("2027-03-01"), P, new Date("2027-04-15T01:00:00Z"))?.faltam).toBe(0);
  });
  it("os prazos são os da empresa: sem prorrogação, um fim só; sem experiência ou sem data, nenhum", () => {
    const so = { experienciaDias: 30, experienciaProrrogacaoDias: 0 };
    expect(curto(fimDaExperiencia(dia("2027-03-01"), so, as("2027-03-30")))).toEqual(["EXPERIENCIA", 30, "2027-03-30", 0]);
    expect(fimDaExperiencia(dia("2027-03-01"), so, as("2027-03-31"))).toBeNull();
    expect(fimDaExperiencia(dia("2027-03-01"), { experienciaDias: 0, experienciaProrrogacaoDias: 45 }, as("2027-04-10"))).toBeNull();
    expect(fimDaExperiencia(null, P, as("2027-04-10"))).toBeNull();
  });
  it("o texto do prazo", () => { expect([0, 1, 8].map(textoFaltam)).toEqual(["Termina hoje", "Termina amanhã", "Termina em 8 dias"]); });
});

describe("o painel", () => {
  const item = (id: string, faltam = 4) => ({ id, nome: `Pessoa ${id}`, cargo: "Motorista", periodo: "PRORROGACAO" as const, dias: 90, fim: dia("2027-04-14"), faltam });
  const html = (n: number, abreFicha = true) => renderToStaticMarkup(h(PainelExperiencia, { itens: Array.from({ length: n }, (_, i) => item(`p${i}`)), abreFicha }));
  it("sem ninguém na janela, não aparece", () => { expect(html(0)).toBe(""); });
  it("mostra nome, cargo, período e data; o link da ficha só para quem pode abrir", () => {
    expect(html(1)).toContain("Motorista · Prorrogação, 90 dias");
    expect(html(1)).toContain("14/04/2027");
    expect(html(1)).toContain('href="/colaboradores/p0/editar"');
    expect(html(1, false)).not.toContain("/colaboradores/");
  });
  it("com muitos, cinco ficam abertos e os outros atrás de um toque", () => {
    expect(html(5)).not.toContain("<details");
    expect(html(8)).toContain("Ver mais 3");
    expect(html(8).match(/data-experiencia="/g)).toHaveLength(8);
  });
});
