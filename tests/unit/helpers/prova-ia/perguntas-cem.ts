/**
 * As cem perguntas que o dono, o financeiro, quem atende, o vendedor e o técnico fazem. Cada uma traz a ferramenta que
 * responde, a tela onde o mesmo número está e o que a resposta tem de ter, conferido à mão contra as sementes. O teste
 * (frivo-ia-cem-perguntas-pg) abre, com a função da própria tela, o link que veio na resposta e compara no centavo.
 * `falta`: a pergunta que ainda não tem ferramenta, com o motivo; a resposta não pode trazer número nenhum.
 */
import type { QuemPergunta } from "./semente-cem";
import type { Chamada, Entrada, PistasLidas } from "./modelo-simulado";

export interface PerguntaCem {
  id: string; quem: QuemPergunta; pergunta: string; tela: string; chamar: Chamada[];
  /** Textos que a resposta (ou as listas) tem de trazer; número solto é contagem */
  tem: (string | number)[];
  nao?: string[];
  falta?: string;
}

const per = (p: PistasLidas) => (p.de ? { de: p.de, ate: p.ate } : {});
const c = (ferramenta: string, entrada: Entrada = {}): Chamada => ({ ferramenta, entrada });
/** A entrada fixa, mais o período que a regra tirou da fala */
const cp = (ferramenta: string, entrada: Record<string, unknown> = {}): Chamada => ({ ferramenta, entrada: (p) => ({ ...entrada, ...per(p) }) });
const cli = (cru: string) => (p: PistasLidas) => ({ cliente: p.clientes[0] ?? cru });

type Linha = [pergunta: string, tela: string, chamar: Chamada[], tem: (string | number)[], nao?: string[]];

const DONO: Linha[] = [
  ["quanto entra esta semana", "Contas a receber", [cp("contas_receber", { situacao: "em_aberto" })], [2, "R$ 2.180,00"]],
  ["quem está devendo", "Contas a receber", [c("contas_receber", { situacao: "vencidas" })], [4, "R$ 7.400,00", "Hospital Santa Clara", "R$ 4.200,00", "Bom Preço", "R$ 2.750,00", "Padaria São João", "R$ 450,00"]],
  ["quanto deu de lucro a obra do bloco B", "Obra e Margem", [c("resultado_obra", { obra: "bloco B" })], ["OBR-001", "R$ 11.049,50", "R$ 24.000,00", "R$ 12.950,50", "R$ 48.000,00"]],
  ["quando foi a última limpeza do chiller do hospital", "Equipamento", [c("historico_equipamento", { equipamento: "chiller do hospital", servico: "limpeza" })], ["OS-115", "22/09/2026"], ["OS-116"]],
  ["que peça falta para amanhã", "Separação", [c("material_visitas", (p) => ({ dia: p.de }))], ["Filtro G4 60x60", "precisa de 6 un, há 2 un", "Correia A-42", "precisa de 1 un, há 0 un"], ["Rolamento"]],
  ["quanto tem no banco hoje", "Contas financeiras", [c("saldo_bancos")], ["Inter PJ", "R$ 11.420,00", "Itaú movimento", "R$ 5.000,00", "R$ 16.420,00"]],
  ["quanto a empresa lucrou em novembro", "DRE", [c("resultado_mes", (p) => ({ mes: p.mes }))], ["Novembro de 2026", "por competência", "R$ 27.200,00", "R$ 14.699,50"]],
  ["quanto a gente gastou em novembro", "Análise por categoria", [cp("gastos_categoria")], ["R$ 12.950,50", "Peças e materiais"]],
  ["quanto gastou de combustível este mês", "Análise por categoria", [cp("gastos_categoria", { categoria: "combustível" })], ["Combustível", "R$ 380,00"]],
  ["quanto a empresa recebeu em novembro", "Recebimentos e pagamentos", [cp("baixas_periodo", { lado: "recebido" })], [2, "R$ 24.450,00"]],
  ["quem são os clientes que mais compram", "Vendas por cliente", [c("vendas", { visao: "clientes" })], [10, "R$ 41.430,00", "Hospital Santa Clara", "R$ 32.200,00"]],
  ["quem vendeu mais este mês", "Vendas por vendedor", [cp("vendas", { visao: "vendedores" })], ["Vera Lopes", "R$ 3.400,00"]],
  ["quantos orçamentos estão esperando resposta do cliente", "Orçamentos", [c("orcamentos_aguardando")], ["ORC-201", "R$ 1.850,00", "ORC-207", "R$ 2.600,00"]],
  ["quanto foi aprovado de orçamento este mês", "Situação dos orçamentos", [cp("situacao_orcamentos", { etapa: "aprovado" })], [2, "R$ 4.800,00", "ORC-202", "ORC-206"]],
  ["tem contrato vencendo", "Contratos", [c("contratos_lista", { situacao: "vencendo" })], [2, "CT-001", "31/12/2026", "CT-003", "R$ 5.950,00"]],
  ["quanto os contratos dão por mês", "Contratos", [c("contratos_lista", { situacao: "ativos" })], ["CT-001", "CT-002", "CT-003", "R$ 8.010,00"]],
  ["qual contrato já venceu e ninguém renovou", "Contratos", [c("contratos_lista", { situacao: "vencidos" })], [1, "CT-005", "R$ 860,00"]],
  ["quantas OS atrasadas tem", "Ordens de serviço", [c("listar_os", { apenasAtrasadas: true })], [2, "OS-104", "OS-108"]],
  ["o que já foi feito e não foi faturado", "OS a faturar", [c("a_faturar")], [1, "OS-107", "R$ 1.850,00"]],
  ["qual obra dá mais lucro", "Margem", [c("margem", { visao: "obra", ordem: "maior_lucro" })], ["OBR-001", "R$ 11.049,50"]],
  ["qual contrato dá menos margem", "Margem", [c("margem", { visao: "contrato", ordem: "menor_margem" })], ["CT-002", "margem 75%", "R$ 900,00", "CT-001", "margem 90%", "R$ 2.880,00"]],
  ["quem da equipe está na rua hoje", "Calendário", [c("equipe_hoje")], ["Rafael Lima"]],
  ["quem está rendendo mais este mês", "Desempenho", [c("desempenho_equipe")], ["Ana Costa · 1º lugar", "R$ 300,00", "Rafaela Souza", "Rafael Lima"]],
  ["quanto entra e quanto sai em dezembro", "Fluxo de caixa", [c("fluxo_mes", (p) => (p.mes ? { mes: p.mes } : {}))], ["R$ 6.180,00", "R$ 6.520,00"]],
];

const FINANCEIRO: Linha[] = [
  ["o que vence hoje pra pagar", "Contas a pagar", [c("contas_pagar", { situacao: "vence_hoje" })], [1, "R$ 640,00", "Enel Energia"]],
  ["quais contas a pagar estão vencidas", "Contas a pagar", [c("contas_pagar", { situacao: "vencidas" })], ["Refrigeração Polar Peças", "R$ 1.250,00", "Frigelar", "R$ 1.300,00"]],
  ["quanto tenho que pagar esta semana", "Contas a pagar", [cp("contas_pagar", { situacao: "em_aberto" })], ["Enel Energia", "R$ 640,00", "R$ 4.500,00"]],
  ["o que vence hoje pra receber", "Contas a receber", [c("contas_receber", { situacao: "vence_hoje" })], [1, "R$ 1.200,00", "Escola Horizonte"]],
  ["quanto falta receber em dezembro", "Contas a receber", [cp("contas_receber", { situacao: "em_aberto" })], [5, "R$ 6.830,00"]],
  ["quanto o hospital está devendo", "Cliente", [c("historico_cliente", cli("Hospital Santa Clara"))], ["R$ 4.200,00"]],
  ["quanto entrou hoje", "Recebimentos e pagamentos", [cp("baixas_periodo", { lado: "recebido" })], ["Nada recebido"]],
  ["quanto entrou em dezembro", "Recebimentos e pagamentos", [cp("baixas_periodo", { lado: "recebido" })], [1, "R$ 800,00", "Hospital Santa Clara"]],
  ["quanto já paguei este mês", "Recebimentos e pagamentos", [cp("baixas_periodo", { lado: "pago" })], [2, "R$ 1.380,00", "Frigelar", "Posto Shell"]],
  ["quanto paguei para a Frigelar em dezembro", "Recebimentos e pagamentos", [cp("baixas_periodo", { lado: "pago", quem: "Frigelar" })], ["Frigelar", "R$ 1.000,00"], ["Posto Shell"]],
  ["o hospital pagou alguma coisa em novembro", "Recebimentos e pagamentos", [cp("baixas_periodo", { lado: "recebido", quem: "Hospital" })], ["R$ 24.000,00"]],
  ["qual o saldo da conta Inter", "Contas financeiras", [c("saldo_bancos")], ["Inter PJ", "R$ 11.420,00"]],
  ["com quanto o caixa fecha em dezembro", "Fluxo de caixa", [c("fluxo_mes", (p) => (p.mes ? { mes: p.mes } : {}))], ["R$ 16.660,00"]],
  ["quanto gastei de peça este mês", "Análise por categoria", [cp("gastos_categoria", { categoria: "peças" })], ["Peças e materiais", "R$ 1.000,00"]],
  ["onde a empresa mais gasta no ano", "Análise por categoria", [cp("gastos_categoria")], ["Peças e materiais", "R$ 13.950,50"]],
  ["quais notas foram emitidas este mês", "Notas fiscais", [cp("notas_fiscais", { situacao: "emitidas" })], [1, "Nota 1045", "R$ 3.200,00"]],
  ["tem nota com erro", "Notas fiscais", [c("notas_fiscais", { situacao: "falha" })], [1, "R$ 980,00", "Endereço do tomador incompleto"]],
  ["quais OS estão prontas para faturar", "OS a faturar", [c("a_faturar")], [1, "OS-107", "R$ 1.850,00"]],
  ["quanto a obra do bloco B já rendeu", "Margem", [c("margem", { visao: "obra", busca: "bloco B" })], ["OBR-001", "R$ 24.000,00", "R$ 11.049,50"]],
  ["qual o resultado do caixa em novembro", "Visão de caixa", [c("resultado_mes", (p) => ({ mes: p.mes, base: "caixa" }))], ["pelo dinheiro que entrou e saiu", "R$ 24.000,00", "R$ 11.499,50"]],
  ["qual o ticket médio das vendas do ano", "Vendas por cliente", [cp("vendas", { visao: "clientes" })], ["valorTicketMedio: R$ 4.143,00"]],
  ["que serviço a gente mais vendeu este ano", "Serviços prestados", [cp("vendas", { visao: "servicos" })], ["Dois splits para o consultório", "R$ 3.400,00"]],
  ["quais compras ainda não chegaram", "Compras", [c("compras", { situacao: "pedido" })], [2, "PC-031", "R$ 325,00", "PC-032", "R$ 360,00"]],
  ["quais clientes não compram há mais de três meses", "Vendas por cliente", [c("vendas", { visao: "sem_comprar" })], [2, "Condomínio Jardim das Flores", "Residencial Jardim das Flores"], ["Restaurante"]],
];

const ATENDIMENTO: Linha[] = [
  ["qual o telefone do Hospital Santa Clara", "Cliente", [c("buscar_cliente", (p) => ({ termo: p.clientes[0] ?? "Hospital Santa Clara" }))], ["(11) 3333-0001"]],
  ["em que pé está a OS 103", "OS", [c("consultar_os", (p) => ({ numero: p.os ?? "103" }))], ["OS-103", "EM_ANDAMENTO", "15/12/2026 08:00"], ["R$"]],
  ["quem vai na OS 105 e que dia", "OS", [c("consultar_os", (p) => ({ numero: p.os ?? "105" }))], ["Ana Costa", "16/12/2026"]],
  ["quem está livre amanhã", "Calendário", [c("tecnicos_livres", (p) => ({ dia: p.de }))], ["Bruno Teixeira"]],
  ["quantas visitas tem amanhã", "Ordens de serviço", [c("listar_os", (p) => ({ de: p.de, ate: p.ate }))], [1, "OS-105"]],
  ["como está a agenda da semana que vem", "Calendário", [c("agenda_semana", { semana: "proxima" })], [3]],
  ["quais chamados chegaram pelo portal e ninguém respondeu", "Solicitações", [c("chamados_do_cliente")], [2, "OS-113", "OS-114"]],
  ["quais OS da escola estão abertas", "Ordens de serviço", [c("listar_os", (p) => ({ cliente: p.clientes[0] ?? "Escola Horizonte", apenasAbertas: true }))], [2, "OS-105", "OS-112"]],
  ["o que está parado esperando peça", "Ordens de serviço", [c("listar_os", { status: ["AGUARDANDO_PECA"] })], [1, "OS-104"]],
  ["o cassete do restaurante está na garantia", "Equipamento", [c("buscar_equipamento", { termo: "Cassete salão" })], ["01/03/2027"]],
  ["o que já foi feito no split da UTI", "Equipamento", [c("historico_equipamento", { equipamento: "split da UTI do hospital" })], [3, "OS-101", "OS-102", "OS-103"]],
  ["a escola tem contrato", "Contratos", [c("status_contrato", cli("Escola Horizonte"))], ["CT-002", "30/06/2027"]],
  ["quando foi a última visita no Hospital Santa Clara", "Calendário", [c("visitas", (p) => ({ quando: "ultimas", ...cli("Hospital Santa Clara")(p) }))], ["28/11/2026", "OS-102", "Rafaela Souza"]],
  ["quais PMOC estão vencendo", "PMOC", [c("pendencias_pmoc")], ["Hospital Santa Clara", "Escola Horizonte"]],
  ["que cliente está na hora de voltar", "Retornos previstos", [c("retornos_previstos")], [2, "Restaurante Sabor da Terra", "05/01/2027", "Clínica Sorriso Feliz"]],
  ["tem correia A-42 no estoque", "Estoque", [c("estoque_peca", { peca: "correia A-42" })], ["Correia A-42"]],
  ["que material falta separar para amanhã", "Separação", [c("material_visitas", (p) => ({ dia: p.de }))], [2, "Filtro G4 60x60", "Correia A-42", "OS-105"]],
  ["qual carro está com documento vencendo", "Veículos", [c("veiculos_avisos")], ["ABC1D23", "20/12/2026", "EFG4H56"], ["SIG1L00"]],
  ["quando chega a correia que foi comprada", "Compras", [c("compras", { situacao: "pedido" })], ["PC-031", "18/12/2026"]],
  ["o que falta conferir hoje", "Pendências", [c("falta_conferir")], ["OS-117", "Panificação São João Ltda", "14/12/2026"]],
];

const VENDEDOR: Linha[] = [
  ["quais orçamentos meus estão esperando o cliente", "Orçamentos", [c("orcamentos_aguardando", { vendedor: "eu" })], [1, "ORC-207", "R$ 2.600,00"], ["ORC-201", "ORC-203"]],
  ["quanto eu tenho de orçamento aprovado este mês", "Situação dos orçamentos", [cp("situacao_orcamentos", { etapa: "aprovado", vendedor: "eu" })], [1, "ORC-206", "R$ 3.400,00"], ["ORC-202", "R$ 4.800,00"]],
  ["quantos orçamentos foram feitos este mês", "Situação dos orçamentos", [cp("situacao_orcamentos")], [7]],
  ["qual a taxa de aprovação dos orçamentos", "Situação dos orçamentos", [c("situacao_orcamentos")], ["dos que tiveram resposta"]],
  ["qual orçamento venceu sem resposta", "Situação dos orçamentos", [c("situacao_orcamentos", { etapa: "expirado" })], [1, "ORC-204", "R$ 7.300,00"]],
  ["o hospital já abriu o orçamento", "Orçamentos", [c("situacao_orcamentos", { etapa: "visualizado" })], ["ORC-203", "R$ 5.200,00"]],
  ["quais contratos estão perto de vencer", "Contratos", [c("contratos_lista", { situacao: "vencendo" })], ["CT-001", "CT-003"]],
  ["o hospital tem contrato", "Contratos", [c("status_contrato", cli("Hospital Santa Clara"))], ["CT-001"]],
  ["qual o telefone da escola", "Cliente", [c("buscar_cliente", (p) => ({ termo: p.clientes[0] ?? "Escola Horizonte" }))], ["(11) 5555-0005"]],
  ["que cliente está para voltar em janeiro", "Retornos previstos", [c("retornos_previstos")], ["Restaurante Sabor da Terra", "05/01/2027"]],
  ["tem capacitor de 45 no estoque", "Estoque", [c("estoque_peca", { peca: "capacitor 45" })], ["Capacitor 45 µF 440 V", 9]],
  ["que contrato venceu e dá para renovar", "Contratos", [c("contratos_lista", { situacao: "vencidos" })], ["CT-005", "Residencial Jardim das Flores"]],
];

const TECNICO: Linha[] = [
  ["qual minha próxima visita", "App: agenda", [c("visitas", { quando: "proximas" })], ["15/12/2026 08:00", "OS-103", "17/12/2026 14:00", "OS-106", "Rua das Palmeiras, 120"], ["R$", "OS-105"]],
  ["o que eu tenho hoje", "App: agenda", [c("listar_os", (p) => ({ tecnico: p.eu ?? "Rafael Lima", de: p.de, ate: p.ate }))], [1, "OS-103"], ["R$"]],
  ["o que levo na quinta", "App: o que levar", [c("material_visitas", (p) => ({ dia: p.de }))], [2, "Correia A-42", "2 un", "Rolamento 6205", "OS-106"], ["Filtro G4"]],
  ["o que é a OS 106", "App: OS", [c("consultar_os", (p) => ({ numero: p.os ?? "106" }))], ["Preventiva do self da mercearia"], ["R$"]],
  ["quando foi a última limpeza do chiller", "Equipamento", [c("historico_equipamento", { equipamento: "chiller", servico: "limpeza" })], ["OS-115", "22/09/2026"]],
  ["o que já fizeram no split da UTI", "Equipamento", [c("historico_equipamento", { equipamento: "split da UTI do hospital" })], ["Trocado o capacitor e refeita a solda"]],
  ["qual o modelo do self do mercado", "Equipamento", [c("buscar_equipamento", { termo: "Self mercearia" })], ["Trane", "Self 10TR"]],
  ["número de série do split da sala 5", "Equipamento", [c("buscar_equipamento", { termo: "Split sala 5" })], ["SPR-9000-55"]],
  ["o cassete ainda está na garantia", "Equipamento", [c("buscar_equipamento", { termo: "Cassete salão" })], ["01/03/2027"]],
  // O técnico só consulta as OS com atividade dele (#2122): a 101 é dele, e a 110 é dele e da Ana
  ["o que fizeram na OS 101", "App: OS", [c("consultar_os", (p) => ({ numero: p.os ?? "101" }))], ["OS-101"], ["R$"]],
  ["quem vai na OS 110", "App: OS", [c("consultar_os", (p) => ({ numero: p.os ?? "110" }))], ["Rafael Lima", "Ana Costa"]],
  ["qual o endereço da OS 106", "App: OS", [c("consultar_os", (p) => ({ numero: p.os ?? "106" }))], ["Rua das Palmeiras, 120"], ["R$"]],
  ["quantas visitas eu tenho essa semana", "App: agenda", [c("listar_os", (p) => ({ tecnico: p.eu ?? "Rafael Lima", de: p.de, ate: p.ate }))], [2, "OS-103", "OS-106"]],
];

/** Sem ferramenta ainda: a pergunta, a tela que responde hoje e por que ficou de fora */
type SemFerramenta = [quem: QuemPergunta, pergunta: string, tela: string, falta: string];
const FALTAM: SemFerramenta[] = [
  ["vendedor", "quanto eu ganho de comissão este mês", "Meu perfil: comissões", "a tela recalcula as comissões ao abrir (grava); a consulta pelo chat precisa de uma leitura que não grave"],
  ["vendedor", "quanto custa a limpeza de um split de 12 mil", "Serviços", "a tabela de preços só abre para quem vê Configurações (a ferramenta existe para esse perfil)"],
  ["tecnico", "quantas horas eu trabalhei este mês", "Ponto", "o ponto do colaborador não tem consulta pelo chat"],
  ["tecnico", "quanto eu tenho de reembolso para receber", "App: despesas", "é valor em reais: a regra atual não mostra valor ao perfil técnico"],
  ["tecnico", "quantos quilômetros eu rodei esta semana", "Veículos: viagens", "a viagem guarda a saída, a chegada e o tempo; o Frivo não registra os quilômetros de cada uma"],
  ["tecnico", "qual a senha do wi-fi do cliente", "Nenhuma", "não há campo no Frivo para isso"],
  ["tecnico", "qual a pressão certa do R-410A nesse split", "Manuais", "procedimento de gás só com o manual da empresa: o chat abre o manual, não responde de memória"],
];

const linhas = (quem: QuemPergunta, l: Linha[], prefixo: string): PerguntaCem[] =>
  l.map(([pergunta, tela, chamar, tem, nao], k) => ({ id: `${prefixo}${String(k + 1).padStart(2, "0")}`, quem, pergunta, tela, chamar, tem, ...(nao && { nao }) }));

export const CEM: PerguntaCem[] = [
  ...linhas("dono", DONO, "D"), ...linhas("financeiro", FINANCEIRO, "F"), ...linhas("atendimento", ATENDIMENTO, "A"), ...linhas("vendedor", VENDEDOR, "V"), ...linhas("tecnico", TECNICO, "T"),
  ...FALTAM.map(([quem, pergunta, tela, falta], k): PerguntaCem => ({ id: `X${String(k + 1).padStart(2, "0")}`, quem, pergunta, tela, chamar: [], tem: [], falta })),
];
