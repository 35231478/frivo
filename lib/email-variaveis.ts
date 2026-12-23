import { TEMPLATES_PADRAO, VARIAVEIS_DISPONIVEIS, blocoPixDoBoleto } from "@/lib/email-templates";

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
  usuario_nome: "Maria Souza", link_definir_senha: "#", validade_convite: "72 horas", validade_link: "60 minutos",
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
  numero_nota: "1234", referencia: "Junho/2026",
  data_visita: "terça-feira, 23/12/2026 às 14:00",
  valor_atual: "R$ 1.250,00", valor_novo: "R$ 1.305,75", indice_reajuste: "IPCA", percentual_reajuste: "4,46%",
};

/** Os dados da prévia só com o que o modelo recebe: a prévia mostra o branco que o e-mail teria */
export const amostraDoModelo = (tipo: string): Record<string, string> =>
  Object.fromEntries(variaveisDoModelo(tipo).map((v) => [v, AMOSTRA_EMAIL[v]]));
