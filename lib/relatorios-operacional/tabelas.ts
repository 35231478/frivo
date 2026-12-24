/**
 * RELATÓRIOS DO OPERACIONAL: o Exportar (PDF, planilha e CSV) de cada aba e da lista de um número, no modelo comum dos
 * relatórios (lib/relatorios/tabela). Puro: monta as seções do que a tela já leu.
 */
import type { RelatorioTabela, SecaoTabela } from "@/lib/relatorios/tabela";
import { formatarData, formatarMoeda, LABELS_STATUS_ORCAMENTO, LABELS_STATUS_OS } from "@/lib/utils";
import { lerPrazo, lerSituacaoPrazo, medidos, percentualCumprimento, PRAZOS, SEM_PRAZO_DEFINIDO, ROTULO_RECORTE_SITUACAO, ROTULO_SITUACAO_PRAZO, SEM_MOTIVO, SITUACOES_PRAZO, type LinhaCumprimento, type PrazoRelatado } from "@/lib/prazos/cumprimento";
import { rotuloMotivoAtraso } from "@/lib/os/prazo-execucao";
import { CARTOES_ATIVIDADES, ehListaDespesa, ehListaOrcamento, ehListaOs, ehListaVeiculo, ROTULO_CARTAO, textoHorasMin, type AbaRelatorio, type ListaDespesa, type ListaOrcamento, type ListaOs, type ListaVeiculo, type SituacaoDespesa, type RecorteLista } from "./abas";
import { ROTULO_SITUACAO_RELATORIO } from "./atividades";
import { ROTULO_SITUACAO as ROTULO_SITUACAO_PMOC } from "@/lib/pmoc-cumprimento";
import { lerSituacaoPmoc, ROTULO_PMOC, SITUACOES_PMOC } from "./climatizacao";
import type { LinhaPmocRelatorio, LinhaRetornoRelatorio, PainelClimatizacao } from "./climatizacao-server";
import type { LinhaDespesaRelatorio, PainelDespesasNaTela } from "./despesas-server";
import type { LinhaFormulario, PainelFormularios, PainelPontuacao } from "./formularios-server";
import type { PainelMapa } from "./mapa-server";
import type { NomesRelatorio } from "./opcoes-server";
import type { LinhaOrcamentoRelatorio, PainelOrcamentos } from "./orcamentos-server";
import type { LinhaOsRelatorio, PainelOrdens } from "./ordens-server";
import type { PainelPrazos } from "./prazos-server";
import type { LinhaAvaliacao, ListaDoNumero, PainelAtividades, PainelAvaliacoes, PainelColaboradores, SerieGrafico } from "./servidor";
import { GRUPOS_CUSTO_VEICULO, ROTULO_CUSTO_VEICULO } from "./custo-veiculo";
import type { LinhaCustoRelatorio, PainelCustos } from "./veiculos-custo-server";
import type { LinhaUsoRelatorio, LinhaVeiculoRelatorio, PainelVeiculos } from "./veiculos-server";

const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
/** "2026-12-20" → "20/12/2026"; "2026-12" → "dez/2026" */
export const textoPonto = (c: string) => (c.length === 7 ? `${MESES[Number(c.slice(5)) - 1]}/${c.slice(0, 4)}` : c.split("-").reverse().join("/"));

const duas = (n: number | null) => (n === null ? null : Math.round(n * 100) / 100);
/** Horas com uma casa não fecham a soma: a planilha leva duas */
const horas = (h: number | null) => (h === null ? null : Math.round(h * 100) / 100);
const VAZIO = "Nenhum dado no período.";

const secaoSerie = (titulo: string, coluna: string, s: SerieGrafico): SecaoTabela => ({
  titulo, vazio: VAZIO, larguraPrimeiraPdf: 90, colunas: [{ titulo: s.porMes ? "Mês" : "Dia", largura: 14 }, { titulo: coluna, tipo: "numero" }],
  // O dia sem avaliação não tem média: não vira linha
  linhas: s.pontos.flatMap((p) => (p.valor === null ? [] : [{ celulas: [textoPonto(p.chave), duas(p.valor)] }])),
});

export function secoesAtividades(p: PainelAtividades): SecaoTabela[] {
  const total = p.porTipo.reduce((s, t) => s + t.quantas, 0);
  return [
    {
      titulo: "Atividades por situação", colunas: [{ titulo: "Situação" }, { titulo: "Atividades", tipo: "numero" }],
      linhas: CARTOES_ATIVIDADES.map((c) => ({ celulas: [c === "pendentes" ? `${ROTULO_CARTAO[c]} (todo o período)` : ROTULO_CARTAO[c], p.cartoes[c]] })),
    },
    secaoSerie("Atividades concluídas", "Concluídas", p.concluidas),
    {
      titulo: "Por tipo de OS", vazio: VAZIO, colunas: [{ titulo: "Tipo de OS" }, { titulo: "Atividades", tipo: "numero" }, { titulo: "% do total", tipo: "percentual" }],
      linhas: total ? [
        ...p.porTipo.map((t) => ({ celulas: [t.nome, t.quantas, Math.round((t.quantas / total) * 1000) / 10] })),
        { celulas: ["Total", total, 100], estilo: "total" as const },
      ] : [],
    },
    secaoSerie("Média de avaliação", "Média", p.media),
  ];
}

const COLUNAS_AVALIACAO = [
  { titulo: "OS", largura: 16 }, { titulo: "Cliente", largura: 34 }, { titulo: "Nota", tipo: "numero" as const, largura: 8 }, { titulo: "Data", largura: 14 },
  { titulo: "Colaboradores", largura: 34 }, { titulo: "Comentário", largura: 60 },
];
const linhaAvaliacao = (l: LinhaAvaliacao) => ({ celulas: [l.numero, l.cliente, l.nota, l.confirmadoEm ? formatarData(l.confirmadoEm) : "", l.colaboradores.join(", "), l.comentario ?? ""] });

export function secoesAvaliacoes(p: PainelAvaliacoes): SecaoTabela[] {
  return [
    {
      titulo: "Avaliações por nota", colunas: [{ titulo: "Nota" }, { titulo: "Avaliações", tipo: "numero" }],
      linhas: [
        ...[5, 4, 3, 2, 1].map((n) => ({ celulas: [String(n), p.porNota[n]] })),
        { celulas: ["Total", p.total], estilo: "total" as const }, { celulas: ["Média", duas(p.media)], estilo: "total" as const },
      ],
    },
    secaoSerie("Avaliações no período", "Média", p.serie),
    { titulo: "Melhores avaliações", vazio: VAZIO, larguraPrimeiraPdf: 80, colunas: COLUNAS_AVALIACAO, linhas: p.melhores.map(linhaAvaliacao) },
    { titulo: "Piores avaliações", vazio: VAZIO, larguraPrimeiraPdf: 80, colunas: COLUNAS_AVALIACAO, linhas: p.piores.map(linhaAvaliacao) },
  ];
}

export function secoesColaboradores(p: PainelColaboradores): SecaoTabela[] {
  return [{
    titulo: "Colaboradores", vazio: VAZIO,
    colunas: [
      { titulo: "Nome" }, { titulo: "Média de avaliação", tipo: "numero" }, { titulo: "Avaliações", tipo: "numero" },
      { titulo: "Atividades concluídas", tipo: "numero" }, { titulo: "OS atendidas", tipo: "numero" }, { titulo: "Tempo das atividades" }, { titulo: "Tempo em horas", tipo: "numero" },
    ],
    linhas: p.linhas.map((l) => ({ celulas: [l.nome, l.media, l.avaliacoes, l.atividades, l.ordens, textoHorasMin(l.horas), horas(l.horas)] })),
  }];
}

/** O resumo das respostas de um formulário (o PDF): uma linha por opção, ou a média, o menor e o maior */
export function secoesFormularios(p: PainelFormularios): SecaoTabela[] {
  const a = p.aberto;
  return [
    {
      titulo: "Formulários", vazio: VAZIO, colunas: [{ titulo: "Formulário" }, { titulo: "Respondidos", tipo: "numero" }],
      linhas: p.forms.length ? [...p.forms.map((f) => ({ celulas: [f.nome, f.respondidos] })), { celulas: ["Total", p.total], estilo: "total" as const }] : [],
    },
    ...(a ? [{
      titulo: `Respostas: ${a.nome}`, vazio: VAZIO, colunas: [{ titulo: "Pergunta", largura: 60 }, { titulo: "Quantidade", tipo: "numero" as const }, { titulo: "% das respostas", tipo: "percentual" as const }],
      linhas: a.perguntas.flatMap((q) => [
        { celulas: [q.ativa ? q.texto : `${q.texto} (versão anterior)`, q.respostas, null], estilo: "secao" as const },
        ...q.opcoes.map((o) => ({ celulas: [o.valor, o.quantas, q.respostas ? Math.round((o.quantas / q.respostas) * 1000) / 10 : 0], nivel: 1 })),
        ...(q.numeros ? ([["Média", q.numeros.media], ["Menor", q.numeros.menor], ["Maior", q.numeros.maior]] as const).map(([r, v]) => ({ celulas: [r, duas(v), null], nivel: 1 })) : []),
      ]),
    }] : []),
  ];
}

const COLUNAS_FORMULARIO = [
  { titulo: "OS", largura: 16 }, { titulo: "Cliente", largura: 34 }, { titulo: "Equipamento", largura: 34 }, { titulo: "Colaborador", largura: 28 }, { titulo: "Data", largura: 18 },
];
const celulasFormulario = (l: LinhaFormulario) => [l.numero, l.cliente, l.equipamento ?? "", l.colaborador ?? "", formatarData(l.em, "dd/MM/yyyy HH:mm")];

/** As respostas na planilha: uma linha por formulário respondido e uma coluna por pergunta */
export const secaoRespostas = (r: { perguntas: string[]; linhas: { base: LinhaFormulario; respostas: string[] }[] }): SecaoTabela => ({
  titulo: "Respostas", vazio: VAZIO, colunas: [...COLUNAS_FORMULARIO, ...r.perguntas.map((titulo) => ({ titulo, largura: 28 }))],
  linhas: r.linhas.map((l) => ({ celulas: [...celulasFormulario(l.base), ...l.respostas] })),
});

export function secoesPontuacao(p: PainelPontuacao): SecaoTabela[] {
  return [{
    titulo: "Classificação geral", vazio: VAZIO, larguraPrimeiraPdf: 60,
    colunas: [{ titulo: "Posição", largura: 10 }, { titulo: "Colaborador", largura: 34 }, { titulo: "Formulários", tipo: "numero" }, { titulo: "Pontos", tipo: "numero" }, { titulo: "Máximo", tipo: "numero" }, { titulo: "Pontuação", tipo: "percentual" }],
    linhas: p.linhas.map((l) => ({ celulas: [`${l.posicao}º`, l.nome, l.formularios, l.pontos, l.maximo, l.percentual] })),
  }];
}

export function secoesMapa(p: PainelMapa): SecaoTabela[] {
  return [{
    titulo: "Atividades por local", vazio: VAZIO, colunas: [{ titulo: "Cliente", largura: 34 }, { titulo: "Local", largura: 34 }, { titulo: "Cidade", largura: 22 }, { titulo: "Atividades", tipo: "numero" }],
    linhas: p.total ? [
      ...p.locais.map((l) => ({ celulas: [l.cliente, l.local, l.cidade ?? "", l.quantas] })),
      ...(p.semEndereco ? [{ celulas: ["Sem endereço no mapa", "", "", p.semEndereco] }] : []),
      { celulas: ["Total", "", "", p.total], estilo: "total" as const },
    ] : [],
  }];
}

/** Duas séries do mesmo gráfico, uma coluna para cada */
const secaoDuasSeries = (titulo: string, tipo: "numero" | "valor", a: { nome: string; serie: SerieGrafico }, b: { nome: string; serie: SerieGrafico }): SecaoTabela => ({
  titulo, vazio: VAZIO, larguraPrimeiraPdf: 90, colunas: [{ titulo: a.serie.porMes ? "Mês" : "Dia", largura: 14 }, { titulo: a.nome, tipo }, { titulo: b.nome, tipo }],
  linhas: a.serie.pontos.map((p, i) => ({ celulas: [textoPonto(p.chave), p.valor ?? 0, b.serie.pontos[i].valor ?? 0] })),
});

export function secoesOrcamentos(p: PainelOrcamentos): SecaoTabela[] {
  return [
    {
      titulo: "Orçamentos no período", colunas: [{ titulo: "" }, { titulo: "Orçamentos", tipo: "numero" }, { titulo: "Valor (R$)", tipo: "valor" }],
      linhas: ([["Total aprovado", p.aprovados], ["Total recusado", p.recusados], ["Produtos vendidos", p.produtos], ["Serviços vendidos", p.servicos]] as const).map(([r, v]) => ({ celulas: [r, v.quantos, v.valor] })),
    },
    secaoDuasSeries("Aprovados e recusados (R$)", "valor", { nome: "Aprovados", serie: p.serieAprovados }, { nome: "Recusados", serie: p.serieRecusados }),
  ];
}

export function secoesOrdens(p: PainelOrdens): SecaoTabela[] {
  return [
    {
      titulo: "Ordens de serviço", colunas: [{ titulo: "" }, { titulo: "OS", tipo: "numero" }],
      linhas: [{ celulas: ["Abertas no período", p.abertas] }, { celulas: ["Concluídas no período", p.concluidas] }, { celulas: ["Atrasadas (agora)", p.atrasadas] }],
    },
    {
      titulo: "Distribuição por tipo", vazio: VAZIO, colunas: [{ titulo: "Tipo de OS" }, { titulo: "OS abertas", tipo: "numero" }, { titulo: "% do total", tipo: "percentual" }],
      linhas: p.abertas ? [
        ...p.porTipo.map((t) => ({ celulas: [t.nome, t.quantas, Math.round((t.quantas / p.abertas) * 1000) / 10] })),
        { celulas: ["Total", p.abertas, 100], estilo: "total" as const },
      ] : [],
    },
    secaoDuasSeries("Desempenho", "numero", { nome: "Abertas", serie: p.serieAbertas }, { nome: "Concluídas", serie: p.serieConcluidas }),
  ];
}

/** Os prazos na aba, com os nomes do Field; a ⓘ diz o que cada um mede */
export const TITULO_PRAZO: Record<PrazoRelatado, string> = { comparecer: "Prazo de resposta", resolver: "Prazo de solução", execucao: "Prazo de execução" };

const COLUNAS_PRAZO = [
  { titulo: "OS", largura: 16 }, { titulo: "Cliente", largura: 34 }, { titulo: "Contrato", largura: 14 }, { titulo: "Abertura", largura: 13 },
  ...PRAZOS.map((p) => ({ titulo: TITULO_PRAZO[p], largura: 21 })), { titulo: "Motivo", largura: 26 },
];
const linhaPrazo = (l: LinhaCumprimento) => ({
  celulas: [l.numero, l.clienteNome, l.contratoNumero ?? "", formatarData(l.abertura), ...PRAZOS.map((p) => { const s = l.situacoes[p]; return s ? ROTULO_SITUACAO_PRAZO[s] : ""; }), l.motivo],
});

export function secoesPrazos(p: PainelPrazos): SecaoTabela[] {
  return [
    {
      titulo: "Prazos do período", colunas: [{ titulo: "Situação" }, ...PRAZOS.map((x) => ({ titulo: TITULO_PRAZO[x], tipo: "numero" as const }))],
      linhas: [
        ...SITUACOES_PRAZO.map((s) => ({ celulas: [ROTULO_SITUACAO_PRAZO[s], ...PRAZOS.map((x) => p.situacoes[x][s])] })),
        { celulas: ["Cumprimento (%)", ...PRAZOS.map((x) => (medidos(p.resumo[x]) ? percentualCumprimento(p.resumo[x]) : null))], estilo: "total" as const },
      ],
    },
    ...PRAZOS.map((x) => ({
      titulo: `Motivos: ${TITULO_PRAZO[x].toLowerCase()}`, vazio: VAZIO, colunas: [{ titulo: "Motivo de violação" }, { titulo: "Prazos", tipo: "numero" as const }],
      linhas: p.motivos[x].map((m) => ({ celulas: [m.rotulo, m.quantas] })),
    })),
    { titulo: "OS com prazo", vazio: VAZIO, larguraPrimeiraPdf: 80, colunas: COLUNAS_PRAZO, linhas: p.linhas.map(linhaPrazo) },
  ];
}

const COLUNAS_VEICULO = [{ titulo: "Placa", largura: 14 }, { titulo: "Modelo", largura: 34 }, { titulo: "Situação", largura: 18 }, { titulo: "Dias de uso", tipo: "numero" as const }, { titulo: "Tempo percorrido" }];
/** Os quilômetros só entram quando o hodômetro já é registrado (lib/veiculos/hodometro) */
const comKm = (l: readonly { km?: number | null }[]) => l.some((v) => v.km !== undefined);
const colunasVeiculo = (km: boolean) => [...COLUNAS_VEICULO, ...(km ? [{ titulo: "Km rodados", tipo: "numero" as const }] : [])];
/** A situação do veículo no período, como nos cartões */
export const situacaoVeiculo = (v: Pick<LinhaVeiculoRelatorio, "usado" | "status">) => (v.usado ? "Em uso" : v.status === "MANUTENCAO" ? "Em manutenção" : "Disponível");
const linhaVeiculo = (v: LinhaVeiculoRelatorio) => ({ celulas: [v.placa, v.modelo, situacaoVeiculo(v), v.dias, textoHorasMin(v.horas), ...(v.km !== undefined ? [v.km ?? ""] : [])] });

/** O que ficou fora do custo por não ter conta a pagar, em uma frase; null = nada */
export function avisoForaDoCusto({ aprovar, semConta }: Pick<PainelCustos, "aprovar" | "semConta">): string | null {
  const partes = [
    aprovar.quantas ? `${formatarMoeda(aprovar.valor)} em despesas de campo por aprovar` : null, semConta.quantas ? `${formatarMoeda(semConta.valor)} em manutenções sem conta a pagar` : null,
  ].filter(Boolean);
  return partes.length ? `Fora da soma: ${partes.join(" e ")}.` : null;
}
/** A lista do Combustível tem os litros e a leitura do hodômetro de cada abastecimento */
export const comLitros = (l: readonly LinhaCustoRelatorio[]) => l.some((c) => c.litros !== undefined);
const secaoCustos = (c: PainelCustos): SecaoTabela => ({
  titulo: "Custo por veículo", vazio: VAZIO,
  colunas: [{ titulo: "Placa", largura: 14 }, { titulo: "Modelo", largura: 30 }, ...GRUPOS_CUSTO_VEICULO.map((g) => ({ titulo: `${ROTULO_CUSTO_VEICULO[g]} (R$)`, tipo: "valor" as const })), { titulo: "Total (R$)", tipo: "valor" }, { titulo: "Km rodados", tipo: "numero" }, { titulo: "R$ por km", tipo: "valor" }, { titulo: "Km por litro", tipo: "numero" }],
  linhas: c.veiculos.length ? [
    ...c.veiculos.map((v) => ({ celulas: [v.placa, v.modelo, ...GRUPOS_CUSTO_VEICULO.map((g) => v.grupos[g]), v.total, v.km ?? "", v.porKm ?? "", v.consumo?.kmPorLitro ?? ""] })),
    { celulas: ["Total", "", ...GRUPOS_CUSTO_VEICULO.map((g) => c.grupos[g]), c.total, "", "", ""], estilo: "total" as const },
  ] : [],
});

const secaoForaDoCusto = ({ aprovar, semConta }: PainelCustos): SecaoTabela[] => (aprovar.quantas || semConta.quantas ? [{
  titulo: "Fora do custo, sem conta a pagar", colunas: [{ titulo: "" }, { titulo: "Valor (R$)", tipo: "valor" }],
  linhas: [...(aprovar.quantas ? [{ celulas: ["Despesas de campo por aprovar", aprovar.valor] }] : []), ...(semConta.quantas ? [{ celulas: ["Manutenções sem conta a pagar", semConta.valor] }] : [])],
}] : []);

export function secoesVeiculos(p: PainelVeiculos): SecaoTabela[] {
  return [
    {
      titulo: "Veículos no período", colunas: [{ titulo: "" }, { titulo: "Veículos", tipo: "numero" }],
      linhas: [...([["Em uso", p.emUso], ["Disponíveis", p.parados], ["Em manutenção", p.manutencao]] as const).map(([r, v]) => ({ celulas: [r, v] })), { celulas: ["Total", p.total], estilo: "total" as const }],
    },
    {
      titulo: "Uso por veículo", vazio: VAZIO, colunas: colunasVeiculo(comKm(p.veiculos)),
      linhas: p.veiculos.length ? [...p.veiculos.map(linhaVeiculo), { celulas: ["Total", "", "", p.usos, textoHorasMin(p.horas), ...(comKm(p.veiculos) ? [p.km ?? ""] : [])], estilo: "total" as const }] : [],
    },
    ...(p.custos ? [secaoCustos(p.custos), ...secaoForaDoCusto(p.custos)] : []),
    secaoSerie("Veículos usados por dia", "Dias de uso", p.serie),
  ];
}

export const ROTULO_DESPESA: Record<SituacaoDespesa, string> = { "des-reembolsadas": "Reembolsada", "des-pendentes": "Pendente de reembolso", "des-empresa": "Paga pela empresa" };

export function secoesDespesas(p: PainelDespesasNaTela): SecaoTabela[] {
  const grupo = (titulo: string, coluna: string, l: PainelDespesasNaTela["porTipo"]): SecaoTabela => ({
    titulo, vazio: VAZIO, colunas: [{ titulo: coluna }, { titulo: "Despesas", tipo: "numero" }, { titulo: "Valor (R$)", tipo: "valor" }],
    linhas: l.length ? [...l.map((x) => ({ celulas: [x.nome, x.quantas, x.valor] })), { celulas: ["Total", p.total.quantas, p.total.valor], estilo: "total" as const }] : [],
  });
  return [
    {
      titulo: "Despesas do período", colunas: [{ titulo: "" }, { titulo: "Quantidade", tipo: "numero" }, { titulo: "Valor (R$)", tipo: "valor" }],
      linhas: [
        ...([["Reembolsadas", p.reembolsadas], ["Pendentes de reembolso", p.pendentes], ["Pagas pela empresa", p.empresa]] as const).map(([r, v]) => ({ celulas: [r, v.quantas, v.valor] })),
        { celulas: ["Total do período", p.total.quantas, p.total.valor], estilo: "total" as const },
        ...(p.orcamentos ? [{ celulas: ["Em orçamentos aprovados", p.orcamentos.quantos, p.orcamentos.valor] }] : []),
      ],
    },
    grupo("Despesas por tipo", "Tipo de despesa", p.porTipo), grupo("Despesas por colaborador", "Colaborador", p.porColaborador),
  ];
}

/** "dez/2026", "out/2026 a dez/2026" ou "até dez/2026" */
export const textoMeses = (m: { de: string | null; ate: string }) => (m.de === m.ate ? textoPonto(m.ate) : m.de ? `${textoPonto(m.de)} a ${textoPonto(m.ate)}` : `até ${textoPonto(m.ate)}`);

export function secoesClimatizacao(p: PainelClimatizacao): SecaoTabela[] {
  const { pmoc } = p;
  return [
    ...(pmoc ? [{
      titulo: `Manutenções do PMOC: ${textoMeses(pmoc.meses)}`, vazio: VAZIO, larguraPrimeiraPdf: 120,
      colunas: [{ titulo: "Cliente", largura: 34 }, { titulo: "Local", largura: 30 }, ...SITUACOES_PMOC.map((s) => ({ titulo: ROTULO_PMOC[s], tipo: "numero" as const }))],
      linhas: pmoc.total ? [...pmoc.locais.map((l) => ({ celulas: [l.cliente, l.local, ...SITUACOES_PMOC.map((s) => l.situacoes[s])] })), { celulas: ["Total", "", ...SITUACOES_PMOC.map((s) => pmoc.situacoes[s])], estilo: "total" as const }] : [],
    }] : []),
    {
      titulo: "Equipamentos com mais retorno", vazio: VAZIO, colunas: [{ titulo: "Equipamento", largura: 36 }, { titulo: "Cliente", largura: 34 }, { titulo: "Local", largura: 26 }, { titulo: "Retornos", tipo: "numero" }],
      linhas: p.equipamentos.map((e) => ({ celulas: [e.nome, e.cliente, e.local, e.retornos] })),
    },
    { titulo: "Retornos em garantia por técnico", vazio: VAZIO, colunas: [{ titulo: "Técnico", largura: 36 }, { titulo: "OS de garantia", tipo: "numero" }], linhas: p.tecnicos.map((t) => ({ celulas: [t.nome, t.quantas] })) },
  ];
}

export const textoDias = (n: number) => `${n.toLocaleString("pt-BR")} ${n === 1 ? "dia" : "dias"}`;
const linhaUso = (u: LinhaUsoRelatorio) => ({ celulas: [textoPonto(u.dia), u.placa, u.modelo, u.colaboradores.join(", "), u.ordens.join(", "), u.checklist ? "Feito" : "", textoHorasMin(u.horas), ...(u.hodometro !== undefined ? [u.hodometro ?? ""] : [])] });
const linhaDespesa = (d: LinhaDespesaRelatorio) => ({ celulas: [textoPonto(d.dia), d.colaborador, d.tipo, d.descricao ?? "", d.os ?? "", d.cliente ?? "", ROTULO_DESPESA[d.situacao], d.valor] });
const linhaPmoc = (x: LinhaPmocRelatorio) => ({ celulas: [textoPonto(x.dia), x.cliente, x.local, x.equipamento, x.servico, x.numero ?? "", ROTULO_SITUACAO_PMOC[x.situacao]] });
const linhaRetorno = (x: LinhaRetornoRelatorio) => ({ celulas: [x.numero, x.cliente, x.local ?? "", x.equipamento ?? "", formatarData(x.aberta), x.garantia ? "Sim" : "", x.origem, x.dias === null ? "" : textoDias(x.dias), x.tecnicos.join(", ")] });

const linhaOs = (o: LinhaOsRelatorio) => ({
  celulas: [o.numero, o.cliente, o.local ?? "", o.tipo ?? "", o.colaboradores.join(", "), LABELS_STATUS_OS[o.status] ?? o.status, formatarData(o.abertura), o.conclusao ? formatarData(o.conclusao) : ""],
});
const linhaOrcamento = (o: LinhaOrcamentoRelatorio) => ({ celulas: [o.codigo, o.cliente, o.nome, o.vendedor ?? "", LABELS_STATUS_ORCAMENTO[o.status] ?? o.status, formatarData(o.em), o.servicos, o.produtos, o.total] });

export function secoesLista(titulo: string, l: ListaDoNumero): SecaoTabela[] {
  if (l.tipo === "formularios") {
    return [{
      titulo, vazio: VAZIO, larguraPrimeiraPdf: 80,
      colunas: [
        ...COLUNAS_FORMULARIO, { titulo: "Formulário", largura: 34 }, ...(l.pergunta ? [{ titulo: "Resposta", largura: 40 }] : []),
        ...(l.pontos === null ? [] : [{ titulo: "Pontos", tipo: "numero" as const }, { titulo: "Máximo", tipo: "numero" as const }]),
      ],
      linhas: l.linhas.map((x) => ({ celulas: [...celulasFormulario(x), x.formulario, ...(l.pergunta ? [x.resposta] : []), ...(l.pontos === null ? [] : [x.pontos, x.maximo])] })),
    }];
  }
  if (l.tipo === "ordens") {
    return [{
      titulo, vazio: VAZIO, larguraPrimeiraPdf: 80, linhas: l.linhas.map(linhaOs),
      colunas: [
        { titulo: "OS", largura: 16 }, { titulo: "Cliente", largura: 34 }, { titulo: "Local", largura: 26 }, { titulo: "Tipo de OS", largura: 24 }, { titulo: "Colaboradores", largura: 34 },
        { titulo: "Situação", largura: 16 }, { titulo: "Abertura", largura: 14 }, { titulo: "Conclusão", largura: 14 },
      ],
    }];
  }
  if (l.tipo === "orcamentos") {
    return [{
      titulo, vazio: VAZIO, larguraPrimeiraPdf: 80,
      colunas: [
        { titulo: "Orçamento", largura: 16 }, { titulo: "Cliente", largura: 34 }, { titulo: "Nome", largura: 34 }, { titulo: "Vendedor", largura: 26 }, { titulo: "Situação", largura: 14 }, { titulo: "Data", largura: 14 },
        { titulo: "Serviços (R$)", tipo: "valor" }, { titulo: "Produtos (R$)", tipo: "valor" }, { titulo: "Total (R$)", tipo: "valor" },
      ],
      linhas: l.total ? [...l.linhas.map(linhaOrcamento), { celulas: ["Total", "", "", "", "", "", l.valores.servicos, l.valores.produtos, l.valores.total], estilo: "total" as const }] : [],
    }];
  }
  const lista = (colunas: SecaoTabela["colunas"], linhas: SecaoTabela["linhas"]): SecaoTabela[] => [{ titulo, vazio: VAZIO, larguraPrimeiraPdf: 80, colunas, linhas }];
  if (l.tipo === "veiculos") return lista(colunasVeiculo(comKm(l.linhas)), l.linhas.map(linhaVeiculo));
  if (l.tipo === "usos") return lista([{ titulo: "Dia", largura: 14 }, { titulo: "Placa", largura: 14 }, { titulo: "Modelo", largura: 26 }, { titulo: "Colaboradores", largura: 34 }, { titulo: "OS", largura: 26 }, { titulo: "Checklist", largura: 12 }, { titulo: "Tempo percorrido", largura: 16 },
    ...(l.linhas.some((u) => u.hodometro !== undefined) ? [{ titulo: "Hodômetro (km)", tipo: "numero" as const }] : [])],
    l.total ? [...l.linhas.map(linhaUso), { celulas: ["Total", "", "", "", "", "", textoHorasMin(l.horas), ...(l.linhas.some((u) => u.hodometro !== undefined) ? [""] : [])], estilo: "total" }] : []);
  const abastecimentos = l.tipo === "custos" && comLitros(l.linhas);
  if (l.tipo === "custos") return lista([{ titulo: "Data", largura: 14 }, { titulo: "Placa", largura: 14 }, { titulo: "Tipo", largura: 24 }, { titulo: "Descrição", largura: 40 }, { titulo: "Colaborador", largura: 28 }, { titulo: "Conta a pagar", largura: 16 }, ...(abastecimentos ? [{ titulo: "Litros", tipo: "numero" as const }, { titulo: "Hodômetro (km)", tipo: "numero" as const }] : []), { titulo: "Valor (R$)", tipo: "valor" }],
    l.total ? [...l.linhas.map((c) => ({ celulas: [textoPonto(c.dia), c.placa, ROTULO_CUSTO_VEICULO[c.grupo], c.descricao, c.colaborador ?? "", c.conta, ...(abastecimentos ? [c.litros ?? "", c.hodometro ?? ""] : []), c.valor] })), { celulas: ["Total", "", "", "", "", "", ...(abastecimentos ? ["", ""] : []), l.valor], estilo: "total" }] : []);
  if (l.tipo === "despesas") return lista([{ titulo: "Data", largura: 14 }, { titulo: "Colaborador", largura: 28 }, { titulo: "Tipo", largura: 20 }, { titulo: "Descrição", largura: 34 }, { titulo: "OS", largura: 14 }, { titulo: "Cliente", largura: 30 }, { titulo: "Situação", largura: 22 }, { titulo: "Valor (R$)", tipo: "valor" }],
    l.total ? [...l.linhas.map(linhaDespesa), { celulas: ["Total", "", "", "", "", "", "", l.valor], estilo: "total" }] : []);
  if (l.tipo === "pmoc") return lista([{ titulo: "Data", largura: 14 }, { titulo: "Cliente", largura: 32 }, { titulo: "Local", largura: 26 }, { titulo: "Equipamento", largura: 32 }, { titulo: "Serviço", largura: 24 }, { titulo: "OS", largura: 14 }, { titulo: "Situação", largura: 16 }], l.linhas.map(linhaPmoc));
  if (l.tipo === "retornos" || l.tipo === "garantias") return lista([
    { titulo: "OS", largura: 14 }, { titulo: "Cliente", largura: 32 }, { titulo: "Local", largura: 24 }, { titulo: "Equipamento", largura: 30 }, { titulo: "Abertura", largura: 14 }, { titulo: "Garantia", largura: 10 },
    { titulo: "OS anterior", largura: 14 }, { titulo: "Depois de", largura: 12 }, { titulo: "Quem fez", largura: 30 }], l.linhas.map(linhaRetorno));
  if (l.tipo === "prazos") return [{ titulo, vazio: VAZIO, larguraPrimeiraPdf: 80, colunas: COLUNAS_PRAZO, linhas: l.linhas.map(linhaPrazo) }];
  if (l.tipo === "avaliacoes") return [{ titulo, vazio: VAZIO, larguraPrimeiraPdf: 80, colunas: COLUNAS_AVALIACAO, linhas: l.linhas.map(linhaAvaliacao) }];
  return [{
    titulo, vazio: VAZIO, larguraPrimeiraPdf: 80,
    colunas: [
      { titulo: "OS", largura: 16 }, { titulo: "Cliente", largura: 34 }, { titulo: "Local", largura: 26 }, { titulo: "Atividade", largura: 34 }, { titulo: "Tipo de OS", largura: 20 },
      { titulo: "Colaboradores", largura: 34 }, { titulo: "Situação", largura: 16 }, { titulo: "Data", largura: 18 }, { titulo: "Tempo", largura: 14 },
    ],
    linhas: l.linhas.map((a) => ({
      celulas: [
        a.numero, a.cliente, a.local ?? "", a.titulo, a.tipo ?? "", a.colaboradores.join(", "), ROTULO_SITUACAO_RELATORIO[a.situacao],
        a.quando ? formatarData(a.quando, a.semHora ? "dd/MM/yyyy" : "dd/MM/yyyy HH:mm") : "", a.horas === null ? "" : textoHorasMin(a.horas),
      ],
    })),
  }];
}

const ROTULO_LISTA_OS: Record<ListaOs, string> = { "os-abertas": "OS abertas", "os-concluidas": "OS concluídas", "os-atrasadas": "OS atrasadas", "os-atendidas": "OS atendidas" };
const ROTULO_LISTA_ORCAMENTO: Record<ListaOrcamento, string> = {
  "orc-aprovados": "Orçamentos aprovados", "orc-recusados": "Orçamentos recusados", "orc-produtos": "Orçamentos aprovados com produtos", "orc-servicos": "Orçamentos aprovados com serviços",
  "orc-despesas": "Orçamentos aprovados com despesas",
};

const ROTULO_LISTA_VEICULO: Record<ListaVeiculo, string> = { "vei-uso": "Veículos em uso", "vei-parados": "Veículos sem uso no período", "vei-manutencao": "Veículos em manutenção", "vei-todos": "Veículos", "vei-usos": "Dias de uso", "vei-custos": "Custo por veículo" };
const ROTULO_LISTA_DESPESA: Record<ListaDespesa, string> = { "des-total": "Despesas do período", "des-reembolsadas": "Despesas reembolsadas", "des-pendentes": "Despesas pendentes de reembolso", "des-aprovar": "Despesas aguardando aprovação", "des-empresa": "Despesas pagas pela empresa" };

/** O nome da lista aberta: "Concluídas · 20/12/2026", "Avaliações · Nota 5", "Concluídas · Marcos Silva" */
export function tituloDaLista(r: RecorteLista, nomes: { colab?: string | null; tipo?: string | null; form?: string | null; pergunta?: string | null; local?: string | null; veiculo?: string | null; categoria?: string | null; equipamento?: string | null }): string {
  if (r.lista === "formularios" || r.lista === "pontuados") {
    return [r.lista === "pontuados" ? "Formulários avaliados" : "Formulários respondidos", nomes.form, nomes.pergunta, r.valor, nomes.colab].filter(Boolean).join(" · ");
  }
  const em = r.em && textoPonto(r.em);
  if (r.lista === "prazos") {
    const prazo = lerPrazo(r.prazo), sit = lerSituacaoPrazo(r.sit);
    if (sit === SEM_PRAZO_DEFINIDO) return "OS sem prazo definido";
    return [prazo ? TITULO_PRAZO[prazo] : "OS com prazo", sit && ROTULO_RECORTE_SITUACAO[sit], r.motivo && (r.motivo === SEM_MOTIVO ? "Sem justificativa" : rotuloMotivoAtraso(r.motivo))].filter(Boolean).join(" · ");
  }
  if (ehListaOs(r.lista)) return [ROTULO_LISTA_OS[r.lista], nomes.tipo, nomes.colab, em].filter(Boolean).join(" · ");
  if (ehListaOrcamento(r.lista)) return [ROTULO_LISTA_ORCAMENTO[r.lista], em].filter(Boolean).join(" · ");
  if (ehListaVeiculo(r.lista)) return [ROTULO_LISTA_VEICULO[r.lista], nomes.veiculo, r.lista === "vei-custos" ? nomes.categoria : null, em].filter(Boolean).join(" · ");
  if (ehListaDespesa(r.lista)) return [ROTULO_LISTA_DESPESA[r.lista], nomes.categoria, nomes.colab].filter(Boolean).join(" · ");
  if (r.lista === "pmoc") { const sit = lerSituacaoPmoc(r.sit); return ["Manutenções do PMOC", sit && ROTULO_PMOC[sit], nomes.local].filter(Boolean).join(" · "); }
  if (r.lista === "retornos") return ["Retornos", nomes.equipamento].filter(Boolean).join(" · ");
  if (r.lista === "garantias") return ["OS de garantia", nomes.colab].filter(Boolean).join(" · ");
  const base = r.lista === "avaliacoes" ? "Avaliações" : r.lista === "periodo" ? "Atividades do período" : `Atividades ${ROTULO_CARTAO[r.lista].toLowerCase()}`;
  return [base, r.nota && `Nota ${r.nota}`, nomes.tipo, nomes.local, nomes.colab, r.em && textoPonto(r.em)].filter(Boolean).join(" · ");
}

/** Os nomes que vão no título da lista: os do recorte, não os dos filtros da tela */
export const nomesDaListaAberta = (n: NomesRelatorio) => ({
  form: n.form, pergunta: n.pergunta, local: n.local, colab: n.listaColab, tipo: n.listaTipo, veiculo: n.listaVeiculo, categoria: n.listaCategoria, equipamento: n.listaEquipamento,
});

export const TITULO_ABA: Record<AbaRelatorio, string> = {
  atividades: "Relatório de atividades", avaliacoes: "Relatório de avaliações", colaboradores: "Relatório de colaboradores",
  formularios: "Relatório de formulários", pontuacao: "Pontuação de formulários", mapa: "Mapa de calor das atividades",
  orcamentos: "Relatório de orçamentos", ordens: "Relatório de ordens de serviço", prazos: "Cumprimento de prazos",
  veiculos: "Relatório de veículos", despesas: "Relatório de despesas", climatizacao: "Relatório de climatização",
};

export function relatorioTabela(aba: AbaRelatorio, titulo: string | null, secoes: SecaoTabela[], filtros: string[], dia: string): RelatorioTabela {
  return { titulo: titulo ?? TITULO_ABA[aba], filtros, secoes, arquivo: `relatorio-${aba}${titulo ? "-lista" : ""}-${dia}` };
}
