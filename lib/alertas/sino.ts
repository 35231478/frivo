/**
 * O SINO: o que cada pessoa recebe em /api/alertas — regra pura, a mesma no servidor e nos testes.
 *
 * Duas camadas:
 *  1. PERMISSÃO: cada grupo de aviso só vai para quem pode abrir o destino (como já era);
 *  2. ESCOPO DO TÉCNICO: no modo técnico (lib/tecnico/modo), o técnico só recebe o que é DELE — os
 *     aceites das OS em que tem atividade e a NF dos pedidos de compra que ele fez. Antes, por ter
 *     "OS › Visualizar" no perfil, ele recebia pela API contagens da EMPRESA INTEIRA: OS atrasadas de
 *     outros técnicos, chamados do portal, prazos, veículos. O app de campo não mostra o sino, mas a API
 *     respondia.
 *
 * E um aviso novo, só do escritório: NOTA BAIXA no aceite (até `NOTA_BAIXA_ACEITE` estrelas), com o
 * link para a OS — sai do sino quando alguém do escritório abre a OS (o mesmo "visto" do aceite).
 */
import { pode, type Permissoes } from "@/lib/permissoes";
import { podeAprovarDespesasCampo } from "@/lib/despesas-campo/acesso";

/** Janela do aviso de saldo negativo por uso em campo: produtos com uso do app nestes dias */
export const DIAS_USO_CAMPO_SINO = 30;

/** Nota do aceite que vira alerta para o gestor: 1 ou 2 estrelas (não há configuração na empresa para isso). */
export const NOTA_BAIXA_ACEITE = 2;

export const ehNotaBaixa = (avaliacao: number | null | undefined) =>
  typeof avaliacao === "number" && avaliacao >= 1 && avaliacao <= NOTA_BAIXA_ACEITE;

export interface QuemPergunta {
  permissoes: Permissoes | null | undefined;
  role?: string;
  /** Modo técnico: só as atividades dele (lib/tecnico/escopo › escopoDaSessao) */
  restrito: boolean;
  /** Acesso somente leitura (o Contador): os avisos que só se resolvem numa tela de configuração não aparecem */
  somenteLeitura?: boolean;
}

/** Os grupos de aviso que o sino calcula para esta pessoa (false = nem consulta). */
export interface EscopoDoSino {
  prazos: boolean; comprasPendentes: boolean; veiculos: boolean; boletos: boolean; orcamentos: boolean;
  fiscal: boolean; medicoes: boolean; reajustes: boolean; separacao: boolean; pmoc: boolean; admissoes: boolean;
  /** Mesa do RT: os meses devolvidos ao escritório, para quem edita o PMOC; só no painel */
  pmocEditar: boolean;
  /** Aceites (confirmados e com ressalva): no modo técnico, só das OS dele */
  aceites: boolean;
  /** Nota baixa do aceite: só o escritório (quem gere a OS), nunca o técnico */
  notaBaixa: boolean;
  /** Despesas de campo esperando aprovação: quem lança contas a pagar (Financeiro › Fluxo de caixa) */
  despesasCampo: boolean;
  /** Comentário novo do campo na OS (conversa interna): só o escritório, para quem vê OS */
  comentariosCampo: boolean;
  /** Atividade esquecida em andamento (passou do limite da empresa, ou começou em outro dia): só o escritório */
  atividadesEsquecidas: boolean;
  /** D1: impedimentos em aberto e visitas não concluídas (pausas do app do técnico): só o escritório */
  impedimentos: boolean;
  /** Uso em campo deixou produto com saldo negativo (app do técnico): quem vê o Estoque, nunca o técnico */
  estoqueNegativoCampo: boolean;
  /** OS em aberto sem técnico (lib/os/sem-tecnico): quem vê OS; entra no número do sino */
  osSemTecnico: boolean;
  /** Orçamento enviado que vence até o prazo do aviso (lib/orcamentos/ciclo): quem vê orçamentos; entra no número */
  orcamentosVencendo: boolean;
  /** Orçamento com desconto acima do limite, esperando a decisão (lib/orcamentos/aprovacao-desconto) — quem tem
   * Orçamentos › Aprovar desconto; entra no número */
  descontosAAprovar: boolean;
  /** Contas a pagar que vencem hoje: quem abre a lista (Financeiro › Visualizar); só no painel, fora do número */
  contasPagarHoje: boolean;
  /** Contas a receber que vencem hoje: quem abre a lista (Financeiro › Contas a receber); só no painel */
  contasReceberHoje: boolean;
  /** OS esperando o pedido do cliente (lib/pedido-cliente): quem vê OS; o painel conta todas, o sino só as atrasadas */
  pedidosCliente: boolean;
  /** PJ4.2 (item 17): material de campo esperando a conferência — quem confere (OS › Editar), nunca o técnico; entra no número */
  materiaisConferir: boolean;
  /** A conferência dos materiais (a fila, lib/materiais/conferencia-server): quem confere (OS › Conferir materiais),
   * nunca o técnico; só no painel */
  conferenciaMateriais: boolean;
  /** Ficha da OS, parte 5b: a fila A faturar (lib/os/a-faturar) — quem fatura (Financeiro › Medições e faturamento);
   * no painel e na lista do sino, fora do número vermelho */
  osAFaturar: boolean;
  /** A34: as ocorrências abertas que estão com a pessoa (quem trata algum tipo), se a regra do tipo avisa no sino */
  ocorrencias: boolean;
  /** NF chegou num pedido que a própria pessoa fez: sempre (é dela) */
  nfDosMeusPedidos: true;
  /** Rotinas (docs/rotinas/README.md): rotina automática ou aviso de fora com falha nesta empresa — o administrador
   * (Configurações › Gerenciar); no painel e na lista do sino, fora do número vermelho */
  rotinas: boolean;
  /** LGPD: outro administrador gerou a exportação completa dos dados (lib/exportacao/completa-avisos) — só o
   * administrador; entra no número */
  exportacaoCompleta: boolean;
  /** Colaborador com aviso obrigatório e sem notificações no celular (lib/push/regras-app): quem vê Equipes; só no painel */
  semNotificacoes: boolean;
  /** Projetos (O-1, PR B): obras atrasadas (andando com o fim previsto antes de hoje): quem vê Projetos; só no painel */
  projetos: boolean;
  /** Projetos (O-4, PR C): medição a emitir e medição aguardando aprovação — quem emite medições (Projetos › Medições); só no painel */
  medicoesObra: boolean;
  /** Projetos (O-3, PR C): os avisos de custo da obra — quem vê o custo da obra (Projetos › Ver custo e margem; o técnico nunca); só no painel */
  custoObra: boolean;
  /** A nota de compra sem obra abre em Estoque › Notas: pede também quem entra lá */
  notasSemObra: boolean;
  /** Anotações 01/12 (D): ART (individual, ou item da múltipla) vencendo e vencida — quem vê Clientes; só no painel */
  arts: boolean;
  /** Licitações, fase 1: documento da empresa (certidão, alvará…) vencendo e vencido — quem vê Documentos da empresa;
   * só no painel, e só com o módulo ligado */
  documentosEmpresa: boolean;
  /** Licitações, fase 1 (PR C): data crítica que passou sem concluir e a que chega em até 3 dias (e a sessão) — quem
   * vê Licitações; entra no número, e só com o módulo ligado. O documento que vence antes da sessão também pede ver
   * Documentos da empresa (os dois módulos ligados); só no painel */
  licitacoes: boolean;
  /** Licitações, PR C: o documento da empresa que vence antes da sessão — quem vê Licitações E Documentos da empresa */
  licitacoesDocumentos: boolean;
  /** Atendimento WhatsApp (PR 5): conversa sem resposta e sem OS além do tempo da empresa — quem atende ou vê todas
   * (cada um conta só as conversas que vê na tela de Atendimento); entra no número */
  whatsapp: boolean;
  /** R5: orçamento a fazer (a OS concluída que pede orçamento, lib/orcamentos/pendencia) — quem faz orçamento
   * (Orçamentos › Criar), nunca o técnico; no prazo e vencido; entra no número */
  orcamentosAFazer: boolean;
  /** Leva 05/12 (R2): cliente sem contato marcado para receber relatório, com OS concluída esperando o envio — quem
   * envia o relatório (OS › Enviar relatório ao cliente); só no painel */
  relatorioSemContato: boolean;
  /** Pedido da sessão App: o "Cheguei" que não avisou o cliente por algo que o escritório resolve (lib/os/aviso-chegada) —
   * quem vê OS, nunca o técnico; só no painel */
  avisosChegada: boolean;
  /** Boletos A5: certificado da integração bancária vencendo ou vencido — quem configura o banco e abre a tela
   * dele (Configurações › gerenciar); só no painel */
  certificadoBanco: boolean;
  /** O certificado digital A1 (o da nota fiscal) vencendo ou vencido: quem cuida de Dados fiscais (Financeiro › Fiscal) */
  certificadoDigital: boolean;
  /** Anotação do Edione: equipamento com dado alterado em campo pelo técnico, a conferir — quem confere o cadastro
   * (Equipamentos › Editar, a mesma de Conferir cadastro), nunca o técnico; só no painel */
  cadastrosAConferir: boolean;
  /** Retorno programado: a manutenção combinada chegando (dias de aviso da empresa) — quem cuida dos retornos
   * (Retorno › gerenciar), nunca o técnico; só no painel */
  retornos: boolean;
  /** Cobrança C5: despesas possivelmente duplicadas (mesmo fornecedor, valor e vencimento) — quem vê Contas a pagar; fora do número */
  despesasDuplicadas: boolean;
  /** Cobrança C5: receita de serviço sem NFS-e (fatura com pedido recebido e sem nota) — quem emite nota (Financeiro › Fiscal); fora do número */
  receitasSemNfse: boolean;
  /** Folha do mês ainda sem gerar perto do dia do salário: quem vê a folha (Financeiro › Custo de pessoal); fora do número */
  folha: boolean;
}

export function escopoDoSino({ permissoes, role, restrito, somenteLeitura = false }: QuemPergunta): EscopoDoSino {
  const p = (modulo: string, acao: Parameters<typeof pode>[2]) => pode(permissoes, modulo, acao, role);
  const daEmpresa = !restrito; // contagens da empresa inteira: nunca para o escopo do técnico
  const verOrdens = p("ordens", "visualizar");
  return {
    prazos: daEmpresa && verOrdens,
    comprasPendentes: daEmpresa && p("compras", "visualizar"),
    veiculos: daEmpresa && p("veiculos", "visualizar"),
    boletos: daEmpresa && p("financeiro", "contasReceber"),
    orcamentos: daEmpresa && p("orcamentos", "visualizar"),
    fiscal: daEmpresa && p("financeiro", "fiscal"),
    medicoes: daEmpresa && p("financeiro", "medicoes"),
    reajustes: daEmpresa && p("contratos", "editar"),
    separacao: daEmpresa && p("estoque", "separar"),
    pmoc: daEmpresa && p("pmoc", "visualizar"),
    pmocEditar: daEmpresa && p("pmoc", "editar"),
    admissoes: daEmpresa && p("admissao", "gerenciar"),
    aceites: verOrdens,
    notaBaixa: daEmpresa && verOrdens,
    estoqueNegativoCampo: daEmpresa && p("estoque", "visualizar"),
    atividadesEsquecidas: daEmpresa && verOrdens,
    impedimentos: daEmpresa && verOrdens,
    comentariosCampo: daEmpresa && verOrdens,
    despesasCampo: daEmpresa && podeAprovarDespesasCampo(permissoes, role),
    osSemTecnico: daEmpresa && verOrdens,
    orcamentosVencendo: daEmpresa && p("orcamentos", "visualizar"),
    descontosAAprovar: daEmpresa && p("orcamentos", "visualizar") && p("orcamentos", "aprovarDesconto"),
    contasPagarHoje: daEmpresa && p("financeiro", "visualizar"),
    contasReceberHoje: daEmpresa && p("financeiro", "contasReceber"),
    pedidosCliente: daEmpresa && verOrdens,
    materiaisConferir: daEmpresa && p("ordens", "editar"),
    conferenciaMateriais: daEmpresa && p("ordens", "conferirMateriais"),
    osAFaturar: daEmpresa && p("financeiro", "medicoes"),
    ocorrencias: daEmpresa && (["tratarParado", "tratarAtencao", "tratarReclamacao", "tratarImpedimento"] as const).some((a) => p("ocorrencias", a)),
    nfDosMeusPedidos: true,
    rotinas: daEmpresa && p("configuracoes", "gerenciar"),
    exportacaoCompleta: daEmpresa && (role === "ADMIN" || role === "SUPER_ADMIN"),
    semNotificacoes: daEmpresa && p("equipes", "gerenciar"),
    projetos: daEmpresa && p("projetos", "visualizar"),
    medicoesObra: daEmpresa && p("projetos", "medicoes"),
    custoObra: daEmpresa && role !== "TECNICO" && p("projetos", "verCusto"),
    notasSemObra: daEmpresa && role !== "TECNICO" && p("projetos", "verCusto") && (p("estoque", "visualizar") || p("financeiro", "fiscal")),
    arts: daEmpresa && p("clientes", "visualizar"),
    documentosEmpresa: daEmpresa && p("documentosEmpresa", "visualizar"),
    licitacoes: daEmpresa && p("licitacao", "visualizar"),
    licitacoesDocumentos: daEmpresa && p("licitacao", "visualizar") && p("documentosEmpresa", "visualizar"),
    whatsapp: daEmpresa && (p("atendimento", "atender") || p("atendimento", "verTodas")),
    orcamentosAFazer: daEmpresa && p("orcamentos", "criar"),
    relatorioSemContato: daEmpresa && p("ordens", "enviarRelatorio"),
    avisosChegada: daEmpresa && verOrdens,
    certificadoBanco: daEmpresa && p("configuracoes", "gerenciar"),
    // Dados fiscais é configuração: não abre em somente leitura (lib/acesso/somente-leitura), então o aviso não aparece
    certificadoDigital: daEmpresa && !somenteLeitura && p("financeiro", "fiscal"),
    cadastrosAConferir: daEmpresa && role !== "TECNICO" && p("equipamentos", "editar"),
    retornos: daEmpresa && role !== "TECNICO" && p("retornos", "gerenciar"),
    despesasDuplicadas: daEmpresa && p("financeiro", "visualizar"),
    // Caçada da cobrança K-4: o toque abre a fatura (ou a lista de faturas), que pede Medições; só Fiscal (o Contador)
    // via o alerta e caía em "Sem permissão"
    receitasSemNfse: daEmpresa && p("financeiro", "fiscal") && p("financeiro", "medicoes"),
    folha: daEmpresa && p("financeiro", "folha"),
  };
}
