/**
 * Relatório único, passo a2 (decisão do Edione, 21/12): cada atividade (visita) é uma seção do relatório da OS, com
 * o que aconteceu nela; e o relatório lê os formulários por uma interface (FormularioLido) que serve ao modelo
 * unificado de formulários. Item 2 da jornada: o relatório mostra o que o formulário da empresa tem, sem regra
 * especial para nenhum campo.
 */
import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { montarRelatorioOs, type OsParaRelatorio } from "@/lib/relatorio-os/dados";
import { CONFIG_RELATORIO_PADRAO, mesclarConfigRelatorio } from "@/lib/relatorio-os/config";
import {
  assinaturasDosFormularios, checklistDosFormularios, formulariosDasRespostas, fotosDosFormularios, type FormularioLido,
} from "@/lib/relatorio-os/formulario-lido";

const IMG = (x: string) => `data:image/png;base64,${x}`;
const campo = (label: string, tipo: string, ordem: number) => ({ label, tipo, ordem });
const equip = (id: string, nome: string) => ({ id, tipo: "AR_CONDICIONADO_SPLIT", marca: "Elgin", modelo: "Eco", numeroSerie: null, patrimonio: null, nome, capacidade: null, setor: null, localizacao: null });

const ativ = (id: string, titulo: string, eq: ReturnType<typeof equip>, extra: Partial<OsParaRelatorio["atividades"][number]> = {}) => ({
  id, titulo, status: "CONCLUIDA", criadoEm: new Date("2026-12-01T12:00:00Z"), dataAgendada: null, duracaoMin: null, observacao: null, resumo: null,
  relatorioTexto: `Feito na ${titulo}.`,
  respostas: [], equipamentos: [{ feito: true, equipamento: eq }], respostasEquipamento: [],
  ...extra,
}) as OsParaRelatorio["atividades"][number];

const os = (atividades: OsParaRelatorio["atividades"]): OsParaRelatorio => ({
  numero: "OS-77", status: "CONCLUIDA", descricao: "Preventiva", observacoes: null, criadoEm: new Date("2026-12-01T12:00:00Z"),
  dataInicio: null, dataConclusao: null, previsaoConclusao: null,
  empresa: { nome: "Clima Fictícia", cnpj: "12345678000190" } as OsParaRelatorio["empresa"],
  cliente: { nome: "Cliente Fictício", cpfCnpj: "1" } as OsParaRelatorio["cliente"],
  unidade: { nome: "Matriz", logradouro: null, numero: null, bairro: null, cidade: null, estado: null, cep: null } as OsParaRelatorio["unidade"],
  contrato: null, equipamento: null, atividades,
});

describe("FormularioLido: o relatório lê o formulário por uma interface", () => {
  const respostas = [
    { id: "r2", resposta: "12", arquivoUrl: null, campo: campo("Pressão de sucção", "NUMERO", 2), formulario: { nome: "Preventiva" }, formularioId: "f1" },
    { id: "r1", resposta: "SIM", arquivoUrl: null, campo: campo("Filtro limpo?", "SIM_NAO", 1), formulario: { nome: "Preventiva" }, formularioId: "f1" },
    { id: "r3", resposta: null, arquivoUrl: IMG("FOTO"), campo: campo("Foto do quadro", "FOTO", 3), formulario: { nome: "Preventiva" }, formularioId: "f1" },
    { id: "r4", resposta: null, arquivoUrl: IMG("ASS"), campo: campo("Assinatura do responsável", "ASSINATURA", 4), formulario: { nome: "Preventiva" }, formularioId: "f1" },
    { id: "r5", resposta: "  ", arquivoUrl: null, campo: campo("Em branco", "TEXTO", 5), formulario: { nome: "Preventiva" }, formularioId: "f1" },
  ];

  it("o adaptador de hoje monta um formulário por formulário (e por equipamento), com os campos e a origem da foto", () => {
    const fs = formulariosDasRespostas("a1", respostas, "ra");
    expect(fs).toHaveLength(1);
    expect(fs[0]).toMatchObject({ nome: "Preventiva", atividadeId: "a1", equipamentoId: null });
    expect(fs[0].campos.map((c) => c.rotulo)).toEqual(["Pressão de sucção", "Filtro limpo?", "Foto do quadro", "Assinatura do responsável", "Em branco"]);
    expect(fs[0].campos[2].ref).toBe("ra:r3");
    const doEquip = formulariosDasRespostas("a1", [{ ...respostas[0], equipamentoId: "e1" }, { ...respostas[1], equipamentoId: "e2" }], "re");
    expect(doEquip.map((f) => f.equipamentoId)).toEqual(["e1", "e2"]);
  });

  it("checklist na ordem dos campos, sem foto, assinatura nem resposta em branco; valor legível; nada especial por campo", () => {
    const g = checklistDosFormularios(formulariosDasRespostas("a1", respostas, "ra"), "Visita 1");
    expect(g).toEqual([{ formulario: "Preventiva", atividade: "Visita 1", itens: [
      { label: "Filtro limpo?", tipo: "SIM_NAO", valor: "Sim" },
      { label: "Pressão de sucção", tipo: "NUMERO", valor: "12" }, // o número como a empresa escreveu, sem unidade inventada
    ] }]);
    expect(fotosDosFormularios(formulariosDasRespostas("a1", respostas, "ra"))).toEqual([{ url: IMG("FOTO"), legenda: "Foto do quadro", ref: "ra:r3" }]);
    expect(assinaturasDosFormularios(formulariosDasRespostas("a1", respostas, "ra"))).toEqual([{ rotulo: "Assinatura do responsável", url: IMG("ASS"), nome: null }]);
  });

  it("o modelo novo só precisa entregar FormularioLido: o relatório funciona igual", () => {
    const novo: FormularioLido[] = [{ nome: "PMOC mensal", atividadeId: "a9", equipamentoId: null, campos: [
      { rotulo: "Corrente (A)", tipo: "NUMERO", ordem: 2, valor: "7,4", arquivoUrl: null },
      { rotulo: "Dreno", tipo: "TEXTO", ordem: 1, valor: "Desobstruído", arquivoUrl: null },
    ] }];
    expect(checklistDosFormularios(novo, "Mensal")[0].itens.map((i) => `${i.label}: ${i.valor}`)).toEqual(["Dreno: Desobstruído", "Corrente (A): 7,4"]);
  });

  it("sem regra fixa para medição (item 2): nada de psi, A ou °C no código do relatório", () => {
    for (const f of ["lib/relatorio-os/formulario-lido.ts", "lib/relatorio-os/dados.ts", "components/relatorio/relatorio-os-documento.tsx"]) {
      expect(readFileSync(f, "utf8"), f).not.toMatch(/["'`](psi|°C|ºC)["'`]/i);
    }
  });
});

describe("uma seção por atividade (visita)", () => {
  const eqA = equip("eqA", "Sala 01"), eqB = equip("eqB", "Sala 02");
  const dados = () => montarRelatorioOs(os([
    ativ("a1", "Visita de segunda", eqA, {
      respostasEquipamento: [{ id: "x1", equipamentoId: "eqA", resposta: "OK", arquivoUrl: null, campo: campo("Dreno", "TEXTO", 1), formulario: { nome: "Checklist do split" } }],
      respostas: [{ id: "y1", resposta: null, arquivoUrl: IMG("ASS1"), campo: campo("Assinatura do cliente", "ASSINATURA", 1), formulario: { nome: "Visita" } }],
    }),
    ativ("a2", "Visita de terça", eqB, {
      respostas: [{ id: "y2", resposta: "Sem pendência", arquivoUrl: null, campo: campo("Observação final", "TEXTO", 1), formulario: { nome: "Visita" } }],
    }),
  ]), null);

  it("cada visita tem o seu atendimento, os equipamentos atendidos nela, o formulário dela e a assinatura colhida nela", () => {
    const d = dados();
    expect(d.secoes.map((s) => [s.numero, s.atendimento.titulo, s.equipamentos.map((b) => b.id)])).toEqual([
      [1, "Visita de segunda", ["eqA"]],
      [2, "Visita de terça", ["eqB"]],
    ]);
    expect(d.secoes[0].equipamentos[0].checklist[0].itens[0]).toMatchObject({ label: "Dreno", valor: "OK" });
    expect(d.secoes[0].assinaturas.map((a) => a.url)).toEqual([IMG("ASS1")]);
    expect(d.secoes[1].assinaturas).toEqual([]);
    expect(d.secoes[1].geral.checklist[0].itens[0]).toMatchObject({ label: "Observação final", valor: "Sem pendência" });
    // o resumo da OS continua contando a OS inteira
    expect(d.resultado).toMatchObject({ atendidos: 2, atividades: 2, concluidas: 2 });
  });

  it("no documento: a seção de cada visita traz os blocos dela; as assinaturas saem uma vez, no bloco único do fim, com a visita", () => {
    const h = renderToStaticMarkup(createElement(RelatorioDoc(), { dados: dados(), config: CONFIG_RELATORIO_PADRAO }));
    const v1 = h.slice(h.indexOf('data-atividade-secao="1"'), h.indexOf('data-atividade-secao="2"'));
    const v2 = h.slice(h.indexOf('data-atividade-secao="2"'), h.indexOf('data-secao="assinaturas"'));
    expect(v1).toContain('data-equipamento="eqA"');
    expect(v1).not.toContain('data-equipamento="eqB"');
    expect(v1).not.toContain(IMG("ASS1"));
    const fim = h.slice(h.indexOf('data-secao="assinaturas"'));
    expect(fim).toContain(IMG("ASS1"));
    expect(fim).toContain("Atividade 1");
    expect(v2).toContain('data-equipamento="eqB"');
    expect(v2).toContain("Sem pendência");
    expect(h.split(IMG("ASS1")).length - 1).toBe(1);
    // sem as seções antigas soltas
    expect(h).not.toContain('data-secao="equipamentos"');
    expect(h).not.toContain('data-secao="checklistGeral"');
  });

  it("passo (b): com a OS aberta, só a visita concluída vira seção (com o número dela); o que está numa visita por fazer não é 'não atendido'", () => {
    const d = montarRelatorioOs({ ...os([
      ativ("a1", "Visita de segunda", eqA, { status: "AGENDADA", equipamentos: [{ feito: false, equipamento: eqA }] }),
      ativ("a2", "Visita de terça", eqB),
    ]), status: "EM_ANDAMENTO" }, null);
    expect(d.secoes.map((s) => [s.numero, s.atendimento.titulo, s.equipamentos.map((b) => b.id)])).toEqual([[2, "Visita de terça", ["eqB"]]]);
    expect(d.naoAtendidos).toEqual([]);
    // o que ficou sem atender numa visita JÁ concluída aparece (é o que aconteceu)
    const eqC = equip("eqC", "Sala 03");
    const parcial = montarRelatorioOs({ ...os([
      ativ("a1", "Visita de segunda", eqA, { status: "AGENDADA", equipamentos: [{ feito: false, equipamento: eqA }] }),
      ativ("a2", "Visita de terça", eqB, { equipamentos: [{ feito: true, equipamento: eqB }, { feito: false, equipamento: eqC }] }),
    ]), status: "EM_ANDAMENTO" }, null);
    expect(parcial.naoAtendidos.map((e) => e.id)).toEqual(["eqC"]);
    const h = renderToStaticMarkup(createElement(RelatorioDoc(), { dados: d, config: CONFIG_RELATORIO_PADRAO }));
    expect(h).not.toContain('data-atividade-secao="1"');
    expect(h).toContain('data-atividade-secao="2"');
    expect(h).not.toContain('data-secao="naoAtendidos"');
    // concluída a OS, a que não atendeu ninguém volta como "não atendido" (como sempre foi)
    const fim = montarRelatorioOs(os([
      ativ("a1", "Visita de segunda", eqA, { status: "CANCELADA", equipamentos: [{ feito: false, equipamento: eqA }] }),
      ativ("a2", "Visita de terça", eqB),
    ]), null);
    expect(fim.secoes.map((s) => s.numero)).toEqual([1, 2]);
    expect(fim.naoAtendidos.map((e) => e.id)).toEqual(["eqA"]);
  });

  it("a configuração continua mandando dentro da seção: assinaturas desligadas, a da visita não sai", () => {
    const config = mesclarConfigRelatorio({ assinaturas: { ativo: false, cliente: false } });
    const h = renderToStaticMarkup(createElement(RelatorioDoc(), { dados: dados(), config }));
    expect(h).not.toContain(IMG("ASS1"));
    expect(h).toContain('data-atividade-secao="2"');
  });
});

describe("no link, no escritório e no PDF as fotos das seções vão pela rota", () => {
  it("linkarDocumento reescreve as fotos dos blocos, dos adicionais e do formulário de cada seção", async () => {
    const { linkarDocumento } = await import("@/lib/relatorio-os/foto-link");
    const foto = (ref: string) => ({ url: "", legenda: "x", ref });
    const d = linkarDocumento({ secoes: [{ equipamentos: [{ fotos: [foto("fa:1")] }], adicionais: [{ fotos: [foto("ax:2")] }], geral: { checklist: [], fotos: [foto("ra:3")] } }] }, { base: "/relatorio/os/tok/foto" });
    const s = d.secoes[0];
    expect(s.equipamentos[0].fotos[0].url).toBe("/relatorio/os/tok/foto/fa.1?tam=mini");
    expect(s.adicionais[0].fotos[0].url).toBe("/relatorio/os/tok/foto/ax.2?tam=mini");
    expect(s.geral.fotos[0]).toMatchObject({ url: "/relatorio/os/tok/foto/ra.3?tam=mini", urlCheia: "/relatorio/os/tok/foto/ra.3?tam=cheia" });
  });
});

// import tardio do documento (React no servidor)
import { RelatorioOsDocumento } from "@/components/relatorio/relatorio-os-documento";
const RelatorioDoc = () => RelatorioOsDocumento;
