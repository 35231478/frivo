/**
 * Varredura de documentos (PR 7) — relatório da OS:
 *  - DOC-20: a seção Assinaturas só traz linha de quem existe e ainda não assinou. Sem RT, sem a linha
 *    "Responsável técnico" genérica; com aceite registrado, sem a linha em branco do cliente; sem
 *    nada para assinar, a seção não sai;
 *  - DOC-21: o resultado não repete a situação ("Concluída ·"), que já está no cabeçalho.
 */
import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { montarRelatorioOs, type OsParaRelatorio, type RelatorioOsDados } from "@/lib/relatorio-os/dados";
import { CONFIG_RELATORIO_PADRAO } from "@/lib/relatorio-os/config";
import { RelatorioOsDocumento, assinaturaDoCliente } from "@/components/relatorio/relatorio-os-documento";

const equip = { id: "eqA", tipo: "AR_CONDICIONADO_SPLIT", marca: "LG", modelo: "S4", numeroSerie: null, patrimonio: null, nome: "Split da recepção", capacidade: null, setor: null, localizacao: null, tipoEquipamento: null };
const os = (): OsParaRelatorio => ({
  numero: "OS-501", status: "CONCLUIDA", descricao: "Preventiva", observacoes: null,
  criadoEm: new Date("2026-11-01T12:00:00Z"), dataInicio: null, dataConclusao: null, previsaoConclusao: null,
  empresa: { nome: "Clima Total Ltda", nomeFantasia: "Clima Total", cnpj: "11222333000181", email: null, telefone: null, logo: null } as any,
  cliente: { nome: "Hospital Santa Luzia", nomeFantasia: null, cpfCnpj: "12345678000199" } as any,
  unidade: { nome: "Matriz", logradouro: null, numero: null, bairro: null, cidade: null, estado: null, cep: null },
  contrato: null, equipamento: null,
  atividades: [{
    id: "a1", titulo: "Preventiva", status: "CONCLUIDA", criadoEm: new Date("2026-11-01T12:00:00Z"), dataAgendada: null, duracaoMin: null,
    observacao: null, resumo: null, respostas: [], equipamentos: [{ feito: true, equipamento: equip }], respostasEquipamento: [],
  }] as any,
});

const html = (d: RelatorioOsDados) => renderToStaticMarkup(createElement(RelatorioOsDocumento, { dados: d, config: CONFIG_RELATORIO_PADRAO }));
const secao = (h: string) => {
  const i = h.indexOf('data-secao="assinaturas"');
  return i < 0 ? "" : h.slice(i, h.indexOf("</section>", i));
};
const ACEITE: NonNullable<RelatorioOsDados["aceite"]> = {
  nome: "Dra. Paula", confirmadoEm: new Date("2026-11-02T13:00:00Z"), metodo: "ASSINATURA", ip: null, assinatura: null,
  colhidoPor: null, ressalva: null, avaliacao: null, avaliacaoComentario: null,
};

describe("DOC-20: linhas de assinatura só de quem existe e ainda não assinou", () => {
  it("sem RT: não sai a linha genérica 'Responsável técnico'; a do cliente fica enquanto ele não assinou", () => {
    const d = montarRelatorioOs(os(), null);
    expect(d.assinaturas.responsavel).toBeNull();
    const s = secao(html(d));
    expect(s).not.toContain("data-assinatura-rt");
    expect(s).not.toContain("Responsável técnico");
    expect(s).toContain("data-assinatura-cliente-linha");
    expect(s).toContain("Hospital Santa Luzia");
  });

  it("com RT: a linha leva o nome e o registro dele", () => {
    const d = montarRelatorioOs(os(), null);
    d.assinaturas.responsavel = { nome: "Eng. Paulo Lima", registro: "CREA SP-12345", art: null, origem: "CONTRATO" } as any;
    const s = secao(html(d));
    expect(s).toContain("Eng. Paulo Lima");
    expect(s).toContain("CREA SP-12345");
  });

  it("com aceite registrado e sem RT: nada para assinar, a seção não sai (o aceite continua no documento)", () => {
    const d = { ...montarRelatorioOs(os(), null), aceite: ACEITE };
    const h = html(d);
    expect(secao(h)).toBe("");
    expect(h).toContain('data-secao="aceite"');
  });

  it("com aceite registrado e RT: só a linha do RT, sem a linha em branco do cliente", () => {
    const d = { ...montarRelatorioOs(os(), null), aceite: ACEITE };
    d.assinaturas = { ...d.assinaturas, responsavel: { nome: "Eng. Paulo Lima", registro: null, art: null, origem: "CONTRATO" } as any };
    const s = secao(html(d));
    expect(s).toContain("Eng. Paulo Lima");
    expect(s).not.toContain("data-assinatura-cliente-linha");
  });

  it("aprovação do cliente assinada no relatório: a assinatura sai e a linha em branco não", () => {
    const d = montarRelatorioOs(os(), { numero: "REL-1", observacao: null, assinaturaUrl: "data:image/png;base64,AAA", assinadoPor: "Dra. Paula", assinadoEm: new Date("2026-11-02T13:00:00Z") });
    const s = secao(html(d));
    expect(s).toContain("data-assinatura");
    expect(s).toContain("Dra. Paula");
    expect(s).not.toContain("data-assinatura-cliente-linha");
  });
});

describe("23/12: um bloco só de Assinaturas, todas lado a lado", () => {
  const ass = (rotulo: string, url: string) => ({ rotulo, url, nome: null, data: null });
  const exec = { tecnicoId: "t1", nome: "Rafael Teste", funcao: "Técnico", registro: "CFT 1", concluidoEm: new Date("2026-11-02T13:00:00Z"), assinatura: "data:image/png;base64,TEC" };
  const com = (rotulos: string[], x: Partial<RelatorioOsDados> = {}, executadoPor = [exec]) => {
    const d = montarRelatorioOs(os(), null);
    const coletadas = rotulos.map((r, i) => ass(r, `data:image/png;base64,F${i}`));
    d.assinaturas = { ...d.assinaturas, coletadas };
    d.secoes = d.secoes.map((s) => ({ ...s, assinaturas: coletadas }));
    return renderToStaticMarkup(createElement(RelatorioOsDocumento, { dados: { ...d, ...x }, config: CONFIG_RELATORIO_PADRAO, executadoPor }));
  };
  const titulos = (h: string) => h.split(">Assinaturas<").length - 1;

  it("a do formulário e a de quem executou saem no mesmo bloco, com um título só; o cliente assinou, então sem a linha vazia", () => {
    const h = com(["Assinatura do cliente no recebimento"]);
    expect(titulos(h)).toBe(1);
    expect(h).not.toContain("assinaturas-visita");
    const bloco = h.slice(h.indexOf("data-lista-assinaturas"));
    expect(bloco).toContain("base64,F0");
    expect(bloco).toContain("base64,TEC");
    expect(h.split("base64,F0").length - 1).toBe(1);
    expect(h).not.toContain("data-assinatura-cliente-linha");
  });

  it("só o técnico assinou no formulário: a linha do cliente aparece", () => {
    const h = com(["Assinatura do técnico"]);
    expect(titulos(h)).toBe(1);
    expect(h).toContain("data-assinatura-cliente-linha");
  });

  it("a assinatura do aceite entra no bloco (uma vez) e tira a linha vazia", () => {
    const h = com([], { aceite: { ...ACEITE, assinatura: "data:image/png;base64,ACE" } });
    expect(h.slice(h.indexOf("data-lista-assinaturas"))).toContain("base64,ACE");
    expect(h.split("base64,ACE").length - 1).toBe(1);
    expect(h).not.toContain("data-assinatura-cliente-linha");
  });

  it("o RT que executou e assinou não ganha uma segunda linha, vazia", () => {
    const d = montarRelatorioOs(os(), null);
    const rt = (nome: string) => ({ ...d.assinaturas, responsavel: { nome, registro: "CREA 1", art: null, origem: "CONTRATO" } as any });
    expect(com([], { assinaturas: rt("Rafael Teste") })).not.toContain("data-assinatura-rt");
    expect(com([], { assinaturas: rt("Outro RT") })).toContain("data-assinatura-rt");
  });

  it("de quem é o campo: do cliente, menos quando o nome diz que é da equipe", () => {
    for (const r of ["Assinatura do cliente", "Assinatura do responsável no local", "Assinatura", "Assinatura do cliente ou técnico do cliente"]) expect(assinaturaDoCliente(r), r).toBe(true);
    for (const r of ["Assinatura do técnico", "ASSINATURA DA TÉCNICA", "Responsável técnico", "Assinatura do executor", "Assinatura da empresa"]) expect(assinaturaDoCliente(r), r).toBe(false);
  });
});

describe("DOC-21: o resultado não repete a situação", () => {
  it("começa pelos números; a situação sai no cabeçalho", () => {
    const d = montarRelatorioOs(os(), null);
    expect(d.resultado.texto).toBe("1 de 1 equipamento atendido · 1 de 1 atividade concluída");
    expect(d.situacao).toBe("Concluída");
  });
});
