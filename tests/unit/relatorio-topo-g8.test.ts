/**
 * G8 (teste de campo 19/12, OS-4479): no topo do relatório que o cliente recebe:
 *  - início e conclusão com a hora (o início é a primeira atividade iniciada);
 *  - sem o campo "Tipo" (repetia o título);
 *  - o local atendido junto do número da OS (no documento e no topo do aceite);
 *  - o nome do cliente por extenso, quebrando a linha (o abreviado fica embaixo).
 */
import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { montarRelatorioOs, primeiraData, type AtividadeParaBlocos, type OsParaRelatorio } from "@/lib/relatorio-os/dados";
import { CONFIG_RELATORIO_PADRAO } from "@/lib/relatorio-os/config";
import { RelatorioOsDocumento } from "@/components/relatorio/relatorio-os-documento";
import { abreviacoes, nomesDoCliente } from "@/lib/relatorio-os/nome-cliente";

const ativ = (id: string, extra: Partial<AtividadeParaBlocos> = {}): AtividadeParaBlocos => ({
  id, titulo: "Higienização Química", status: "CONCLUIDA", criadoEm: new Date("2026-12-19T09:00:00Z"), dataAgendada: null, duracaoMin: null, observacao: null, resumo: null,
  respostas: [], equipamentos: [], respostasEquipamento: [], tipoOs: { nome: "Higienização Química" }, ...extra,
} as AtividadeParaBlocos);

const os = (extra: Partial<OsParaRelatorio> = {}): OsParaRelatorio => ({
  numero: "OS-4479", status: "CONCLUIDA", descricao: "Higienização química de todos os aparelhos da escola", observacoes: null,
  // a OS ficou "em andamento" só na sincronização (11:30 UTC); o técnico tocou Iniciar às 11:00 UTC (08:00 em Brasília)
  criadoEm: new Date("2026-12-19T09:49:00Z"), dataInicio: new Date("2026-12-19T11:30:00Z"), dataConclusao: new Date("2026-12-19T18:47:00Z"), previsaoConclusao: null,
  empresa: { nome: "Termofrio Engenharia e Clima Ltda", nomeFantasia: "Termofrio Engenharia e Clima", cnpj: "22394164000183", email: null, telefone: null, logo: null } as any,
  cliente: { nome: "Conselho da Coordenação Regional de Educação de Aparecida de Goiânia", nomeFantasia: "Conselho da Coord.reg. de Educ. de Aparecida de Goiânia", cpfCnpj: null } as any,
  unidade: { nome: "Colégio Estadual João Carneiro dos Santos", logradouro: null, numero: null, bairro: null, cidade: null, estado: null, cep: null },
  contrato: null, equipamento: null,
  atividades: [ativ("a1", { iniciadaEm: new Date("2026-12-19T11:00:00Z"), concluidaEm: new Date("2026-12-19T18:47:00Z") } as any)],
  ...extra,
} as OsParaRelatorio);

const html = (o = os()) => renderToStaticMarkup(createElement(RelatorioOsDocumento, { dados: montarRelatorioOs(o, null), config: CONFIG_RELATORIO_PADRAO, versao: "cliente" }));
const texto = (h: string) => h.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

describe("G8: o topo do relatório do cliente", () => {
  it("início e conclusão com a hora de Brasília; o início é a primeira atividade iniciada", () => {
    const h = html();
    expect(texto(h.slice(h.indexOf("data-data-inicio"), h.indexOf("data-data-conclusao")))).toContain("19/12/2026 08:00");
    expect(texto(h.slice(h.indexOf("data-data-conclusao")))).toMatch(/^[^<]*?.*?19\/12\/2026 15:47/);
    // sem atividade iniciada: a data da OS
    expect(montarRelatorioOs(os({ atividades: [ativ("a1")] }), null).datas.inicio).toEqual(new Date("2026-12-19T11:30:00Z"));
    expect(primeiraData([null, undefined])).toBeNull();
  });

  it("sem o campo Tipo (o serviço já é o título)", () => {
    const h = html();
    const ini = h.indexOf('data-secao="cabecalho"');
    const topo = h.slice(ini, h.indexOf("</dl>", ini));
    expect(topo).toContain("HIGIENIZAÇÃO QUÍMICA");
    expect(texto(topo)).not.toMatch(/\bTipo\b/);
  });

  it("o local atendido aparece junto do número da OS", () => {
    const h = html();
    const id = h.slice(h.indexOf("data-identificacao-documento"));
    expect(id.indexOf("OS-4479")).toBeLessThan(id.indexOf("data-local-topo"));
    expect(texto(id.slice(id.indexOf("data-local-topo"), id.indexOf("</p>", id.indexOf("data-local-topo"))))).toContain("Colégio Estadual João Carneiro dos Santos");
    // sem local, nada no topo
    expect(html(os({ unidade: null }))).not.toContain("data-local-topo");
  });

  it("o nome do cliente por extenso primeiro, com quebra de linha; o abreviado embaixo", () => {
    const h = html();
    expect(h).toMatch(/class="[^"]*break-words[^"]*" data-nome-cliente="true">Conselho da Coordenação Regional de Educação de Aparecida de Goiânia</);
    expect(h).toContain('data-outro-nome-cliente="true">Conselho da Coord.reg. de Educ. de Aparecida de Goiânia<');
  });

  it("a regra do nome: menos abreviação primeiro; empate, o nome fantasia (como antes); sufixo de empresa não conta", () => {
    expect(abreviacoes("Conselho da Coord.reg. de Educ. de Aparecida")).toBe(3);
    expect(abreviacoes("Termofrio Engenharia e Clima Ltda.")).toBe(0);
    expect(abreviacoes("Polar S.A.")).toBe(0);
    expect(nomesDoCliente({ nome: "Santa Luzia Serviços Hospitalares Ltda.", nomeFantasia: "Hospital Santa Luzia" })).toEqual({ principal: "Hospital Santa Luzia", outro: "Santa Luzia Serviços Hospitalares Ltda." });
    expect(nomesDoCliente({ nome: "Cons. Reg. Educ.", nomeFantasia: "Conselho Regional de Educação" })).toEqual({ principal: "Conselho Regional de Educação", outro: "Cons. Reg. Educ." });
    expect(nomesDoCliente({ nome: "Maria Souza", nomeFantasia: null })).toEqual({ principal: "Maria Souza", outro: null });
    expect(nomesDoCliente({ nome: "ACME", nomeFantasia: "acme" })).toEqual({ principal: "ACME", outro: null });
  });

  it("no aceite: o local junto do número e a conclusão com a hora", () => {
    const pagina = readFileSync("app/(publico)/relatorio/aceite/[token]/page.tsx", "utf8");
    expect(pagina).toMatch(/data-aceite-os>\{numero\}<\/h1>\s*\{\/\*[^*]*\*\/\}\s*\{dados\.local && <p[^>]*break-words[^>]*data-aceite-local>\{dados\.local\.nome\}/);
    expect(pagina).toContain('formatarData(os.dataConclusao, "dd/MM/yyyy HH:mm")');
  });
});
