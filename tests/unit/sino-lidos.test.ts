/**
 * O sino lido (lib/alertas/lidos) — a regra pura: assinatura, o lido de hoje, o número só do não lido,
 * a volta com um aviso novo ou no outro dia, e o guardado malformado (que nunca quebra o sino).
 */
import { describe, expect, it } from "vitest";
import { AVISOS_DO_NUMERO, assinaturaDoAviso, avisosLidos, ehAvisoDoNumero, estaLido, lerLidos, lidoCobre, marcarLido, numeroDoSino, totalDoSino } from "@/lib/alertas/lidos";
import { PENDENCIAS, avisoDoItem, type IdPendencia } from "@/lib/alertas/pendencias";

const HOJE = "2026-11-27", ONTEM = "2026-11-26";

describe("assinatura do aviso", () => {
  it("é a contagem e o registro mais recente (quando o aviso tem um); muda quando chega um novo", () => {
    expect(assinaturaDoAviso({ osSemTecnico: 3, osSemTecnicoId: "os1" }, "osSemTecnico")).toBe("3:os1");
    expect(assinaturaDoAviso({ osSemTecnico: 3, osSemTecnicoId: "os2" }, "osSemTecnico")).toBe("3:os2");
    expect(assinaturaDoAviso({ prazosVencidos: 2 }, "prazosVencidos")).toBe("2:");
    // campo que não veio (resposta de outra versão) conta como zero; negativo também
    expect(assinaturaDoAviso({}, "pedidosPendentes")).toBe("0:");
    expect(assinaturaDoAviso({ pedidosPendentes: -1 }, "pedidosPendentes")).toBe("0:");
    expect(assinaturaDoAviso({ orcamentosRespondidos: 1, orcamentoRespondidoId: null }, "orcamentosRespondidos")).toBe("1:");
  });
});

describe("lido de hoje", () => {
  const d = { osSemTecnico: 3, osSemTecnicoId: "os1", prazosVencidos: 2, pedidosPendentes: 5 };
  it("o lido tira o aviso do número; o total geral continua com todos", () => {
    const lidos = marcarLido({}, "osSemTecnico", "3:os1", HOJE);
    expect(lidos).toEqual({ osSemTecnico: { assinatura: "3:os1", dia: HOJE } });
    expect(totalDoSino(d)).toBe(10);
    expect(numeroDoSino(d, lidos, HOJE)).toBe(7);
    expect(numeroDoSino(d, {}, HOJE)).toBe(10);
    expect(avisosLidos(d, lidos, HOJE)).toEqual(["osSemTecnico"]);
    expect(estaLido(lidos, d, "osSemTecnico", HOJE)).toBe(true);
    expect(estaLido(lidos, d, "prazosVencidos", HOJE)).toBe(false);
  });
  it("chegou um novo (outra contagem ou outro registro): volta a contar inteiro", () => {
    const lidos = marcarLido({}, "osSemTecnico", "3:os1", HOJE);
    expect(numeroDoSino({ ...d, osSemTecnico: 4 }, lidos, HOJE)).toBe(11);
    expect(numeroDoSino({ ...d, osSemTecnicoId: "os9" }, lidos, HOJE)).toBe(10);
    expect(avisosLidos({ ...d, osSemTecnico: 4 }, lidos, HOJE)).toEqual([]);
  });
  it("anotação do Edione (07/12): resolver PARTE do aviso (a contagem cai) não desfaz o lido — o toque continua marcado", () => {
    const lidos = marcarLido({}, "osSemTecnico", "3:os1", HOJE);
    // leu/resolveu 1 dos 3: o mesmo mais recente, ou outro (o mais recente foi o resolvido)
    expect(estaLido(lidos, { ...d, osSemTecnico: 2 }, "osSemTecnico", HOJE)).toBe(true);
    expect(estaLido(lidos, { ...d, osSemTecnico: 2, osSemTecnicoId: "os0" }, "osSemTecnico", HOJE)).toBe(true);
    expect(numeroDoSino({ ...d, osSemTecnico: 2 }, lidos, HOJE)).toBe(7);
    // aviso sem registro (só contagem): caiu continua lido; subiu volta
    const l2 = marcarLido({}, "prazosVencidos", "2:", HOJE);
    expect(estaLido(l2, { prazosVencidos: 1 }, "prazosVencidos", HOJE)).toBe(true);
    expect(estaLido(l2, { prazosVencidos: 3 }, "prazosVencidos", HOJE)).toBe(false);
    // mesma contagem com outro mais recente = um saiu e outro chegou: volta
    expect(lidoCobre("3:os1", "3:os2")).toBe(false);
    expect(lidoCobre("3:os1", "2:os2")).toBe(true);
    expect(lidoCobre("lixo", "1:")).toBe(false);
  });
  it("no outro dia volta a contar; o guardado de outros dias é descartado ao ler e ao marcar", () => {
    const lidos = marcarLido({}, "osSemTecnico", "3:os1", ONTEM);
    expect(numeroDoSino(d, lidos, HOJE)).toBe(10);
    expect(lerLidos(lidos, HOJE)).toEqual({});
    expect(marcarLido(lidos, "prazosVencidos", "2:", HOJE)).toEqual({ prazosVencidos: { assinatura: "2:", dia: HOJE } });
    // o de hoje fica ao marcar outro
    expect(Object.keys(marcarLido(marcarLido({}, "osSemTecnico", "3:os1", HOJE), "prazosVencidos", "2:", HOJE))).toEqual(["osSemTecnico", "prazosVencidos"]);
  });
  it("aviso lido que zerou não aparece como lido (nem tira do número)", () => {
    const lidos = marcarLido({}, "prazosVencidos", "0:", HOJE);
    expect(avisosLidos({ prazosVencidos: 0 }, lidos, HOJE)).toEqual([]);
  });
  it("guardado malformado não quebra: lista, texto, campo estranho, dia inválido, assinatura gigante", () => {
    for (const g of [null, undefined, "x", 3, [], { osSemTecnico: "3:os1" }, { osSemTecnico: { assinatura: 3, dia: HOJE } }, { osSemTecnico: { assinatura: "3:os1", dia: "27/11/2026" } }, { osSemTecnico: { assinatura: "x".repeat(201), dia: HOJE } }, { toString: { assinatura: "1:", dia: HOJE } }]) {
      expect(lerLidos(g, HOJE)).toEqual({});
    }
    expect(lerLidos({ osSemTecnico: { assinatura: "3:os1", dia: HOJE, extra: 1 }, foo: { assinatura: "1:", dia: HOJE } }, HOJE)).toEqual({ osSemTecnico: { assinatura: "3:os1", dia: HOJE } });
  });
});

describe("os avisos do número", () => {
  it("só campos conhecidos; as contas do dia e a revisão chegando ficam fora", () => {
    expect(ehAvisoDoNumero("osSemTecnico")).toBe(true);
    for (const c of ["contasPagarHoje", "contasReceberHoje", "total", "toString", "__proto__"]) expect(ehAvisoDoNumero(c)).toBe(false);
    expect(Object.keys(AVISOS_DO_NUMERO)).toHaveLength(57); // Equipe inativa: visitasEquipeInativa; Desconto a aprovar: descontosAAprovar; Mês da frota: revisoesVeiculo; Boleto do Inter: boletosAConferir; LGPD: exportacoesCompletas; faturasAprovadas (caçada do cliente); Licitações PR C: licitacaoDatasAtrasadas e licitacaoDatasProximas; A34: ocorrenciasComigo; R5: orcamentosAFazer e orcamentosAFazerVencidos; WhatsApp PR 5: whatsappSemResposta e whatsappSemOs; PC-2: pedidosConferir; D1: impedimentosAbertos e visitasNaoConcluidas; PJ4.2: materiaisConferir; PMOC PR C: laudosVencendo e laudosVencidos; PMOC: ocorrenciasNovas; Admissão: fimExperiencia
  });
  it("cada item do painel que está no número tem o seu aviso (OS atrasadas = atendimentosAtraso); as contas do dia não", () => {
    const m = Object.fromEntries((Object.keys(PENDENCIAS) as IdPendencia[]).map((id) => [id, avisoDoItem(id)]));
    expect(m).toEqual({
      // WhatsApp PR 5: os dois alarmes das conversas entram no número
      whatsappSemResposta: "whatsappSemResposta", whatsappSemOs: "whatsappSemOs",
      chamadosPortal: "chamadosPortal",
      osSemTecnico: "osSemTecnico", osAtrasadas: "atendimentosAtraso", atividadesEsquecidas: "atividadesEsquecidas", impedimentosAbertos: "impedimentosAbertos", visitasNaoConcluidas: "visitasNaoConcluidas", visitasEquipeInativa: "visitasEquipeInativa", comentariosCampo: "comentariosCampo",
      ocorrenciasComigo: "ocorrenciasComigo", // A34
      documentosVencendo: "documentosVencendo", // PR 6: o mesmo aviso do número do sino
      revisoesVeiculo: "revisoesVeiculo",
      pmocsVencendo: "pmocsVencendo", ocorrenciasNovas: "ocorrenciasNovas", obrasAtrasadas: null, medicoesAEmitir: null, medicoesAguardando: null,
      // Projetos O-3 (PR C): os avisos de custo ficam fora do número
      osObraSemMaterial: null, notasSemObra: null, obrasCustoAcima: null,
      laudosVencidos: "laudosVencidos", laudosAusentes: null, laudosVencendo: "laudosVencendo", orcamentosVencendo: "orcamentosVencendo", descontosAAprovar: "descontosAAprovar", osAFaturar: null, faturasAuto: null,
      // R5: o orçamento a fazer entra no número (o vencido com o seu próprio aviso)
      orcamentosAFazer: "orcamentosAFazer", orcamentosAFazerVencidos: "orcamentosAFazerVencidos",
      // Rotinas: rotina automática com falha fica fora do número (é um estado, some quando volta a dar certo)
      rotinasComFalha: null,
      // LGPD: outro administrador gerou a exportação completa: entra no número
      exportacoesCompletas: "exportacoesCompletas",
      despesasCampo: "despesasCampo",
      contasPagarHoje: null, contasReceberHoje: null, estoqueNegativoCampo: "estoqueNegativoCampo",
      // Lacunas do Conta Azul: as vencidas ficam fora do número, como as do dia
      contasPagarVencidas: null, contasReceberVencidas: null,
      // PC-1: o painel conta todas as OS que esperam o pedido (fora do número); o sino conta só as atrasadas (pedidosAtrasados)
      pedidosCliente: null,
      // PC-2: os pedidos do portal para conferir entram no número (o lido volta a contar quando chega outro)
      pedidosConferir: "pedidosConferir",
      // PJ4.2 (item 17): o material de campo a conferir entra no número
      materiaisConferir: "materiaisConferir",
      // colaborador sem notificações no celular: só no painel, fora do número (é um estado, não a tarefa do dia)
      semNotificacoes: null, pmocOsAtrasadas: null, pmocDevolvidos: null, pmocParaAprovar: null,
      // Anotações 01/12 (D): as ARTs ficam no painel, fora do número
      artsVencidas: null, artsVencendo: null, artsSemUso: null,
      // Proposta 5.4: os contratos vencendo ficam no painel, fora do número
      contratosVencendo: null, contratosVencidos: null,
      // Local com plano ativo fora do contrato: só no painel, fora do número
      locaisForaDoContrato: null,
      // Licitações, fase 1: os documentos da empresa ficam no painel, fora do número
      documentosEmpresaVencidos: null, documentosEmpresaVencendo: null,
      // Licitações, PR C: as datas críticas entram no número; o documento antes da sessão fica no painel
      licitacaoDatasAtrasadas: "licitacaoDatasAtrasadas", licitacaoDatasProximas: "licitacaoDatasProximas", licitacoesDocumentoAntes: null,
      // R2: cliente sem contato para receber relatório fica no painel, fora do número
      relatorioSemContato: null,
      // OS a conferir (era "Materiais a conferir") fica no painel e, desde a parte 5c, no sino, fora do número
      conferenciaMateriais: null,
      // Pedido da sessão App: o "Cheguei" que não avisou o cliente fica no painel, fora do número
      avisosChegada: null,
      // Boletos A5: o certificado do banco fica no painel, fora do número
      certificadoBancoVencido: null, certificadoBancoVencendo: null,
      // O certificado digital A1 (o da nota fiscal) fica no painel, fora do número
      certificadoDigitalVencido: null, certificadoDigitalVencendo: null,
      // Anotação do Edione: o cadastro de equipamento a conferir fica no painel, fora do número
      cadastrosAConferir: null,
      // Retorno programado: a manutenção a confirmar fica no painel, fora do número
      retornosAConfirmar: null,
      // Cobrança C5: despesa possivelmente duplicada e receita de serviço sem NFS-e ficam fora do número (no sino e no painel)
      despesasDuplicadas: null, receitasSemNfse: null,
      // Folha do mês sem gerar perto do dia do salário: fora do número
      folhaAGerar: null,
    });
  });
});
