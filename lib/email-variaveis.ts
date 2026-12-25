import { TEMPLATES_PADRAO, VARIAVEIS_DISPONIVEIS, VARIAVEIS_HTML, blocoPixDaEmpresa, blocoPixDoBoleto } from "@/lib/email-templates";
import { htmlParaTexto } from "@/lib/email-texto";

/**
 * As variáveis que CADA modelo de e-mail recebe no envio. A lista do editor era a mesma para todos os modelos e a prévia
 * preenchia qualquer uma; no e-mail de verdade, a variável que a rotina não manda sai em branco. Aqui: as do texto de
 * fábrica (o que a rotina sempre manda), as da empresa e as que a rotina manda além do texto.
 */
export type VariavelEmail = (typeof VARIAVEIS_DISPONIVEIS)[number];

const DA_EMPRESA: readonly VariavelEmail[] = ["empresa_nome", "empresa_telefone", "empresa_email", "empresa_site"];

/** O que a rotina de envio manda e o texto de fábrica não usa */
const TAMBEM_ENVIADAS: Readonly<Record<string, readonly VariavelEmail[]>> = {
  BOLETO_EMITIDO: ["cliente_cnpj"],
  LEMBRETE_VENCIMENTO: ["dias_para_vencer"],
  COBRANCA_ATRASO: ["dias_em_atraso"],
  DOCUMENTACAO_EQUIPE: ["quantidade_colaboradores"],
  ORCAMENTO_ENVIADO: ["cliente_cnpj"],
  VENDA_ENVIADA: ["cliente_cnpj"],
  ORCAMENTO_NAO_RESPONDIDO: ["dias_para_vencer", "prazo_vencimento"],
  ORCAMENTO_VENCENDO: ["valor", "dias_para_vencer"],
  ORCAMENTO_VENCIDO: ["valor"],
  ORCAMENTO_APROVADO_SEM_OS: ["valor", "link_orcamento", "data_aprovacao"],
  OS_CONCLUIDA: ["cliente_nome", "contato_nome"],
  RELATORIO_SERVICO: ["cliente_nome", "contato_nome", "numero_os"],
  TECNICO_A_CAMINHO: ["cliente_nome"],
  TECNICO_CHEGOU: ["cliente_nome"],
};

const naTexto = (texto: string) => [...texto.matchAll(/\{\{\s*([a-z_]+)\s*\}\}/gi)].map((m) => m[1].toLowerCase());

/** As variáveis do modelo, na ordem da lista do editor. Tipo desconhecido (modelo antigo): só as da empresa. */
export function variaveisDoModelo(tipo: string): VariavelEmail[] {
  const def = TEMPLATES_PADRAO.find((t) => t.tipo === tipo);
  const tem = new Set<string>([...DA_EMPRESA, ...(TAMBEM_ENVIADAS[tipo] ?? []), ...(def ? [...naTexto(`${def.assunto} ${def.corpo}`), ...(def.botaoVar ? [def.botaoVar] : [])] : [])]);
  return VARIAVEIS_DISPONIVEIS.filter((v) => tem.has(v));
}

/** As variáveis escritas no texto que este modelo não recebe: no e-mail saem em branco */
export function variaveisSemValor(tipo: string, texto: string): string[] {
  const tem = new Set<string>(variaveisDoModelo(tipo));
  return [...new Set(naTexto(texto))].filter((v) => !tem.has(v));
}

/** Os dados de exemplo da prévia (fictícios), um por variável */
export const AMOSTRA_EMAIL: Record<VariavelEmail, string> = {
  cliente_nome: "João Silva", cliente_cnpj: "12.345.678/0001-90", valor: "R$ 1.250,00", vencimento: "10/07/2026",
  dias_para_vencer: "3", dias_em_atraso: "5", descricao: "Manutenção preventiva", numero_os: "OS-9267",
  numero_orcamento: "Nº 3358", numero_contrato: "CT-18", link_boleto: "#", linha_digitavel: "07790.00116 01234.567890 12345.678901 1 98760000125000",
  pix_boleto: blocoPixDoBoleto("00020101021226930014br.gov.bcb.pix2571spi-qrcode.bancointer.com.br/spi/pj/v2/exemplo5204000053039865802BR6304ABCD"), link_documento: "#", link_orcamento: "#",
  empresa_nome: "Sua Empresa", empresa_telefone: "(11) 99999-0000", empresa_email: "contato@empresa.com.br",
  empresa_site: "www.empresa.com.br", mes_referencia: "Junho/2026", data_aprovacao: "01/07/2026",
  usuario_nome: "Maria Souza", link_definir_senha: "#", validade_convite: "72 horas", validade_link: "60 minutos", link_confirmar_email: "#",
  fornecedor_nome: "Distribuidora Exemplo", numero_pedido: "PC-42", prazo_necessario: " (necessário até 15/07/2026)", link_pedido: "#",
  colaborador_nome: "Carlos Pereira", cargo_nome: "Técnico de refrigeração", link_admissao: "#", codigo: "123456",
  quantidade_colaboradores: "4",
  contato_nome: "Paula Lima", quantidade_pendente: "2", total_pendente: "R$ 2.500,00",
  lista_pendencias: "<ul><li>OS-9267, R$ 1.250,00</li><li>OS-9270, R$ 1.250,00</li></ul>", link_portal: "#",
  motivo_recusa: "O valor do pedido não confere com o serviço.",
  rt_nome: "Ana Souza", art_numero: "ART-1234567", art_termino: "31/07/2026", art_situacao: "vence em 30 dias",
  dados_art: "<ul><li>Contratante: João Silva</li><li>Término: 31/07/2026</li></ul>", link_renovacao: "#",
  mensagem_escritorio: "A ART vence em 30 dias.", mensagem_relatorio: "<p>O relatório da OS-9267 está disponível.</p>",
  prazo_vencimento: "em 3 dias", pmoc_nome: "PMOC 2026/2027", vigencia: "01/07/2026 a 30/06/2027",
  obra: "Obra Edifício Exemplo", medicao: "Medição 2", periodo: "01/06/2026 a 30/06/2026", aditivo: "Aditivo 1",
  autor_comentario: "Maria Souza", mensagem_comentario: "A visita ficou para quinta-feira.", anexos_comentario: "",
  agendamento_nome: "Fechamento do mês", mensagem_pacote: "<p>O pacote tem 12 notas e 3 extratos.</p>", link_pacote: "#",
  numero_nota: "1234", referencia: "Junho/2026", pix_empresa: blocoPixDaEmpresa("financeiro@empresa.com.br"),
  data_visita: "terça-feira, 23/12/2026 às 14:00",
  valor_atual: "R$ 1.250,00", valor_novo: "R$ 1.305,75", indice_reajuste: "IPCA", percentual_reajuste: "4,46%",
};

/** Os dados da prévia só com o que o modelo recebe: a prévia mostra o branco que o e-mail teria */
export const amostraDoModelo = (tipo: string): Record<string, string> =>
  Object.fromEntries(variaveisDoModelo(tipo).map((v) => [v, AMOSTRA_EMAIL[v]]));

/** O endereço de exemplo dos links */
const LINK_EXEMPLO = "https://exemplo.com.br/documento";

/** Os mesmos exemplos com os links por extenso: a variável de link no meio do texto sai como endereço */
export const amostraParaLer = (tipo: string): Record<string, string> =>
  Object.fromEntries(Object.entries(amostraDoModelo(tipo)).map(([v, x]) => [v, x === "#" ? LINK_EXEMPLO : x]));

/** O que está entre chaves e não é nome de variável ("{{nome-cliente}}", "{{ }}"): sai escrito assim no e-mail */
export const variaveisMalEscritas = (texto: string): string[] =>
  [...new Set([...texto.matchAll(/\{\{[^{}]*\}\}/g)].map((m) => m[0]).filter((v) => !/^\{\{\s*[a-z_]+\s*\}\}$/i.test(v)))];

const CADASTRO_CLIENTE = "no cadastro do cliente";
const DADOS_EMPRESA = "em Configurações › Dados da empresa";
const NA_COBRANCA = "na conta a receber";

/** De onde vem o conteúdo de cada variável (a gaveta "Variáveis disponíveis") */
export const ORIGEM_VARIAVEL: Record<VariavelEmail, string> = {
  cliente_nome: `Nome fantasia ou nome, ${CADASTRO_CLIENTE}`,
  cliente_cnpj: `CNPJ ou CPF, ${CADASTRO_CLIENTE}`,
  valor: "Valor do documento enviado",
  vencimento: `Vencimento, ${NA_COBRANCA}`,
  dias_para_vencer: "Dias entre o envio e o vencimento",
  dias_em_atraso: "Dias entre o vencimento e o envio",
  descricao: `Descrição, ${NA_COBRANCA}`,
  numero_os: "Número da OS",
  data_visita: "Data e hora da visita, na agenda da OS",
  valor_atual: "Valor do contrato antes do reajuste",
  valor_novo: "Valor do contrato depois do reajuste",
  indice_reajuste: "Índice de reajuste, no contrato",
  percentual_reajuste: "Percentual aplicado no reajuste",
  numero_orcamento: "Número do orçamento",
  numero_contrato: "Número do contrato",
  link_boleto: "Link do boleto que o cliente abre, gerado no envio",
  linha_digitavel: "Linha digitável do boleto, registrada pelo banco",
  link_documento: "Link do documento, gerado no envio",
  link_orcamento: "Link da proposta, gerado no envio",
  empresa_nome: `Nome fantasia ou nome, ${DADOS_EMPRESA}`,
  empresa_telefone: `Telefone, ${DADOS_EMPRESA}`,
  empresa_email: `E-mail, ${DADOS_EMPRESA}`,
  empresa_site: `Site, ${DADOS_EMPRESA}`,
  mes_referencia: "Mês do documento enviado",
  data_aprovacao: "Data em que o orçamento foi aprovado",
  usuario_nome: "Nome de quem recebe, no cadastro do usuário ou do contato",
  link_definir_senha: "Link pessoal para criar a senha, gerado no envio",
  validade_convite: "Prazo do convite, definido pelo sistema",
  validade_link: "Prazo do link, definido no envio",
  link_confirmar_email: "Link pessoal para confirmar o novo e-mail, gerado no envio",
  fornecedor_nome: "Nome, no cadastro do fornecedor",
  numero_pedido: "Número do pedido de compra",
  prazo_necessario: "Prazo necessário, no pedido de compra. Sem prazo, não aparece",
  link_pedido: "Link do pedido de compra, gerado no envio",
  colaborador_nome: "Nome, na admissão do colaborador",
  cargo_nome: "Cargo, na admissão do colaborador",
  link_admissao: "Link pessoal da admissão, gerado no envio",
  codigo: "Código de verificação, gerado no envio",
  quantidade_colaboradores: "Quantidade de colaboradores no pacote enviado",
  agendamento_nome: "Nome, em Relatórios › Agendador de relatórios",
  contato_nome: `Nome do contato que recebe, ${CADASTRO_CLIENTE}`,
  quantidade_pendente: "Quantidade de serviços sem o pedido de compra",
  total_pendente: "Soma dos serviços sem o pedido de compra",
  lista_pendencias: "Lista dos serviços, montada no envio",
  link_portal: "Link do portal do cliente",
  motivo_recusa: "Motivo escrito por quem recusou o pedido de compra",
  rt_nome: "Nome do responsável técnico da ART",
  art_numero: "Número da ART",
  art_termino: "Data de término da ART",
  art_situacao: "Prazo da ART no dia do envio",
  dados_art: "Lista com os dados da ART, montada no envio",
  link_renovacao: "Link para enviar a ART nova, gerado no envio",
  mensagem_escritorio: "Motivo do aviso, montado pelo sistema",
  mensagem_relatorio: "Mensagem de Configurações › Envio do relatório ou lista dos relatórios agendados",
  prazo_vencimento: "Prazo por extenso: hoje, amanhã ou em tantos dias",
  pix_boleto: "Código Pix do boleto, registrado pelo banco. Sem Pix, não aparece",
  pix_empresa: `Chave Pix, ${DADOS_EMPRESA}. Sem chave, não aparece`,
  pmoc_nome: "Nome do PMOC",
  vigencia: "Início e fim da vigência do PMOC",
  obra: "Nome da obra",
  medicao: "Número da medição da obra",
  periodo: "Período do documento ou do relatório",
  aditivo: "Número do aditivo da obra",
  autor_comentario: "Nome de quem escreveu o comentário na OS",
  mensagem_comentario: "Texto do comentário na OS",
  anexos_comentario: "Nomes dos anexos do comentário. Sem anexo, não aparece",
  mensagem_pacote: "Resumo do pacote, montado no envio",
  link_pacote: "Link do pacote do contador, gerado no envio",
  numero_nota: "Número da nota fiscal",
  referencia: "Mês ou serviço a que a nota se refere",
};

export interface LinhaVariavel { marca: string; exemplo: string; origem: string }

/** As linhas da gaveta: só as variáveis DESTE modelo, com o exemplo como se lê (sem código) e a origem */
export function variaveisDaGaveta(tipo: string): LinhaVariavel[] {
  const exemplos = amostraParaLer(tipo);
  return variaveisDoModelo(tipo).map((v) => ({
    marca: `{{${v}}}`,
    exemplo: v === "anexos_comentario" ? "Anexos: foto-da-visita.jpg" : (VARIAVEIS_HTML.has(v) ? htmlParaTexto(exemplos[v]).texto : exemplos[v]).trim(),
    origem: ORIGEM_VARIAVEL[v],
  }));
}
