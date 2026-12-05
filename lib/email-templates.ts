/**
 * Templates de e-mail transacional e layout HTML profissional (compatível com
 * Gmail/Outlook). Puro — sem dependências de Node. As cores vêm dos tokens do sistema de design.
 */
import { acento, neutro } from "@/lib/ui/tokens";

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
  "link_boleto", "link_documento", "link_orcamento",
  "empresa_nome", "empresa_telefone", "empresa_email", "empresa_site",
  "mes_referencia", "data_aprovacao",
  "usuario_nome", "link_definir_senha", "validade_convite", "validade_link",
  "fornecedor_nome", "numero_pedido", "prazo_necessario", "link_pedido",
  "colaborador_nome", "cargo_nome", "link_admissao", "codigo",
  "quantidade_colaboradores",
  "contato_nome", "quantidade_pendente", "total_pendente", "lista_pendencias", "link_portal",
  "motivo_recusa",
  "rt_nome", "art_numero", "art_termino", "art_situacao", "dados_art", "link_renovacao", "mensagem_escritorio",
  "mensagem_relatorio",
] as const;

export const TEMPLATES_PADRAO: DefTemplate[] = [
  // Anotações 01/12 (D3): a renovação da ART — ao responsável técnico, com os dados para emitir a nova e o link seguro
  { tipo: "ART_RENOVACAO", nome: "Renovação da ART (ao responsável técnico)", assunto: "ART {{art_numero}} {{art_situacao}} — {{cliente_nome}}",
    corpo: "<p>Olá <strong>{{rt_nome}}</strong>,</p><p>A ART <strong>{{art_numero}}</strong> {{art_situacao}} (término {{art_termino}}). Seguem os dados para emitir a nova:</p>{{dados_art}}<p>Quando a nova estiver emitida, envie o PDF, o número, o início e o término pelo botão abaixo (não precisa de login; o link vale até {{validade_link}}).</p><p style=\"color:#64748b;font-size:13px\">Se o contrato vigente estiver disponível, ele segue em anexo.</p>",
    botaoLabel: "Enviar a ART nova", botaoVar: "link_renovacao" },
  // Anotações 01/12 (D3): o aviso ao escritório (contrato sem vigência confirmada; ART nova recebida pelo link)
  { tipo: "ART_ESCRITORIO", nome: "Aviso da ART ao escritório", assunto: "ART {{art_numero}} — {{cliente_nome}}: {{mensagem_escritorio}}",
    corpo: "<p><strong>{{mensagem_escritorio}}</strong></p><p>ART <strong>{{art_numero}}</strong> (término {{art_termino}}) — {{cliente_nome}}.</p>{{dados_art}}" },
  { tipo: "BOLETO_EMITIDO", nome: "Boleto Emitido", assunto: "Boleto referente a {{descricao}} — Vencimento {{vencimento}}",
    corpo: "<p>Olá <strong>{{cliente_nome}}</strong>,</p><p>Seu boleto referente a <strong>{{descricao}}</strong> no valor de <strong>{{valor}}</strong> foi gerado e vence em <strong>{{vencimento}}</strong>.</p><p>Você pode baixá-lo pelo botão abaixo.</p>",
    botaoLabel: "Baixar boleto", botaoVar: "link_boleto" },
  { tipo: "LEMBRETE_VENCIMENTO", nome: "Lembrete de Vencimento", assunto: "Lembrete: cobrança vence em {{dias_para_vencer}} dias",
    corpo: "<p>Olá <strong>{{cliente_nome}}</strong>,</p><p>Lembramos que a cobrança referente a <strong>{{descricao}}</strong> no valor de <strong>{{valor}}</strong> vence em <strong>{{dias_para_vencer}}</strong> dia(s), em {{vencimento}}.</p>",
    botaoLabel: "Ver cobrança", botaoVar: "link_boleto" },
  { tipo: "CONFIRMACAO_PAGAMENTO", nome: "Confirmação de Pagamento", assunto: "Pagamento confirmado — Obrigado, {{cliente_nome}}!",
    corpo: "<p>Olá <strong>{{cliente_nome}}</strong>,</p><p>Confirmamos o recebimento do pagamento de <strong>{{valor}}</strong> referente a <strong>{{descricao}}</strong>. Obrigado pela confiança!</p>" },
  { tipo: "COBRANCA_ATRASO", nome: "Cobrança em Atraso", assunto: "Aviso: cobrança em atraso — {{empresa_nome}}",
    corpo: "<p>Olá <strong>{{cliente_nome}}</strong>,</p><p>Identificamos que a cobrança referente a <strong>{{descricao}}</strong> (<strong>{{valor}}</strong>) está em atraso há <strong>{{dias_em_atraso}}</strong> dia(s). Por favor, regularize para evitar encargos.</p>",
    botaoLabel: "Regularizar", botaoVar: "link_boleto" },
  { tipo: "MEDICAO_DISPONIVEL", nome: "Medição/Relatório Disponível", assunto: "Relatório de manutenção {{mes_referencia}} — {{empresa_nome}}",
    corpo: "<p>Olá <strong>{{cliente_nome}}</strong>,</p><p>O relatório de manutenção referente a <strong>{{mes_referencia}}</strong> já está disponível para consulta e aprovação.</p>",
    botaoLabel: "Ver relatório", botaoVar: "link_documento" },
  { tipo: "PMOC_DOCUMENTO", nome: "Documento do PMOC", assunto: "PMOC {{pmoc_nome}} — {{empresa_nome}}",
    corpo: "<p>Olá <strong>{{cliente_nome}}</strong>,</p><p>Segue o documento do Plano de Manutenção, Operação e Controle <strong>{{pmoc_nome}}</strong>, com vigência de <strong>{{vigencia}}</strong>.</p><p>O documento traz os equipamentos cobertos, o cronograma de manutenção e o responsável técnico.</p>",
    botaoLabel: "Abrir o documento", botaoVar: "link_documento" },
  // Projetos O-4 (PR B): a medição da obra para o cliente conferir e aprovar pelo link
  { tipo: "PROJETO_MEDICAO", nome: "Medição da obra", assunto: "{{medicao}} — obra {{obra}} — {{empresa_nome}}",
    corpo: "<p>Olá <strong>{{cliente_nome}}</strong>,</p><p>Segue a <strong>{{medicao}}</strong> da obra <strong>{{obra}}</strong>, do período de {{periodo}}, no valor de <strong>{{valor}}</strong>.</p><p>Pelo botão abaixo, você confere o boletim, as ordens de serviço do período e aprova a medição.</p>",
    botaoLabel: "Abrir a medição", botaoVar: "link_documento" },
  // Projetos O-5 (PR A): o relatório geral da obra para o cliente (avanço, etapas e as OS), pelo link
  { tipo: "PROJETO_RELATORIO", nome: "Relatório da obra", assunto: "Relatório da obra {{obra}} — {{empresa_nome}}",
    corpo: "<p>Olá <strong>{{cliente_nome}}</strong>,</p><p>Segue o relatório da obra <strong>{{obra}}</strong> ({{periodo}}), com o avanço, as etapas e as ordens de serviço.</p>",
    botaoLabel: "Abrir o relatório", botaoVar: "link_documento" },
  // Projetos O-5 (PR C): o termo de entrega da obra para o cliente assinar, pelo link
  { tipo: "PROJETO_TERMO_ENTREGA", nome: "Termo de entrega da obra", assunto: "Termo de entrega da obra {{obra}} — {{empresa_nome}}",
    corpo: "<p>Olá <strong>{{cliente_nome}}</strong>,</p><p>Segue o termo de entrega da obra <strong>{{obra}}</strong>, com os equipamentos instalados e a garantia, para conferência e assinatura.</p>",
    botaoLabel: "Abrir o termo", botaoVar: "link_documento" },
  // Projetos O-6: o aditivo do contrato da obra para o cliente conferir e aprovar pelo link
  { tipo: "PROJETO_ADITIVO", nome: "Aditivo do contrato da obra", assunto: "{{aditivo}} — obra {{obra}} — {{empresa_nome}}",
    corpo: "<p>Olá <strong>{{cliente_nome}}</strong>,</p><p>Segue o <strong>{{aditivo}}</strong> ao contrato da obra <strong>{{obra}}</strong>, no valor de <strong>{{valor}}</strong>.</p><p>Pelo botão abaixo, você confere os itens, o valor e o prazo e aprova o aditivo.</p>",
    botaoLabel: "Abrir o aditivo", botaoVar: "link_documento" },
  // PMOC C4: o relatório mensal do plano (gerado na hora quando o cliente abre o link)
  { tipo: "PMOC_RELATORIO_MENSAL", nome: "Relatório mensal do PMOC", assunto: "Relatório de {{mes_referencia}} — PMOC {{pmoc_nome}}",
    corpo: "<p>Olá <strong>{{cliente_nome}}</strong>,</p><p>Segue o relatório de <strong>{{mes_referencia}}</strong> do Plano de Manutenção, Operação e Controle <strong>{{pmoc_nome}}</strong> (vigência de {{vigencia}}).</p><p>O relatório traz as manutenções do mês, equipamento por equipamento, as ocorrências e as pendências.</p>",
    botaoLabel: "Abrir o relatório", botaoVar: "link_documento" },
  // Documentação da equipe (ASO, NRs, ficha de EPI…): o e-mail leva o LINK, nunca os anexos — a
  // documentação pesa, e o link tem prazo, pode ser revogado e registra quem abriu.
  { tipo: "DOCUMENTACAO_EQUIPE", nome: "Documentação da equipe", assunto: "Documentação da equipe — {{empresa_nome}}",
    corpo: "<p>Olá <strong>{{cliente_nome}}</strong>,</p><p>Segue a documentação dos <strong>{{quantidade_colaboradores}}</strong> colaborador(es) da <strong>{{empresa_nome}}</strong> que atendem a sua empresa.</p><p>Os arquivos estão organizados em pastas e podem ser baixados um a um ou todos de uma vez, pelo botão abaixo.</p><p style=\"color:#64748b;font-size:13px\">O link vale até {{validade_link}}. Depois disso, peça um novo respondendo este e-mail.</p>",
    botaoLabel: "Abrir a documentação", botaoVar: "link_documento" },
  { tipo: "ORCAMENTO_ENVIADO", nome: "Orçamento Enviado", assunto: "Orçamento {{numero_orcamento}} — {{empresa_nome}}",
    corpo: "<p>Olá <strong>{{cliente_nome}}</strong>,</p><p>Segue o orçamento <strong>{{numero_orcamento}}</strong> no valor de <strong>{{valor}}</strong>. Você pode visualizá-lo e aprová-lo digitalmente pelo botão abaixo.</p>",
    botaoLabel: "Ver orçamento", botaoVar: "link_orcamento" },
  { tipo: "ORCAMENTO_NAO_RESPONDIDO", nome: "Lembrete de Orçamento Não Respondido", assunto: "Seu orçamento {{numero_orcamento}} ainda aguarda sua resposta",
    corpo: "<p>Olá <strong>{{cliente_nome}}</strong>,</p><p>Notamos que o orçamento <strong>{{numero_orcamento}}</strong> (<strong>{{valor}}</strong>) ainda não foi respondido. Estamos à disposição para tirar dúvidas.</p>",
    botaoLabel: "Ver orçamento", botaoVar: "link_orcamento" },
  { tipo: "ORCAMENTO_VENCENDO", nome: "Orçamento Vencendo", assunto: "Orçamento {{numero_orcamento}} vence em {{dias_para_vencer}} dias",
    corpo: "<p>Olá <strong>{{cliente_nome}}</strong>,</p><p>O orçamento <strong>{{numero_orcamento}}</strong> vence em <strong>{{dias_para_vencer}}</strong> dia(s). Aproveite as condições antes do vencimento.</p>",
    botaoLabel: "Aprovar orçamento", botaoVar: "link_orcamento" },
  { tipo: "ORCAMENTO_VENCIDO", nome: "Orçamento Vencido", assunto: "Orçamento {{numero_orcamento}} venceu — podemos renovar?",
    corpo: "<p>Olá <strong>{{cliente_nome}}</strong>,</p><p>O orçamento <strong>{{numero_orcamento}}</strong> venceu sem resposta. Se ainda tiver interesse, podemos atualizar os valores para você.</p>",
    botaoLabel: "Falar conosco", botaoVar: "link_orcamento" },
  { tipo: "ORCAMENTO_APROVADO_SEM_OS", nome: "Orçamento Aprovado — OS Pendente", assunto: "Orçamento aprovado! Quando podemos agendar o serviço?",
    corpo: "<p>Olá <strong>{{cliente_nome}}</strong>,</p><p>Obrigado por aprovar o orçamento <strong>{{numero_orcamento}}</strong>! Vamos agendar a execução? Responda este e-mail com a melhor data para você.</p>" },
  { tipo: "OS_CONCLUIDA", nome: "OS Concluída", assunto: "Ordem de serviço {{numero_os}} concluída — {{empresa_nome}}",
    corpo: "<p>Olá <strong>{{cliente_nome}}</strong>,</p><p>A ordem de serviço <strong>{{numero_os}}</strong> foi concluída. O relatório do serviço está no botão abaixo; se você ainda não confirmou o recebimento, a confirmação fica no fim da página.</p><p>Agradecemos a preferência e ficamos à disposição.</p>",
    botaoLabel: "Ver o relatório", botaoVar: "link_documento" },
  // Leva 05/12 (R2): o relatório da atividade ao cliente. O corpo é a MENSAGEM da empresa (Configurações › Envio do
  // relatório), a mesma do WhatsApp, com os campos já preenchidos; aqui ficam o assunto e o botão
  { tipo: "RELATORIO_SERVICO", nome: "Relatório de serviço ao cliente", assunto: "Relatório de serviço · {{empresa_nome}}",
    corpo: "{{mensagem_relatorio}}", botaoLabel: "Abrir o relatório", botaoVar: "link_documento" },
  // Aceite do cliente: o link para ler o relatório da OS e confirmar o recebimento do serviço
  { tipo: "OS_CONFIRMACAO", nome: "Confirmação do serviço (aceite do cliente)", assunto: "Confirme o serviço da OS {{numero_os}} — {{empresa_nome}}",
    corpo: "<p>Olá <strong>{{cliente_nome}}</strong>,</p><p>Concluímos o serviço da ordem de serviço <strong>{{numero_os}}</strong>.</p><p>Veja o relatório do que foi feito e confirme o recebimento pelo botão abaixo. A confirmação leva menos de um minuto.</p>",
    botaoLabel: "Ver o relatório e confirmar", botaoVar: "link_documento" },
  // App do técnico: aviso curto ao cliente quando o técnico sai ("A caminho") e quando chega ("Cheguei")
  { tipo: "TECNICO_A_CAMINHO", nome: "Técnico a caminho", assunto: "Técnico a caminho — {{empresa_nome}}",
    corpo: "<p><strong>{{empresa_nome}}</strong>: nosso técnico está a caminho do seu atendimento.</p><p style=\"color:#64748b;font-size:13px\">Ordem de serviço {{numero_os}}.</p>" },
  { tipo: "TECNICO_CHEGOU", nome: "Técnico no local", assunto: "Técnico no local — {{empresa_nome}}",
    corpo: "<p><strong>{{empresa_nome}}</strong>: nosso técnico chegou ao local.</p><p style=\"color:#64748b;font-size:13px\">Ordem de serviço {{numero_os}}.</p>" },
  { tipo: "CONTRATO_ASSINATURA", nome: "Contrato para Assinatura", assunto: "Proposta de contrato {{numero_contrato}} aguarda sua assinatura",
    corpo: "<p>Olá <strong>{{cliente_nome}}</strong>,</p><p>A proposta de contrato <strong>{{numero_contrato}}</strong> está pronta e aguarda sua assinatura digital.</p>",
    botaoLabel: "Assinar contrato", botaoVar: "link_documento" },
  // Usuário novo do sistema (Configurações › Usuários): a senha é definida por ele, pelo link
  { tipo: "CONVITE_USUARIO", nome: "Convite de usuário do sistema", assunto: "Seu acesso ao sistema — {{empresa_nome}}",
    corpo: "<p>Olá <strong>{{usuario_nome}}</strong>,</p><p>Você foi cadastrado(a) no sistema da <strong>{{empresa_nome}}</strong>. Clique no botão abaixo para definir a sua senha e entrar.</p><p style=\"color:#64748b;font-size:13px\">O link vale por {{validade_convite}} e só pode ser usado uma vez. Se você não esperava este convite, ignore este e-mail.</p>",
    botaoLabel: "Definir minha senha", botaoVar: "link_definir_senha" },
  // "Esqueci minha senha" na tela de login: link assinado, curto e de uso único
  { tipo: "RECUPERACAO_SENHA", nome: "Recuperação de senha", assunto: "Criar nova senha — {{empresa_nome}}",
    corpo: "<p>Olá <strong>{{usuario_nome}}</strong>,</p><p>Recebemos um pedido para criar uma nova senha de acesso ao sistema da <strong>{{empresa_nome}}</strong>. Clique no botão abaixo para definir a nova senha.</p><p style=\"color:#64748b;font-size:13px\">O link vale por {{validade_link}} e só pode ser usado uma vez. Se não foi você quem pediu, ignore este e-mail: a sua senha atual continua valendo.</p>",
    botaoLabel: "Criar nova senha", botaoVar: "link_definir_senha" },
  // Compras: o Pedido de Compra (sem preços) vai ao contato do fornecedor para cotação
  { tipo: "PEDIDO_COMPRA", nome: "Pedido de Compra ao fornecedor", assunto: "Pedido de Compra {{numero_pedido}} — {{empresa_nome}}",
    corpo: "<p>Olá <strong>{{fornecedor_nome}}</strong>,</p><p>Segue o Pedido de Compra <strong>{{numero_pedido}}</strong> para cotação{{prazo_necessario}}. Por favor, informe preço, validade da proposta e prazo de entrega de cada item.</p>",
    botaoLabel: "Ver pedido de compra", botaoVar: "link_pedido" },
  // Admissão digital: o link para o colaborador preencher a própria ficha e assinar o contrato
  { tipo: "ADMISSAO_CONVITE", nome: "Convite de admissão", assunto: "Admissão na {{empresa_nome}} — preencha os seus dados",
    corpo: "<p>Olá <strong>{{colaborador_nome}}</strong>,</p><p>Seja bem-vindo(a) à <strong>{{empresa_nome}}</strong>. Para concluir a admissão no cargo de <strong>{{cargo_nome}}</strong>, preencha os seus dados, envie os documentos e assine o contrato pelo botão abaixo. Dá para fazer tudo pelo celular, em poucos minutos, e o preenchimento fica salvo se precisar parar no meio.</p><p style=\"color:#64748b;font-size:13px\">O link é pessoal e vale por {{validade_link}}. Se o prazo passar, peça um link novo a quem enviou este e-mail.</p>",
    botaoLabel: "Preencher a minha admissão", botaoVar: "link_admissao" },
  // Pedido do cliente (PC-2): o lembrete ao contato de compras, com a lista do que espera o pedido e o link do portal
  { tipo: "PEDIDO_CLIENTE_LEMBRETE", nome: "Lembrete de pedido de compra pendente", assunto: "Pedido de compra pendente — {{cliente_nome}} — {{empresa_nome}}",
    corpo: "<p>Prezado(a) <strong>{{contato_nome}}</strong>,</p><p>Os serviços abaixo, prestados à <strong>{{cliente_nome}}</strong>, aguardam o pedido de compra para faturamento ({{quantidade_pendente}} item(ns), total de <strong>{{total_pendente}}</strong>):</p>{{lista_pendencias}}<p>O pedido pode ser anexado pelo portal do cliente, no botão abaixo. Um pedido pode cobrir mais de um serviço.</p><p style=\"color:#64748b;font-size:13px\">Caso o pedido já tenha sido enviado, desconsidere esta mensagem.</p>",
    botaoLabel: "Enviar o pedido de compra", botaoVar: "link_portal" },
  // Leva I.2: o mesmo lembrete ao cliente SEM acesso ao portal — o relatório de cada OS pelo link e a resposta por e-mail
  { tipo: "PEDIDO_CLIENTE_LEMBRETE_SEM_PORTAL", nome: "Lembrete de pedido de compra pendente (cliente sem portal)", assunto: "Pedido de compra pendente — {{cliente_nome}} — {{empresa_nome}}",
    corpo: "<p>Prezado(a) <strong>{{contato_nome}}</strong>,</p><p>Os serviços abaixo, prestados à <strong>{{cliente_nome}}</strong>, aguardam o pedido de compra para faturamento ({{quantidade_pendente}} item(ns), total de <strong>{{total_pendente}}</strong>). O relatório de cada serviço está no link ao lado dele:</p>{{lista_pendencias}}<p>Para seguir com o faturamento, responda a este e-mail com o pedido de compra em anexo, informando os serviços que ele cobre. Um pedido pode cobrir mais de um serviço.</p><p style=\"color:#64748b;font-size:13px\">Caso o pedido já tenha sido enviado, desconsidere esta mensagem.</p>" },
  // Leva I.2: o pedido de compra enviado pelo portal e recusado pela equipe, com o motivo
  { tipo: "PEDIDO_CLIENTE_RECUSADO", nome: "Pedido de compra recusado", assunto: "Pedido de compra nº {{numero_pedido}} recusado — {{empresa_nome}}",
    corpo: "<p>Prezado(a) <strong>{{contato_nome}}</strong>,</p><p>O pedido de compra nº <strong>{{numero_pedido}}</strong>, enviado pelo portal para os serviços prestados à <strong>{{cliente_nome}}</strong>, não foi aceito pelo seguinte motivo:</p><p style=\"padding:10px 14px;background:#f8fafc;border-left:3px solid #94a3b8\">{{motivo_recusa}}</p><p>Serviços do pedido:</p>{{lista_pendencias}}<p>Um novo pedido de compra pode ser enviado pelo portal do cliente, no botão abaixo.</p>",
    botaoLabel: "Enviar novo pedido de compra", botaoVar: "link_portal" },
  { tipo: "ADMISSAO_CODIGO", nome: "Código de verificação da admissão", assunto: "Código de verificação: {{codigo}}",
    corpo: "<p>Olá <strong>{{colaborador_nome}}</strong>,</p><p>O código para confirmar este e-mail na admissão da <strong>{{empresa_nome}}</strong> é:</p><p style=\"font-size:28px;font-weight:700;letter-spacing:6px;text-align:center;margin:20px 0\">{{codigo}}</p><p style=\"color:#64748b;font-size:13px\">O código vale por {{validade_link}}. Se não foi pedido por quem está lendo, basta ignorar este e-mail.</p>" },
];

export function substituirVariaveis(texto: string, vars: Record<string, string>): string {
  return texto.replace(/\{\{\s*([a-z_]+)\s*\}\}/gi, (_, k) => vars[k] ?? "");
}

export interface DadosEmpresaEmail {
  nome: string; telefone?: string | null; email?: string | null; site?: string | null;
  endereco?: string | null; cidade?: string | null; estado?: string | null; logo?: string | null;
}

/** Monta o HTML final do e-mail com header, corpo, botão e footer. */
export function montarEmailHtml(opts: { empresa: DadosEmpresaEmail; corpoHtml: string; botaoLabel?: string; botaoUrl?: string }): string {
  const { empresa, corpoHtml, botaoLabel, botaoUrl } = opts;
  const botao = botaoLabel && botaoUrl
    ? `<tr><td style="padding:8px 0 24px;text-align:center;"><a href="${botaoUrl}" style="display:inline-block;background:${acento.DEFAULT};color:#ffffff;text-decoration:none;font-weight:600;font-size:15px;padding:13px 28px;border-radius:8px;">${botaoLabel}</a></td></tr>`
    : "";
  const logo = empresa.logo
    ? `<img src="${empresa.logo}" alt="${empresa.nome}" width="40" height="40" style="border-radius:8px;vertical-align:middle;margin-right:10px;" />`
    : "";
  const endereco = [empresa.endereco, empresa.cidade && `${empresa.cidade}${empresa.estado ? "/" + empresa.estado : ""}`].filter(Boolean).join(" — ");
  const contatos = [empresa.telefone, empresa.email, empresa.site].filter(Boolean).join(" · ");

  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/></head>
<body style="margin:0;padding:0;background:${neutro.fundo};font-family:Arial,Helvetica,sans-serif;color:${neutro.texto};">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${neutro.fundo};padding:24px 12px;">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:14px;overflow:hidden;border:1px solid ${neutro.borda};">
        <tr><td style="background:${acento.DEFAULT};padding:20px 28px;">
          ${logo}<span style="color:#ffffff;font-size:18px;font-weight:700;vertical-align:middle;">${empresa.nome}</span>
        </td></tr>
        <tr><td style="padding:28px;font-size:15px;line-height:1.6;color:${neutro.texto};">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td>${corpoHtml}</td></tr>${botao}</table>
        </td></tr>
        <tr><td style="padding:18px 28px;background:${neutro.fundo};border-top:1px solid ${neutro.borda};font-size:12px;color:${neutro.secundario};line-height:1.5;">
          <strong style="color:${neutro.texto};">${empresa.nome}</strong><br/>
          ${endereco ? endereco + "<br/>" : ""}${contatos}
        </td></tr>
      </table>
      <p style="font-size:11px;color:${neutro.secundario};margin:14px 0 0;">Este é um e-mail automático. Por favor, não responda diretamente.</p>
    </td></tr>
  </table>
</body></html>`;
}
