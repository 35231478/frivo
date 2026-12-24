/**
 * Relatório da OS grande (24/12): o alto diz a contagem por situação, o que está fora do normal e o que o cliente decide,
 * e o índice leva a cada equipamento. Com um equipamento só, sem índice. O conteúdo de baixo continua inteiro.
 */
import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { montarRelatorioOs, type AtividadeParaBlocos, type OsParaRelatorio } from "@/lib/relatorio-os/dados";
import { CONFIG_RELATORIO_PADRAO, mesclarConfigRelatorio, type SecaoRelatorioId } from "@/lib/relatorio-os/config";
import { RelatorioOsDocumento } from "@/components/relatorio/relatorio-os-documento";
import { topoDaOs } from "@/lib/relatorio-os/topo-os";

const atividade = (id: string, eqs: { n: number; feito?: boolean; sit?: string; precisa?: string; obs?: string }[], criado = "2026-12-20T11:00:00Z") => ({
  id, titulo: `Visita ${id}`, status: "CONCLUIDA", criadoEm: new Date(criado), dataAgendada: null, duracaoMin: null, observacao: null, resumo: null, respostas: [],
  equipamentos: eqs.map((e) => ({ feito: e.feito ?? true, situacao: e.sit ?? "FUNCIONANDO", necessidade: e.precisa ?? null, observacao: e.obs ?? null, equipamento: eq(e.n) })),
  respostasEquipamento: eqs.flatMap((e) => ["Filtro", "Dreno", "Serpentina", "Gás", "Corrente"].map((label, i) => ({ equipamentoId: `eq${e.n}`, resposta: `resposta ${i + 1}`, campo: { label, tipo: "TEXTO", ordem: i }, formulario: { nome: "Higienização" } }))),
}) as unknown as AtividadeParaBlocos;
const eq = (n: number) => ({ id: `eq${n}`, tipo: "AR_CONDICIONADO_SPLIT", marca: "Elgin", modelo: "Eco", numeroSerie: null, patrimonio: null, nome: null, capacidade: null, setor: n > 9 ? "Bloco B" : "Bloco A", localizacao: `Sala ${n}`, tipoEquipamento: null });
const os = (atividades: AtividadeParaBlocos[]) => ({
  numero: "OS-5000", status: "CONCLUIDA", descricao: "Higienização", observacoes: null, criadoEm: new Date("2026-12-20T11:00:00Z"), dataInicio: null, dataConclusao: new Date("2026-12-20T18:00:00Z"), previsaoConclusao: null,
  empresa: { nome: "Polar", nomeFantasia: null, cnpj: "11222333000181", email: null, telefone: null, logo: null },
  cliente: { nome: "Colégio Horizonte Azul", nomeFantasia: null, cpfCnpj: "11444777000161" }, unidade: null,
  contrato: null, equipamento: null, atividades, itensOrcamento: [],
}) as unknown as OsParaRelatorio;
const grande = () => os([atividade("1", [
  ...Array.from({ length: 16 }, (_, i) => ({ n: i + 1 })),
  { n: 17, sit: "COM_RESTRICAO", precisa: "Troca da borracha", obs: "Dreno com pouca queda." }, { n: 18, sit: "PARADO", precisa: "Troca do compressor", obs: "Compressor não parte." }, { n: 19, feito: false },
])]);
const pagina = (o: OsParaRelatorio, op: { idioma?: "pt" | "en" | "es"; desligar?: SecaoRelatorioId[] } = {}) => {
  const config = mesclarConfigRelatorio({ ...CONFIG_RELATORIO_PADRAO, naoAtendidos: { ativo: true, cliente: true }, ...Object.fromEntries((op.desligar ?? []).map((s) => [s, { ativo: false, cliente: false }])) });
  return renderToStaticMarkup(createElement(RelatorioOsDocumento, { dados: montarRelatorioOs(o, null), config, idioma: op.idioma }));
};
const texto = (h: string) => h.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
const tudo = () => true;

describe("o alto do relatório da OS com 18 equipamentos", () => {
  const h = pagina(grande());
  const alto = h.slice(0, h.indexOf('data-secao="cliente"') > 0 ? h.indexOf('data-secao="cliente"') : h.indexOf('id="equipamento-eq1"'));

  it("conta cada situação e os não atendidos", () => {
    const t = topoDaOs(montarRelatorioOs(grande(), null), tudo);
    expect(t.contagem).toEqual([{ situacao: "FUNCIONANDO", n: 16 }, { situacao: "COM_RESTRICAO", n: 1 }, { situacao: "PARADO", n: 1 }]);
    expect(t.naoAtendidos).toEqual([{ id: "eq19", onde: expect.stringContaining("Sala 19") }]);
    expect(texto(alto)).toMatch(/16 Normal\s+1 Atenção\s+1 Parado\s+1 não atendido/);
  });

  it("fora do normal: o parado primeiro, com o que o técnico escreveu; para decidir: o que cada um precisa", () => {
    const t = topoDaOs(montarRelatorioOs(grande(), null), tudo);
    expect(t.foraDoNormal.map((l) => [l.onde, l.situacao, l.textos])).toEqual([
      ["Sala 18, Bloco B", "PARADO", ["Compressor não parte."]], ["Sala 17, Bloco B", "COM_RESTRICAO", ["Dreno com pouca queda."]],
    ]);
    expect(t.decidir.map((l) => l.texto).sort()).toEqual(["Troca da borracha", "Troca do compressor"]);
    expect(alto).toContain("Fora do normal");
    expect(alto).toContain("Para decidir");
  });

  it("o índice tem os 18, por setor, e cada toque chega num equipamento que existe na página", () => {
    const links = [...h.slice(h.indexOf('data-secao="indice"')).matchAll(/href="#(equipamento-eq\d+)"/g)].map((m) => m[1]);
    expect(new Set(links).size).toBe(18);
    for (const l of links) expect(h).toContain(`id="${l}"`);
    expect(topoDaOs(montarRelatorioOs(grande(), null), tudo).indice!.map((g) => [g.setor, g.linhas.length])).toEqual([["Bloco A", 9], ["Bloco B", 9]]);
  });

  it("nada some de baixo: cada equipamento continua com o formulário", () => {
    expect(h.split("resposta 5").length - 1).toBe(18);
  });

  it("em inglês e espanhol", () => {
    expect(texto(pagina(grande(), { idioma: "en" }))).not.toContain("Fora do normal");
    expect(texto(pagina(grande(), { idioma: "es" }))).not.toContain("Para decidir");
  });
});

describe("a OS que não é grande", () => {
  it("um equipamento normal: sem índice, sem contagem e sem os quadros", () => {
    const h = pagina(os([atividade("1", [{ n: 1 }])]));
    for (const m of ['data-secao="indice"', "data-contagem-situacao", 'data-secao="foraDoNormal"']) expect(h).not.toContain(m);
  });

  it("um equipamento em atenção: o quadro aparece, o índice não", () => {
    const h = pagina(os([atividade("1", [{ n: 1, sit: "COM_RESTRICAO", obs: "Dreno entupido." }])]));
    expect(h).toContain("data-fora-do-normal");
    expect(h).not.toContain('data-secao="indice"');
  });

  it("sem equipamento: nada do alto novo", () => {
    const t = topoDaOs(montarRelatorioOs(os([atividade("1", [])]), null), tudo);
    expect(t).toMatchObject({ contagem: [], foraDoNormal: [], decidir: [], indice: null });
  });

  it("o mesmo equipamento em duas visitas entra uma vez no índice", () => {
    const t = topoDaOs(montarRelatorioOs(os([atividade("1", [{ n: 1 }, { n: 2 }]), atividade("2", [{ n: 1 }], "2026-12-21T11:00:00Z")]), null), tudo);
    expect(t.indice!.flatMap((g) => g.linhas.map((l) => l.id)).sort()).toEqual(["eq1", "eq2"]);
  });

  it("a situação desligada em Impressão da OS não volta pelo alto", () => {
    const h = pagina(grande(), { desligar: ["situacaoEquipamento"] });
    expect(h).not.toContain("data-contagem-situacao");
    expect(h).not.toContain("Compressor não parte.</span>");
    expect(h).toContain('data-secao="indice"');
  });
});
