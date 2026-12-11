/**
 * Parte 15 — relatório do cliente igual ao Field (pendência 5 de docs/os-field/cliques.md):
 *  - o seletor PT EN ES troca os títulos e os rótulos; o texto da equipe sai como foi escrito;
 *  - a linha de totais (serviços + produtos = total), depois dos formulários, com a soma das abas Serviços e Produtos;
 *  - o "Ver mais" dos formulários: na tela o resto do formulário fica recolhido; no papel sai inteiro.
 */
import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { montarRelatorioOs, type AtividadeParaBlocos, type OsParaRelatorio } from "@/lib/relatorio-os/dados";
import { CONFIG_RELATORIO_PADRAO, mesclarConfigRelatorio } from "@/lib/relatorio-os/config";
import { RelatorioOsDocumento } from "@/components/relatorio/relatorio-os-documento";
import { SeletorIdioma } from "@/components/relatorio/seletor-idioma";
import { idiomaDoEndereco, linkNoIdioma, palavraNoIdioma, textosRelatorio, IDIOMAS_RELATORIO } from "@/lib/relatorio-os/idioma";
import { totaisDaOs } from "@/lib/relatorio-os/totais";

const A = { id: "eqA", tipo: "AR_CONDICIONADO_SPLIT", marca: "LG", modelo: "S4", numeroSerie: null, patrimonio: null, nome: "Split da recepção", capacidade: null, setor: null, localizacao: null, tipoEquipamento: null };
const campo = (label: string) => ({ label, tipo: "TEXTO", ordem: 0 });
const ativ = (extra: Partial<AtividadeParaBlocos> = {}): AtividadeParaBlocos => ({
  id: "a1", titulo: "Preventiva mensal", status: "CONCLUIDA", criadoEm: new Date("2026-11-01T12:00:00Z"), dataAgendada: null, duracaoMin: null,
  observacao: null, resumo: null, respostas: [], equipamentos: [{ feito: true, equipamento: A }], respostasEquipamento: [], ...extra,
});
const respostas = ["Filtro", "Dreno", "Serpentina", "Gás", "Corrente"].map((l, i) => ({
  equipamentoId: "eqA", resposta: `resposta ${i + 1}`, campo: campo(l), formulario: { nome: "PMOC mensal" },
})) as unknown as AtividadeParaBlocos["respostasEquipamento"];

const os = (extra: Partial<OsParaRelatorio> = {}): OsParaRelatorio => ({
  numero: "OS-901", status: "CONCLUIDA", descricao: "Limpeza dos splits do térreo", observacoes: null,
  criadoEm: new Date("2026-11-01T12:00:00Z"), dataInicio: null, dataConclusao: new Date("2026-11-02T12:00:00Z"), previsaoConclusao: null,
  empresa: { nome: "Clima Total Ltda", nomeFantasia: "Clima Total", cnpj: "11222333000181", email: null, telefone: null, logo: null } as never,
  cliente: { nome: "Escola Modelo", nomeFantasia: null, cpfCnpj: "12345678000199" } as never,
  unidade: { nome: "Matriz", logradouro: null, numero: null, bairro: null, cidade: null, estado: null, cep: null },
  contrato: null, equipamento: null, atividades: [ativ({ respostasEquipamento: respostas })],
  itensOrcamento: [
    { tipo: "SERVICO", valorTotal: 300 },
    { tipo: "SERVICO", valorTotal: "50.10" },
    { tipo: "PRODUTO", valorTotal: { toNumber: () => 160 } },
    { tipo: "PRODUTO", valorTotal: 340.63 },
  ],
  ...extra,
});
const html = (op: { idioma?: "pt" | "en" | "es"; recolher?: boolean; o?: OsParaRelatorio; config?: typeof CONFIG_RELATORIO_PADRAO } = {}) =>
  renderToStaticMarkup(createElement(RelatorioOsDocumento, {
    dados: montarRelatorioOs(op.o ?? os(), null), config: op.config ?? CONFIG_RELATORIO_PADRAO, versao: "cliente", idioma: op.idioma, recolher: op.recolher,
  }));

describe("idioma do relatório", () => {
  it("o endereço escolhe o idioma; qualquer outra coisa é português", () => {
    expect(idiomaDoEndereco("en")).toBe("en");
    expect(idiomaDoEndereco("ES")).toBe("es");
    expect(idiomaDoEndereco(["es", "en"])).toBe("es");
    expect(idiomaDoEndereco("fr")).toBe("pt");
    expect(idiomaDoEndereco(undefined)).toBe("pt");
    expect(linkNoIdioma("/relatorio/os/t", "pt")).toBe("/relatorio/os/t");
    expect(linkNoIdioma("/relatorio/os/t", "en")).toBe("/relatorio/os/t?idioma=en");
    expect(linkNoIdioma("", "es")).toBe("?idioma=es");
  });

  it("os três idiomas têm todos os rótulos, e nenhum vazio", () => {
    const chaves = Object.keys(textosRelatorio("pt")).sort();
    for (const i of IDIOMAS_RELATORIO) {
      const t = textosRelatorio(i);
      expect(Object.keys(t).sort()).toEqual(chaves);
      expect(Object.values(t).every((v) => v.trim().length > 0)).toBe(true);
    }
  });

  it("as palavras do sistema se traduzem; o texto da equipe volta como veio", () => {
    expect(palavraNoIdioma("Concluída", "en")).toBe("Completed");
    expect(palavraNoIdioma("Concluída", "es")).toBe("Concluida");
    expect(palavraNoIdioma("Atenção", "es")).toBe("Atención");
    expect(palavraNoIdioma("Troca do capacitor", "en")).toBe("Troca do capacitor");
    expect(palavraNoIdioma("Concluída", "pt")).toBe("Concluída");
  });

  it("em inglês e em espanhol, os títulos mudam e o texto escrito pela equipe não", () => {
    const en = html({ idioma: "en" });
    expect(en).toContain("Work order");
    expect(en).toContain("Customer details");
    expect(en).toContain("Service description");
    expect(en).toContain("Completed"); // a situação da OS
    expect(en).toContain("Limpeza dos splits do térreo"); // escrito pela equipe
    expect(en).not.toContain("Dados do cliente");
    expect(en).toContain("1 of 1 equipment serviced · 1 of 1 activity completed"); // a linha do Resumo, remontada
    expect(en).toMatch(/Issued on \d\d\/\d\d\/\d{4} at \d\d:\d\d/);
    expect(html({ idioma: "es" })).toContain("1 de 1 equipo atendido · 1 de 1 actividad concluida");
    const es = html({ idioma: "es" });
    expect(es).toContain("Orden de servicio");
    expect(es).toContain("Datos del cliente");
    expect(es).toContain("Descripción del servicio");
    expect(es).not.toContain("Descrição do serviço");
    // sem idioma, o de sempre
    expect(html()).toContain("Dados do cliente");
  });

  it("o seletor tem PT EN ES, marca o atual e cada um leva ao mesmo relatório no idioma dele", () => {
    const s = renderToStaticMarkup(createElement(SeletorIdioma, { base: "/relatorio/os/abc", atual: "en" }));
    expect(s).toContain('href="/relatorio/os/abc"');
    expect(s).toContain('href="/relatorio/os/abc?idioma=en"');
    expect(s).toContain('href="/relatorio/os/abc?idioma=es"');
    expect(s).toMatch(/aria-current="true"[^>]*data-idioma="en"|data-idioma="en"[^>]*aria-current="true"/);
    expect(s).toContain("print:hidden");
  });
});

describe("linha de totais", () => {
  it("soma as linhas de serviço e de produto em centavos", () => {
    expect(totaisDaOs(os().itensOrcamento)).toEqual({ servicos: 350.1, produtos: 500.63, total: 850.73 });
    expect(totaisDaOs([{ tipo: "SERVICO", valorTotal: 0.1 }, { tipo: "SERVICO", valorTotal: 0.2 }])).toEqual({ servicos: 0.3, produtos: 0, total: 0.3 });
    expect(totaisDaOs([{ valorTotal: 10 }])).toEqual({ servicos: 10, produtos: 0, total: 10 }); // sem tipo: serviço
    expect(totaisDaOs([])).toBeNull();
    expect(totaisDaOs(undefined)).toBeNull();
  });

  it("sai depois dos formulários e antes dos anexos, com serviços + produtos = total", () => {
    const h = html();
    expect(h).toContain('data-secao="totais"');
    expect(h.indexOf('data-secao="equipamentos"')).toBeLessThan(h.indexOf('data-secao="totais"'));
    expect(h).toMatch(/data-total="servicos">R\$\s?350,10</);
    expect(h).toMatch(/data-total="produtos">R\$\s?500,63</);
    expect(h).toMatch(/data-total="total">R\$\s?850,73</);
    expect(html({ idioma: "en" })).toMatch(/Services[\s\S]*Products[\s\S]*Total/);
  });

  it("OS sem linha de valor não mostra a seção; a empresa pode desligar para o cliente", () => {
    expect(html({ o: os({ itensOrcamento: [] }) })).not.toContain('data-secao="totais"');
    const semCliente = mesclarConfigRelatorio({ totais: { ativo: true, cliente: false } });
    expect(html({ config: semCliente })).not.toContain('data-secao="totais"');
    // config salva antes desta parte (sem a chave): fica o padrão, ligado
    expect(mesclarConfigRelatorio({}).totais).toEqual({ ativo: true, cliente: true });
  });
});

describe("Ver mais dos formulários", () => {
  it("na tela do cliente, o começo do formulário aparece e o resto fica no Ver mais (no papel, inteiro)", () => {
    const h = html({ recolher: true });
    expect(h).toContain("data-ver-mais-botao");
    expect(h).toContain("Ver mais");
    // os 3 primeiros itens ficam fora do recolhido; o 4º e o 5º dentro, escondidos só na tela
    const dentro = h.slice(h.indexOf("data-ver-mais-conteudo"));
    expect(h.indexOf("Filtro")).toBeLessThan(h.indexOf("data-ver-mais-conteudo"));
    expect(dentro).toContain("Gás");
    expect(dentro).toContain("Corrente");
    expect(h).toMatch(/class="hidden print:block[^"]*" data-ver-mais-conteudo/);
    expect(html({ recolher: true, idioma: "es" })).toContain("Ver más");
  });

  it("sem recolher (PDF, impressão, versão interna) não há Ver mais", () => {
    expect(html()).not.toContain("data-ver-mais");
  });

  it("formulário curto, sem resto, não ganha o botão", () => {
    const curto = respostas.slice(0, 2) as AtividadeParaBlocos["respostasEquipamento"];
    expect(html({ recolher: true, o: os({ atividades: [ativ({ respostasEquipamento: curto })] }) })).not.toContain("data-ver-mais");
  });
});
