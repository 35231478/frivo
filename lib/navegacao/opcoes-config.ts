/**
 * As OPÇÕES de dentro de cada tela de Configurações, com o nome exato que a tela mostra: é o que a busca lê e aonde o
 * clique leva. O teste tests/unit/busca-configuracoes confere que cada nome existe na tela; opção renomeada ou tirada da
 * tela quebra o teste.
 */
export const OPCOES_CONFIG: Record<string, readonly string[]> = {
  empresa: ["Logomarca", "Razão social", "Nome fantasia", "CNPJ", "Inscrição estadual", "CNAE principal", "Endereço", "Dados bancários", "Chave PIX", "Responsáveis técnicos"],
  preferencias: ["Mostrar o andamento ao vivo", "Pedir avaliação do cliente", "Exigir prestação de contas de material para concluir a OS", "Preencher os equipamentos previstos pelo orçamento", "Garantia do serviço (dias)"],
  "materiais-campo": ["Conferir materiais das OS concluídas", "Quais OS passam pela conferência", "Faturar espera a conferência", "Controlar estoque do veículo", "Bloquear saída sem estoque", "Inventário com aprovação de outra pessoa"],
  "cadastro-clientes": ["E-mail obrigatório", "Celular (WhatsApp) obrigatório", "Telefone obrigatório", "CEP obrigatório", "Exigir pelo menos um endereço no cadastro de cliente"],
  "app-colaborador": [
    "Exibir dados do cliente no app", "Esconder valor de produtos e serviços", "Marca d'água nas fotos", "Foto somente pela câmera", "Limite de fotos gerais por OS",
    "Campo de conclusão obrigatório", "Perguntar quem está junto na atividade", "OS simultâneas", "Permitir cadastrar equipamento em campo", "Permitir desvincular equipamento em campo",
    "O técnico corrige dados do equipamento", "Mostrar “O que levar” (materiais previstos)", "Lançar despesas pelo app", "Avisar o cliente (a caminho / cheguei)",
    "Apenas um dispositivo ativo por colaborador", "Conversa entre as equipes da OS", "Notificações no celular", "Mostrar o atendimento anterior de outra OS",
    "Opções do local da unidade externa", "Situação do equipamento", "Exigir a foto do problema", "Guiar o primeiro acesso",
  ],
  "impressao-os": ["Fotos da execução", "Assinaturas", "Horários e duração", "Valores (serviços + produtos = total)", "Produto aplicado", "Conclusão e próximo passo", "Quem acompanhou no local", "Mostrar especialidades do técnico"],
  "envio-relatorio": ["Quando enviar", "Automático ao concluir a OS", "Mensagem"],
  ocorrencias: ["Pendências técnicas ligadas", "Quem trata", "Lembretes", "Comissão por indicação do técnico", "Equipamentos que precisam de atenção", "Registrar reclamação pelo portal"],
  retornos: ["Mensagem ao cliente"],
  prazos: ["Prazos de aviso", "Garantia do equipamento (dias)", "Medições fora da faixa (dias)", "Garantia da obra (dias)", "Documentos e revisões do veículo (dias)"],
  orcamento: [
    "Validade padrão (dias)", "Garantia dos serviços", "Garantia das peças", "Alíquota de ISS sobre serviços (%)", "Gerar a OS sozinho", "Gerar a cobrança sozinho", "Não incluso",
    "Como os materiais entram na cobrança", "Mostrar a lista de materiais ao cliente", "Pedido do cliente", "Lembrar o contato de compras por e-mail", "Orçamento a fazer", "Normas atendidas", "Aviso do fim da vigência (dias antes)",
  ],
  comissoes: ["Pagamento das comissões", "Teto mensal", "Prazo do retorno (dias)"],
  "aprovar-pagamento": ["Exigir aprovação antes de pagar"],
  "faturar-mes": ["Dia de corte", "Gerar as faturas sozinho"],
  cobrancas: ["Multa por atraso", "Juros ao mês"],
  "regua-cobranca": ["Mandar os lembretes automáticos por e-mail", "Quando mandar", "Clientes fora da régua"],
  "despesas-reembolso": ["Quando reembolsar", "Exigir a OS", "Exigir a foto do cupom", "Dia do salário"],
  "dados-fiscais": ["Certificado digital A1", "Inscrição municipal", "Regime tributário", "Reforma tributária (IBS/CBS)"],
  email: [
    "E-mails ativos", "E-mail remetente", "E-mail de resposta", "Enviar boleto ao emitir", "Confirmação de pagamento", "Lembretes de orçamentos", "Orçamento não respondido",
    "Orçamento vencendo", "Orçamento vencido", "Parar se o cliente visualizou",
  ],
  portal: ["Cor primária do portal", "Logo do portal", "Mensagem de boas-vindas", "Pedir a confirmação dos serviços antes de um novo chamado", "Tolerância da preventiva do PMOC (dias)"],
  "qr-code": [
    "Página pública ativa", "Mostrar histórico de manutenções", "Mostrar próxima manutenção agendada", "Mostrar dados do equipamento", "Mostrar localização do equipamento", "Mostrar a situação do PMOC",
    "WhatsApp para contato", "Link do site", "Mensagem de boas-vindas personalizada", "Chamado somente para clientes logados no portal",
  ],
  whatsapp: ["Sem resposta depois de (minutos)", "Sem OS depois de (minutos)", "Responder automaticamente fora do expediente"],
  admissao: ["Validade do link (dias)", "Texto do contrato", "Texto das orientações", "Experiência (dias)"],
};
