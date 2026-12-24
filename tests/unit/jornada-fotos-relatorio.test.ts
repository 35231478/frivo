/**
 * Jornada do cliente (QA, 20/12, OS com 18 equipamentos): no link do relatório (/relatorio/os/<token>) cada equipamento
 * mostrava 3 itens do formulário e o "Ver mais"; as fotos de antes e depois ficavam DENTRO do recolhido, e o cliente
 * só as via abrindo os 18 "Ver mais". E, no iPhone, o nome da faixa de fotos de um item longo saía cortado
 * ("LIMPEZA DA SERPENTINA...").
 */
import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { montarRelatorioOs, type AtividadeParaBlocos, type OsParaRelatorio } from "@/lib/relatorio-os/dados";
import { BlocoEquip } from "@/components/relatorio/relatorio-os-documento";
import { FotosRelatorio } from "@/components/relatorio/fotos-relatorio";

const A = { id: "eqA", tipo: "AR_CONDICIONADO_SPLIT", marca: "Gree", modelo: "G-Top", numeroSerie: null, patrimonio: null, nome: null, capacidade: null, setor: "Bloco 01", localizacao: "Sala 03", tipoEquipamento: null };
const respostas = ["Filtro", "Dreno", "Serpentina", "Gás", "Corrente"].map((l, i) => ({
  equipamentoId: "eqA", resposta: `resposta ${i + 1}`, campo: { label: l, tipo: "TEXTO", ordem: i }, formulario: { nome: "Higienização" },
})) as unknown as AtividadeParaBlocos["respostasEquipamento"];
const ativ: AtividadeParaBlocos = {
  id: "a1", titulo: "Higienização Química", status: "CONCLUIDA", criadoEm: new Date("2026-12-20T11:00:00Z"), dataAgendada: null, duracaoMin: null,
  observacao: null, resumo: null, respostas: [], equipamentos: [{ feito: true, equipamento: A }], respostasEquipamento: respostas,
};
const os = {
  numero: "OS-1288", status: "CONCLUIDA", descricao: "Higienização", observacoes: null,
  criadoEm: new Date("2026-12-20T11:00:00Z"), dataInicio: null, dataConclusao: new Date("2026-12-20T18:00:00Z"), previsaoConclusao: null,
  empresa: { nome: "Polar", nomeFantasia: null, cnpj: "11222333000181", email: null, telefone: null, logo: null },
  cliente: { nome: "Colégio Novo Horizonte", nomeFantasia: null, cpfCnpj: "12345678000199" },
  unidade: { nome: "Colégio Estadual", logradouro: null, numero: null, bairro: null, cidade: null, estado: null, cep: null },
  contrato: null, equipamento: null, atividades: [ativ], itensOrcamento: [],
} as unknown as OsParaRelatorio;
const bloco = () => {
  const b = montarRelatorioOs(os, null).equipamentos[0];
  return { ...b, fotos: [
    { url: "/f/antes.jpg", legenda: "", momento: "ANTES" as const },
    { url: "/f/depois.jpg", legenda: "", momento: "DEPOIS" as const },
    { url: "/f/serp.jpg", legenda: "", item: "Limpeza da serpentina evaporadora" },
  ] };
};
const html = (recolher: boolean) => renderToStaticMarkup(createElement(BlocoEquip, { b: bloco(), checklist: true, fotos: true, modo: recolher ? "verMais" : "aberto" }));

describe("Jornada 20/12: fotos no link do relatório", () => {
  it("com o Ver mais, as fotos ficam de fora (visíveis); só o resto do formulário fica recolhido", () => {
    const h = html(true);
    expect(h).toContain("data-ver-mais-conteudo");
    const fim = h.indexOf("</div>", h.indexOf("data-ver-mais-conteudo"));
    const recolhido = h.slice(h.indexOf("data-ver-mais-conteudo"), h.lastIndexOf("data-fotos"));
    expect(recolhido).toContain("Gás"); // o 4º item continua no Ver mais
    expect(recolhido).not.toContain("/f/antes.jpg");
    expect(h.lastIndexOf("data-fotos")).toBeGreaterThan(fim);
    expect(h).toContain("/f/antes.jpg");
    expect(h).toContain("/f/depois.jpg");
    // o papel continua igual: formulário inteiro e depois as fotos
    const papel = html(false);
    expect(papel).not.toContain("data-ver-mais");
    expect(papel.indexOf("Corrente")).toBeLessThan(papel.indexOf("/f/antes.jpg"));
  });

  it("o nome da faixa sai inteiro (sem 'SERPENTINA...'): ocupa a linha toda em cima das fotos dela, sem corte", () => {
    const h = renderToStaticMarkup(createElement(FotosRelatorio, { fotos: bloco().fotos }));
    expect(h).toMatch(/class="col-span-full [^"]*break-words[^"]*" data-titulo-faixa-linha/);
    expect(h).not.toMatch(/line-clamp|truncate/);
    expect(h).toContain("Limpeza da serpentina evaporadora");
  });
});
