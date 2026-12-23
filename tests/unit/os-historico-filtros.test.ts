/**
 * Ficha da OS, parte 4: os filtros da aba Histórico da gaveta "Conversa e histórico" (Tudo, Atendimento, Valores,
 * Sistema). Regra pura em lib/os/historico.ts: cada ação gravada cai em uma categoria; a linha do resumo herda a do
 * evento que ela resume (o status automático que veio junto não conta); "Tudo" mostra tudo.
 */
import { describe, expect, it } from "vitest";
import {
  categoriaDaLinha, categoriaDoEvento, contarPorFiltro, filtrar, FILTROS_HISTORICO, resumirHistorico, semCodigoDeStatus, type EventoHistorico,
} from "@/lib/os/historico";

describe("semCodigoDeStatus: o Por dia não mostra código interno", () => {
  it("troca o código dos dois lados da seta e deixa o resto do texto como foi escrito", () => {
    expect(semCodigoDeStatus("EM_ANDAMENTO → CONCLUIDA")).toBe("Em execução → Concluída");
    expect(semCodigoDeStatus('"Limpeza ABERTA": AGENDADA → EM_ANDAMENTO (app do colaborador)')).toBe('"Limpeza ABERTA": Agendada → Em execução (app do colaborador)');
    expect(semCodigoDeStatus("R$ 100,00 → R$ 120,00")).toBe("R$ 100,00 → R$ 120,00");
    expect(semCodigoDeStatus("ALTA → URGENTE")).toBe("ALTA → URGENTE");
  });
});

describe("categoriaDoEvento: as ações gravadas hoje", () => {
  const casos: [string, "atendimento" | "valores" | "sistema"][] = [
    // Atendimento: o campo e a agenda
    ["Atividade adicionada", "atendimento"], ["Atividade editada", "atendimento"], ["Status da atividade alterado", "atendimento"],
    ["Visita não concluída — reagendar", "atendimento"], ["Visita movida de dia", "atendimento"], ["Dia incluído nas visitas", "atendimento"],
    ["Técnico a caminho", "atendimento"], ["Técnico chegou ao local", "atendimento"], ["Chegada longe do endereço", "atendimento"],
    ["Horário de término informado", "atendimento"], ["Foto adicionada", "atendimento"], ["Fotos classificadas", "atendimento"],
    ["Documento adicionado", "atendimento"], ["Arquivos do WhatsApp anexados", "atendimento"],
    ["Equipamento incluído", "atendimento"], ["Etiqueta lida em campo", "atendimento"], ["QR colado em campo", "atendimento"],
    ["Nº de série gravado em campo", "atendimento"], ["Posição do local gravada", "atendimento"],
    ["Consumo de material informado", "atendimento"], ["Material devolvido ao estoque", "atendimento"], ["Material sugerido, a conferir", "atendimento"],
    ["Serviço confirmado pelo cliente", "atendimento"], ["Relatório enviado ao cliente", "atendimento"],
    ["Relatório preparado no WhatsApp", "atendimento"], ["Concluída sem as fotos mínimas", "atendimento"], ["OS reagendada", "atendimento"],
    // Valores: o que se cobra
    ["Item executado", "valores"], ["Itens marcados como executados", "valores"], ["Item da OS editado", "valores"],
    ["Item de orçamento adicionado", "valores"], ["Preço de tabela alterado", "valores"], ["Serviço adicional: cobrança", "valores"],
    ["Materiais conferidos", "valores"], ["Material de campo conferido", "valores"], ["Materiais de campo faturados", "valores"],
    ["Material de campo removido da cobrança", "valores"], ["Orçamento feito", "valores"], ["Precisa de orçamento", "valores"],
    ["Pedido de orçamento desmarcado", "valores"], ["OS faturada", "valores"], ["NFS-e autorizada", "valores"],
    ["Quantidade executada na obra", "valores"],
    // Sistema: a OS em si
    ["OS criada", "sistema"], ["OS gerada pelo cronograma do PMOC", "sistema"], ["OS corretiva gerada da ocorrência", "sistema"],
    ["OS cancelada", "sistema"], ["OS ligada à obra", "sistema"], ["OS reagendada pela obra", "sistema"],
    ["Status automático", "sistema"], ["Status voltou ao automático", "sistema"], ["Status ajustado manualmente", "sistema"],
    ["Urgência reclassificada", "sistema"], ["Justificativa do atraso desfeita", "sistema"],
    ["Chamado aberto pelo WhatsApp", "sistema"], ["Conversa do WhatsApp vinculada", "sistema"], ["Pedido do cliente corrigido", "sistema"],
    ["Liberada sem pedido do cliente", "sistema"], ["Pedido de compra do portal recebido", "sistema"], ["Solicitação aceita", "sistema"],
  ];
  it.each(casos)("%s → %s", (acao, esperada) => expect(categoriaDoEvento(acao)).toBe(esperada));

  it("o que não se conhece cai em Sistema", () => expect(categoriaDoEvento("Algo novo que ninguém previu")).toBe("sistema"));
});

const ev = (id: string, acao: string, min: number, detalhes: string | null = null, nome = "Ana"): EventoHistorico =>
  ({ id, acao, detalhes, criadoEm: new Date(Date.UTC(2026, 11, 1, 12, min)), usuario: { nome } });

describe("categoriaDaLinha e os filtros", () => {
  const eventos = [
    ev("1", "OS criada", 0),
    ev("2", "Status da atividade alterado", 90, "\"Manutenção\": AGENDADA → EM_ANDAMENTO"),
    ev("3", "Status automático", 91, "AGENDADA → EM_ANDAMENTO"),
    ev("4", "Foto adicionada", 100), ev("5", "Foto adicionada", 101),
    ev("6", "Item executado", 200), ev("7", "Status automático", 400, "EM_ANDAMENTO → CONCLUIDA"),
  ];
  const linhas = resumirHistorico(eventos);

  it("a linha herda a categoria do evento, não a do status automático que veio junto", () => {
    const iniciada = linhas.find((l) => l.titulo === "Atividade iniciada")!;
    expect(iniciada.consequencia).toBe("OS em execução");
    expect(categoriaDaLinha(iniciada)).toBe("atendimento");
  });

  it("o status automático sozinho é Sistema", () => {
    const sozinho = linhas.find((l) => l.itens.length === 1 && l.itens[0].acao === "Status automático")!;
    expect(categoriaDaLinha(sozinho)).toBe("sistema");
  });

  it("conta por filtro (Tudo é o total) e filtra sem perder nada", () => {
    const n = contarPorFiltro(linhas, categoriaDaLinha);
    expect(n).toEqual({ tudo: 5, atendimento: 2, valores: 1, sistema: 2 });
    expect(n.atendimento + n.valores + n.sistema).toBe(n.tudo);
    expect(filtrar(linhas, "tudo", categoriaDaLinha)).toEqual(linhas);
    expect(filtrar(linhas, "valores", categoriaDaLinha).map((l) => l.titulo)).toEqual(["Item executado"]);
  });

  it("os registros originais também se filtram (o modo Registro completo)", () => {
    const n = contarPorFiltro(eventos, (e) => categoriaDoEvento(e.acao));
    expect(n).toEqual({ tudo: 7, atendimento: 3, valores: 1, sistema: 3 });
  });

  it("os rótulos dos filtros, na ordem da tela", () => {
    expect(FILTROS_HISTORICO.map((f) => f.rotulo)).toEqual(["Tudo", "Atendimento", "Valores", "Sistema"]);
  });
});
