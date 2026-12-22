/**
 * Configurações › Impressão da OS: as seções que nasceram no relatório da atividade (situação por equipamento, foto de
 * quem atendeu, quem acompanhou, conclusão e próximo passo, produto aplicado e método) valem no relatório da OS, o
 * único que a tela, o link, o portal e o aceite abrem desde o "Relatório único". Antes, ligar ou desligar cinco delas
 * não mudava nada ali: só o PDF as desenhava. O mesmo para o modelo e o limite de fotos do tipo de OS.
 */
import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { montarRelatorioOs, type OpcoesMontagem, type OsParaRelatorio } from "@/lib/relatorio-os/dados";
import { RelatorioOsDocumento } from "@/components/relatorio/relatorio-os-documento";
import { CONFIG_RELATORIO_PADRAO, SECOES_ATIVIDADE, type SecaoRelatorioId } from "@/lib/relatorio-os/config";
import { linkarDocumento } from "@/lib/relatorio-os/foto-link";
import { textosRelatorio, type IdiomaRelatorio } from "@/lib/relatorio-os/idioma";

type Ativ = OsParaRelatorio["atividades"][number];
const equip = (id: string, nome: string) => ({ id, tipo: "AR_CONDICIONADO_SPLIT", marca: "Elgin", modelo: "Eco", numeroSerie: null, patrimonio: null, nome, capacidade: null, setor: null, localizacao: nome });
const foto = (id: string, momento: "ANTES" | "DEPOIS" | null) => ({ id, equipamentoId: "eqA", url: `data:image/png;base64,${id}`, momento, legenda: null, item: null });

const ativ = (extra: Partial<Ativ> = {}): Ativ => ({
  id: "a1", titulo: "Visita", status: "CONCLUIDA", criadoEm: new Date("2026-12-01T12:00:00Z"), dataAgendada: null, duracaoMin: null, observacao: null, resumo: null,
  tecnico: { nome: "Ana Fictícia" }, tipoOs: { nome: "Corretiva" }, respostas: [], respostasEquipamento: [],
  equipamentos: [
    { feito: true, equipamento: equip("eqA", "Sala 01"), situacao: "PARADO", necessidade: "Trocar o compressor" },
    { feito: true, equipamento: equip("eqB", "Sala 02"), situacao: "FUNCIONANDO" },
  ],
  acompanhanteNome: "Marta Exemplo", acompanhanteFuncao: "síndica",
  higienizacaoProduto: "Bactericida X", higienizacaoFabricante: "Química Fictícia", higienizacaoRegistro: "3.0000.0000", higienizacaoMetodo: "Pulverização na serpentina",
  ...extra,
}) as Ativ;

const os = (a: Ativ = ativ()): OsParaRelatorio => ({
  numero: "OS-77", status: "CONCLUIDA", descricao: "Corretiva", observacoes: null, criadoEm: new Date("2026-12-01T12:00:00Z"),
  dataInicio: null, dataConclusao: null, previsaoConclusao: null,
  empresa: { nome: "Clima Fictícia", cnpj: "12345678000190" } as OsParaRelatorio["empresa"],
  cliente: { nome: "Cliente Fictício", cpfCnpj: "1" } as OsParaRelatorio["cliente"],
  unidade: null, contrato: null, equipamento: null, atividades: [a],
});

const presentes: OpcoesMontagem["presentes"] = new Map([["a1", {
  pessoas: [
    { tecnicoId: "t1", nome: "Ana Fictícia", funcao: null, responsavel: true, foto: true },
    { tecnicoId: "t2", nome: "Bruno Exemplo", funcao: null, responsavel: false, foto: false },
  ], equipeComFoto: null,
}]]);
const sem = (...ids: SecaoRelatorioId[]) => ({ ...CONFIG_RELATORIO_PADRAO, ...Object.fromEntries(ids.map((id) => [id, { ativo: false, cliente: false }])) });
const html = (config = CONFIG_RELATORIO_PADRAO, a = ativ(), op: OpcoesMontagem = {}, idioma: IdiomaRelatorio = "pt") => renderToStaticMarkup(createElement(RelatorioOsDocumento, {
  dados: linkarDocumento(montarRelatorioOs(os(a), null, { config, presentes, ...op }), { base: "/relatorio/os/tok/foto" }), config, idioma,
}));

/** O que cada chave mostra no relatório da OS */
const MARCA: Record<(typeof SECOES_ATIVIDADE)[number]["id"], string[]> = {
  situacaoEquipamento: ['data-situacao="PARADO"', "Trocar o compressor</p>"],
  fotoQuemAtendeu: ["data-quem-atendeu", "/relatorio/os/tok/foto/tc.t1?tam=mini"],
  acompanhante: ["Acompanhou no local", "Marta Exemplo, síndica"],
  conclusao: ['data-parte="conclusao"', "Próximo passo", "orçamento de reparo do equipamento parado"],
  higienizacaoProduto: ["Bactericida X", "Química Fictícia", "3.0000.0000"],
  higienizacaoMetodo: ["Pulverização na serpentina"],
};

describe("cada seção da atividade tem efeito no relatório da OS", () => {
  it.each(SECOES_ATIVIDADE.map((s) => [s.id, s.label] as const))("%s: ligada aparece, desligada some, e as outras ficam", (id) => {
    const ligada = html(), desligada = html(sem(id));
    for (const m of MARCA[id]) {
      expect(ligada, m).toContain(m);
      expect(desligada, m).not.toContain(m);
    }
    for (const outra of SECOES_ATIVIDADE) if (outra.id !== id && !(id === "situacaoEquipamento" && outra.id === "conclusao")) expect(desligada, outra.id).toContain(MARCA[outra.id][0]);
  });

  it("com a situação desligada, a conclusão automática também não diz o que está parado", () => {
    const h = html(sem("situacaoEquipamento"));
    expect(h).toContain("2 equipamentos atendidos.");
    expect(h).not.toMatch(/parado/i);
  });

  it("produto e método desligados: a seção inteira sai, sem título sozinho", () => {
    expect(html(sem("higienizacaoProduto", "higienizacaoMetodo"))).not.toContain('data-parte="produtoAplicado"');
    expect(html(CONFIG_RELATORIO_PADRAO, ativ({ higienizacaoProduto: null, higienizacaoFabricante: null, higienizacaoRegistro: null, higienizacaoMetodo: null }))).not.toContain('data-parte="produtoAplicado"');
  });

  it("a conclusão que o escritório escreve na OS vale no lugar da automática", () => {
    const h = html(CONFIG_RELATORIO_PADRAO, ativ({ relatorioConclusao: "Compressor condenado.", relatorioProximoPasso: "Aprovar o orçamento" }));
    expect(h).toContain("Compressor condenado.");
    expect(h).toContain("Aprovar o orçamento");
    expect(h).not.toContain("orçamento de reparo do equipamento parado");
  });

  it("a visita que não foi concluída não ganha conclusão automática", () => {
    expect(html(CONFIG_RELATORIO_PADRAO, ativ({ status: "CANCELADA" }))).not.toContain('data-parte="conclusao"');
  });

  it("quem não tem foto sai com as iniciais; a Equipe desligada tira também as fotos", () => {
    expect(html()).toMatch(/data-avatar-iniciais[^>]*>BE</);
    expect(html(sem("equipe"))).not.toContain("data-quem-atendeu");
  });

  it("os rótulos seguem o idioma do relatório", () => {
    for (const i of ["en", "es"] as const) {
      const t = textosRelatorio(i), h = html(CONFIG_RELATORIO_PADRAO, ativ(), {}, i);
      for (const r of [t.acompanhouLocal, t.produtoAplicado, t.metodo, t.proximoPasso]) expect(h).toContain(r);
      expect(h).not.toContain("Próximo passo");
    }
  });
});

describe("o tipo de OS vale no relatório da OS", () => {
  const fotos = [foto("A1", "ANTES"), foto("A2", "ANTES"), foto("D1", "DEPOIS"), foto("D2", "DEPOIS"), foto("G1", null)];
  const daSecao = (tipoOs: Ativ["tipoOs"], op: OpcoesMontagem = {}) => montarRelatorioOs(os(ativ({ tipoOs, fotosAtendimento: fotos })), null, op).secoes[0];
  const fotosA = (t: Ativ["tipoOs"]) => daSecao(t).equipamentos.find((b) => b.id === "eqA")!.fotos;

  it("limite de fotos por equipamento", () => {
    expect(fotosA({ nome: "Corretiva" })).toHaveLength(5);
    expect(fotosA({ nome: "Corretiva", relatorioFotosPorEquipamento: 2 })).toHaveLength(2);
  });

  it("modelo Vistoria: sem as faixas de antes e depois", () => {
    expect(fotosA({ nome: "Corretiva" }).some((f) => f.momento)).toBe(true);
    expect(fotosA({ nome: "Vistoria", modeloRelatorio: "VISTORIA" }).every((f) => !f.momento)).toBe(true);
  });

  it("modelo Higienização: o padrão da empresa entra quando a OS não informa o produto", () => {
    const vazio = { higienizacaoProduto: null, higienizacaoFabricante: null, higienizacaoRegistro: null, higienizacaoMetodo: null };
    const padrao = { produto: "Padrão da casa", fabricante: null, registro: null, metodo: "Escova e bomba" };
    const de = (tipoOs: Ativ["tipoOs"]) => montarRelatorioOs(os(ativ({ ...vazio, tipoOs })), null, { higienizacaoPadrao: padrao }).secoes[0].higienizacao;
    expect(de({ nome: "Higienização", modeloRelatorio: "HIGIENIZACAO" })).toMatchObject({ produto: "Padrão da casa", metodo: "Escova e bomba" });
    expect(de({ nome: "Corretiva" })).toBeNull();
  });
});
