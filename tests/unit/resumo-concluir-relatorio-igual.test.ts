/**
 * O resumo do Concluir (app do técnico) passou a usar a montagem do resumo do RELATÓRIO (um jeito só). Este teste
 * prova que o relatório sai IGUAL ao de antes: o mesmo cenário (2 blocos, várias salas, atenção pelo checklist,
 * medição fora, parado informado com o que precisa, normal, sem sala, sem setor, a seção da situação desligada e um
 * setor só) e a saída do montarConteudoAtividade fixada como era no master (linhas, grupos, contagem, ordem dos
 * blocos e a situação na etiqueta de cada bloco).
 */
import { describe, expect, it } from "vitest";
import { montarConteudoAtividade, type EntradaConteudoAtividade } from "@/lib/relatorio-os/conteudo-atividade";
import { mesclarConfigRelatorio } from "@/lib/relatorio-os/config";
import type { BlocoEquipamento } from "@/lib/relatorio-os/dados";

const item = (texto: string, x: Partial<BlocoEquipamento["checklistTipo"][number]["itens"][number]> = {}) =>
  ({ texto, status: "OK" as const, observacao: null, medicao: null, audio: false, ...x });
const bloco = (id: string, principal: string | null, complemento: string | null, x: Partial<BlocoEquipamento> = {}): BlocoEquipamento => ({
  id, local: { principal, complemento, unidade: "Sede" }, titulo: `Split ${id}`, descricao: "Split Hi-Wall — 12.000 BTU/h",
  fabricante: "Agratto ECS12", tag: null, numeroSerie: null, checklist: [], observacoes: [], fotos: [],
  resumoChecklist: { ok: 1, atencao: 0, naoSeAplica: 0, medicoes: 0 },
  checklistTipo: [{ atividade: "Vistoria", itens: [item("Filtro"), item("Dreno")] }],
  ...x,
});

const BLOCOS: BlocoEquipamento[] = [
  bloco("a1", "Sala 101", "Bloco A", { tag: "0042" }),
  bloco("a2", "Sala 102", "Bloco A", {
    checklistTipo: [{ atividade: "Vistoria", itens: [item("Filtro", { status: "ATENCAO", observacao: "Filtro muito sujo" }), item("Dreno", { status: "ATENCAO" })] }],
    observacoes: ["Cliente avisado."],
  }),
  bloco("a3", "Sala 103", "Bloco A", { numeroSerie: "SN-9", situacao: "PARADO", necessidade: "Troca do compressor" }),
  bloco("b1", "Sala 201", "Bloco B", {
    checklistTipo: [{ atividade: "Vistoria", itens: [item("Corrente", { status: null, medicao: { valor: 9, unidade: "A", fora: true } })] }],
  }),
  bloco("b2", "Sala 202", "Bloco B", { situacao: "FUNCIONANDO", necessidade: "  " }),
  // sem sala (o setor subiu para a sala) e sem nada (sala null)
  bloco("c1", "Bloco Administrativo", null),
  bloco("c2", null, null, { titulo: "Split da portaria" }),
];

const entrada = (x: Partial<EntradaConteudoAtividade> = {}): EntradaConteudoAtividade => ({
  tipoOs: { nome: "Vistoria técnica", modeloRelatorio: "VISTORIA" },
  atividade: { observacao: "Vistoria feita." },
  cliente: { cpfCnpj: "45.723.174/0001-10" },
  unidade: { nome: "Sede" },
  blocos: BLOCOS, totalDaLocalizacao: 12,
  ...x,
});

/** O que o resumo do relatório mostra (a página e o PDF leem só isto do conteúdo) */
const resumo = (x: Partial<EntradaConteudoAtividade> = {}) => {
  const c = montarConteudoAtividade(entrada(x));
  return {
    contagem: c.contagem, escopo: c.escopo, mostrarSituacao: c.mostrarSituacao,
    grupos: c.grupos.map((g) => ({ setor: g.setor, linhas: g.linhas.map((l) => l.id) })),
    linhas: c.linhas.map((l) => [l.id, l.sala, l.setor, l.equipamento, l.situacao, l.encontrado, l.precisa, l.defeito]),
    blocos: c.blocos.map((b) => [b.id, b.situacao ?? null, b.necessidade ?? null]),
  };
};

describe("o relatório sai igual ao de antes (resumo do topo e ordem dos blocos)", () => {
  it("2 blocos, várias salas: atenção, medição fora, parado, normal, sem sala e sem setor", () => {
    expect(resumo()).toMatchInlineSnapshot(`
      {
        "blocos": [
          [
            "a3",
            "PARADO",
            "Troca do compressor",
          ],
          [
            "a2",
            "COM_RESTRICAO",
            null,
          ],
          [
            "a1",
            "FUNCIONANDO",
            null,
          ],
          [
            "b1",
            "COM_RESTRICAO",
            null,
          ],
          [
            "b2",
            "FUNCIONANDO",
            "  ",
          ],
          [
            "c1",
            "FUNCIONANDO",
            null,
          ],
          [
            "c2",
            "FUNCIONANDO",
            null,
          ],
        ],
        "contagem": "7 equipamentos vistoriados · 3 com defeito · 1 parado",
        "escopo": "Atendidos 7 de 12 equipamentos da localização",
        "grupos": [
          {
            "linhas": [
              "a3",
              "a2",
              "a1",
            ],
            "setor": "Bloco A",
          },
          {
            "linhas": [
              "b1",
              "b2",
            ],
            "setor": "Bloco B",
          },
          {
            "linhas": [
              "c1",
              "c2",
            ],
            "setor": null,
          },
        ],
        "linhas": [
          [
            "a3",
            "Sala 103",
            "Bloco A",
            "Split Hi-Wall 12.000 BTU/h · Agratto ECS12 · S/N SN-9",
            "PARADO",
            [],
            "Troca do compressor",
            true,
          ],
          [
            "a2",
            "Sala 102",
            "Bloco A",
            "Split Hi-Wall 12.000 BTU/h · Agratto ECS12",
            "COM_RESTRICAO",
            [
              "Filtro muito sujo",
              "Dreno",
              "Cliente avisado.",
            ],
            null,
            true,
          ],
          [
            "a1",
            "Sala 101",
            "Bloco A",
            "Split Hi-Wall 12.000 BTU/h · Agratto ECS12 · TAG 0042",
            "FUNCIONANDO",
            [],
            null,
            false,
          ],
          [
            "b1",
            "Sala 201",
            "Bloco B",
            "Split Hi-Wall 12.000 BTU/h · Agratto ECS12",
            "COM_RESTRICAO",
            [
              "Corrente fora do esperado",
            ],
            null,
            true,
          ],
          [
            "b2",
            "Sala 202",
            "Bloco B",
            "Split Hi-Wall 12.000 BTU/h · Agratto ECS12",
            "FUNCIONANDO",
            [],
            null,
            false,
          ],
          [
            "c1",
            "Bloco Administrativo",
            null,
            "Split Hi-Wall 12.000 BTU/h · Agratto ECS12",
            "FUNCIONANDO",
            [],
            null,
            false,
          ],
          [
            "c2",
            null,
            null,
            "Split Hi-Wall 12.000 BTU/h · Agratto ECS12",
            "FUNCIONANDO",
            [],
            null,
            false,
          ],
        ],
        "mostrarSituacao": true,
      }
    `);
  });

  it("a seção da situação desligada: sem a situação, sem o que precisa e sem o 'com defeito'", () => {
    const config = mesclarConfigRelatorio({ situacaoEquipamento: { cliente: false } });
    expect(resumo({ config })).toMatchInlineSnapshot(`
      {
        "blocos": [
          [
            "a3",
            null,
            null,
          ],
          [
            "a2",
            null,
            null,
          ],
          [
            "a1",
            null,
            null,
          ],
          [
            "b1",
            null,
            null,
          ],
          [
            "b2",
            null,
            null,
          ],
          [
            "c1",
            null,
            null,
          ],
          [
            "c2",
            null,
            null,
          ],
        ],
        "contagem": "7 equipamentos vistoriados",
        "escopo": "Atendidos 7 de 12 equipamentos da localização",
        "grupos": [
          {
            "linhas": [
              "a3",
              "a2",
              "a1",
            ],
            "setor": "Bloco A",
          },
          {
            "linhas": [
              "b1",
              "b2",
            ],
            "setor": "Bloco B",
          },
          {
            "linhas": [
              "c1",
              "c2",
            ],
            "setor": null,
          },
        ],
        "linhas": [
          [
            "a3",
            "Sala 103",
            "Bloco A",
            "Split Hi-Wall 12.000 BTU/h · Agratto ECS12 · S/N SN-9",
            null,
            [],
            null,
            true,
          ],
          [
            "a2",
            "Sala 102",
            "Bloco A",
            "Split Hi-Wall 12.000 BTU/h · Agratto ECS12",
            null,
            [
              "Filtro muito sujo",
              "Dreno",
              "Cliente avisado.",
            ],
            null,
            true,
          ],
          [
            "a1",
            "Sala 101",
            "Bloco A",
            "Split Hi-Wall 12.000 BTU/h · Agratto ECS12 · TAG 0042",
            null,
            [],
            null,
            false,
          ],
          [
            "b1",
            "Sala 201",
            "Bloco B",
            "Split Hi-Wall 12.000 BTU/h · Agratto ECS12",
            null,
            [
              "Corrente fora do esperado",
            ],
            null,
            true,
          ],
          [
            "b2",
            "Sala 202",
            "Bloco B",
            "Split Hi-Wall 12.000 BTU/h · Agratto ECS12",
            null,
            [],
            null,
            false,
          ],
          [
            "c1",
            "Bloco Administrativo",
            null,
            "Split Hi-Wall 12.000 BTU/h · Agratto ECS12",
            null,
            [],
            null,
            false,
          ],
          [
            "c2",
            null,
            null,
            "Split Hi-Wall 12.000 BTU/h · Agratto ECS12",
            null,
            [],
            null,
            false,
          ],
        ],
        "mostrarSituacao": false,
      }
    `);
  });

  it("um setor só (um grupo sem título) e sem modelo (atendidos)", () => {
    expect(resumo({ tipoOs: { nome: "Corretiva", modeloRelatorio: null }, blocos: BLOCOS.filter((b) => b.local.complemento === "Bloco A") })).toMatchInlineSnapshot(`
      {
        "blocos": [
          [
            "a3",
            "PARADO",
            "Troca do compressor",
          ],
          [
            "a2",
            "COM_RESTRICAO",
            null,
          ],
          [
            "a1",
            "FUNCIONANDO",
            null,
          ],
        ],
        "contagem": "3 equipamentos atendidos · 2 com defeito · 1 parado",
        "escopo": "Atendidos 3 de 12 equipamentos da localização",
        "grupos": [
          {
            "linhas": [
              "a3",
              "a2",
              "a1",
            ],
            "setor": null,
          },
        ],
        "linhas": [
          [
            "a3",
            "Sala 103",
            "Bloco A",
            "Split Hi-Wall 12.000 BTU/h · Agratto ECS12 · S/N SN-9",
            "PARADO",
            [],
            "Troca do compressor",
            true,
          ],
          [
            "a2",
            "Sala 102",
            "Bloco A",
            "Split Hi-Wall 12.000 BTU/h · Agratto ECS12",
            "COM_RESTRICAO",
            [
              "Filtro muito sujo",
              "Dreno",
              "Cliente avisado.",
            ],
            null,
            true,
          ],
          [
            "a1",
            "Sala 101",
            "Bloco A",
            "Split Hi-Wall 12.000 BTU/h · Agratto ECS12 · TAG 0042",
            "FUNCIONANDO",
            [],
            null,
            false,
          ],
        ],
        "mostrarSituacao": true,
      }
    `);
  });

  // A única diferença possível, de propósito: quando o TÉCNICO escreveu o nome do item na frente da observação
  // ("Dreno e bandeja: bandeja com lodo"), o nome repetido sai — a regra do próprio relatório ("sem o nome do item
  // repetido") que o resumo do app (T4) já seguia. Sem o nome na frente, o texto é o mesmo de antes.
  it("o nome do item repetido pelo técnico na frente da observação sai; o resto do texto fica igual", () => {
    const comNome = bloco("d1", "Sala 1", null, { checklistTipo: [{ atividade: "V", itens: [item("Dreno e bandeja", { status: "ATENCAO", observacao: "Dreno e bandeja: bandeja com lodo" })] }] });
    const semNome = bloco("d2", "Sala 2", null, { checklistTipo: [{ atividade: "V", itens: [item("Dreno e bandeja", { status: "ATENCAO", observacao: "Bandeja com lodo; dreno ok" })] }] });
    expect(montarConteudoAtividade(entrada({ blocos: [comNome, semNome] })).linhas.map((l) => l.encontrado)).toEqual([["bandeja com lodo"], ["Bandeja com lodo; dreno ok"]]);
  });

  it("sem nenhum atendido: tudo vazio", () => {
    expect(resumo({ blocos: [] })).toMatchInlineSnapshot(`
      {
        "blocos": [],
        "contagem": "",
        "escopo": null,
        "grupos": [],
        "linhas": [],
        "mostrarSituacao": false,
      }
    `);
  });
});
