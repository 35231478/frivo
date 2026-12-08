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
import { RelatorioOsDocumento } from "@/components/relatorio/relatorio-os-documento";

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

const html = (d: RelatorioOsDados) => renderToStaticMarkup(createElement(RelatorioOsDocumento, { dados: d, config: CONFIG_RELATORIO_PADRAO, versao: "cliente" }));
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

describe("DOC-21: o resultado não repete a situação", () => {
  it("começa pelos números; a situação sai no cabeçalho", () => {
    const d = montarRelatorioOs(os(), null);
    expect(d.resultado.texto).toBe("1 de 1 equipamento atendido · 1 de 1 atividade concluída");
    expect(d.situacao).toBe("Concluída");
  });
});
