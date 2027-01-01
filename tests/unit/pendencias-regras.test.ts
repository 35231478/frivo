/**
 * Painel de pendências — regras puras: quem vê cada grupo (escopo do sino), o catálogo (áreas, ordem, zero
 * some, o destino do toque), a OS sem técnico e o orçamento vencendo como `where`, e os filtros das listas.
 */
import { describe, expect, it } from "vitest";
import { PRESETS, montarPermissoes, permissoesTotais } from "@/lib/permissoes";
import { escopoDoSino } from "@/lib/alertas/sino";
import { CONTAS_HOJE, PENDENCIAS, escopoDoItem, itemPendencia, painelDePendencias, totalDoPainel, type DadosPendencias } from "@/lib/alertas/pendencias";
import { ATIVIDADE_EM_ABERTO, whereOsSemTecnico } from "@/lib/os/sem-tecnico";
import { DIAS_ORCAMENTO_VENCENDO_PADRAO, whereOrcamentoVencendo } from "@/lib/orcamentos/ciclo";
import { whereOrcamentos, whereOrdens } from "@/lib/listas/filtros";

const NOVOS = ["osSemTecnico", "orcamentosVencendo", "contasPagarHoje", "contasReceberHoje"] as const;
const grupos = (p: Parameters<typeof escopoDoSino>[0]) => { const e = escopoDoSino(p); return NOVOS.filter((k) => e[k]); };

const ZERO: DadosPendencias = {
  osSemTecnico: 0, osSemTecnicoId: null, atendimentosAtraso: 0, atividadesEsquecidas: 0, atividadeEsquecidaOsId: null,
  comentariosCampo: 0, comentarioCampoOsId: null, pmocsVencendo: 0, orcamentosVencendo: 0, orcamentoVencendoId: null,
  despesasCampo: 0, estoqueNegativoCampo: 0, foraDoNumero: { contasPagarHoje: 0, contasReceberHoje: 0 },
};
const TUDO = escopoDoSino({ permissoes: permissoesTotais(), role: "ADMIN", restrito: false });

describe("escopo: quem vê os quatro grupos novos", () => {
  it("administrador vê os quatro; o técnico no modo técnico, nenhum (mesmo com OS e financeiro no perfil)", () => {
    expect(grupos({ permissoes: permissoesTotais(), role: "ADMIN", restrito: false })).toEqual([...NOVOS]);
    expect(grupos({ permissoes: permissoesTotais(), role: "ADMIN", restrito: true })).toEqual([]);
    expect(grupos({ permissoes: PRESETS.TECNICO, role: "TECNICO", restrito: true })).toEqual([]);
  });

  it("cada grupo pela permissão da tela que o toque abre", () => {
    const so = (p: Record<string, string[]>) => grupos({ permissoes: montarPermissoes(p as never), role: "OPERADOR", restrito: false });
    expect(so({ ordens: ["visualizar"] })).toEqual(["osSemTecnico"]);
    expect(so({ orcamentos: ["visualizar"] })).toEqual(["orcamentosVencendo"]);
    // Contas a pagar: Financeiro › Visualizar (a página); Contas a receber: Financeiro › Contas a receber
    expect(so({ financeiro: ["visualizar"] })).toEqual(["contasPagarHoje"]);
    expect(so({ financeiro: ["contasReceber"] })).toEqual(["contasReceberHoje"]);
    expect(so({ estoque: ["visualizar"], pmoc: ["visualizar"] })).toEqual([]);
  });
});

describe("catálogo do painel", () => {
  it("áreas na ordem (Operação, Comercial, Financeiro, Estoque), itens na ordem do catálogo; zero não aparece", () => {
    const d: DadosPendencias = { ...ZERO, atendimentosAtraso: 2, osSemTecnico: 1, osSemTecnicoId: "os1", estoqueNegativoCampo: 3, despesasCampo: 1, foraDoNumero: { contasPagarHoje: 0, contasReceberHoje: 4 } };
    const areas = painelDePendencias(d, TUDO);
    expect(areas.map((a) => [a.rotulo, a.itens.map((i) => i.id)])).toEqual([
      ["Operação", ["osSemTecnico", "osAtrasadas"]],
      ["Financeiro", ["despesasCampo", "contasReceberHoje"]],
      ["Estoque", ["estoqueNegativoCampo"]],
    ]);
    expect(totalDoPainel(areas)).toBe(11);
  });

  it("nada pendente: nenhuma área; sem o escopo, o item some mesmo com número", () => {
    expect(painelDePendencias(ZERO, TUDO)).toEqual([]);
    const soFinanceiro = escopoDoSino({ permissoes: montarPermissoes({ financeiro: ["visualizar"] } as never), role: "OPERADOR", restrito: false });
    const d = { ...ZERO, osSemTecnico: 5, orcamentosVencendo: 2, foraDoNumero: { contasPagarHoje: 1, contasReceberHoje: 3 } };
    expect(painelDePendencias(d, soFinanceiro).flatMap((a) => a.itens.map((i) => [i.id, i.valor]))).toEqual([["contasPagarHoje", 1]]);
  });

  it("o toque: um registro só (com o id) abre o registro; vários, ou sem o id, a lista filtrada", () => {
    const h = (id: keyof typeof PENDENCIAS, d: Partial<DadosPendencias>) => itemPendencia(id, { ...ZERO, ...d }).href;
    expect(h("osSemTecnico", { osSemTecnico: 1, osSemTecnicoId: "os9" })).toBe("/ordens/os9");
    expect(h("osSemTecnico", { osSemTecnico: 2, osSemTecnicoId: "os9" })).toBe("/ordens?tecnico=sem&periodo=todos");
    expect(h("osSemTecnico", { osSemTecnico: 1, osSemTecnicoId: null })).toBe("/ordens?tecnico=sem&periodo=todos");
    expect(h("orcamentosVencendo", { orcamentosVencendo: 1, orcamentoVencendoId: "o3" })).toBe("/orcamentos/o3");
    expect(h("orcamentosVencendo", { orcamentosVencendo: 3, orcamentoVencendoId: "o3" })).toBe("/orcamentos?validade=vencendo&periodo=todos");
    // os do sino continuam com o mesmo destino de antes
    // CHAT-1: mensagem do campo abre a CONVERSA (uma só: ela; várias: a lista de Conversas)
    expect(h("comentariosCampo", { comentariosCampo: 1, comentarioCampoOsId: "os4" })).toBe("/conversas?os=os4");
    expect(h("comentariosCampo", { comentariosCampo: 2, comentarioCampoOsId: "os4" })).toBe("/conversas");
    expect(h("comentariosCampo", { comentariosCampo: 2, comentarioCampoOsId: null })).toBe("/conversas");
    expect(h("atividadesEsquecidas", { atividadesEsquecidas: 1, atividadeEsquecidaOsId: "os5" })).toBe("/ordens/os5");
    expect(h("atividadesEsquecidas", { atividadesEsquecidas: 1, atividadeEsquecidaOsId: null })).toBe("/atividades?pendencia=esquecidas&arquivadas=1");
    // Várias: a lista só com elas (antes abria uma das OS e as outras ficavam sem caminho)
    expect(h("atividadesEsquecidas", { atividadesEsquecidas: 4, atividadeEsquecidaOsId: "os5" })).toBe("/atividades?pendencia=esquecidas&arquivadas=1");
    expect(h("impedimentosAbertos", { impedimentosAbertos: 1, impedimentoOsId: "os6" })).toBe("/ordens/os6");
    expect(h("impedimentosAbertos", { impedimentosAbertos: 2, impedimentoOsId: "os6" })).toBe("/atividades?pendencia=impedimento&arquivadas=1");
    expect(h("visitasEquipeInativa", { visitasEquipeInativa: 1, visitaEquipeInativaOsId: "os9" })).toBe("/ordens/os9");
    expect(h("visitasEquipeInativa", { visitasEquipeInativa: 2, visitaEquipeInativaOsId: "os9" })).toBe("/atividades?pendencia=equipe_inativa&arquivadas=1");
    expect(h("visitasNaoConcluidas", { visitasNaoConcluidas: 3, naoConcluidaOsId: "os7" })).toBe("/atividades?pendencia=nao_concluida&arquivadas=1");
    const fora = (x: object) => ({ foraDoNumero: { contasPagarHoje: 0, contasReceberHoje: 0, ...x } });
    expect(h("relatorioSemContato", fora({ relatoriosSemContato: 1, relatorioSemContatoClienteId: "c1" }))).toBe("/clientes/c1/editar?aba=comunicacao");
    expect(h("relatorioSemContato", fora({ relatoriosSemContato: 23, relatorioSemContatoClienteId: "c1" }))).toBe("/clientes?relatorio=sem_contato&perfil=todos&inativos=todos");
    expect(h("chamadosPortal", { chamadosPortal: 1 })).toBe("/solicitacoes");
    expect(h("contasPagarHoje", {})).toBe(`/financeiro/contas-pagar?${CONTAS_HOJE}`);
    expect(h("contasReceberHoje", {})).toBe("/financeiro/contas-receber?card=VENCE_HOJE&periodo=hoje");
    expect(h("contasPagarVencidas", {})).toBe("/financeiro/contas-pagar?card=VENCIDO&periodo=todos");
    expect(h("contasReceberVencidas", {})).toBe("/financeiro/contas-receber?card=VENCIDO&periodo=todos");
  });

  it("número que não veio (resposta de versão anterior) conta como zero; as contas sem 'foraDoNumero' também", () => {
    const { foraDoNumero: _, ...semContas } = ZERO;
    const parcial = { ...semContas, osSemTecnico: undefined } as unknown as DadosPendencias;
    expect([itemPendencia("osSemTecnico", parcial).valor, itemPendencia("contasPagarHoje", parcial).valor, itemPendencia("contasReceberHoje", parcial).valor]).toEqual([0, 0, 0]);
  });

  it("cada item tem o seu grupo do escopo do sino (a segunda trava da tela usa o mesmo)", () => {
    expect(Object.fromEntries((Object.keys(PENDENCIAS) as (keyof typeof PENDENCIAS)[]).map((id) => [id, escopoDoItem(id)]))).toEqual({
      // WhatsApp PR 5: os alarmes das conversas, para quem atende ou vê todas
      whatsappSemResposta: "whatsapp", whatsappSemOs: "whatsapp",
      chamadosPortal: "osSemTecnico",
      osSemTecnico: "osSemTecnico", osAtrasadas: "prazos", atividadesEsquecidas: "atividadesEsquecidas", impedimentosAbertos: "impedimentos", visitasNaoConcluidas: "impedimentos", visitasEquipeInativa: "impedimentos", comentariosCampo: "comentariosCampo",
      // A34: as ocorrências que a pessoa trata (escopo próprio, pelo tipo que ela trata)
      ocorrenciasComigo: "ocorrencias",
      // Varredura operacional, PR 6: os documentos e as despesas do veículo, para quem vê a frota
      documentosVencendo: "veiculos",
      // Mês da frota: a revisão do veículo, vencida ou próxima
      revisoesVeiculo: "veiculos",
      pmocsVencendo: "pmoc", pmocOsAtrasadas: "pmoc", pmocDevolvidos: "pmoc", pmocParaAprovar: "pmoc", ocorrenciasNovas: "pmoc", obrasAtrasadas: "projetos", medicoesAEmitir: "medicoesObra", medicoesAguardando: "medicoesObra",
      // Projetos O-3 (PR C): os avisos de custo da obra, para quem vê o custo
      osObraSemMaterial: "custoObra", notasSemObra: "notasSemObra", obrasCustoAcima: "custoObra",
      laudosVencidos: "pmoc", laudosAusentes: "pmoc", laudosVencendo: "pmoc", orcamentosVencendo: "orcamentosVencendo", descontosAAprovar: "descontosAAprovar", osAFaturar: "osAFaturar", faturasAuto: "osAFaturar",
      // R5: o orçamento a fazer (no prazo e vencido), para quem faz orçamento
      orcamentosAFazer: "orcamentosAFazer", orcamentosAFazerVencidos: "orcamentosAFazer",
      // Rotinas: rotina automática com falha, para o administrador (Configurações › Gerenciar)
      rotinasComFalha: "rotinas",
      // LGPD: exportação completa gerada por outro administrador (só o administrador)
      exportacoesCompletas: "exportacaoCompleta",
      despesasCampo: "despesasCampo", contasPagarHoje: "contasPagarHoje",
      // Lacunas do Conta Azul: as vencidas, para quem vê as contas do dia
      contasPagarVencidas: "contasPagarHoje", contasReceberVencidas: "contasReceberHoje",
      contasReceberHoje: "contasReceberHoje", estoqueNegativoCampo: "estoqueNegativoCampo", pedidosCliente: "pedidosCliente",
      // PC-2: os pedidos do portal para conferir (quem vê OS, como o pedido do cliente)
      pedidosConferir: "pedidosCliente",
      // PJ4.2 (item 17): o material de campo a conferir tem o seu grupo
      materiaisConferir: "materiaisConferir",
      // Notificações definidas pela gestão: colaborador sem notificações no celular (quem vê Equipes)
      semNotificacoes: "semNotificacoes",
      // Anotações 01/12 (D): as ARTs vencendo/vencidas (quem vê Clientes)
      artsVencidas: "arts", artsVencendo: "arts", artsSemUso: "arts",
      // Proposta 5.4: os contratos vencendo, para quem decide o contrato (Contratos › Editar, o grupo dos reajustes)
      contratosVencendo: "reajustes", contratosVencidos: "reajustes", locaisForaDoContrato: "reajustes",
      // Licitações, fase 1: os documentos da empresa vencidos/vencendo (quem vê Documentos da empresa)
      documentosEmpresaVencidos: "documentosEmpresa", documentosEmpresaVencendo: "documentosEmpresa",
      // Licitações, PR C: as datas críticas para quem vê Licitações; o documento antes da sessão pede ver os dois módulos
      licitacaoDatasAtrasadas: "licitacoes", licitacaoDatasProximas: "licitacoes", licitacoesDocumentoAntes: "licitacoesDocumentos",
      // R2: cliente sem contato para receber relatório (quem envia o relatório ao cliente)
      relatorioSemContato: "relatorioSemContato",
      // OS a conferir (a fila da conferência; era "Materiais a conferir"): quem confere os materiais
      conferenciaMateriais: "conferenciaMateriais",
      // Pedido da sessão App: o "Cheguei" que não avisou o cliente (quem vê OS)
      avisosChegada: "avisosChegada",
      // Boletos A5: o certificado do banco (quem configura o banco)
      certificadoBancoVencido: "certificadoBanco", certificadoBancoVencendo: "certificadoBanco",
      // O certificado digital A1 (quem cuida de Dados fiscais: Financeiro › Fiscal, fora do somente leitura)
      certificadoDigitalVencido: "certificadoDigital", certificadoDigitalVencendo: "certificadoDigital",
      // Anotação do Edione: equipamento com dado alterado em campo, a conferir (quem confere o cadastro)
      cadastrosAConferir: "cadastrosAConferir",
      // Retorno programado: a manutenção a confirmar com o cliente (quem cuida dos retornos)
      retornosAConfirmar: "retornos",
      // Cobrança C5: as duplicadas para quem vê Contas a pagar; a receita sem NFS-e para quem emite nota (Fiscal)
      despesasDuplicadas: "despesasDuplicadas", receitasSemNfse: "receitasSemNfse",
      // Folha do mês sem gerar: quem vê a folha
      folhaAGerar: "folha",
    });
  });
});

describe("as regras novas como where", () => {
  it("OS sem técnico: em aberto, com atividade em aberto sem técnico ou sem atividade (a cancelada não conta)", () => {
    expect(ATIVIDADE_EM_ABERTO).toEqual(["AGENDADA", "EM_ANDAMENTO"]);
    // 20/11/2026, 12:00 em Brasília: o mês corrente vai até 01/12/2026 00:00 de Brasília (03:00 UTC)
    // Empresa grande (12/2026): a lista dos status em aberto no lugar de "fora dos finais" (o banco usa o índice); as
    // duas formas são a mesma enquanto em aberto + finais cobrirem o enum (tests/unit/os-em-aberto-status)
    expect(whereOsSemTecnico(new Date("2026-11-20T15:00:00.000Z"))).toEqual({
      status: { in: ["ABERTA", "AGUARDANDO_ATENDIMENTO", "AGENDADA", "EM_ANDAMENTO", "PAUSADA", "AGUARDANDO_PECA"] },
      OR: [
        { atividades: { some: { status: { in: ["AGENDADA", "EM_ANDAMENTO"] }, tecnicoId: null } } },
        // Técnico inativo ou demitido: ninguém vai atender até trocar
        { atividades: { some: { status: { in: ["AGENDADA", "EM_ANDAMENTO"] }, tecnico: { ativo: false } } } },
        { atividades: { none: { status: { not: "CANCELADA" } } } },
      ],
      // PMOC B-1: a OS do cronograma do PMOC só conta do mês corrente para trás (a do mês e as atrasadas)
      AND: [{ OR: [
        { pmocExecucoes: { none: {} } },
        { atividades: { some: { status: { in: ["AGENDADA", "EM_ANDAMENTO"] }, dataAgendada: { lt: new Date("2026-12-01T03:00:00.000Z") } } } },
      ] }],
      // A solicitação ainda não aceita tem o item dela: não conta duas vezes
      NOT: { origem: { in: ["PORTAL_CLIENTE", "WHATSAPP"] }, status: "AGUARDANDO_ATENDIMENTO" },
    });
  });

  it("orçamento vencendo: enviado, de hoje até hoje + N dias (inclusive); o padrão é 3", () => {
    const hoje = new Date(Date.UTC(2027, 2, 10));
    expect(DIAS_ORCAMENTO_VENCENDO_PADRAO).toBe(3);
    expect(whereOrcamentoVencendo(hoje, 3)).toEqual({ status: "ENVIADO", validadeEm: { gte: hoje, lte: new Date(Date.UTC(2027, 2, 13)) } });
  });

  it("filtros das listas: ?tecnico=sem e ?validade=vencendo entram no AND; outro valor é ignorado", () => {
    const agora = new Date("2027-03-10T15:00:00.000Z");
    expect(whereOrdens("e1", { tecnico: "sem" }, agora).AND).toContainEqual(whereOsSemTecnico());
    expect(whereOrdens("e1", { tecnico: "x", periodo: "todos" }, agora).AND).toBeUndefined();
    const hoje = new Date(Date.UTC(2027, 2, 10));
    expect(whereOrcamentos("e1", { validade: "vencendo" }, agora).AND).toContainEqual(whereOrcamentoVencendo(hoje, 3));
    expect(whereOrcamentos("e1", { validade: "vencendo" }, agora, 7).AND).toContainEqual(whereOrcamentoVencendo(hoje, 7));
    expect(whereOrcamentos("e1", { validade: "x" }, agora).AND).toBeUndefined();
  });
});
