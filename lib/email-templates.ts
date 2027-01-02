/**
 * Templates de e-mail transacional e layout HTML profissional (compatível com
 * Gmail/Outlook). Puro — sem dependências de Node. As cores vêm dos tokens do sistema de design.
 */
import { acento, neutro } from "@/lib/ui/tokens";
import { rotuloDaOs } from "@/lib/os/aceite";

export interface DefTemplate {
  tipo: string;
  nome: string;
  assunto: string;
  corpo: string;       // HTML com variáveis {{x}}
  botaoLabel?: string;
  botaoVar?: string;   // nome da variável que contém o link do botão
}

/** Variáveis que podem ser usadas em assunto/corpo. */
export const VARIAVEIS_DISPONIVEIS = [
  "cliente_nome", "cliente_cnpj", "valor", "vencimento", "dias_para_vencer", "dias_em_atraso",
  "descricao", "numero_os", "numero_orcamento", "numero_contrato",
  "link_boleto", "linha_digitavel", "link_documento", "link_orcamento",
  "empresa_nome", "empresa_telefone", "empresa_email", "empresa_site",
  "mes_referencia", "data_aprovacao",
  "usuario_nome", "link_definir_senha", "validade_convite", "validade_link", "link_confirmar_email",
  "fornecedor_nome", "numero_pedido", "prazo_necessario", "link_pedido",
  "colaborador_nome", "cargo_nome", "link_admissao", "codigo",
  "quantidade_colaboradores",
  // Agendador de relatórios: o nome do agendamento (a lista dos arquivos vai em mensagem_relatorio, já em HTML)
  "agendamento_nome",
  "contato_nome", "quantidade_pendente", "total_pendente", "lista_pendencias", "link_portal",
  "motivo_recusa",
  "rt_nome", "art_numero", "art_termino", "art_situacao", "dados_art", "link_renovacao", "mensagem_escritorio",
  "mensagem_relatorio", "prazo_vencimento", "pix_boleto",
  // Os dos modelos de PMOC e de obra (Varredura EML-13: estavam nos modelos e faltavam na lista do editor)
  "pmoc_nome", "vigencia", "obra", "medicao", "periodo", "aditivo",
  // OS igual ao Field (parte 5): o comentário da comunicação externa
  "autor_comentario", "mensagem_comentario", "anexos_comentario",
  // Acesso e contador, PR 5: o pacote mensal do contador
  "mensagem_pacote", "link_pacote",
  // NFS-e "Enviar por e-mail" (Frente F, item 3b): o número da nota e a referência
  "numero_nota", "referencia",
  // Auditoria Field, lote 9: a nova data da visita remarcada pela lista de Atividades
  "data_visita",
  // Contratos › Reajustes: a carta de reajuste
  "valor_atual", "valor_novo", "indice_reajuste", "percentual_reajuste",
  // Enviar lembrete dos Inadimplentes: como pagar pela chave PIX da empresa (já em HTML)
  "pix_empresa",
] as const;

/** Cores dos modelos (os tokens do sistema; nada de hex solto no texto) */
const APOIO = `color:${neutro.secundario};font-size:13px`;
const SAUDACAO = (v: string) => `<p>Olá, <strong>{{${v}}}</strong>.</p>`;
/** Avisos de pedido de compra: a mesma saudação das mensagens ao cliente (decisão do Edione, 22/12/2026) */
const FORMAL = SAUDACAO;

/*
 * Os modelos de fábrica falam como documento: saudação "Olá, {nome}." (todos, inclusive os de pedido de compra), frase declarativa, sem exclamação, sem pergunta
 * retórica, sem "(a)" ou "(s)" e sem artigo antes do nome da empresa ("de {{empresa_nome}}", nunca "da" ou "pela"):
 * o nome pode ser "Grupo X" ou "Clima Ltda". A empresa que editou o modelo continua com o texto dela.
 */
export const TEMPLATES_PADRAO: DefTemplate[] = [
  // Anotações 01/12 (D3): a renovação da ART — ao responsável técnico, com os dados para emitir a nova e o link seguro
  { tipo: "ART_RENOVACAO", nome: "Renovação da ART (ao responsável técnico)", assunto: "ART {{art_numero}} {{art_situacao}} · {{cliente_nome}}",
    corpo: `${SAUDACAO("rt_nome")}<p>A ART <strong>{{art_numero}}</strong> {{art_situacao}} (término {{art_termino}}). Seguem os dados para emitir a nova:</p>{{dados_art}}<p>Quando a nova estiver emitida, envie o PDF, o número, o início e o término pelo botão abaixo (não precisa de login; o link vale até {{validade_link}}).</p><p style="${APOIO}">Se o contrato vigente estiver disponível, ele segue em anexo.</p>`,
    botaoLabel: "Enviar a ART nova", botaoVar: "link_renovacao" },
  // Anotações 01/12 (D3): o aviso ao escritório (contrato sem vigência confirmada; ART nova recebida pelo link)
  { tipo: "ART_ESCRITORIO", nome: "Aviso da ART ao escritório", assunto: "ART {{art_numero}} de {{cliente_nome}}: {{mensagem_escritorio}}",
    corpo: "<p><strong>{{mensagem_escritorio}}</strong></p><p>ART <strong>{{art_numero}}</strong> (término {{art_termino}}), de {{cliente_nome}}.</p>{{dados_art}}" },
  { tipo: "BOLETO_EMITIDO", nome: "Boleto emitido", assunto: "Boleto de {{descricao}}, vencimento {{vencimento}} · {{empresa_nome}}",
    corpo: `${SAUDACAO("cliente_nome")}<p>O boleto de <strong>{{descricao}}</strong>, no valor de <strong>{{valor}}</strong>, vence em <strong>{{vencimento}}</strong>.</p><p>Linha digitável:</p><p style="font-family:monospace;word-break:break-all">{{linha_digitavel}}</p>{{pix_boleto}}`,
    botaoLabel: "Baixar boleto", botaoVar: "link_boleto" },
  { tipo: "LEMBRETE_VENCIMENTO", nome: "Lembrete de vencimento", assunto: "Vence {{prazo_vencimento}}: {{descricao}} · {{empresa_nome}}",
    corpo: `${SAUDACAO("cliente_nome")}<p>A cobrança de <strong>{{descricao}}</strong>, no valor de <strong>{{valor}}</strong>, vence <strong>{{prazo_vencimento}}</strong> ({{vencimento}}).</p>{{pix_empresa}}<p style="${APOIO}">Se o pagamento já foi feito, desconsidere esta mensagem.</p>`,
    botaoLabel: "Ver cobrança", botaoVar: "link_boleto" },
  { tipo: "CONFIRMACAO_PAGAMENTO", nome: "Confirmação de pagamento", assunto: "Pagamento confirmado: {{descricao}} · {{empresa_nome}}",
    corpo: `${SAUDACAO("cliente_nome")}<p>Confirmamos o recebimento de <strong>{{valor}}</strong> referente a <strong>{{descricao}}</strong>.</p>` },
  { tipo: "COBRANCA_ATRASO", nome: "Cobrança em atraso", assunto: "Cobrança em atraso: {{descricao}} · {{empresa_nome}}",
    corpo: `${SAUDACAO("cliente_nome")}<p>A cobrança de <strong>{{descricao}}</strong> (<strong>{{valor}}</strong>), com vencimento em {{vencimento}}, está em aberto.</p>{{pix_empresa}}<p style="${APOIO}">Se o pagamento já foi feito, desconsidere esta mensagem.</p>`,
    botaoLabel: "Ver cobrança", botaoVar: "link_boleto" },
  // Prova das funções (68): o "Enviar por e-mail" dos Inadimplentes, uma mensagem só com as vencidas escolhidas
  { tipo: "LEMBRETE_CONTAS_VENCIDAS", nome: "Lembrete de contas vencidas (Inadimplentes)", assunto: "Cobranças em aberto · {{empresa_nome}}",
    corpo: `${SAUDACAO("cliente_nome")}<p>Consta em aberto, com vencimento já passado:</p>{{lista_pendencias}}<p>Total em aberto: <strong>{{total_pendente}}</strong></p>{{pix_empresa}}<p style="${APOIO}">Se o pagamento já foi feito, desconsidere esta mensagem.</p>` },
  // Varredura POR-20: para o cliente, a cobrança do mês é a "fatura" (no portal, no e-mail e no WhatsApp)
  { tipo: "MEDICAO_DISPONIVEL", nome: "Fatura do mês disponível", assunto: "Fatura de {{mes_referencia}} · {{empresa_nome}}",
    corpo: `${SAUDACAO("cliente_nome")}<p>A fatura de <strong>{{mes_referencia}}</strong>, no valor de <strong>{{valor}}</strong>, está disponível para conferência e aprovação.</p>`,
    botaoLabel: "Ver a fatura", botaoVar: "link_documento" },
  // Frente F, item 3b: o "Enviar por e-mail" da NFS-e autorizada (PDF e XML em anexo)
  { tipo: "NFSE_EMITIDA", nome: "Nota fiscal de serviço emitida", assunto: "Nota fiscal de serviço {{numero_nota}} · {{empresa_nome}}",
    corpo: `${SAUDACAO("cliente_nome")}<p>Segue em anexo a nota fiscal de serviço <strong>{{numero_nota}}</strong>, no valor de <strong>{{valor}}</strong> (PDF e XML).</p><p>Referência: {{referencia}}.</p>` },
  { tipo: "PMOC_DOCUMENTO", nome: "Documento do PMOC", assunto: "PMOC {{pmoc_nome}} · {{empresa_nome}}",
    corpo: `${SAUDACAO("cliente_nome")}<p>Segue o documento do Plano de Manutenção, Operação e Controle <strong>{{pmoc_nome}}</strong>, com vigência de <strong>{{vigencia}}</strong>.</p><p>O documento traz os equipamentos cobertos, o cronograma de manutenção e o responsável técnico.</p>`,
    botaoLabel: "Abrir o documento", botaoVar: "link_documento" },
  // Projetos O-4 (PR B): a medição da obra para o cliente conferir e aprovar pelo link
  { tipo: "PROJETO_MEDICAO", nome: "Medição da obra", assunto: "{{medicao}} da obra {{obra}} · {{empresa_nome}}",
    corpo: `${SAUDACAO("cliente_nome")}<p>Segue a <strong>{{medicao}}</strong> da obra <strong>{{obra}}</strong>, do período de {{periodo}}, no valor de <strong>{{valor}}</strong>.</p><p>O boletim, as ordens de serviço do período e a aprovação estão no botão abaixo.</p>`,
    botaoLabel: "Abrir a medição", botaoVar: "link_documento" },
  // Projetos O-5 (PR A): o relatório geral da obra para o cliente (avanço, etapas e as OS), pelo link
  { tipo: "PROJETO_RELATORIO", nome: "Relatório da obra", assunto: "Relatório da obra {{obra}} · {{empresa_nome}}",
    corpo: `${SAUDACAO("cliente_nome")}<p>Segue o relatório da obra <strong>{{obra}}</strong> ({{periodo}}), com o avanço, as etapas e as ordens de serviço.</p>`,
    botaoLabel: "Abrir o relatório", botaoVar: "link_documento" },
  // Projetos O-5 (PR C): o termo de entrega da obra para o cliente assinar, pelo link
  { tipo: "PROJETO_TERMO_ENTREGA", nome: "Termo de entrega da obra", assunto: "Termo de entrega da obra {{obra}} · {{empresa_nome}}",
    corpo: `${SAUDACAO("cliente_nome")}<p>Segue o termo de entrega da obra <strong>{{obra}}</strong>, com os equipamentos instalados e a garantia, para conferência e assinatura.</p>`,
    botaoLabel: "Abrir o termo", botaoVar: "link_documento" },
  // Projetos O-6: o aditivo do contrato da obra para o cliente conferir e aprovar pelo link
  { tipo: "PROJETO_ADITIVO", nome: "Aditivo do contrato da obra", assunto: "{{aditivo}} da obra {{obra}} · {{empresa_nome}}",
    corpo: `${SAUDACAO("cliente_nome")}<p>Segue o <strong>{{aditivo}}</strong> ao contrato da obra <strong>{{obra}}</strong>, no valor de <strong>{{valor}}</strong>.</p><p>Os itens, o valor, o prazo e a aprovação estão no botão abaixo.</p>`,
    botaoLabel: "Abrir o aditivo", botaoVar: "link_documento" },
  // PMOC C4: o relatório mensal do plano (gerado na hora quando o cliente abre o link)
  { tipo: "PMOC_RELATORIO_MENSAL", nome: "Relatório mensal do PMOC", assunto: "Relatório de {{mes_referencia}} · PMOC {{pmoc_nome}} · {{empresa_nome}}",
    corpo: `${SAUDACAO("cliente_nome")}<p>Segue o relatório de <strong>{{mes_referencia}}</strong> do Plano de Manutenção, Operação e Controle <strong>{{pmoc_nome}}</strong> (vigência de {{vigencia}}).</p><p>O relatório traz as manutenções do mês, equipamento por equipamento, as ocorrências e as pendências.</p>`,
    botaoLabel: "Abrir o relatório", botaoVar: "link_documento" },
  // Documentação da equipe (ASO, NRs, ficha de EPI…): o e-mail leva o LINK, nunca os anexos — a
  // documentação pesa, e o link tem prazo, pode ser revogado e registra quem abriu.
  // Acesso e contador, PR 5: o pacote mensal ao contador (anexo; ZIP grande vai pelo botão, com validade)
  { tipo: "PACOTE_CONTADOR", nome: "Pacote mensal do contador", assunto: "Pacote do contador de {{mes_referencia}} · {{empresa_nome}}",
    corpo: `${SAUDACAO("usuario_nome")}<p>Segue o pacote de <strong>{{mes_referencia}}</strong> de <strong>{{empresa_nome}}</strong>.</p><p>Ele traz o XML e o PDF das notas emitidas e recebidas, a DRE e a relação de contas a receber e a pagar do mês.</p>{{mensagem_pacote}}<p style="${APOIO}">O LEIA-ME do pacote diz o que há em cada pasta.</p>`,
    botaoLabel: "Baixar o pacote", botaoVar: "link_pacote" },
  // NF-e de produto › Ações › Enviar NF-e ao contador: só as notas do período da tela, em anexo
  { tipo: "NFE_CONTADOR", nome: "NF-e ao contador", assunto: "NF-e de {{mes_referencia}} · {{empresa_nome}}",
    corpo: `${SAUDACAO("usuario_nome")}<p>Seguem o XML e o DANFE das NF-e de <strong>{{mes_referencia}}</strong> de <strong>{{empresa_nome}}</strong>.</p>{{mensagem_pacote}}` },
  { tipo: "DOCUMENTACAO_EQUIPE", nome: "Documentação da equipe", assunto: "Documentação da equipe · {{empresa_nome}}",
    corpo: `${SAUDACAO("cliente_nome")}<p>Segue a documentação da equipe de <strong>{{empresa_nome}}</strong> que atende a sua empresa.</p><p>Os arquivos estão organizados em pastas e podem ser baixados um a um ou todos de uma vez, pelo botão abaixo.</p><p style="${APOIO}">O link vale até {{validade_link}}. Depois disso, peça um novo respondendo a este e-mail.</p>`,
    botaoLabel: "Abrir a documentação", botaoVar: "link_documento" },
  { tipo: "ORCAMENTO_ENVIADO", nome: "Orçamento enviado", assunto: "Orçamento {{numero_orcamento}} · {{empresa_nome}}",
    corpo: `${SAUDACAO("cliente_nome")}<p>Segue o orçamento <strong>{{numero_orcamento}}</strong>, no valor de <strong>{{valor}}</strong>. Pelo botão abaixo é possível aprovar, recusar ou pedir ajuste.</p>`,
    botaoLabel: "Ver orçamento", botaoVar: "link_orcamento" },
  { tipo: "VENDA_ENVIADA", nome: "Venda enviada", assunto: "Pedido de venda {{numero_orcamento}} · {{empresa_nome}}",
    corpo: `${SAUDACAO("cliente_nome")}<p>Segue o pedido de venda <strong>{{numero_orcamento}}</strong>, no valor de <strong>{{valor}}</strong>.</p>`,
    botaoLabel: "Ver pedido", botaoVar: "link_orcamento" },
  { tipo: "ORCAMENTO_NAO_RESPONDIDO", nome: "Lembrete de orçamento sem resposta", assunto: "Orçamento {{numero_orcamento}} aguarda resposta · {{empresa_nome}}",
    corpo: `${SAUDACAO("cliente_nome")}<p>O orçamento <strong>{{numero_orcamento}}</strong> (<strong>{{valor}}</strong>) aguarda resposta. Pelo botão abaixo é possível aprovar, recusar ou pedir ajuste.</p>`,
    botaoLabel: "Ver orçamento", botaoVar: "link_orcamento" },
  { tipo: "ORCAMENTO_VENCENDO", nome: "Orçamento vencendo", assunto: "Orçamento {{numero_orcamento}} vence {{prazo_vencimento}} · {{empresa_nome}}",
    corpo: `${SAUDACAO("cliente_nome")}<p>O orçamento <strong>{{numero_orcamento}}</strong> vence <strong>{{prazo_vencimento}}</strong>. A aprovação pode ser feita pelo botão abaixo, antes do vencimento.</p>`,
    botaoLabel: "Ver orçamento", botaoVar: "link_orcamento" },
  { tipo: "ORCAMENTO_VENCIDO", nome: "Orçamento vencido", assunto: "Orçamento {{numero_orcamento}} vencido · {{empresa_nome}}",
    corpo: `${SAUDACAO("cliente_nome")}<p>O orçamento <strong>{{numero_orcamento}}</strong> venceu sem resposta. Para atualizar os valores, responda a este e-mail.</p>`,
    botaoLabel: "Ver orçamento", botaoVar: "link_orcamento" },
  { tipo: "ORCAMENTO_APROVADO_SEM_OS", nome: "Orçamento aprovado sem OS", assunto: "Orçamento {{numero_orcamento}} aprovado: agendamento do serviço · {{empresa_nome}}",
    corpo: `${SAUDACAO("cliente_nome")}<p>O orçamento <strong>{{numero_orcamento}}</strong> foi aprovado. Para agendar a execução, responda a este e-mail com a melhor data.</p>` },
  // OS igual ao Field (parte 6): o "Link da OS" da janela Compartilhar (o relatório da OS ou o chamado no Portal)
  { tipo: "OS_LINK", nome: "Link da OS", assunto: "Ordem de serviço {{numero_os}} · {{empresa_nome}}",
    corpo: `${SAUDACAO("cliente_nome")}<p>Segue o link para acompanhar a ordem de serviço <strong>{{numero_os}}</strong>.</p>`,
    botaoLabel: "Ver a OS", botaoVar: "link_documento" },
  // O envio automático do relatório, quando a OS termina (lib/relatorio-envio/modelo): o corpo leva a mensagem da empresa
  { tipo: "OS_CONCLUIDA", nome: "OS concluída (envio automático do relatório)", assunto: "Ordem de serviço {{numero_os}} concluída · {{empresa_nome}}",
    corpo: "{{mensagem_relatorio}}", botaoLabel: "Ver o relatório", botaoVar: "link_documento" },
  // Leva 05/12 (R2): o relatório da atividade ao cliente. O corpo é a MENSAGEM da empresa (Configurações › Envio do
  // relatório), a mesma do WhatsApp, com os campos já preenchidos; aqui ficam o assunto e o botão
  { tipo: "RELATORIO_SERVICO", nome: "Relatório de serviço ao cliente", assunto: "Relatório de serviço da OS {{numero_os}} · {{empresa_nome}}",
    corpo: "{{mensagem_relatorio}}", botaoLabel: "Abrir o relatório", botaoVar: "link_documento" },
  // Aceite do cliente: o link para ler o relatório da OS e confirmar o recebimento do serviço
  { tipo: "OS_CONFIRMACAO", nome: "Confirmação do serviço (aceite do cliente)", assunto: "Confirme o serviço da OS {{numero_os}} · {{empresa_nome}}",
    corpo: `${SAUDACAO("cliente_nome")}<p>Concluímos o serviço da ordem de serviço <strong>{{numero_os}}</strong>.</p><p>Veja o relatório do que foi feito e confirme o recebimento pelo botão abaixo.</p>`,
    botaoLabel: "Ver o relatório e confirmar", botaoVar: "link_documento" },
  // OS igual ao Field (parte 5): a comunicação externa da aba Comentários. O texto é o do comentário (escapado); os
  // anexos vão no e-mail; o botão abre o chamado no Portal do cliente
  { tipo: "OS_COMENTARIO", nome: "Comentário da OS ao cliente", assunto: "Mensagem sobre a OS {{numero_os}} · {{empresa_nome}}",
    corpo: `${SAUDACAO("cliente_nome")}<p><strong>{{autor_comentario}}</strong> escreveu sobre a ordem de serviço <strong>{{numero_os}}</strong>:</p><p style="white-space:pre-wrap">{{mensagem_comentario}}</p><p style="${APOIO}">{{anexos_comentario}}</p>`,
    botaoLabel: "Ver no portal", botaoVar: "link_portal" },
  // App do técnico: aviso curto ao cliente quando o técnico sai ("A caminho") e quando chega ("Cheguei"). A mesma frase
  // do WhatsApp (lib/tecnico/aviso-cliente), com o nome da empresa na frente
  { tipo: "TECNICO_A_CAMINHO", nome: "Técnico a caminho", assunto: "Técnico a caminho · {{empresa_nome}}",
    corpo: `<p><strong>{{empresa_nome}}</strong>: o técnico está a caminho do atendimento.</p><p style="${APOIO}">Ordem de serviço {{numero_os}}.</p>`,
    botaoLabel: "Acompanhar no portal", botaoVar: "link_portal" },
  { tipo: "TECNICO_CHEGOU", nome: "Técnico no local", assunto: "Técnico no local · {{empresa_nome}}",
    corpo: `<p><strong>{{empresa_nome}}</strong>: o técnico chegou ao local.</p><p style="${APOIO}">Ordem de serviço {{numero_os}}.</p>`,
    botaoLabel: "Acompanhar no portal", botaoVar: "link_portal" },
  // "Ninguém foi": as horas, o endereço e as fotos registradas da visita (lib/os/comprovante-visita), nas linhas do e-mail
  { tipo: "COMPROVANTE_VISITA", nome: "Comprovante da visita", assunto: "Registro da visita da OS {{numero_os}} · {{empresa_nome}}",
    corpo: `${SAUDACAO("cliente_nome")}<p>Segue o registro da visita da ordem de serviço <strong>{{numero_os}}</strong>.</p>`,
    botaoLabel: "Ver o relatório e as fotos", botaoVar: "link_documento" },
  // Auditoria Field, lote 9: a visita remarcada pela lista de Atividades (chuva, técnico que faltou, cliente que pediu)
  { tipo: "VISITA_REMARCADA", nome: "Visita remarcada", assunto: "Visita remarcada · {{empresa_nome}}",
    corpo: `${SAUDACAO("cliente_nome")}<p>A visita da ordem de serviço <strong>{{numero_os}}</strong> foi remarcada para <strong>{{data_visita}}</strong>.</p><p style="${APOIO}">Para outro horário, responda a este e-mail.</p>`,
    botaoLabel: "Ver no portal", botaoVar: "link_portal" },
  // A visita da OS nova aberta pelo chat, só com a caixa "Avisar o cliente por e-mail" marcada no cartão
  { tipo: "VISITA_AGENDADA", nome: "Visita agendada", assunto: "Visita agendada · {{empresa_nome}}",
    corpo: `${SAUDACAO("cliente_nome")}<p>A visita da ordem de serviço <strong>{{numero_os}}</strong> está agendada para <strong>{{data_visita}}</strong>.</p><p style="${APOIO}">Para outro horário, responda a este e-mail.</p>`,
    botaoLabel: "Ver no portal", botaoVar: "link_portal" },
  // Confirmação da visita, pedida na lista de Atividades: o cliente confirma ou pede outro dia pelo link
  { tipo: "VISITA_CONFIRMAR", nome: "Confirmação da visita", assunto: "Confirmar a visita de {{data_visita}} · {{empresa_nome}}",
    corpo: `${SAUDACAO("cliente_nome")}<p>A visita da ordem de serviço <strong>{{numero_os}}</strong> está marcada para <strong>{{data_visita}}</strong>.</p><p>Pelo botão abaixo, é possível confirmar ou pedir outro dia.</p>`,
    botaoLabel: "Responder", botaoVar: "link_documento" },
  // O dia que deu errado: a visita segue no mesmo dia e hora, com outro técnico (só com "Avisar os clientes" marcado)
  { tipo: "VISITA_OUTRO_TECNICO", nome: "Outro técnico na visita", assunto: "Outro técnico na visita · {{empresa_nome}}",
    corpo: `${SAUDACAO("cliente_nome")}<p>A visita da ordem de serviço <strong>{{numero_os}}</strong> será feita por outro técnico. O dia e a hora não mudam: <strong>{{data_visita}}</strong>.</p>`,
    botaoLabel: "Ver no portal", botaoVar: "link_portal" },
  // O atraso de hoje, pelo cartão do chat: a visita continua no mesmo dia, e a agenda não muda
  { tipo: "VISITA_ATRASO", nome: "Atraso na visita", assunto: "Atraso na visita de hoje · {{empresa_nome}}",
    corpo: `${SAUDACAO("cliente_nome")}<p>A equipe vai chegar depois do horário marcado para a visita da ordem de serviço <strong>{{numero_os}}</strong>.</p><p>Nova previsão de chegada: <strong>{{data_visita}}</strong>.</p><p style="${APOIO}">Para outro horário, responda a este e-mail.</p>`,
    botaoLabel: "Ver no portal", botaoVar: "link_portal" },
  { tipo: "CONTRATO_ASSINATURA", nome: "Contrato para Assinatura", assunto: "Proposta de contrato {{numero_contrato}} · {{empresa_nome}}",
    corpo: `${SAUDACAO("cliente_nome")}<p>A proposta de contrato <strong>{{numero_contrato}}</strong> está pronta para a sua assinatura digital.</p>`,
    botaoLabel: "Assinar contrato", botaoVar: "link_documento" },
  // Contratos › Reajustes: a carta de reajuste do contrato, com o PDF anexo
  { tipo: "CARTA_REAJUSTE", nome: "Carta de reajuste do contrato", assunto: "Reajuste do contrato {{numero_contrato}} · {{empresa_nome}}",
    corpo: `${SAUDACAO("cliente_nome")}<p>O contrato <strong>{{numero_contrato}}</strong> passa de {{valor_atual}} para <strong>{{valor_novo}}</strong> a partir da cobrança de {{mes_referencia}} ({{indice_reajuste}}, {{percentual_reajuste}}).</p><p>A carta de reajuste está anexa.</p>` },
  // Usuário novo do sistema (Configurações › Usuários): a senha é definida por ele, pelo link
  { tipo: "CONVITE_USUARIO", nome: "Convite de usuário do sistema", assunto: "Acesso ao sistema · {{empresa_nome}}",
    corpo: `${SAUDACAO("usuario_nome")}<p>O acesso ao sistema de <strong>{{empresa_nome}}</strong> foi criado. Defina a senha pelo botão abaixo para entrar.</p><p style="${APOIO}">O link vale por {{validade_convite}} e só pode ser usado uma vez. Quem não esperava este convite pode ignorar este e-mail.</p>`,
    botaoLabel: "Definir a senha", botaoVar: "link_definir_senha" },
  // "Esqueci minha senha" na tela de login: link assinado, curto e de uso único
  { tipo: "RECUPERACAO_SENHA", nome: "Recuperação de senha", assunto: "Criar nova senha · {{empresa_nome}}",
    corpo: `${SAUDACAO("usuario_nome")}<p>Houve um pedido de nova senha de acesso ao sistema de <strong>{{empresa_nome}}</strong>. Defina a nova senha pelo botão abaixo.</p><p style="${APOIO}">O link vale por {{validade_link}} e só pode ser usado uma vez. Quem não fez o pedido pode ignorar este e-mail: a senha atual continua valendo.</p>`,
    botaoLabel: "Criar nova senha", botaoVar: "link_definir_senha" },
  // Troca do e-mail de login (Configurações › Usuários): vai ao NOVO e-mail; o login só muda depois da confirmação
  { tipo: "TROCA_EMAIL_LOGIN", nome: "Confirmação do novo e-mail de login", assunto: "Confirmar o novo e-mail de acesso · {{empresa_nome}}",
    corpo: `${SAUDACAO("usuario_nome")}<p>Houve um pedido para usar este e-mail no acesso ao sistema de <strong>{{empresa_nome}}</strong>. Confirme pelo botão abaixo. A senha continua a mesma.</p><p style="${APOIO}">O link vale por {{validade_link}} e só pode ser usado uma vez. Até a confirmação, o acesso continua com o e-mail anterior. Quem não esperava este pedido pode ignorar este e-mail.</p>`,
    botaoLabel: "Confirmar e-mail", botaoVar: "link_confirmar_email" },
  // Varredura EML-06: "Esqueci a senha" do PORTAL DO CLIENTE (o contato do cliente não usa "o sistema")
  { tipo: "PORTAL_RECUPERACAO_SENHA", nome: "Nova senha do portal do cliente", assunto: "Nova senha do portal do cliente · {{empresa_nome}}",
    corpo: `${SAUDACAO("usuario_nome")}<p>Houve um pedido de nova senha do portal do cliente de <strong>{{empresa_nome}}</strong>. Defina a nova senha pelo botão abaixo.</p><p style="${APOIO}">O link vale por {{validade_link}} e só pode ser usado uma vez. Quem não fez o pedido pode ignorar este e-mail: a senha atual continua valendo.</p>`,
    botaoLabel: "Criar nova senha", botaoVar: "link_definir_senha" },
  // CLI-07: o convite do PORTAL DO CLIENTE, mandado pela equipe ao liberar o acesso de um contato (lib/portal/recuperacao)
  { tipo: "PORTAL_CONVITE", nome: "Convite do portal do cliente", assunto: "Acesso ao portal do cliente · {{empresa_nome}}",
    corpo: `${SAUDACAO("usuario_nome")}<p>O acesso ao portal do cliente de <strong>{{empresa_nome}}</strong> foi criado. No portal ficam as ordens de serviço, os documentos e as faturas. Crie a senha pelo botão abaixo; o login é este e-mail.</p><p style="${APOIO}">O link vale por {{validade_convite}} e só pode ser usado uma vez. Depois do prazo, use "Esqueci minha senha" na entrada do portal. Quem não esperava este convite pode ignorar este e-mail.</p>`,
    botaoLabel: "Criar a senha", botaoVar: "link_definir_senha" },
  // Compras: o Pedido de Compra (sem preços) vai ao contato do fornecedor para cotação
  { tipo: "PEDIDO_COMPRA", nome: "Pedido de compra ao fornecedor", assunto: "Pedido de compra {{numero_pedido}} · {{empresa_nome}}",
    corpo: `${SAUDACAO("fornecedor_nome")}<p>Segue o pedido de compra <strong>{{numero_pedido}}</strong> para cotação{{prazo_necessario}}. Informe o preço, a validade da proposta e o prazo de entrega de cada item em resposta a este e-mail.</p>`,
    botaoLabel: "Ver pedido de compra", botaoVar: "link_pedido" },
  // Admissão digital: o link para o colaborador preencher a própria ficha e assinar o contrato
  { tipo: "ADMISSAO_CONVITE", nome: "Convite de admissão", assunto: "Admissão em {{empresa_nome}}: dados para preencher",
    corpo: `${SAUDACAO("colaborador_nome")}<p>Para concluir a sua admissão em <strong>{{empresa_nome}}</strong>, no cargo de <strong>{{cargo_nome}}</strong>, preencha os seus dados, envie os documentos e assine o contrato pelo botão abaixo. Tudo pode ser feito pelo celular, e o preenchimento fica salvo para continuar depois.</p><p style="${APOIO}">O link é pessoal e vale por {{validade_link}}. Se o prazo passar, peça um link novo a quem enviou este e-mail.</p>`,
    botaoLabel: "Preencher a admissão", botaoVar: "link_admissao" },
  // Documentos do colaborador: o link para ler e assinar. O nome do documento não vai no e-mail, como no WhatsApp
  { tipo: "DOCUMENTO_ASSINAR", nome: "Documento para assinar", assunto: "Documento para assinar · {{empresa_nome}}",
    corpo: `${SAUDACAO("colaborador_nome")}<p>Há um documento de <strong>{{empresa_nome}}</strong> para leitura e assinatura. A assinatura é feita pelo celular, no botão abaixo; o CPF é pedido na abertura.</p><p style="${APOIO}">O link é pessoal e vale até {{validade_link}}. Depois do prazo, a empresa pode enviar outro.</p>`,
    botaoLabel: "Ler e assinar", botaoVar: "link_documento" },
  // Pedido do cliente (PC-2): o lembrete ao contato de compras, com a lista do que espera o pedido e o link do portal
  { tipo: "PEDIDO_CLIENTE_LEMBRETE", nome: "Lembrete de pedido de compra pendente", assunto: "Pedido de compra pendente · {{cliente_nome}} · {{empresa_nome}}",
    corpo: `${FORMAL("contato_nome")}<p>Os serviços abaixo, do cliente <strong>{{cliente_nome}}</strong>, aguardam o pedido de compra para faturamento (itens pendentes: {{quantidade_pendente}}; total de <strong>{{total_pendente}}</strong>):</p>{{lista_pendencias}}<p>O pedido pode ser anexado pelo portal do cliente, no botão abaixo. Um pedido pode cobrir mais de um serviço.</p><p style="${APOIO}">Caso o pedido já tenha sido enviado, desconsidere esta mensagem.</p>`,
    botaoLabel: "Enviar o pedido de compra", botaoVar: "link_portal" },
  // Leva I.2: o mesmo lembrete ao cliente SEM acesso ao portal — o relatório de cada OS pelo link e a resposta por e-mail
  { tipo: "PEDIDO_CLIENTE_LEMBRETE_SEM_PORTAL", nome: "Lembrete de pedido de compra pendente (cliente sem portal)", assunto: "Pedido de compra pendente · {{cliente_nome}} · {{empresa_nome}}",
    corpo: `${FORMAL("contato_nome")}<p>Os serviços abaixo, do cliente <strong>{{cliente_nome}}</strong>, aguardam o pedido de compra para faturamento (itens pendentes: {{quantidade_pendente}}; total de <strong>{{total_pendente}}</strong>). O relatório de cada serviço está no link ao lado dele:</p>{{lista_pendencias}}<p>Para seguir com o faturamento, responda a este e-mail com o pedido de compra em anexo, informando os serviços que ele cobre. Um pedido pode cobrir mais de um serviço.</p><p style="${APOIO}">Caso o pedido já tenha sido enviado, desconsidere esta mensagem.</p>` },
  // Leva I.2: o pedido de compra enviado pelo portal e recusado pela equipe, com o motivo
  { tipo: "PEDIDO_CLIENTE_RECUSADO", nome: "Pedido de compra recusado", assunto: "Pedido de compra nº {{numero_pedido}} recusado · {{empresa_nome}}",
    corpo: `${FORMAL("contato_nome")}<p>O pedido de compra nº <strong>{{numero_pedido}}</strong>, enviado pelo portal para os serviços do cliente <strong>{{cliente_nome}}</strong>, não foi aceito pelo seguinte motivo:</p><p style="padding:10px 14px;background:${neutro.fundo};border-left:3px solid ${neutro.suave}">{{motivo_recusa}}</p><p>Serviços do pedido:</p>{{lista_pendencias}}<p>Um novo pedido de compra pode ser enviado pelo portal do cliente, no botão abaixo.</p>`,
    botaoLabel: "Enviar novo pedido de compra", botaoVar: "link_portal" },
  { tipo: "ADMISSAO_CODIGO", nome: "Código de verificação da admissão", assunto: "Código de verificação: {{codigo}}",
    corpo: `${SAUDACAO("colaborador_nome")}<p>O código para confirmar este e-mail na admissão em <strong>{{empresa_nome}}</strong> é:</p><p style="font-size:28px;font-weight:700;letter-spacing:6px;text-align:center;margin:20px 0">{{codigo}}</p><p style="${APOIO}">O código vale por {{validade_link}}. Se não foi pedido por quem está lendo, basta ignorar este e-mail.</p>` },
  // Agendador de relatórios (Relatórios › Agendador): os relatórios do período em anexo
  { tipo: "RELATORIO_AGENDADO", nome: "Relatórios agendados", assunto: "{{agendamento_nome}} · {{periodo}} · {{empresa_nome}}",
    corpo: `<p>Seguem em anexo os relatórios de <strong>{{empresa_nome}}</strong> do agendamento <strong>{{agendamento_nome}}</strong>, referentes a <strong>{{periodo}}</strong>:</p>{{mensagem_relatorio}}<p style="${APOIO}">Envio automático. Relatórios, frequência e destinatários ficam em Relatórios › Agendador de relatórios.</p>` },
];

/**
 * CF-03 (varredura 16/12): tipos que nenhuma rotina envia. "Carregar modelos padrão" não os cria (o modelo ficaria
 * na lista sem nunca sair); o modelo que a empresa já tem gravado continua, e a definição fica para a prévia dele.
 * Cobrança C2: "Cobrança em atraso" saiu desta lista — a régua de cobrança o envia depois do vencimento.
 */
export const TIPOS_SEM_ENVIO: ReadonlySet<string> = new Set(["CONTRATO_ASSINATURA"]);

/**
 * Os modelos de ACESSO (senha, convite e código): sem eles ninguém entra. Não podem ser inativados, e o que já estava
 * gravado como inativo vale como ativo (lib/relatorio-envio/modelo › modeloAtual). O texto continua editável.
 */
export const MODELOS_DE_ACESSO: ReadonlySet<string> = new Set([
  "CONVITE_USUARIO", "RECUPERACAO_SENHA", "TROCA_EMAIL_LOGIN", "PORTAL_CONVITE", "PORTAL_RECUPERACAO_SENHA", "ADMISSAO_CONVITE", "ADMISSAO_CODIGO",
]);
export const MSG_MODELO_DE_ACESSO = "Modelo de acesso (senha, convite ou código): fica sempre ativo.";

/** Os modelos que "Carregar modelos padrão" cria: os padrões menos os que nada envia */
export const TEMPLATES_PARA_CARREGAR: DefTemplate[] = TEMPLATES_PADRAO.filter((t) => !TIPOS_SEM_ENVIO.has(t.tipo));

/** Os campos que já chegam em HTML (montados pelo sistema); todo o resto é texto e entra escapado no corpo */
export const VARIAVEIS_HTML: ReadonlySet<string> = new Set(["dados_art", "lista_pendencias", "mensagem_relatorio", "pix_boleto", "pix_empresa", "mensagem_pacote"]);

export const escaparHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

/** O Pix do boleto no e-mail ("copia e cola", escapado); boleto sem Pix: nada */
export function blocoPixDoBoleto(copiaECola: string | null | undefined): string {
  const c = copiaECola?.trim();
  if (!c) return "";
  return `<p>Ou pague por Pix, com o código copia e cola:</p><p style="font-family:monospace;font-size:12px;word-break:break-all">${escaparHtml(c)}</p>`;
}

/** As cobranças vencidas do lembrete, uma por linha, escapadas, com o link do boleto quando há */
export function listaDeCobrancas(itens: readonly { descricao: string; numero: string; valor: string; vencimento: string; link?: string }[]): string {
  return `<ul>${itens.map((i) => `<li>${escaparHtml(`${i.descricao.trim()} (${i.numero}): ${i.valor}, venceu em ${i.vencimento}`)}${i.link ? ` · <a href="${escaparHtml(i.link)}">Ver boleto</a>` : ""}</li>`).join("")}</ul>`;
}

/** A chave PIX da empresa no lembrete; sem chave cadastrada: nada */
export function blocoPixDaEmpresa(chave: string | null | undefined): string {
  const c = chave?.trim();
  return c ? `<p>Chave PIX: <strong>${escaparHtml(c)}</strong></p>` : "";
}

/** O prazo pronto para a frase: "hoje", "amanhã", "em 3 dias" (nunca "em 0 dias" ou "em 1 dias") */
export function textoPrazo(dias: number): string {
  if (dias <= 0) return "hoje";
  if (dias === 1) return "amanhã";
  return `em ${dias} dias`;
}

export function substituirVariaveis(texto: string, vars: Record<string, string>): string {
  return semPmocDobrado(semOsDobrado(texto, vars), vars).replace(/\{\{\s*([a-z_]+)\s*\}\}/gi, (_, k) => vars[k] ?? "");
}

/**
 * Robô ROBO-03: o plano que já se chama "PMOC 2026/2027 — Clínica Vitta" não ganha outro "PMOC " do modelo. O assunto
 * "PMOC {{pmoc_nome}} — {{empresa_nome}}" (inclusive nos modelos que a empresa já gravou) sai "PMOC 2026/2027 — …",
 * não "PMOC PMOC 2026/2027 — …". Mesma regra do envio sem e-mail configurado (api/pmocs/[id]/enviar: `plano`).
 */
function semPmocDobrado(texto: string, vars: Record<string, string>): string {
  return /^PMOC\b/i.test((vars.pmoc_nome ?? "").trim())
    ? texto.replace(/\bPMOC(?:\s|&nbsp;)+((?:<[a-z]+>)?\{\{\s*pmoc_nome\s*\}\})/gi, "$1")
    : texto;
}

/**
 * QA-17: o número que já é "OS-1226" não ganha outro "OS " do modelo. "Confirme o serviço da OS {{numero_os}}" e a
 * mensagem "OS {{numero_os}} · …" (inclusive os modelos que a empresa já gravou) saem "da OS-1226", não "da OS OS-1226".
 */
function semOsDobrado(texto: string, vars: Record<string, string>): string {
  const n = (vars.numero_os ?? "").trim();
  return n && rotuloDaOs(n) === n ? texto.replace(/\bOS(?:\s|&nbsp;)+((?:<[a-z]+>)?\{\{\s*numero_os\s*\}\})/gi, "$1") : texto;
}

/**
 * Para o CORPO do e-mail (HTML): os valores de texto entram escapados ("Clima & Cia" não quebra o e-mail; um nome com
 * "<" não vira marcação). Só os campos de VARIAVEIS_HTML, que o próprio sistema monta, entram como estão. O assunto
 * não é HTML: usa `substituirVariaveis`.
 */
export function substituirVariaveisHtml(texto: string, vars: Record<string, string>): string {
  return semPmocDobrado(semOsDobrado(texto, vars), vars).replace(/\{\{\s*([a-z_]+)\s*\}\}/gi, (_, k: string) => {
    const v = vars[k] ?? "";
    return VARIAVEIS_HTML.has(k.toLowerCase()) ? v : escaparHtml(v);
  });
}

export interface DadosEmpresaEmail {
  nome: string; telefone?: string | null; email?: string | null; site?: string | null;
  endereco?: string | null; cidade?: string | null; estado?: string | null; logo?: string | null;
}

/** O logo vai como anexo em linha (cid): imagem embutida em `data:` o Gmail e o Outlook bloqueiam */
export const CID_LOGO = "logo-empresa";

/** As linhas de dado do e-mail (rótulo e texto, sem destaque: o local e o técnico da visita). Linha vazia não sai; sem linhas, nada */
export function quadroDeDados(dados?: readonly { rotulo: string; valor: string | null | undefined }[]): string {
  const linhas = (dados ?? []).filter((d) => d.valor?.trim()).map((d) =>
    `<tr><td valign="top" style="padding:3px 16px 3px 0;color:${neutro.secundario};font-size:13px;white-space:nowrap;">${escaparHtml(d.rotulo)}</td><td width="100%" style="padding:3px 0;color:${neutro.texto};font-weight:600;">${escaparHtml(d.valor!.trim())}</td></tr>`);
  return linhas.length ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 16px;">${linhas.join("")}</table>` : "";
}

/** As linhas de valor do e-mail, a última em destaque (a fatura com impostos retidos). Sem linhas, nada */
export function quadroDeValores(valores?: readonly { rotulo: string; valor: string }[]): string {
  if (!valores?.length) return "";
  const linhas = valores.map((v, i) => {
    const fim = i === valores.length - 1;
    const estilo = fim ? `padding:8px 0 0;border-top:1px solid ${neutro.borda};font-size:17px;font-weight:700;color:${neutro.texto};` : `padding:2px 0;color:${neutro.secundario};`;
    return `<tr><td style="${estilo}">${escaparHtml(v.rotulo)}</td><td align="right" style="${estilo}white-space:nowrap;">${escaparHtml(v.valor)}</td></tr>`;
  }).join("");
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 16px;">${linhas}</table>`;
}

/**
 * Monta o HTML final do e-mail com header, corpo, botão e footer.
 *  - `cor`: a cor da empresa (a do portal) no cabeçalho e no botão; sem ela, o acento do sistema;
 *  - `logoSrc`: o endereço do logo (no envio, `cid:logo-empresa`); só a altura é fixa, o logo retangular não deforma.
 */
export function montarEmailHtml(opts: { empresa: DadosEmpresaEmail; corpoHtml: string; botaoLabel?: string; botaoUrl?: string; cor?: string | null; logoSrc?: string | null; pararUrl?: string | null }): string {
  const { empresa, corpoHtml, botaoLabel, botaoUrl } = opts;
  const cor = opts.cor && /^#[0-9a-f]{6}$/i.test(opts.cor) ? opts.cor : acento.DEFAULT;
  const nome = escaparHtml(empresa.nome);
  const botao = botaoLabel && botaoUrl
    ? `<tr><td style="padding:8px 0 24px;text-align:center;"><a href="${escaparHtml(botaoUrl)}" style="display:inline-block;background:${cor};color:${neutro.superficie};text-decoration:none;font-weight:600;font-size:15px;padding:13px 28px;border-radius:8px;">${escaparHtml(botaoLabel)}</a></td></tr>`
    : "";
  // Quem não passa `logoSrc` (avisos internos) só leva o logo se ele já for um endereço http(s)
  const logoSrc = opts.logoSrc ?? (empresa.logo && /^https?:\/\//i.test(empresa.logo) ? empresa.logo : null);
  // Fundo branco atrás do logo: o logo escuro sumia no topo com a cor da empresa
  const logo = logoSrc
    ? `<td style="padding-right:12px;"><img src="${escaparHtml(logoSrc)}" alt="${nome}" height="40" style="height:40px;width:auto;max-width:160px;padding:5px 8px;background:${neutro.superficie};border-radius:8px;vertical-align:middle;" /></td>`
    : "";
  const endereco = [empresa.endereco, empresa.cidade && `${empresa.cidade}${empresa.estado ? "/" + empresa.estado : ""}`].filter(Boolean).map((x) => escaparHtml(String(x))).join(" · ");
  const contatos = [empresa.telefone, empresa.email, empresa.site].filter(Boolean).map((x) => escaparHtml(String(x))).join(" · ");

  const parar = opts.pararUrl ? `<br/><a href="${escaparHtml(opts.pararUrl)}" style="color:${neutro.secundario};text-decoration:underline;">Parar de receber estes avisos</a>` : "";

  // Sem "não responda": o e-mail sai com "Responder para" da empresa, e há modelos que pedem a resposta
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/></head>
<body style="margin:0;padding:0;background:${neutro.fundo};font-family:Arial,Helvetica,sans-serif;color:${neutro.texto};">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${neutro.fundo};padding:24px 12px;">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:${neutro.superficie};border-radius:14px;overflow:hidden;border:1px solid ${neutro.borda};">
        <tr><td style="background:${cor};padding:20px 28px;">
          <table role="presentation" cellpadding="0" cellspacing="0"><tr>${logo}<td style="color:${neutro.superficie};font-size:18px;line-height:1.25;font-weight:700;">${nome}</td></tr></table>
        </td></tr>
        <tr><td style="padding:28px;font-size:15px;line-height:1.6;color:${neutro.texto};">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td>${corpoHtml}</td></tr>${botao}</table>
        </td></tr>
        <tr><td style="padding:18px 28px;background:${neutro.fundo};border-top:1px solid ${neutro.borda};font-size:12px;color:${neutro.secundario};line-height:1.5;">
          <strong style="color:${neutro.texto};">${nome}</strong><br/>
          ${endereco ? endereco + "<br/>" : ""}${contatos}${parar}
        </td></tr>
      </table>
    </td></tr>
  </table>
</body></html>`;
}
