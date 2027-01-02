import { juntarConfig } from "@/lib/ao-mesmo-tempo/config";
import { lerEnvioDaRota } from "@/lib/ao-mesmo-tempo/config-rota";
import { NextRequest, NextResponse } from "next/server";
import { GARANTIA_SERVICO_DIAS_MAX } from "@/lib/garantia/regras";
import { erroDeValidacao } from "@/lib/forms/erros-server";
import { limiteHorasSchema } from "@/lib/tecnico/andamento";
import { modoSimultaneasSchema } from "@/lib/tecnico/simultaneas";
import { MODOS_CORRECAO } from "@/lib/equipamento/alteracoes-campo";
import { limiteFotosGeraisSchema } from "@/lib/tecnico/fotos-gerais";
import { raioChegadaSchema } from "@/lib/tecnico/chegada-gps";
import { auth } from "@/lib/auth";
import { pode } from "@/lib/permissoes";
import { prisma } from "@/lib/prisma";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { linhasNaoIncluso, normasValidas } from "@/lib/orcamentos/proposta";
import { COBRANCAS_MATERIAIS } from "@/lib/orcamentos/materiais";
import { MSG_REGUA, lerRegua } from "@/lib/pedido-cliente/lembretes";
import { TIPOS_DO_APP } from "@/lib/push/regras-app";
import { lerRegrasPrimeiroAcesso, regrasPrimeiroAcessoSchema } from "@/lib/tecnico/primeiro-acesso";
import { lerLocaisExterna, locaisExternaSchema, locaisNoPadrao } from "@/lib/tecnico/unidade-externa";
import { lerRegrasSituacao, regrasSituacaoNoPadrao, regrasSituacaoSchema } from "@/lib/tecnico/regras-situacao";
import { limiteDeVideosSchema } from "@/lib/portal/limite-video";
import { ACAO_TOLERANCIA, TOLERANCIA_MAXIMA_DIAS, mudancaDaTolerancia } from "@/lib/portal/conformidade";
import { registrarTrilha } from "@/lib/auditoria/trilha-server";
import { DIAS_PENDENCIA_MAX } from "@/lib/orcamentos/pendencia";
import { DIAS_LEITURA_MAX } from "@/lib/os/continuidade";
import { validarDataUrl } from "@/lib/anexos-server";
import { MSG_PORTAL_LOGO_TAMANHO, MSG_PORTAL_LOGO_TIPO, PORTAL_LOGO_MAX, PORTAL_LOGO_TIPOS } from "@/lib/portal/logo";

/** Texto curto opcional: vazio = sem padrão (null) */
const textoPadrao = (max: number) =>
  z.string().trim().max(max, "Texto muito longo. Reduza o texto.").nullable().optional().transform((v) => (v === undefined ? undefined : v || null));

/** O nome que a tela mostra, para dizer o que a outra pessoa mudou (o liga e desliga não precisa) */
const ROTULOS_GERAIS: Record<string, string> = {
  garantiaServicoDias: "Garantia do serviço (dias)", appFotosGeraisLimite: "Limite de fotos gerais", appCorrigirEquipamento: "Correção dos dados do equipamento",
  appAlertaAndamentoHoras: "Alerta de atividade aberta (horas)", appOsSimultaneas: "OS ao mesmo tempo", appPushRegras: "Avisos do app",
  appRaioChegadaM: "Distância da chegada", appPrimeiroAcesso: "Primeiro acesso", appLocaisExterna: "Locais da unidade externa", appSituacaoEquipamento: "Situação do equipamento",
  portalCorPrimaria: "Cor primária do portal", portalLogo: "Logo do portal", portalBoasVindas: "Mensagem de boas-vindas",
  preventivaToleranciaDias: "Tolerância da preventiva (dias)", portalVideosPorChamado: "Vídeos por chamado", portalVideosPorDia: "Vídeos por dia",
  issAliquota: "Alíquota de ISS (%)", orcamentoValidadeDias: "Validade padrão (dias)", pedidoClienteDiasAlerta: "Aviso do pedido do cliente (dias)",
  orcamentoPendenciaDias: "Prazo do orçamento a fazer (dias)", pedidoLembretesDias: "Dias dos lembretes", orcamentoGarantiaServico: "Garantia dos serviços",
  orcamentoGarantiaPecas: "Garantia das peças", orcamentoNaoIncluso: "Não incluso", orcamentoNormas: "Normas atendidas",
  orcamentoCobrancaMateriais: "Como os materiais entram na cobrança", materiaisToleranciaPct: "Tolerância dos materiais (%)",
  conferenciaQuais: "Quais OS passam pela conferência", conversaOsDiasLeitura: "Dias de leitura da conversa",
};
/** Número que a tela sempre mostra preenchido: apagado (vazio) é erro no campo, não "sem mudança"; ausente ou nulo fica como está */
const numeroObrigatorio = (v: unknown) => (v == null ? undefined : typeof v === "string" && !v.trim() ? NaN : Number(v));

const configuracaoSchema = z.object({
  clienteEmailObrigatorio: z.boolean().optional(),
  clienteWhatsappObrigatorio: z.boolean().optional(),
  clienteTelefoneObrigatorio: z.boolean().optional(),
  clienteCepObrigatorio: z.boolean().optional(),
  clienteExigirUnidade: z.boolean().optional(),
  // A19: o "Em andamento" ao vivo nas telas do escritório
  osAndamentoAoVivo: z.boolean().optional(),
  osExigirPrestacaoMaterial: z.boolean().optional(),
  // Lote 8: a garantia do serviço, em dias contados da conclusão da OS
  garantiaServicoDias: z.number({ invalid_type_error: "Informe os dias da garantia." }).int("Use um número inteiro de dias.")
    .min(0, "O número de dias não pode ser negativo. Informe 0 ou mais.").max(GARANTIA_SERVICO_DIAS_MAX, `No máximo ${GARANTIA_SERVICO_DIAS_MAX} dias.`).optional(),
  // A25: o previsto da OS gerada do orçamento vem dele
  osPrevistoDoOrcamento: z.boolean().optional(),
  // Orçamentos 18d: o aprovado gera sozinho a OS e a cobrança
  aprovacaoGeraOs: z.boolean().optional(),
  aprovacaoGeraCobranca: z.boolean().optional(),
  // O quadro Pagamento na página do orçamento aprovado
  orcamentoPagamentoNoLink: z.boolean().optional(),
  // App do colaborador (modo técnico) — por empresa
  appExibirDadosCliente: z.boolean().optional(),
  appExibirContatosCliente: z.boolean().optional(),
  appEsconderValores: z.boolean().optional(),
  appMarcaDagua: z.boolean().optional(),
  appMarcaDaguaOs: z.boolean().optional(),
  appMarcaDaguaEndereco: z.boolean().optional(),
  appMarcaDaguaCoordenadas: z.boolean().optional(),
  appExigirLocalizacao: z.boolean().optional(),
  appFotoSomenteCamera: z.boolean().optional(),
  appFotosGeraisLimite: limiteFotosGeraisSchema.optional(),
  appConclusaoObrigatoria: z.boolean().optional(),
  appUmDispositivo: z.boolean().optional(),
  appCadastrarEquipamento: z.boolean().optional(),
  appDesvincularEquipamento: z.boolean().optional(),
  // P-08: o "Atendimento anterior" do app procura também em outras OS da mesma unidade
  appAnteriorOutrasOs: z.boolean().optional(),
  // A24/A30: "O técnico corrige dados do equipamento"
  appCorrigirEquipamento: z.enum(MODOS_CORRECAO).optional(),
  appAvisarCliente: z.boolean().optional(),
  appOQueLevar: z.boolean().optional(),
  appAlertaAndamentoHoras: limiteHorasSchema.optional(),
  appLancarDespesas: z.boolean().optional(),
  // A9: o app pergunta "Quem está com você hoje?" na atividade com duas pessoas ou mais
  appPerguntarPresentes: z.boolean().optional(),
  appAssumirVisita: z.boolean().optional(),
  // Item 9 (2ª rodada): o app mede o próprio uso para o painel Métricas do app
  appMedirUso: z.boolean().optional(),
  // Leva campo 05/12 (item 18): OS simultâneas do técnico — só as 3 opções (texto no banco, sem enum)
  appOsSimultaneas: modoSimultaneasSchema.optional(),
  // Notificações do colaborador definidas pela gestão: só os avisos do app e só os 3 estados (o resto é recusado)
  // (nula = o padrão do código: a tela geral manda a configuração inteira de volta, com a coluna ainda nula)
  appPushRegras: z.record(z.enum(TIPOS_DO_APP), z.enum(["OBRIGATORIO", "OPCIONAL", "DESLIGADO"])).nullable().optional()
    .transform((v) => (v === null ? Prisma.DbNull : v)),
  appRastrearLocalizacao: z.boolean().optional(),
  // Chegada pelo GPS (segunda rodada, item 5): o raio da pergunta "Chegou a <unidade>?" (0 = sem a pergunta; 30 a 1000 m)
  appRaioChegadaM: raioChegadaSchema.optional(),
  // A13 (segunda rodada, item 6): o primeiro acesso guiado — liga/desliga, o modo de cada item e o texto da LGPD da
  // empresa (nulo = o padrão de fábrica; a tela geral manda a configuração inteira de volta, com a coluna ainda nula)
  appPrimeiroAcesso: regrasPrimeiroAcessoSchema.nullable().optional()
    .transform((v) => (v === undefined ? undefined : v === null ? Prisma.DbNull : (lerRegrasPrimeiroAcesso(v) as unknown as Prisma.InputJsonObject))),
  // A31 (segunda rodada, item 12): as opções rápidas do Local da unidade externa no app (nulo ou igual ao de fábrica =
  // o padrão; lista vazia = sem opções rápidas). Até 12 opções, cada uma até 40 caracteres; repetidas saem
  appLocaisExterna: locaisExternaSchema.nullable().optional()
    .transform((v) => (v === undefined ? undefined : v === null || locaisNoPadrao(lerLocaisExterna(v)) ? Prisma.DbNull : lerLocaisExterna(v))),
  // Item 9 (2ª rodada, A22+A33): a Situação do equipamento no app (obrigatória/opcional/desligada) e a foto do problema
  // (opcional com lembrete/obrigatória). Nulo ou igual ao de fábrica = coluna vazia (a empresa segue o padrão)
  appSituacaoEquipamento: regrasSituacaoSchema.nullable().optional()
    .transform((v) => {
      if (v === undefined) return undefined;
      const r = v === null ? null : lerRegrasSituacao(v);
      return !r || regrasSituacaoNoPadrao(r) ? Prisma.DbNull : (r as unknown as Prisma.InputJsonObject);
    }),
  // Caçada CF4-3: a cor do portal é #RRGGBB (antes "azul" gravava e o portal ficava sem a cor); as boas-vindas têm teto
  portalCorPrimaria: z.string().trim().regex(/^#[0-9a-f]{6}$/i, "Cor do portal: use o formato #RRGGBB.").nullable().optional(),
  portalLogo: z.string().nullable().optional(),
  portalBoasVindas: z.string().max(1000, "Mensagem de boas-vindas: até 1000 caracteres.").nullable().optional(),
  // Portal: confirmar os serviços pendentes antes de abrir chamado novo (a saída de emergência existe sempre)
  portalAceiteObrigatorio: z.boolean().optional(),
  aceitePedirAvaliacao: z.boolean().optional(),
  // R14: "Confirmar recebimento" no link do relatório (nasce ligada; o interruptor da tela é da sessão de Configurações)
  relatorioConfirmarRecebimento: z.boolean().optional(),
  // Rodada 3 (PR 3): dias depois do fim do mês de competência em que a preventiva do PMOC ainda conta como em dia
  preventivaToleranciaDias: z.preprocess(
    (v) => (v === "" || v == null ? undefined : Number(v)),
    z.number({ invalid_type_error: "Tolerância inválida. Informe um número inteiro." }).int("A tolerância é em dias inteiros")
      .min(0, `A tolerância vai de 0 a ${TOLERANCIA_MAXIMA_DIAS} dias`).max(TOLERANCIA_MAXIMA_DIAS, `A tolerância vai de 0 a ${TOLERANCIA_MAXIMA_DIAS} dias`).optional()
  ),
  // Portal: quantos vídeos o cliente envia por chamado e por dia
  portalVideosPorChamado: limiteDeVideosSchema.optional(),
  portalVideosPorDia: limiteDeVideosSchema.optional(),
  // ISS (%) sobre serviços nos orçamentos — 0 a 100, em centésimos
  issAliquota: z.preprocess(
    (v) => (v === "" || v == null ? undefined : Number(String(v).replace(",", "."))),
    z.number({ invalid_type_error: "Alíquota de ISS inválida. Informe de 0 a 100%." }).min(0, "A alíquota de ISS vai de 0 a 100%").max(100, "A alíquota de ISS vai de 0 a 100%")
      .transform((v) => Math.round(v * 100) / 100).optional()
  ),
  // Padrões do orçamento novo (cada orçamento grava os seus e pode editar)
  orcamentoValidadeDias: z.preprocess(
    numeroObrigatorio,
    z.number({ invalid_type_error: "Validade inválida. Informe de 1 a 365 dias." }).int("A validade é em dias inteiros")
      .min(1, "A validade vai de 1 a 365 dias").max(365, "A validade vai de 1 a 365 dias").optional()
  ),
  // Pedido do cliente (lib/pedido-cliente): o sino avisa a OS que espera o pedido há mais que estes dias
  pedidoClienteDiasAlerta: z.preprocess(
    numeroObrigatorio,
    z.number({ invalid_type_error: "Prazo do aviso inválido. Informe de 1 a 90 dias." }).int("O prazo do aviso é em dias inteiros")
      .min(1, "O aviso vai de 1 a 90 dias").max(90, "O aviso vai de 1 a 90 dias").optional()
  ),
  // R5: o prazo do "Orçamento a fazer" (dias úteis depois da conclusão da OS; padrão 2)
  orcamentoPendenciaDias: z.preprocess(
    numeroObrigatorio,
    z.number({ invalid_type_error: "Prazo do orçamento a fazer inválido. Informe os dias úteis." }).int("O prazo é em dias úteis inteiros")
      .min(1, `O prazo vai de 1 a ${DIAS_PENDENCIA_MAX} dias úteis`).max(DIAS_PENDENCIA_MAX, `O prazo vai de 1 a ${DIAS_PENDENCIA_MAX} dias úteis`).optional()
  ),
  // PC-2: os lembretes por e-mail ao contato de compras e a régua (dias desde a conclusão; padrão 3, 7 e 15)
  pedidoLembretesAtivo: z.boolean().optional(),
  pedidoLembretesDias: z.unknown().optional().transform((v, ctx) => {
    if (v === undefined || v === null) return undefined;
    const r = lerRegua(v);
    if (!r) { ctx.addIssue({ code: z.ZodIssueCode.custom, message: MSG_REGUA }); return z.NEVER; }
    return r;
  }),
  orcamentoGarantiaServico: textoPadrao(200),
  orcamentoGarantiaPecas: textoPadrao(200),
  orcamentoNaoIncluso: z.string().max(4000, "\"Não incluso\" muito longo").nullable().optional()
    .transform((v) => (v === undefined ? undefined : linhasNaoIncluso(v).join("\n") || null)),
  orcamentoNormas: z.array(z.string().max(40)).max(20).optional().transform((v) => (v === undefined ? undefined : normasValidas(v))),
  // Leva D: padrão de "mostrar materiais" no documento do cliente. "Orçamento E": o antigo "mostrar valores dos
  // materiais" ainda é aceito (tela velha aberta) e ignorado — não muda mais nada (a coluna fica no banco)
  orcamentoMostrarMateriais: z.boolean().optional(),
  // "Orçamento E2": como a empresa cobra os materiais (vale para os orçamentos e OS que nascerem daqui em diante)
  orcamentoCobrancaMateriais: z.enum(COBRANCAS_MATERIAIS, { errorMap: () => ({ message: "Escolha como os materiais entram na cobrança." }) }).optional(),
  orcamentoMostrarValoresMateriais: z.boolean().optional(),
  // A17: a fila "Conferir materiais" (padrão ligada), o destaque "Fora do previsto" (%, padrão 50) e o estoque do
  // veículo (padrão desligado)
  conferirMateriais: z.boolean().optional(),
  materiaisToleranciaPct: z.preprocess(
    (v) => (v === "" || v == null ? undefined : Number(v)),
    z.number({ invalid_type_error: "Tolerância inválida. Informe um número inteiro." }).int("A tolerância é em % inteiro")
      .min(1, "A tolerância vai de 1 a 1000%").max(1000, "A tolerância vai de 1 a 1000%").optional()
  ),
  controlarEstoqueVeiculo: z.boolean().optional(),
  // Lacunas de Compras e Estoque: recusar a saída que deixaria o saldo negativo (separação e saída manual)
  bloquearEstoqueNegativo: z.boolean().optional(),
  // Inventário: concluir espera a aprovação de outra pessoa (desligado: concluir já ajusta o saldo)
  aprovarInventario: z.boolean().optional(),
  // Ficha da OS, parte 5 (etapa A conferir, lib/os/conferencia): quais OS passam pela conferência e se Faturar espera
  conferenciaQuais: z.enum(["TODAS", "DESTAQUE"], { errorMap: () => ({ message: "Escolha quais OS passam pela conferência." }) }).optional(),
  faturarEsperaConferencia: z.boolean().optional(),
  // A26: a conversa da OS entre as equipes (padrão ligada) e os dias, depois de concluída a OS, até ficar só para
  // leitura (padrão 30; 0 = nunca fecha)
  conversaOsAtiva: z.boolean().optional(),
  conversaOsDiasLeitura: z.preprocess(
    (v) => (v === "" || v == null ? undefined : Number(v)),
    z.number({ invalid_type_error: "Número de dias inválido. Informe um número inteiro." }).int("Os dias são inteiros")
      .min(0, `Os dias vão de 0 a ${DIAS_LEITURA_MAX}`).max(DIAS_LEITURA_MAX, `Os dias vão de 0 a ${DIAS_LEITURA_MAX}`).optional()
  ),
}).strict();

/**
 * "Exigir assinatura do cliente na OS" saiu da tela (não fazia nada: o aceite do cliente cobre), e
 * "Corrigir maiúsculas e minúsculas ao digitar" também (anotação 07/12: o texto fica como foi digitado).
 * Os outros nunca tiveram quem os lesse: sem tela e sem efeito.
 * As colunas continuam no banco, então os campos são tirados do que sai — e do que chega, porque uma
 * tela aberta antes da atualização ainda manda a configuração inteira de volta, com eles dentro.
 */
type CampoMorto = "osExigirAssinatura" | "corrigirDigitacao"
  | "clienteRtObrigatorio" | "clienteArtObrigatorio" | "clienteExigirDocumento"
  | "osExigirFoto" | "osPermitirSemContrato" | "osExigirQuestionario" | "osPermitirEdicaoConcluida"
  | "notifEmailAbrirOs" | "notifEmailConcluirOs" | "notifWhatsappAbrirOs" | "notifWhatsappConcluirOs"
  | "mostrarMapa" | "mostrarDistancia" | "mostrarTecnicoProximo";
const semCampoMorto = <T extends { [K in CampoMorto]?: unknown }>({
  osExigirAssinatura: _semUso, corrigirDigitacao: _semCorrecao,
  clienteRtObrigatorio: _rt, clienteArtObrigatorio: _art, clienteExigirDocumento: _documento,
  osExigirFoto: _foto, osPermitirSemContrato: _semContrato, osExigirQuestionario: _questionario, osPermitirEdicaoConcluida: _edicao,
  notifEmailAbrirOs: _emailAbrir, notifEmailConcluirOs: _emailConcluir, notifWhatsappAbrirOs: _whatsAbrir, notifWhatsappConcluirOs: _whatsConcluir,
  mostrarMapa: _mapa, mostrarDistancia: _distancia, mostrarTecnicoProximo: _proximo,
  ...resto
}: T) => resto;

/** O que a tela do Portal mostra: quem só visualiza Configurações lê o valor da empresa, nunca o padrão */
const CAMPOS_DO_PORTAL = new Set([
  "portalCorPrimaria", "portalLogo", "portalBoasVindas", "portalAceiteObrigatorio", "preventivaToleranciaDias", "portalVideosPorChamado", "portalVideosPorDia",
]);

export async function GET() {
  const session = await auth();
  if (!session) return NextResponse.json({ erro: "Sessão encerrada. Entre de novo." }, { status: 401 });

  const empresaId = session.user!.empresaId;

  let config = await prisma.configuracao.findUnique({ where: { empresaId } });

  if (!config) {
    config = await prisma.configuracao.create({
      data: { empresaId },
    });
  }

  // A configuração inteira é da tela de Configurações; o resto do sistema só precisa das regras do cadastro de cliente.
  // Com Configurações › visualizar, também os campos da tela do Portal (ela abre em leitura)
  const { permissoes, role } = session.user!;
  const { id, ...tudo } = semCampoMorto(config);
  if (pode(permissoes, "configuracoes", "gerenciar", role)) return NextResponse.json({ id, ...tudo });
  const vePortal = pode(permissoes, "configuracoes", "visualizar", role);
  return NextResponse.json({ id, ...Object.fromEntries(Object.entries(tudo).filter(([campo]) => campo.startsWith("cliente") || (vePortal && CAMPOS_DO_PORTAL.has(campo)))) });
}

export async function PUT(req: NextRequest) {
  const session = await auth();
  if (!session) return NextResponse.json({ erro: "Sessão encerrada. Entre de novo." }, { status: 401 });

  // Permissão, não role: quem tem "Configurações > Gerenciar" no perfil também pode (I5)
  if (!pode(session.user!.permissoes, "configuracoes", "gerenciar", session.user!.role)) {
    return NextResponse.json({ erro: "Sem permissão para alterar configurações. Fale com o administrador." }, { status: 403 });
  }

  const empresaId = session.user!.empresaId;
  const envio = await lerEnvioDaRota(req);
  const body = envio.corpo as Record<string, unknown>;

  // Remove campos de controle antes de validar (id/empresaId não são editáveis aqui) e os que têm
  // tela/rota própria (QR Code, impressão da OS e horário comercial) — a tela manda a configuração inteira de volta
  const {
    id: _id, empresaId: _empresaId, qrConfig: _qr, relatorioOsConfig: _rel, horarioComercial: _horario,
    // Checklist obrigatório no app: rota própria (/api/checklist-diario/config)
    checklistDiarioAtivo: _cdA, checklistDiarioDias: _cdD, checklistDiarioTemplateId: _cdT, checklistDiarioTodos: _cdTo, checklistDiarioTecnicos: _cdTe,
    checklistDiarioDesde: _cdDesde, // QA-56: o dia em que a regra foi ligada é do sistema
    conferenciaDesde: _confDesde, // Parte 5 (etapa A conferir): a hora em que a conferência passou a valer é do sistema
    // Implantação ("não se aplica / fazer depois"): rota própria (/api/implantacao/etapas); a tela geral não sobrescreve
    implantacaoDispensadas: _impl,
    // Categorias das despesas de campo: rota própria (/api/despesas-campo/categorias); a tela geral não sobrescreve
    despesasCampoCategorias: _despCat,
    // REEMBOLSO — política das despesas e "Quando reembolsar": rota própria (/api/despesas-campo/politica); a tela geral não sobrescreve
    reembolsoConfig: _reemb,
    // COM-1 — quando a comissão fica devida e a base: rota própria (/api/comissoes); a tela geral não sobrescreve
    comissaoQuando: _comQuando, comissaoLiquidaImpostos: _comLiq,
    // COM-2 — o técnico (quando fica devida, dias do retorno): rota própria (/api/comissoes); a tela geral não sobrescreve
    comissaoExecutorQuando: _comExecQuando, comissaoRetornoDias: _comRetDias,
    // COM-1.1 — o vencimento da conta a pagar do fechamento: também da rota própria (/api/comissoes)
    comissaoVencimentoTipo: _comVencTipo, comissaoVencimentoDia: _comVencDia,
    // COM-1.2 — "Renovação também gera": também da rota própria (/api/comissoes)
    comissaoRenovacaoGera: _comRenov,
    // QA-59 — a data de corte da divisão em equipe é do sistema (gravada quando o SQL roda); ninguém a muda pela tela
    comissaoEquipeDesde: _comEquipeDesde,
    // Multa e juros do boleto e do Pix: rotas próprias (/api/configuracoes/cobrancas e /boleto); a tela geral não sobrescreve
    boletoMultaPercentual: _bolMulta, boletoJurosMesPercentual: _bolJuros, pixMultaPercentual: _pixMulta, pixJurosMesPercentual: _pixJuros,
    // Cobrança C2 — régua de cobrança: rota própria (/api/configuracoes/regua-cobranca); a tela geral não sobrescreve
    reguaCobrancaAtiva: _reguaAtiva, reguaCobrancaDias: _reguaDias, reguaCobrancaMaxEnvios: _reguaMax,
    // Cobrança C3 — o WhatsApp da régua: também só pela rota própria
    reguaWhatsappAtivo: _reguaWa, reguaWhatsappModeloAntesId: _reguaWaAntes, reguaWhatsappModeloAtrasoId: _reguaWaAtraso,
    // Leva J — "Mostrar especialidades do técnico": rota própria (/api/configuracoes/impressao-os); a tela geral não sobrescreve
    mostrarEspecialidadesTecnico: _espTec,
    // R4: o padrão da higienização no relatório da atividade: rota própria (/api/configuracoes/impressao-os); a tela geral não sobrescreve
    relatorioHigienizacao: _relHig,
    // Anotações 01/12 (D) — renovação da ART: rota própria (/api/arts/config); a tela geral não sobrescreve
    artRenovacaoAuto: _artAuto, artAvisoDias: _artAviso, artLembreteDias: _artLembrete, artEmailEscritorio: _artEmail,
    // Proposta 5.4 (CT-03) — dias de aviso do fim da vigência do contrato: rota própria (/api/configuracoes/contratos)
    contratoAvisoDias: _contratoAvisoDias,
    // 17/12, item 3 — a regra automática de retenção: rota própria (/api/fiscal/regra-retencao); a tela geral não sobrescreve
    regraRetencao: _regraRetencao,
    // Anotações 02/12 — tela inicial da empresa: rota própria (/api/configuracoes/tela-inicial); a tela geral não sobrescreve
    telaInicialEscritorio: _inicioEscritorio, telaInicialCampo: _inicioCampo,
    // Leva 05/12 (R2) — envio do relatório ao cliente: rota própria (/api/configuracoes/envio-relatorio); a tela geral não sobrescreve
    relatorioEnvioModo: _relEnvModo, relatorioEnvioMensagem: _relEnvMsg,
    // A34 — Ocorrências: rota própria (/api/configuracoes/ocorrencias); a tela geral não sobrescreve
    ocorrenciasLigadas: _ocLig, ocorrenciasLigadasEm: _ocLigEm, ocorrenciasReincidenciaDias: _ocReinc,
    ocorrenciasLembreteOrcarDias: _ocLemOrcar, ocorrenciasLembreteEnviadoDias: _ocLemEnv, ocorrenciasLembreteAprovadoDias: _ocLemAprov,
    ocorrenciasLembreteRecusadoDias: _ocLemRecus, ocorrenciasComissaoIndicacao: _ocComissao,
    ocorrenciasPortalAtencao: _ocPortalAtencao, ocorrenciasPortalReclamacao: _ocPortalReclamacao,
    // GER-05 — prazos de aviso (garantia, fora da faixa, garantia da obra): rota própria (/api/configuracoes/prazos-aviso)
    garantiaEquipamentoAvisoDias: _prazoGarEq, foraDaFaixaDias: _prazoFaixa, garantiaObraAvisoDias: _prazoGarObra,
    // A16 — regras do tipo do equipamento no cadastro em campo: rota própria (/api/configuracoes/tipo-equipamento); a tela geral não sobrescreve
    appTipoEquipamentoRegras: _tipoEqRegras,
    // PR 6 (VE-18): os dias de aviso do veículo têm rota própria (/api/configuracoes/veiculos); a tela geral não sobrescreve
    veiculoAvisoDias: _veiculoAvisoDias,
    // Agenda (Edione, 07/12): a hora padrão do agendamento tem rota própria (/api/configuracoes/agenda); a tela geral não sobrescreve
    agendaHoraPadrao: _agendaHora,
    // D-20, ajuste (22/12): a fila da agenda (folga entre locais e almoço padrão) tem rota própria (/api/configuracoes/agenda/fila)
    agendaFolgaMin: _agendaFolga, agendaAlmocoInicio: _agendaAlmocoIni, agendaAlmocoFim: _agendaAlmocoFim,
    // Retorno programado — dias de aviso e texto da mensagem: rota própria (/api/configuracoes/retornos); a tela geral não sobrescreve
    retornoAvisoDias: _retornoAviso, retornoMensagem: _retornoMsg,
    // Faturar o mês (PR4) — dia de corte e geração automática: rota própria (/api/configuracoes/faturar-mes); a tela geral não sobrescreve
    faturarMesCorte: _fmCorte, faturarMesAuto: _fmAuto, faturarMesDia: _fmDia, faturarMesAutoPorId: _fmPor,
    faturarMesUltima: _fmUltima, faturarMesUltimaEm: _fmUltimaEm, faturarMesUltimoResumo: _fmResumo,
    // Aprovar pagamento: rota própria (/api/configuracoes/aprovar-pagamento); a tela geral não sobrescreve
    pagarExigeAprovacao: _exigeAprovacao,
    // Folha no financeiro: rota própria (/api/folha/financeiro/configuracao); a tela geral não sobrescreve
    folhaFinanceiro: _folhaFin,
    // Frivo IA, Fase 3 — o limite de gasto mensal da IA é do dono do Frivo (Admin › Assinaturas › Custos); a tela geral não sobrescreve
    iaLimiteMensalUsd: _iaLimite,
    ...entrada
  } = semCampoMorto(body);
  const parsed = configuracaoSchema.safeParse(entrada);
  if (!parsed.success) {
    const campos = parsed.error.flatten().fieldErrors;
    const msg = campos.issAliquota?.[0] ?? campos.orcamentoValidadeDias?.[0] ?? campos.pedidoClienteDiasAlerta?.[0] ?? campos.orcamentoPendenciaDias?.[0] ?? campos.pedidoLembretesDias?.[0] ?? campos.orcamentoNaoIncluso?.[0] ?? campos.preventivaToleranciaDias?.[0] ?? campos.portalVideosPorChamado?.[0] ?? campos.portalVideosPorDia?.[0] ?? campos.materiaisToleranciaPct?.[0] ?? campos.portalCorPrimaria?.[0] ?? campos.portalBoasVindas?.[0];
    return erroDeValidacao(parsed.error, msg ?? "Dados inválidos. Confira os campos e tente de novo.");
  }
  const dados: typeof parsed.data & { conferenciaDesde?: Date } = parsed.data;
  delete dados.orcamentoMostrarValoresMateriais;
  // 41ª volta: o que esta pessoa não mexeu não é regravado (outra pode ter mudado); o que as duas mudaram, pergunta
  if (envio.antes) {
    const gravada = await prisma.configuracao.findUnique({ where: { empresaId } });
    const { fica, mudou } = juntarConfig({ envio, lido: dados, antesLido: configuracaoSchema.safeParse(envio.antes).data, gravado: gravada ?? {}, rotulos: ROTULOS_GERAIS });
    if (mudou) return NextResponse.json(mudou, { status: 409 });
    for (const c of fica) delete (dados as Record<string, unknown>)[c];
  }
  // C-8: o logo do portal é aberto em toda página do cliente. Antes, aceitava qualquer texto, de qualquer tamanho
  // (um link externo ou uma imagem de 20 MB). Agora é imagem de verdade (tipo pelos bytes), até 1 MB, como o logo da
  // empresa; o logo que já está gravado volta igual e passa
  if (typeof dados.portalLogo === "string") {
    const atual = await prisma.configuracao.findUnique({ where: { empresaId }, select: { portalLogo: true } });
    if (dados.portalLogo !== atual?.portalLogo) {
      const r = validarDataUrl(dados.portalLogo, "logo", { tipos: PORTAL_LOGO_TIPOS, tamanhoMax: PORTAL_LOGO_MAX, mensagemTipo: MSG_PORTAL_LOGO_TIPO });
      if (!r.ok) return NextResponse.json({ erro: r.erro.startsWith("Arquivo muito grande") ? MSG_PORTAL_LOGO_TAMANHO : r.erro }, { status: 400 });
      dados.portalLogo = r.arquivo.conteudo;
    }
  }
  // Parte 5: ligar a conferência, ou passar a conferir TODAS, recomeça a fila a partir de agora (as OS concluídas antes
  // não entram de uma vez); desligar e religar não traz de volta as antigas
  if (dados.conferirMateriais !== undefined || dados.conferenciaQuais !== undefined) {
    const antes = await prisma.configuracao.findUnique({ where: { empresaId }, select: { conferirMateriais: true, conferenciaQuais: true } });
    const ligou = dados.conferirMateriais === true && antes?.conferirMateriais === false;
    const passouParaTodas = dados.conferenciaQuais === "TODAS" && !!antes && antes.conferenciaQuais !== "TODAS";
    if (ligou || passouParaTodas) dados.conferenciaDesde = new Date();
  }

  const config = await prisma.$transaction(async (tx) => {
    // A troca da tolerância fica no histórico, junto com a gravação: o relatório de mês encerrado mantém a da época
    if (dados.preventivaToleranciaDias !== undefined) {
      const era = (await tx.configuracao.findUnique({ where: { empresaId }, select: { preventivaToleranciaDias: true } }))?.preventivaToleranciaDias ?? 0;
      if (era !== dados.preventivaToleranciaDias) {
        await registrarTrilha({ empresaId, usuarioId: session.user!.id, grupo: "PMOC", acao: ACAO_TOLERANCIA, mudancas: [mudancaDaTolerancia(era, dados.preventivaToleranciaDias)] }, tx);
      }
    }
    return tx.configuracao.upsert({ where: { empresaId }, create: { empresaId, ...dados }, update: dados });
  });

  return NextResponse.json(semCampoMorto(config));
}
