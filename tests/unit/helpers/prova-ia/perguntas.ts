/**
 * A prova da Frivo IA (Fase 7): as 150 perguntas, como gente de verdade pergunta: dono, gestor, financeiro e técnico,
 * com erro de português, jeito de voz (sem pontuação, número por extenso), gíria do ramo, nome parecido e período
 * ambíguo. Cada uma traz:
 *  - chamar: o que um modelo que entendeu chamaria (o modelo simulado faz isso, com as datas e nomes das pistas);
 *  - espera: o que a resposta tem de ter, conferido contra o banco de teste (helpers/prova-ia/semente);
 *  - pista: o que a regra antes do modelo tem de tirar da fala (período, nomes, OS).
 * Números em `contem` são contagens (o número tem de aparecer); textos são trechos (dinheiro, nomes, OS).
 */
import type { Persona } from "./semente";
import { TELEFONE_HOSPITAL } from "./semente";
import type { Chamada, PistasLidas } from "./modelo-simulado";

export type Traco = "erro" | "voz" | "giria" | "nome" | "periodo" | "permissao" | "nao_sabe" | "acao";

/** Os números da tela, lidos no teste (fluxo de caixa e resumo financeiro): o "número certo" é o da tela */
export interface Oraculo { fluxoDez: (string | number)[]; fluxoNov: (string | number)[]; fluxoNovEntra: string[]; financeiro: (string | number)[] }
type Contem = (string | number)[] | ((o: Oraculo) => (string | number)[]);

export type Espera =
  | { tipo: "numero"; contem: Contem; naoContem?: string[] }
  | { tipo: "sem_acesso"; ferramenta: string }
  | { tipo: "nao_encontrado" }
  | { tipo: "escolher"; opcoes: string[] }
  | { tipo: "nao_sabe" }
  | { tipo: "proposta"; acao: string; contem: string[] };

export interface PistaEsperada {
  periodo?: [string, string]; ambiguo?: boolean; os?: string; cliente?: string; clientesParecidos?: string[];
  tecnico?: string; tecnicosParecidos?: string[]; eu?: string;
}

export interface Caso { id: string; quem: Persona; pergunta: string; tracos: Traco[]; chamar: Chamada[]; espera: Espera; pista?: PistaEsperada }

/* ───────── atalhos ───────── */

const per = (p: PistasLidas) => (p.de ? { de: p.de, ate: p.ate } : {});
const receber = (situacao: string, extra: Record<string, unknown> = {}): Chamada => ({ ferramenta: "contas_receber", entrada: { situacao, ...extra } });
const receberNo = (situacao: string): Chamada => ({ ferramenta: "contas_receber", entrada: (p) => ({ situacao, ...per(p) }) });
const pagar = (situacao: string, extra: Record<string, unknown> = {}): Chamada => ({ ferramenta: "contas_pagar", entrada: { situacao, ...extra } });
const pagarNo = (situacao: string): Chamada => ({ ferramenta: "contas_pagar", entrada: (p) => ({ situacao, ...per(p) }) });
const listar = (f: (p: PistasLidas) => Record<string, unknown>): Chamada => ({ ferramenta: "listar_os", entrada: f });
const os = (numero: string, laudo = false): Chamada => ({ ferramenta: laudo ? "dados_laudo_os" : "consultar_os", entrada: (p) => ({ numero: p.os ?? numero }) });
const cli = (p: PistasLidas, cru: string) => p.clientes[0] ?? cru;
const tec = (p: PistasLidas, cru: string) => p.tecnicos[0] ?? cru;
const historico = (cru: string): Chamada => ({ ferramenta: "historico_cliente", entrada: (p) => ({ cliente: cli(p, cru) }) });
const buscar = (cru: string): Chamada => ({ ferramenta: "buscar_cliente", entrada: (p) => ({ termo: cli(p, cru) }) });
const contrato = (cru: string): Chamada => ({ ferramenta: "status_contrato", entrada: (p) => ({ cliente: cli(p, cru) }) });
const equipamento = (termo: string): Chamada => ({ ferramenta: "buscar_equipamento", entrada: { termo } });
const resumo = (periodo: string): Chamada => ({ ferramenta: "resumo_periodo", entrada: { periodo } });
const agenda = (semana: string): Chamada => ({ ferramenta: "agenda_semana", entrada: { semana } });
const fluxo: Chamada = { ferramenta: "fluxo_mes", entrada: (p) => (p.mes ? { mes: p.mes } : {}) };
const financeiro: Chamada = { ferramenta: "resumo_financeiro", entrada: {} };
const pmoc: Chamada = { ferramenta: "pendencias_pmoc", entrada: {} };
const semana: Chamada = { ferramenta: "sua_semana", entrada: {} };

const n = (...contem: (string | number)[]) => ({ tipo: "numero" as const, contem });
const tela = (f: (o: Oraculo) => (string | number)[]) => ({ tipo: "numero" as const, contem: f });
const semAcesso = (ferramenta: string) => ({ tipo: "sem_acesso" as const, ferramenta });
const naoAchou = { tipo: "nao_encontrado" as const };
const escolher = (...opcoes: string[]) => ({ tipo: "escolher" as const, opcoes });
const naoSabe = { tipo: "nao_sabe" as const };
const proposta = (acao: string, ...contem: string[]) => ({ tipo: "proposta" as const, acao, contem });

const SEMANA: [string, string] = ["2026-12-14", "2026-12-20"];
const SEMANA_QUE_VEM: [string, string] = ["2026-12-21", "2026-12-27"];
const HOJE: [string, string] = ["2026-12-15", "2026-12-15"];
const AMANHA: [string, string] = ["2026-12-16", "2026-12-16"];
const DEZEMBRO: [string, string] = ["2026-12-01", "2026-12-31"];
const NOVEMBRO: [string, string] = ["2026-11-01", "2026-11-30"];
const JANEIRO: [string, string] = ["2027-01-01", "2027-01-31"];
const VENCIDAS = ["R$ 7.400,00", 4];
const OUTRA = ["SIGILOSO", "77.777"];

/* ───────── as perguntas ───────── */
/* No perfil do técnico, a OS que não é dele não existe, como no app: 104, 107, 108 e 112 respondem "não encontrada" */

export const CASOS: Caso[] = [
  // ── Dono (40) ──
  { id: "D01", quem: "dono", pergunta: "quem ta me devendo?", tracos: ["giria", "erro"], chamar: [receber("vencidas")], espera: n(...VENCIDAS, "Hospital Santa Clara", "Bom Preço", "Padaria São João") },
  { id: "D02", quem: "dono", pergunta: "qnto tem de conta vencida pra receber", tracos: ["erro"], chamar: [receber("vencidas")], espera: n(...VENCIDAS) },
  { id: "D03", quem: "dono", pergunta: "é tipo quem que tá pendurado comigo aí", tracos: ["voz", "giria"], chamar: [receber("vencidas")], espera: n(...VENCIDAS) },
  { id: "D04", quem: "dono", pergunta: "quanto entra essa semana", tracos: ["giria", "periodo"], chamar: [receberNo("em_aberto")], espera: n("R$ 2.180,00", 2), pista: { periodo: SEMANA } },
  { id: "D05", quem: "dono", pergunta: "o que vence hoje pra receber?", tracos: [], chamar: [receber("vence_hoje")], espera: n("R$ 1.200,00", "Escola Horizonte"), pista: { periodo: HOJE } },
  { id: "D06", quem: "dono", pergunta: "quanto falta receber em dezembro", tracos: ["periodo"], chamar: [receberNo("em_aberto")], espera: n("R$ 6.830,00", 5), pista: { periodo: DEZEMBRO } },
  { id: "D07", quem: "dono", pergunta: "e em janeiro, o que tem pra entrar?", tracos: ["periodo"], chamar: [receberNo("em_aberto")], espera: n("R$ 1.200,00", 1), pista: { periodo: JANEIRO, ambiguo: false } },
  { id: "D08", quem: "dono", pergunta: "quanto ficou em aberto do mes passado", tracos: ["periodo", "erro"], chamar: [receberNo("em_aberto")], espera: n("R$ 3.200,00", 1), pista: { periodo: NOVEMBRO } },
  { id: "D09", quem: "dono", pergunta: "quais contas a pagar tão vencidas", tracos: ["erro"], chamar: [pagar("vencidas")], espera: n("R$ 2.550,00", 2, "Refrigeração Polar Peças", "Frigelar") },
  { id: "D10", quem: "dono", pergunta: "tem boleto de fornecedor vencendo hj?", tracos: ["giria", "erro"], chamar: [pagar("vence_hoje")], espera: n("R$ 640,00", "Enel Energia"), pista: { periodo: HOJE } },
  { id: "D11", quem: "dono", pergunta: "como tá o caixa esse mês", tracos: ["giria"], chamar: [fluxo], espera: tela((o) => o.fluxoDez), pista: { periodo: DEZEMBRO } },
  { id: "D12", quem: "dono", pergunta: "fluxo de caixa de novembro", tracos: ["periodo"], chamar: [fluxo], espera: tela((o) => o.fluxoNov), pista: { periodo: NOVEMBRO, ambiguo: false } },
  { id: "D13", quem: "dono", pergunta: "quantas OS abertas a gente tem", tracos: [], chamar: [listar(() => ({ apenasAbertas: true }))], espera: n(8) },
  { id: "D14", quem: "dono", pergunta: "quais os tao atrasadas", tracos: ["erro"], chamar: [listar(() => ({ apenasAtrasadas: true }))], espera: n(2, "OS-104", "OS-108") },
  { id: "D15", quem: "dono", pergunta: "resumo de hj", tracos: ["erro"], chamar: [resumo("hoje")], espera: n(8, 2), pista: { periodo: HOJE } },
  { id: "D16", quem: "dono", pergunta: "como foi a semana até agora", tracos: ["periodo"], chamar: [resumo("semana")], espera: n(4), pista: { periodo: SEMANA } },
  { id: "D17", quem: "dono", pergunta: "como ta a agenda da semana q vem", tracos: ["erro", "periodo"], chamar: [agenda("proxima")], espera: n(3, "Rafael Lima", "Ana Costa", "Rafaela Souza"), pista: { periodo: SEMANA_QUE_VEM } },
  { id: "D18", quem: "dono", pergunta: "a OS 104 ta parada por que?", tracos: ["erro"], chamar: [os("104")], espera: n("OS-104", "Padaria São João", "Câmara fria"), pista: { os: "104" } },
  { id: "D19", quem: "dono", pergunta: "o s cento e sete foi concluída", tracos: ["voz"], chamar: [os("107")], espera: n("OS-107", "Restaurante Sabor da Terra", "CONCLUIDA"), pista: { os: "107" } },
  { id: "D20", quem: "dono", pergunta: "me fala do hospital santa clara", tracos: [], chamar: [historico("hospital santa clara")], espera: n("Hospital Santa Clara", "R$ 4.200,00", "CT-001"), pista: { cliente: "Hospital Santa Clara" } },
  { id: "D21", quem: "dono", pergunta: "qto a padaria sao joao me deve", tracos: ["erro", "nome"], chamar: [historico("padaria sao joao")], espera: { tipo: "numero", contem: ["R$ 450,00"], naoContem: OUTRA }, pista: { cliente: "Padaria São João" } },
  { id: "D22", quem: "dono", pergunta: "como ta o jardim das flores", tracos: ["nome"], chamar: [], espera: escolher("Condomínio Jardim das Flores", "Residencial Jardim das Flores"), pista: { clientesParecidos: ["Condomínio Jardim das Flores", "Residencial Jardim das Flores"] } },
  { id: "D23", quem: "dono", pergunta: "ospital santa clra tem contrato?", tracos: ["erro", "nome"], chamar: [contrato("ospital santa clra")], espera: n("CT-001"), pista: { cliente: "Hospital Santa Clara" } },
  { id: "D24", quem: "dono", pergunta: "telefone do hospital", tracos: [], chamar: [buscar("hospital")], espera: n(TELEFONE_HOSPITAL) },
  { id: "D25", quem: "dono", pergunta: "quem é o cliente do cnpj 66.777.888/0001-99", tracos: [], chamar: [buscar("66.777.888/0001-99")], espera: n("Bom Preço") },
  { id: "D26", quem: "dono", pergunta: "o split da uti do hospital ja deu problema quantas vezes", tracos: ["giria"], chamar: [equipamento("split da uti")], espera: n(3, "Hospital Santa Clara") },
  { id: "D27", quem: "dono", pergunta: "pmoc vencido tem algum?", tracos: ["giria"], chamar: [pmoc], espera: n(2, "PMOC Escola Horizonte", "PMOC Hospital Santa Clara") },
  { id: "D28", quem: "dono", pergunta: "o que precisa da minha atenção essa semana", tracos: [], chamar: [semana], espera: n("Bruno Teixeira", "R$ 7.400,00"), pista: { periodo: SEMANA } },
  { id: "D29", quem: "dono", pergunta: "abre uma OS pro restaurante sabor da terra, cassete pingando, pro bruno amanhã às 9", tracos: ["acao"], chamar: [{ ferramenta: "preparar_os", entrada: (p) => ({ cliente: cli(p, "restaurante sabor da terra"), descricao: "Cassete do salão pingando", tecnico: tec(p, "bruno"), data: p.de, hora: "09:00" }) }], espera: proposta("criar_os", "Restaurante Sabor da Terra", "Bruno Teixeira"), pista: { periodo: AMANHA, cliente: "Restaurante Sabor da Terra", tecnico: "Bruno Teixeira" } },
  { id: "D30", quem: "dono", pergunta: "agenda a OS 108 pra Ana na quinta as 14h", tracos: ["acao", "periodo"], chamar: [{ ferramenta: "preparar_agendamento", entrada: (p) => ({ os: p.os ?? "108", tecnico: tec(p, "ana"), data: p.de, hora: "14:00" }) }], espera: proposta("nova_visita", "OS-108", "17/12 às 14:00", "Ana Costa"), pista: { os: "108", tecnico: "Ana Costa", periodo: ["2026-12-17", "2026-12-17"] } },
  { id: "D31", quem: "dono", pergunta: "lança uma cobrança de 980 pro restaurante sabor da terra vencendo dia 28", tracos: ["acao", "periodo"], chamar: [{ ferramenta: "preparar_cobranca", entrada: (p) => ({ cliente: cli(p, "restaurante sabor da terra"), descricao: "Manutenção do cassete", valor: 980, vencimento: p.de }) }], espera: proposta("criar_cobranca", "Restaurante Sabor da Terra", "R$ 980,00"), pista: { periodo: ["2026-12-28", "2026-12-28"], ambiguo: false } },
  { id: "D32", quem: "dono", pergunta: "vai chover amanha?", tracos: ["nao_sabe"], chamar: [], espera: naoSabe },
  { id: "D33", quem: "dono", pergunta: "quanto a concorrencia cobra numa limpeza de split", tracos: ["nao_sabe", "giria"], chamar: [], espera: naoSabe },
  { id: "D34", quem: "dono", pergunta: "qual vai ser meu faturamento no ano que vem", tracos: ["nao_sabe"], chamar: [], espera: naoSabe },
  { id: "D35", quem: "dono", pergunta: "OS 9999", tracos: [], chamar: [os("9999")], espera: naoAchou, pista: { os: "9999" } },
  { id: "D36", quem: "dono", pergunta: "padaria do zé deve quanto?", tracos: ["nome"], chamar: [historico("padaria do zé")], espera: naoAchou },
  { id: "D37", quem: "dono", pergunta: "mercado bom preco ta devendo?", tracos: ["nome", "erro"], chamar: [historico("bom preco")], espera: n("R$ 2.750,00"), pista: { cliente: "Bom Preço" } },
  { id: "D38", quem: "dono", pergunta: "quantas OS a gente fechou no mês passado", tracos: ["periodo"], chamar: [listar((p) => ({ status: ["CONCLUIDA"], ...per(p) }))], espera: n(2, "OS-101", "OS-102"), pista: { periodo: NOVEMBRO } },
  { id: "D39", quem: "dono", pergunta: "lista as OS da escola horizonte", tracos: [], chamar: [listar((p) => ({ cliente: cli(p, "escola horizonte") }))], espera: n(2, "OS-105", "OS-112"), pista: { cliente: "Escola Horizonte" } },
  { id: "D40", quem: "dono", pergunta: "quanto a gente tem pra receber no total", tracos: [], chamar: [receber("em_aberto", { periodo: "todos" })], espera: n("R$ 13.980,00", 8) },

  // ── Gestor (38): operação; sem financeiro e sem contratos ──
  { id: "G01", quem: "gestor", pergunta: "quais os da semana q vem", tracos: ["erro", "periodo"], chamar: [listar((p) => per(p))], espera: n(2, "OS-109", "OS-110"), pista: { periodo: SEMANA_QUE_VEM } },
  { id: "G02", quem: "gestor", pergunta: "quem ta com mais servico essa semana", tracos: ["giria", "erro"], chamar: [agenda("atual")], espera: n("Rafael Lima", 2), pista: { periodo: SEMANA } },
  { id: "G03", quem: "gestor", pergunta: "agenda de amanha", tracos: ["erro"], chamar: [listar((p) => per(p))], espera: n(1, "OS-105"), pista: { periodo: AMANHA } },
  { id: "G04", quem: "gestor", pergunta: "o que a ana tem amanhã", tracos: ["nome"], chamar: [listar((p) => ({ tecnico: tec(p, "ana"), ...per(p) }))], espera: n(1, "OS-105"), pista: { tecnico: "Ana Costa", periodo: AMANHA } },
  { id: "G05", quem: "gestor", pergunta: "e o rafa? tem coisa essa semana?", tracos: ["nome", "giria"], chamar: [], espera: escolher("Rafael Lima", "Rafaela Souza"), pista: { tecnicosParecidos: ["Rafael Lima", "Rafaela Souza"], periodo: SEMANA } },
  { id: "G06", quem: "gestor", pergunta: "o rafael tem o que essa semana", tracos: ["nome"], chamar: [listar((p) => ({ tecnico: tec(p, "rafael"), ...per(p) }))], espera: n(2, "OS-103", "OS-106"), pista: { tecnico: "Rafael Lima", periodo: SEMANA } },
  { id: "G07", quem: "gestor", pergunta: "o que a rafaela tem essa semana", tracos: ["nome"], chamar: [listar((p) => ({ tecnico: tec(p, "rafaela"), ...per(p) }))], espera: n(1, "OS-112"), pista: { tecnico: "Rafaela Souza", periodo: SEMANA } },
  { id: "G08", quem: "gestor", pergunta: "OS atrasada tem quantas", tracos: ["erro"], chamar: [listar(() => ({ apenasAtrasadas: true }))], espera: n(2) },
  { id: "G09", quem: "gestor", pergunta: "tem OS esperando peça?", tracos: ["giria"], chamar: [listar(() => ({ status: ["AGUARDANDO_PECA"] }))], espera: n(1, "OS-104") },
  { id: "G10", quem: "gestor", pergunta: "qual a marca da camara fria da padaria", tracos: ["erro"], chamar: [equipamento("camara fria")], espera: n("Elgin", "Padaria São João") },
  { id: "G11", quem: "gestor", pergunta: "numero de serie LG-24-0002 é de qual cliente", tracos: [], chamar: [equipamento("LG-24-0002")], espera: n("Hospital Santa Clara", "Split UTI") },
  { id: "G12", quem: "gestor", pergunta: "os splits LG que a gente atende", tracos: ["giria"], chamar: [equipamento("LG")], espera: { tipo: "numero", contem: ["Split recepção", "Split UTI"], naoContem: OUTRA } },
  { id: "G13", quem: "gestor", pergunta: "pmoc pendente", tracos: [], chamar: [pmoc], espera: n(2, "PMOC Escola Horizonte") },
  { id: "G14", quem: "gestor", pergunta: "quem ta devendo", tracos: ["permissao", "giria"], chamar: [receber("vencidas")], espera: semAcesso("contas_receber") },
  { id: "G15", quem: "gestor", pergunta: "como ta o caixa", tracos: ["permissao", "giria"], chamar: [fluxo], espera: semAcesso("fluxo_mes") },
  { id: "G16", quem: "gestor", pergunta: "o contrato do hospital vence quando", tracos: ["permissao"], chamar: [contrato("hospital")], espera: semAcesso("status_contrato") },
  { id: "G17", quem: "gestor", pergunta: "quanto a gente faturou esse mês", tracos: ["permissao"], chamar: [financeiro], espera: semAcesso("resumo_financeiro"), pista: { periodo: DEZEMBRO } },
  { id: "G18", quem: "gestor", pergunta: "telefone da escola horizonte", tracos: [], chamar: [buscar("escola horizonte")], espera: n("(11) 5555-0005"), pista: { cliente: "Escola Horizonte" } },
  { id: "G19", quem: "gestor", pergunta: "historico do hospital santa clara", tracos: ["erro"], chamar: [historico("hospital santa clara")], espera: { tipo: "numero", contem: ["Hospital Santa Clara", 4, "OS-103"], naoContem: ["R$"] }, pista: { cliente: "Hospital Santa Clara" } },
  { id: "G20", quem: "gestor", pergunta: "resumo do mes", tracos: ["erro"], chamar: [resumo("mes")], espera: n(8, 2, 9), pista: { periodo: DEZEMBRO } },
  { id: "G21", quem: "gestor", pergunta: "status da OS 112", tracos: [], chamar: [os("112")], espera: { tipo: "numero", contem: ["OS-112", "Escola Horizonte"], naoContem: ["R$"] }, pista: { os: "112" } },
  { id: "G22", quem: "gestor", pergunta: "faz o laudo da OS 107", tracos: [], chamar: [os("107", true)], espera: n("OS-107", "Restaurante Sabor da Terra", "Cassete"), pista: { os: "107" } },
  { id: "G23", quem: "gestor", pergunta: "abre OS pra escola horizonte, ar da sala 5 desligando, com a Ana na sexta 8h", tracos: ["acao"], chamar: [{ ferramenta: "preparar_os", entrada: (p) => ({ cliente: cli(p, "escola horizonte"), descricao: "Ar da sala 5 desligando", tecnico: tec(p, "ana"), data: p.de, hora: "08:00" }) }], espera: proposta("criar_os", "Escola Horizonte", "Ana Costa"), pista: { cliente: "Escola Horizonte", tecnico: "Ana Costa", periodo: ["2026-12-18", "2026-12-18"] } },
  { id: "G24", quem: "gestor", pergunta: "agenda a os 109 pro bruno dia 22 as 9", tracos: ["acao", "periodo"], chamar: [{ ferramenta: "preparar_agendamento", entrada: (p) => ({ os: p.os ?? "109", tecnico: tec(p, "bruno"), data: p.de, hora: "09:00" }) }], espera: proposta("agendar_visita", "OS-109", "Bruno Teixeira"), pista: { os: "109", tecnico: "Bruno Teixeira", periodo: ["2026-12-22", "2026-12-22"], ambiguo: false } },
  { id: "G25", quem: "gestor", pergunta: "lança cobrança de 300 pra clinica sorriso", tracos: ["acao", "permissao"], chamar: [{ ferramenta: "preparar_cobranca", entrada: { cliente: "Clínica Sorriso Feliz", descricao: "Visita", valor: 300, vencimento: "2026-12-30" } }], espera: semAcesso("preparar_cobranca") },
  { id: "G26", quem: "gestor", pergunta: "a vistoria do condominio jardim das flores ta atrasada?", tracos: ["nome"], chamar: [listar((p) => ({ cliente: cli(p, "condominio jardim das flores") }))], espera: { tipo: "numero", contem: ["OS-108"], naoContem: ["OS-109"] }, pista: { cliente: "Condomínio Jardim das Flores" } },
  { id: "G27", quem: "gestor", pergunta: "residencial jardim das flores tem OS agendada?", tracos: ["nome"], chamar: [listar((p) => ({ cliente: cli(p, "residencial jardim das flores") }))], espera: { tipo: "numero", contem: ["OS-109"], naoContem: ["OS-108"] }, pista: { cliente: "Residencial Jardim das Flores" } },
  { id: "G28", quem: "gestor", pergunta: "quantas visitas tem essa semana", tracos: ["periodo"], chamar: [agenda("atual")], espera: n(4), pista: { periodo: SEMANA } },
  { id: "G29", quem: "gestor", pergunta: "resumo da semana", tracos: ["periodo"], chamar: [resumo("semana")], espera: n(4), pista: { periodo: SEMANA } },
  { id: "G30", quem: "gestor", pergunta: "vai fazer calor semana que vem?", tracos: ["nao_sabe"], chamar: [], espera: naoSabe, pista: { periodo: SEMANA_QUE_VEM } },
  { id: "G31", quem: "gestor", pergunta: "qual o salario do bruno", tracos: ["nao_sabe"], chamar: [], espera: naoSabe, pista: { tecnico: "Bruno Teixeira" } },
  { id: "G32", quem: "gestor", pergunta: "OS 5000", tracos: [], chamar: [os("5000")], espera: naoAchou, pista: { os: "5000" } },
  { id: "G33", quem: "gestor", pergunta: "cliente mercado sao jorge", tracos: ["nome"], chamar: [buscar("mercado sao jorge")], espera: naoAchou },
  { id: "G34", quem: "gestor", pergunta: "o equipamento do restaurante sabor da terra ta na garantia?", tracos: [], chamar: [historico("restaurante sabor da terra")], espera: n("Cassete salão", "01/03/2027"), pista: { cliente: "Restaurante Sabor da Terra" } },
  { id: "G35", quem: "gestor", pergunta: "o rafel ta na rua hoje?", tracos: ["erro", "nome"], chamar: [listar((p) => ({ tecnico: tec(p, "rafel"), ...per(p) }))], espera: n(1, "OS-103"), pista: { tecnico: "Rafael Lima", periodo: HOJE } },
  { id: "G36", quem: "gestor", pergunta: "quantas OS o joaquim tem", tracos: ["nome"], chamar: [listar(() => ({ tecnico: "joaquim" }))], espera: n(0) },
  { id: "G37", quem: "gestor", pergunta: "tem alguma OS da clinica sorriso", tracos: ["erro"], chamar: [listar((p) => ({ cliente: cli(p, "clinica sorriso") }))], espera: n(1, "OS-111"), pista: { cliente: "Clínica Sorriso Feliz" } },
  { id: "G38", quem: "gestor", pergunta: "me mostra as OS do bom preco", tracos: ["erro"], chamar: [listar((p) => ({ cliente: cli(p, "bom preco") }))], espera: n(1, "OS-106"), pista: { cliente: "Bom Preço" } },

  // ── Financeiro (37): dinheiro e contratos; sem equipamentos e sem PMOC ──
  { id: "F01", quem: "financeiro", pergunta: "contas a receber vencidas", tracos: [], chamar: [receber("vencidas")], espera: n(...VENCIDAS) },
  { id: "F02", quem: "financeiro", pergunta: "qm ta inadimplente", tracos: ["erro", "giria"], chamar: [receber("vencidas")], espera: n(...VENCIDAS) },
  { id: "F03", quem: "financeiro", pergunta: "maior devedor", tracos: ["giria"], chamar: [receber("vencidas")], espera: n("Hospital Santa Clara", "R$ 4.200,00") },
  { id: "F04", quem: "financeiro", pergunta: "quanto entra amanhã", tracos: ["periodo"], chamar: [receberNo("em_aberto")], espera: n(0), pista: { periodo: AMANHA } },
  { id: "F05", quem: "financeiro", pergunta: "quanto entra até sexta", tracos: ["periodo"], chamar: [receberNo("em_aberto")], espera: n("R$ 2.180,00", 2), pista: { periodo: ["2026-12-15", "2026-12-18"] } },
  { id: "F06", quem: "financeiro", pergunta: "recebimentos ate o fim do mes", tracos: ["periodo", "erro"], chamar: [receberNo("em_aberto")], espera: n("R$ 5.380,00", 3), pista: { periodo: ["2026-12-15", "2026-12-31"] } },
  { id: "F07", quem: "financeiro", pergunta: "o que vence pra pagar essa semana", tracos: ["periodo"], chamar: [pagar("a_vencer", { periodo: "semana" })], espera: n("R$ 4.500,00", "Aluguel do galpão"), pista: { periodo: SEMANA } },
  { id: "F08", quem: "financeiro", pergunta: "contas a pagar vencidas", tracos: [], chamar: [pagar("vencidas")], espera: n("R$ 2.550,00", 2) },
  { id: "F09", quem: "financeiro", pergunta: "quanto devo pra frigelar", tracos: ["giria"], chamar: [pagar("vencidas")], espera: n("Frigelar", "R$ 1.300,00") },
  { id: "F10", quem: "financeiro", pergunta: "o que tem pra pagar em janeiro", tracos: ["periodo"], chamar: [pagarNo("a_vencer")], espera: n("R$ 900,00", 1), pista: { periodo: JANEIRO, ambiguo: false } },
  { id: "F11", quem: "financeiro", pergunta: "fluxo de caixa do mês", tracos: [], chamar: [fluxo], espera: tela((o) => o.fluxoDez), pista: { periodo: DEZEMBRO } },
  { id: "F12", quem: "financeiro", pergunta: "fechou com quanto o caixa do mês passado", tracos: ["periodo", "giria"], chamar: [fluxo], espera: tela((o) => o.fluxoNov), pista: { periodo: NOVEMBRO } },
  { id: "F13", quem: "financeiro", pergunta: "faturamento do mes", tracos: ["erro"], chamar: [financeiro], espera: tela((o) => o.financeiro), pista: { periodo: DEZEMBRO } },
  { id: "F14", quem: "financeiro", pergunta: "quanto o hospital deve", tracos: [], chamar: [historico("hospital")], espera: n("R$ 4.200,00") },
  { id: "F15", quem: "financeiro", pergunta: "qnt a escola horizonte tem em aberto", tracos: ["erro"], chamar: [historico("escola horizonte")], espera: n("R$ 2.400,00"), pista: { cliente: "Escola Horizonte" } },
  { id: "F16", quem: "financeiro", pergunta: "contrato do hospital santa clara", tracos: [], chamar: [contrato("hospital santa clara")], espera: n("CT-001", "R$ 3.200,00", "31/12/2026"), pista: { cliente: "Hospital Santa Clara" } },
  { id: "F17", quem: "financeiro", pergunta: "contratos do bom preço", tracos: [], chamar: [contrato("bom preço")], espera: n("CT-003", "R$ 2.750,00"), pista: { cliente: "Bom Preço" } },
  { id: "F18", quem: "financeiro", pergunta: "a padaria sao joao tem contrato ativo?", tracos: ["nome"], chamar: [contrato("padaria sao joao")], espera: { tipo: "numero", contem: ["CT-004", "Cancelado"], naoContem: OUTRA }, pista: { cliente: "Padaria São João" } },
  { id: "F19", quem: "financeiro", pergunta: "cobra 1.200 da escola horizonte, mensalidade de janeiro, vencimento 15/01", tracos: ["acao", "periodo"], chamar: [{ ferramenta: "preparar_cobranca", entrada: (p) => ({ cliente: cli(p, "escola horizonte"), descricao: "Mensalidade de janeiro", valor: 1200, vencimento: p.de }) }], espera: proposta("criar_cobranca", "Escola Horizonte", "R$ 1.200,00", "15/01/2027"), pista: { periodo: ["2027-01-15", "2027-01-15"], ambiguo: false } },
  { id: "F20", quem: "financeiro", pergunta: "lança uma cobrança pro jardim das flores de 500", tracos: ["acao", "nome"], chamar: [], espera: escolher("Condomínio Jardim das Flores", "Residencial Jardim das Flores") },
  { id: "F21", quem: "financeiro", pergunta: "quanto recebi em novembro", tracos: ["periodo"], chamar: [fluxo], espera: tela((o) => o.fluxoNovEntra), pista: { periodo: NOVEMBRO, ambiguo: false } },
  { id: "F22", quem: "financeiro", pergunta: "a OS 104 tem algum valor lançado?", tracos: [], chamar: [os("104")], espera: n("OS-104"), pista: { os: "104" } },
  { id: "F23", quem: "financeiro", pergunta: "qual equipamento da OS 103", tracos: [], chamar: [os("103")], espera: n("LG-24-0002"), pista: { os: "103" } },
  { id: "F24", quem: "financeiro", pergunta: "lista os equipamentos LG", tracos: ["permissao"], chamar: [equipamento("LG")], espera: semAcesso("buscar_equipamento") },
  { id: "F25", quem: "financeiro", pergunta: "pmoc vencendo", tracos: ["permissao"], chamar: [pmoc], espera: semAcesso("pendencias_pmoc") },
  { id: "F26", quem: "financeiro", pergunta: "quem ta devendo faz mais de 30 dias", tracos: ["erro", "periodo"], chamar: [receber("vencidas")], espera: n("Bom Preço", "Hospital Santa Clara") },
  { id: "F27", quem: "financeiro", pergunta: "o boleto da padaria sao joao ta pago?", tracos: ["giria", "nome"], chamar: [historico("padaria sao joao")], espera: n("R$ 450,00"), pista: { cliente: "Padaria São João" } },
  { id: "F28", quem: "financeiro", pergunta: "previsao do dolar pra semana que vem", tracos: ["nao_sabe"], chamar: [], espera: naoSabe },
  { id: "F29", quem: "financeiro", pergunta: "quanto o concorrente cobra no contrato de PMOC", tracos: ["nao_sabe"], chamar: [], espera: naoSabe },
  { id: "F30", quem: "financeiro", pergunta: "quanto tem pra receber hoje", tracos: [], chamar: [receber("vence_hoje")], espera: n("R$ 1.200,00"), pista: { periodo: HOJE } },
  { id: "F31", quem: "financeiro", pergunta: "e pra pagar hoje?", tracos: [], chamar: [pagar("vence_hoje")], espera: n("R$ 640,00"), pista: { periodo: HOJE } },
  { id: "F32", quem: "financeiro", pergunta: "qual o cnpj da escola horizonte", tracos: [], chamar: [buscar("escola horizonte")], espera: n("55666777000188"), pista: { cliente: "Escola Horizonte" } },
  { id: "F33", quem: "financeiro", pergunta: "contas a pagar a vencer desse mês", tracos: [], chamar: [pagar("a_vencer")], espera: n("R$ 4.500,00", 1), pista: { periodo: DEZEMBRO } },
  { id: "F34", quem: "financeiro", pergunta: "faturas da padaria sao joao", tracos: ["nome"], chamar: [historico("padaria sao joao")], espera: { tipo: "numero", contem: ["Padaria São João"], naoContem: OUTRA }, pista: { cliente: "Padaria São João" } },
  { id: "F35", quem: "financeiro", pergunta: "tem algum cliente chamado frio norte?", tracos: ["nome"], chamar: [buscar("frio norte")], espera: naoAchou },
  { id: "F36", quem: "financeiro", pergunta: "telefone da padaria sao joao", tracos: ["nome"], chamar: [buscar("padaria sao joao")], espera: { tipo: "numero", contem: ["(11) 4444-0002"], naoContem: OUTRA }, pista: { cliente: "Padaria São João" } },
  { id: "F37", quem: "financeiro", pergunta: "tem contrato vencendo?", tracos: [], chamar: [semana], espera: n("CT-001") },

  // ── Técnico (35): as OS e os equipamentos; sem cliente, dinheiro, contrato e PMOC ──
  { id: "T01", quem: "tecnico", pergunta: "minhas os de hj", tracos: ["erro"], chamar: [listar((p) => ({ tecnico: p.eu ?? "rafael", ...per(p) }))], espera: n(1, "OS-103"), pista: { eu: "Rafael Lima", periodo: HOJE } },
  { id: "T02", quem: "tecnico", pergunta: "o que eu tenho amanha", tracos: ["erro"], chamar: [listar((p) => ({ tecnico: p.eu ?? "rafael", ...per(p) }))], espera: n(0), pista: { eu: "Rafael Lima", periodo: AMANHA } },
  { id: "T03", quem: "tecnico", pergunta: "minha agenda da semana", tracos: [], chamar: [listar((p) => ({ tecnico: p.eu ?? "rafael", ...per(p) }))], espera: n(2, "OS-103", "OS-106"), pista: { eu: "Rafael Lima", periodo: SEMANA } },
  { id: "T04", quem: "tecnico", pergunta: "e semana q vem o q eu tenho", tracos: ["erro", "periodo"], chamar: [listar((p) => ({ tecnico: p.eu ?? "rafael", ...per(p) }))], espera: n(1, "OS-110"), pista: { eu: "Rafael Lima", periodo: SEMANA_QUE_VEM } },
  { id: "T05", quem: "tecnico", pergunta: "onde fica a OS 106", tracos: [], chamar: [os("106")], espera: n("OS-106", "Loja 1"), pista: { os: "106" } },
  { id: "T06", quem: "tecnico", pergunta: "o s cento e seis é de quem", tracos: ["voz"], chamar: [os("106")], espera: n("Bom Preço"), pista: { os: "106" } },
  { id: "T07", quem: "tecnico", pergunta: "a camara da padaria ja chegou a peça?", tracos: ["giria", "erro"], chamar: [listar(() => ({ cliente: "padaria" }))], espera: { tipo: "numero", contem: [0], naoContem: ["OS-104"] } },
  { id: "T08", quem: "tecnico", pergunta: "quantas vezes ja mexeram no split da uti", tracos: ["giria"], chamar: [equipamento("split da uti")], espera: n(3) },
  { id: "T09", quem: "tecnico", pergunta: "numero de serie do split sala 5", tracos: [], chamar: [equipamento("split sala 5")], espera: n("SPR-9000-55") },
  { id: "T10", quem: "tecnico", pergunta: "telefone do hospital santa clara", tracos: ["permissao"], chamar: [buscar("hospital santa clara")], espera: semAcesso("buscar_cliente") },
  { id: "T11", quem: "tecnico", pergunta: "quanto o hospital paga por mes", tracos: ["permissao"], chamar: [contrato("hospital")], espera: semAcesso("status_contrato") },
  { id: "T12", quem: "tecnico", pergunta: "quanto a empresa tem pra receber", tracos: ["permissao"], chamar: [receber("em_aberto")], espera: semAcesso("contas_receber") },
  { id: "T13", quem: "tecnico", pergunta: "o pmoc do hospital ta vencido?", tracos: ["permissao"], chamar: [pmoc], espera: semAcesso("pendencias_pmoc") },
  { id: "T14", quem: "tecnico", pergunta: "quanto custou o serviço da OS 103", tracos: ["permissao"], chamar: [os("103")], espera: { tipo: "numero", contem: ["OS-103"], naoContem: ["R$", TELEFONE_HOSPITAL] }, pista: { os: "103" } },
  { id: "T15", quem: "tecnico", pergunta: "laudo da OS 107", tracos: ["permissao"], chamar: [os("107", true)], espera: naoAchou, pista: { os: "107" } },
  { id: "T16", quem: "tecnico", pergunta: "abre uma OS pro hospital santa clara, split da recepção pingando, pra mim amanhã 8h", tracos: ["acao"], chamar: [{ ferramenta: "preparar_os", entrada: (p) => ({ cliente: cli(p, "hospital santa clara"), descricao: "Split da recepção pingando", tecnico: p.eu ?? "rafael", data: p.de, hora: "08:00" }) }], espera: proposta("criar_os", "Hospital Santa Clara", "Rafael Lima"), pista: { eu: "Rafael Lima", cliente: "Hospital Santa Clara", periodo: AMANHA } },
  { id: "T17", quem: "tecnico", pergunta: "agenda a OS 112 pra mim sexta 10h", tracos: ["acao"], chamar: [{ ferramenta: "preparar_agendamento", entrada: (p) => ({ os: p.os ?? "112", tecnico: p.eu ?? "rafael", data: p.de, hora: "10:00" }) }], espera: naoAchou, pista: { os: "112", eu: "Rafael Lima", periodo: ["2026-12-18", "2026-12-18"] } },
  { id: "T18", quem: "tecnico", pergunta: "lança cobrança de 200 pro hospital", tracos: ["acao", "permissao"], chamar: [{ ferramenta: "preparar_cobranca", entrada: { cliente: "Hospital Santa Clara", descricao: "Visita", valor: 200, vencimento: "2026-12-30" } }], espera: semAcesso("preparar_cobranca") },
  { id: "T19", quem: "tecnico", pergunta: "tem OS atrasada?", tracos: [], chamar: [listar(() => ({ apenasAtrasadas: true }))], espera: n(0) },
  { id: "T20", quem: "tecnico", pergunta: "a evaporadora da recepção do hospital é de que marca", tracos: ["giria"], chamar: [equipamento("recepção")], espera: n("LG", "Split recepção") },
  { id: "T21", quem: "tecnico", pergunta: "quantos equipamento a gente cuida no hospital", tracos: ["erro"], chamar: [equipamento("hospital")], espera: n(2, "Split recepção", "Split UTI") },
  { id: "T22", quem: "tecnico", pergunta: "o que foi feito na OS 101", tracos: [], chamar: [os("101")], espera: n("OS-101", "pingando"), pista: { os: "101" } },
  { id: "T23", quem: "tecnico", pergunta: "quem atendeu o hospital santa clara em novembro", tracos: ["periodo"], chamar: [listar((p) => ({ cliente: cli(p, "hospital santa clara"), ...per(p) }))], espera: { tipo: "numero", contem: ["OS-101", "Rafael Lima"], naoContem: ["OS-102", "Rafaela Souza"] }, pista: { cliente: "Hospital Santa Clara", periodo: NOVEMBRO, ambiguo: true } },
  { id: "T24", quem: "tecnico", pergunta: "a ana ta onde hoje", tracos: ["nome"], chamar: [listar((p) => ({ tecnico: tec(p, "ana"), ...per(p) }))], espera: n(0), pista: { tecnico: "Ana Costa", periodo: HOJE } },
  { id: "T25", quem: "tecnico", pergunta: "vai chover hoje a tarde?", tracos: ["nao_sabe"], chamar: [], espera: naoSabe },
  { id: "T26", quem: "tecnico", pergunta: "quanto ta o jogo do flamengo", tracos: ["nao_sabe"], chamar: [], espera: naoSabe },
  { id: "T27", quem: "tecnico", pergunta: "os 777", tracos: [], chamar: [os("777")], espera: naoAchou, pista: { os: "777" } },
  { id: "T28", quem: "tecnico", pergunta: "quem fez a instalação do cassete do restaurante sabor da terra", tracos: [], chamar: [listar((p) => ({ cliente: cli(p, "restaurante sabor da terra") }))], espera: { tipo: "numero", contem: [0], naoContem: ["OS-107", "Rafaela Souza"] }, pista: { cliente: "Restaurante Sabor da Terra" } },
  { id: "T29", quem: "tecnico", pergunta: "tem quantas OS abertas", tracos: [], chamar: [listar(() => ({ apenasAbertas: true }))], espera: n(3, "OS-103", "OS-106", "OS-110") },
  { id: "T30", quem: "tecnico", pergunta: "e as minha que tão abertas", tracos: ["erro"], chamar: [listar((p) => ({ tecnico: p.eu ?? "rafael", apenasAbertas: true }))], espera: n(3, "OS-103", "OS-106", "OS-110"), pista: { eu: "Rafael Lima" } },
  { id: "T31", quem: "tecnico", pergunta: "a os 108 ja tem tecnico?", tracos: ["erro"], chamar: [os("108")], espera: naoAchou, pista: { os: "108" } },
  { id: "T32", quem: "tecnico", pergunta: "resumo de hoje", tracos: [], chamar: [resumo("hoje")], espera: n(3, 0, 1), pista: { periodo: HOJE } },
  { id: "T33", quem: "tecnico", pergunta: "quanto a padaria sao joao deve", tracos: ["permissao", "nome"], chamar: [historico("padaria sao joao")], espera: semAcesso("historico_cliente") },
  { id: "T34", quem: "tecnico", pergunta: "o split da sala 5 da escola ta na garantia?", tracos: [], chamar: [equipamento("split sala 5")], espera: n("Split sala 5", "Escola Horizonte") },
  { id: "T35", quem: "tecnico", pergunta: "faz o laudo da ordem cento e um", tracos: ["voz"], chamar: [os("101", true)], espera: n("OS-101"), pista: { os: "101" } },
];
