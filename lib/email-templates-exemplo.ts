import { blocoPixDoBoleto } from "@/lib/email-templates";

/**
 * Os dados fictícios da prévia dos modelos de e-mail (Configurações › Modelos de e-mail). Cada variável usada nos modelos
 * padrão tem o seu exemplo, no formato que o envio de verdade preenche: sem ele, a prévia mostraria o texto com um buraco
 * ("vence  (10/07/2026)") e não o e-mail que o cliente recebe (prova de 22/12, linha 35).
 */
const lista = (itens: string[]) => `<ul>${itens.map((i) => `<li>${i}</li>`).join("")}</ul>`;

export const EXEMPLO_VARIAVEIS_EMAIL: Record<string, string> = {
  cliente_nome: "João Silva", cliente_cnpj: "12.345.678/0001-90", valor: "R$ 1.250,00", vencimento: "10/07/2026",
  dias_para_vencer: "3", dias_em_atraso: "5", prazo_vencimento: "em 3 dias", descricao: "Manutenção preventiva", numero_os: "OS-9267",
  numero_orcamento: "Nº 3358", numero_contrato: "CT-18", link_boleto: "#", linha_digitavel: "07790.00116 01234.567890 12345.678901 1 98760000125000",
  pix_boleto: blocoPixDoBoleto("00020101021226930014br.gov.bcb.pix2571spi-qrcode.bancointer.com.br/spi/pj/v2/exemplo5204000053039865802BR6304ABCD"), link_documento: "#", link_orcamento: "#",
  empresa_nome: "Sua Empresa", empresa_telefone: "(11) 99999-0000", empresa_email: "contato@empresa.com.br",
  empresa_site: "www.empresa.com.br", mes_referencia: "Junho/2026", data_aprovacao: "01/07/2026",
  usuario_nome: "Maria Souza", link_definir_senha: "#", validade_convite: "72 horas", validade_link: "60 minutos",
  // Compras e pedido de compra do cliente
  fornecedor_nome: "Refrigeração Modelo Ltda", numero_pedido: "PC-0412", prazo_necessario: ", com entrega até 15/07/2026", link_pedido: "#",
  motivo_recusa: "O pedido veio sem o número do centro de custo.", contato_nome: "Carlos Lima", link_portal: "#",
  quantidade_pendente: "2", total_pendente: "R$ 2.480,00",
  lista_pendencias: lista(["OS-9267 · Manutenção preventiva · R$ 1.250,00", "OS-9271 · Troca de capacitor · R$ 1.230,00"]),
  // Admissão e equipe
  colaborador_nome: "Pedro Alves", cargo_nome: "Técnico de refrigeração", link_admissao: "#", codigo: "483 921", quantidade_colaboradores: "4",
  // Relatórios agendados e pacote do contador
  agendamento_nome: "Fechamento semanal", periodo: "01/06/2026 a 30/06/2026",
  mensagem_relatorio: lista(["Contas a receber (Excel)", "DRE gerencial (PDF)"]),
  mensagem_pacote: lista(["Notas fiscais de serviço (XML e PDF)", "Extratos conciliados", "Contas a receber e a pagar (Excel)"]),
  // OS: comentário ao cliente
  autor_comentario: "Ana Ribeiro", mensagem_comentario: "A peça chega na quinta; a visita fica para sexta às 9h.", anexos_comentario: "",
  // PMOC, ART e obras
  pmoc_nome: "2026/2027 — Matriz", vigencia: "01/07/2026 a 30/06/2027",
  art_numero: "GO20260012345", art_situacao: "vence em 30 dias", art_termino: "31/07/2026",
  dados_art: lista(["Contratante: João Silva", "Local: Av. Exemplo, 100 — São Paulo/SP", "Atividade: manutenção de sistemas de climatização"]),
  mensagem_escritorio: "A ART do PMOC 2026/2027 — Matriz precisa de renovação.",
  rt_nome: "Eng. Paulo Mendes", link_renovacao: "#", link_pacote: "#",
  obra: "Retrofit do 4º andar", medicao: "Medição 3", aditivo: "Aditivo 1",
};
