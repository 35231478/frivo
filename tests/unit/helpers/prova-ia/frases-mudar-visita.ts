/**
 * Remarcar a visita e trocar o técnico: as frases da prova (tests/unit/frivo-ia-mudar-visita-frases-pg), do jeito que o
 * escritório fala. Empresa, clientes e pessoas fictícios. "Agora" é terça-feira, 15/12/2026, 10:00.
 *
 * `dito` é o que um modelo copiaria da fala, SEM corrigir (a prova confere que cada trecho está na frase, com o erro
 * junto). As datas e as horas são a conta do modelo. `certo` é o cartão (a OS, o dia e a hora, quem vai) ou a pergunta.
 */
import { novaOs, semearFecharOs } from "./semente-fechar-os";

export type Jeito = "voz" | "abreviação" | "erro de digitação" | "termo comum" | "parecidos" | "falta algo" | "não confere";
export interface Dito { os?: string; cliente?: string; servico?: string; visita?: string; visitaHora?: string; sai?: string; avisarCliente?: boolean; data?: string; hora?: string; tecnico?: string }
/** `quando`: "18/12 às 09:00" (ausente: o dia não muda); `quem`: quem executa depois do Confirmar; `aviso`: o começo de um aviso esperado */
export interface CartaoCerto { os: string; quando?: string; quem: string; aviso?: string }
export type Certo = CartaoCerto | { escolher: string; opcoes: string[] } | { faltando: string } | { erro: string };
export interface Frase { jeito: Jeito; ferramenta: "preparar_agendamento" | "preparar_troca_tecnico"; fala: string; dito: Dito; certo: Certo }

const dia = (ferramenta: Frase["ferramenta"]) => (jeito: Jeito, fala: string, dito: Dito, certo: Certo): Frase => ({ jeito, ferramenta, fala, dito, certo });
const R = dia("preparar_agendamento"), T = dia("preparar_troca_tecnico");
const QUA = "2026-12-16", QUI = "2026-12-17", SEX = "2026-12-18", SAB = "2026-12-19", SEG = "2026-12-21", TER = "2026-12-22";
const RAFAEL = "Rafael Lima", ANA = "Ana Costa", BRUNO = "Bruno Nunes";
const MANTEM = "Hora não informada: continua às", PEDIDO = "Aviso ao cliente pedido";

export const FRASES_VISITA: Frase[] = [
  /* voz */
  R("voz", "joga a visita do santa clara para sexta às nove da manhã", { cliente: "santa clara", data: SEX, hora: "09:00" }, { os: "OS-301", quando: "18/12 às 09:00", quem: RAFAEL }),
  R("voz", "remarca a padaria pão quente para segunda no mesmo horário", { cliente: "padaria pão quente", data: SEG }, { os: "OS-302", quando: "21/12 às 14:00", quem: RAFAEL, aviso: MANTEM }),
  R("voz", "o restaurante sabor da serra pediu para quinta às três da tarde", { cliente: "restaurante sabor da serra", data: QUI, hora: "15:00" }, { os: "OS-305", quando: "17/12 às 15:00", quem: ANA }),
  R("voz", "passa a preventiva da escola horizonte para sábado às oito", { cliente: "escola horizonte", servico: "preventiva", data: SAB, hora: "08:00" }, { os: "OS-303", quando: "19/12 às 08:00", quem: ANA }),
  R("voz", "a visita de amanhã da escola horizonte fica para quinta às dez", { cliente: "escola horizonte", visita: QUA, data: QUI, hora: "10:00" }, { os: "OS-304", quando: "17/12 às 10:00", quem: RAFAEL }),
  R("voz", "muda o hospital santa clara para sexta às duas da tarde e quem vai é o bruno", { cliente: "hospital santa clara", data: SEX, hora: "14:00", tecnico: "bruno" }, { os: "OS-301", quando: "18/12 às 14:00", quem: BRUNO }),
  R("voz", "adia a visita do mercado bom preço filial para terça que vem às nove e meia", { cliente: "mercado bom preço filial", data: TER, hora: "09:30" }, { os: "OS-308", quando: "22/12 às 09:30", quem: ANA }),
  T("voz", "quem vai na padaria pão quente agora é a ana", { cliente: "padaria pão quente", tecnico: "ana" }, { os: "OS-302", quem: ANA }),
  T("voz", "o rafael passou mal manda o bruno no lugar dele no santa clara", { cliente: "santa clara", sai: "rafael", tecnico: "bruno" }, { os: "OS-301", quem: BRUNO }),
  T("voz", "coloca a ana costa na visita de amanhã da escola horizonte", { cliente: "escola horizonte", visita: QUA, tecnico: "ana costa" }, { os: "OS-304", quem: ANA }),
  T("voz", "troca o técnico da trezentos e cinco para o bruno", { os: "305", tecnico: "bruno" }, { os: "OS-305", quem: BRUNO }),
  R("voz", "antecipa a padaria pão quente para amanhã às oito e avisa o cliente", { cliente: "padaria pão quente", data: QUA, hora: "08:00", avisarCliente: true }, { os: "OS-302", quando: "16/12 às 08:00", quem: RAFAEL, aviso: PEDIDO }),

  /* abreviação */
  R("abreviação", "remarca OS-301 sex 9h", { os: "OS-301", data: SEX, hora: "09:00" }, { os: "OS-301", quando: "18/12 às 09:00", quem: RAFAEL }),
  R("abreviação", "os 302 p/ 21/12 14h30", { os: "302", data: SEG, hora: "14:30" }, { os: "OS-302", quando: "21/12 às 14:30", quem: RAFAEL }),
  R("abreviação", "joga sta clara pra seg 8h", { cliente: "sta clara", data: SEG, hora: "08:00" }, { os: "OS-301", quando: "21/12 às 08:00", quem: RAFAEL }),
  R("abreviação", "pad pão quente pra sex 10h, remarca", { cliente: "pão quente", data: SEX, hora: "10:00" }, { os: "OS-302", quando: "18/12 às 10:00", quem: RAFAEL }),
  R("abreviação", "esc. horizonte sala 1 passa pra qui 9h", { cliente: "esc. horizonte", servico: "sala 1", data: QUI, hora: "09:00" }, { os: "OS-304", quando: "17/12 às 09:00", quem: RAFAEL }),
  R("abreviação", "sabor serra amanhã 16h em vez de 10h30, muda", { cliente: "sabor serra", data: QUA, hora: "16:00", visitaHora: "10:30" }, { os: "OS-305", quando: "16/12 às 16:00", quem: ANA }),
  T("abreviação", "troca téc os 301 = bruno", { os: "301", tecnico: "bruno" }, { os: "OS-301", quem: BRUNO }),
  T("abreviação", "sta clara: sai rafael, poe ana", { cliente: "sta clara", sai: "rafael", tecnico: "ana" }, { os: "OS-301", quem: ANA }),
  T("abreviação", "bom preço filial quem vai é o bruno n.", { cliente: "bom preço filial", tecnico: "bruno n." }, { os: "OS-308", quem: BRUNO }),
  R("abreviação", "OS 303 sáb 8h c/ bruno, remarca", { os: "303", data: SAB, hora: "08:00", tecnico: "bruno" }, { os: "OS-303", quando: "19/12 às 08:00", quem: BRUNO }),

  /* erro de digitação */
  R("erro de digitação", "remarka o santa clra pra sesta as 9", { cliente: "santa clra", data: SEX, hora: "09:00" }, { os: "OS-301", quando: "18/12 às 09:00", quem: RAFAEL }),
  R("erro de digitação", "muda a vizita da padria pao quente pra segunda 14h", { cliente: "padria pao quente", data: SEG, hora: "14:00" }, { os: "OS-302", quando: "21/12 às 14:00", quem: RAFAEL }),
  R("erro de digitação", "reagenda a escola orizonte preventva pra sabado 8h", { cliente: "escola orizonte", servico: "preventva", data: SAB, hora: "08:00" }, { os: "OS-303", quando: "19/12 às 08:00", quem: ANA }),
  R("erro de digitação", "pasa a sabor da sera pra quinta as 15h", { cliente: "sabor da sera", data: QUI, hora: "15:00" }, { os: "OS-305", quando: "17/12 às 15:00", quem: ANA }),
  T("erro de digitação", "troka o tecnico do santa claraa pelo brno", { cliente: "santa claraa", tecnico: "brno" }, { os: "OS-301", quem: BRUNO }),
  T("erro de digitação", "qem vai na padaria pao qente é a ana csta", { cliente: "padaria pao qente", tecnico: "ana csta" }, { os: "OS-302", quem: ANA }),
  T("erro de digitação", "coloca o bruno nunez na os 305", { os: "305", tecnico: "bruno nunez" }, { os: "OS-305", quem: BRUNO }),
  R("erro de digitação", "adia o mercado bom preco filal pra terca 9h", { cliente: "mercado bom preco filal", data: TER, hora: "09:00" }, { os: "OS-308", quando: "22/12 às 09:00", quem: ANA }),
  R("erro de digitação", "jga a vizita do hospitl santa clara pra sexta 11h", { cliente: "hospitl santa clara", data: SEX, hora: "11:00" }, { os: "OS-301", quando: "18/12 às 11:00", quem: RAFAEL }),

  /* termo comum: como se fala na firma */
  R("termo comum", "empurra o santa clara pra sexta", { cliente: "santa clara", data: SEX }, { os: "OS-301", quando: "18/12 às 09:00", quem: RAFAEL, aviso: MANTEM }),
  R("termo comum", "não vai dar pra ir na padaria pão quente quinta, deixa pra segunda às 8h", { cliente: "padaria pão quente", visita: QUI, data: SEG, hora: "08:00" }, { os: "OS-302", quando: "21/12 às 08:00", quem: RAFAEL }),
  R("termo comum", "puxa o sabor da serra pras 8h", { cliente: "sabor da serra", hora: "08:00" }, { os: "OS-305", quando: "16/12 às 08:00", quem: ANA }),
  R("termo comum", "o split da sala 1 da escola horizonte ficou pra sexta 13h", { cliente: "escola horizonte", servico: "split da sala 1", data: SEX, hora: "13:00" }, { os: "OS-304", quando: "18/12 às 13:00", quem: RAFAEL }),
  R("termo comum", "atrasa a visita do santa clara de amanhã pras 11h", { cliente: "santa clara", visita: QUA, hora: "11:00" }, { os: "OS-301", quando: "16/12 às 11:00", quem: RAFAEL }),
  R("termo comum", "a visita das 14h de amanhã passa pra sexta às 9h", { visita: QUA, visitaHora: "14:00", data: SEX, hora: "09:00" }, { os: "OS-304", quando: "18/12 às 09:00", quem: RAFAEL }),
  T("termo comum", "quem vai na padaria pão quente é o bruno, o rafael tá de atestado", { cliente: "padaria pão quente", sai: "rafael", tecnico: "bruno" }, { os: "OS-302", quem: BRUNO }),
  T("termo comum", "tira a ana do sabor da serra e bota o rafael", { cliente: "sabor da serra", sai: "ana", tecnico: "rafael" }, { os: "OS-305", quem: RAFAEL }),
  T("termo comum", "passa a da câmara fria da padaria pro bruno", { cliente: "padaria", servico: "câmara fria", tecnico: "bruno" }, { os: "OS-302", quem: BRUNO }),
  T("termo comum", "no jardim azul troca a ana pelo bruno", { cliente: "jardim azul", sai: "ana", tecnico: "bruno" }, { os: "OS-310", quem: `${RAFAEL}, ${BRUNO}` }),
  R("termo comum", "a visita da ana de sexta na escola horizonte muda pra segunda 10h", { cliente: "escola horizonte", sai: "ana", visita: SEX, data: SEG, hora: "10:00" }, { os: "OS-303", quando: "21/12 às 10:00", quem: ANA }),
  T("termo comum", "deixa o bruno com a visita do santa clara e avisa o cliente", { cliente: "santa clara", tecnico: "bruno", avisarCliente: true }, { os: "OS-301", quem: BRUNO, aviso: PEDIDO }),

  /* parecidos: na dúvida, pergunta */
  R("parecidos", "remarca a visita da escola horizonte pra segunda 9h", { cliente: "escola horizonte", data: SEG, hora: "09:00" }, { escolher: "visita", opcoes: ["OS-304", "OS-303"] }),
  R("parecidos", "joga o bom preço pra sexta às 15h", { cliente: "bom preço", data: SEX, hora: "15:00" }, { escolher: "cliente", opcoes: ["Mercado Bom Preço", "Mercado Bom Preço Filial"] }),
  R("parecidos", "remarca a clínica vida plena para terça às 10h", { cliente: "clínica vida plena", data: TER, hora: "10:00" }, { escolher: "visita", opcoes: ["OS-306, Preventiva do consultório, 16/12", "OS-306, Preventiva do consultório, 21/12"] }),
  R("parecidos", "muda a OS-306 pra terça às 10h", { os: "OS-306", data: TER, hora: "10:00" }, { escolher: "visita", opcoes: ["16/12 às 08:00", "21/12 às 08:00"] }),
  T("parecidos", "quem vai no santa clara é o marcos", { cliente: "santa clara", tecnico: "marcos" }, { escolher: "técnico", opcoes: ["Marcos Dias", "Marcos Vieira"] }),
  R("parecidos", "a visita do rafael de amanhã passa pra sexta 9h", { sai: "rafael", visita: QUA, data: SEX, hora: "09:00" }, { escolher: "visita", opcoes: ["OS-306", "OS-301", "OS-304"] }),
  R("parecidos", "remarca a vida plena de segunda pra terça às 10h", { cliente: "vida plena", visita: SEG, data: TER, hora: "10:00" }, { os: "OS-306", quando: "22/12 às 10:00", quem: RAFAEL }),
  T("parecidos", "na vida plena amanhã quem vai é a ana", { cliente: "vida plena", visita: QUA, tecnico: "ana" }, { os: "OS-306", quem: ANA }),

  /* falta algo: pergunta só o que falta */
  R("falta algo", "remarca a visita do santa clara", { cliente: "santa clara" }, { faltando: "o novo dia, a nova hora ou o técnico" }),
  R("falta algo", "precisa remarcar uma visita pra sexta 9h", { data: SEX, hora: "09:00" }, { faltando: "o cliente ou o número da OS" }),
  R("falta algo", "joga a academia corpo ativo pra segunda", { cliente: "academia corpo ativo", data: SEG }, { faltando: "o horário da visita" }),
  T("falta algo", "manda o bruno no jardim azul", { cliente: "jardim azul", tecnico: "bruno" }, { faltando: "quem sai da visita (Ana Costa ou Rafael Lima)" }),
  T("falta algo", "troca o rafael pelo bruno", { sai: "rafael", tecnico: "bruno" }, { faltando: "o cliente ou o dia da visita" }),

  /* não confere: o que foi dito não bate com o cadastro */
  R("não confere", "remarca o santa clara de sexta pra segunda 9h", { cliente: "santa clara", visita: SEX, data: SEG, hora: "09:00" }, { erro: "não tem visita em 18/12. Visitas por fazer: OS-301, 16/12 às 09:00" }),
  R("não confere", "remarca a OS-301 da padaria pão quente pra sexta 9h", { os: "OS-301", cliente: "padaria pão quente", data: SEX, hora: "09:00" }, { erro: "A OS-301 é de Santa Clara" }),
  R("não confere", "muda o hotel bela vista pra sexta às 9h", { cliente: "hotel bela vista", data: SEX, hora: "09:00" }, { erro: "não tem visita por fazer" }),
  R("não confere", "remarca a OS-999 pra sexta 9h", { os: "OS-999", data: SEX, hora: "09:00" }, { erro: "OS OS-999 não encontrada" }),
  T("não confere", "quem vai no santa clara é o rafael", { cliente: "santa clara", tecnico: "rafael" }, { erro: "já está na visita" }),
  T("não confere", "tira a ana do santa clara e põe o bruno", { cliente: "santa clara", sai: "ana", tecnico: "bruno" }, { erro: "Nenhuma dessas visitas é de \"ana\"" }),
  R("não confere", "passa o santa clara pra hoje às 8h", { cliente: "santa clara", data: "2026-12-15", hora: "08:00" }, { erro: "já passaram" }),
  R("não confere", "remarca a visita das 7h do santa clara pra sexta 9h", { cliente: "santa clara", visitaHora: "07:00", data: SEX, hora: "09:00" }, { erro: "Nenhuma dessas visitas está às 07:00" }),
  T("não confere", "coloca o zeca na visita da padaria pão quente", { cliente: "padaria pão quente", tecnico: "zeca" }, { erro: "Nenhum técnico ativo encontrado" }),
  R("não confere", "remarca o santa clara pra amanhã às 9h", { cliente: "santa clara", data: QUA, hora: "09:00" }, { erro: "já está marcada para 16/12 às 09:00" }),

  /* escritas depois do primeiro acerto, sem olhar o código: a primeira medição destas 26 deu 12 */
  R("voz", "a gente não consegue ir no santa clara amanhã marca para segunda às dez", { cliente: "santa clara", visita: QUA, data: SEG, hora: "10:00" }, { os: "OS-301", quando: "21/12 às 10:00", quem: RAFAEL }),
  R("voz", "reagenda a limpeza do sabor da serra para sexta de manhã às nove", { cliente: "sabor da serra", servico: "limpeza", data: SEX, hora: "09:00" }, { os: "OS-305", quando: "18/12 às 09:00", quem: ANA }),
  R("voz", "o cliente da padaria pão quente só pode na sexta às quatro da tarde", { cliente: "padaria pão quente", data: SEX, hora: "16:00" }, { os: "OS-302", quando: "18/12 às 16:00", quem: RAFAEL }),
  T("voz", "o bruno vai no lugar da ana no sabor da serra", { cliente: "sabor da serra", sai: "ana", tecnico: "bruno" }, { os: "OS-305", quem: BRUNO }),
  T("voz", "a ana vai cobrir o rafael na padaria pão quente", { cliente: "padaria pão quente", sai: "rafael", tecnico: "ana" }, { os: "OS-302", quem: ANA }),
  T("voz", "quero o bruno no santa clara amanhã e não o rafael", { cliente: "santa clara", visita: QUA, sai: "rafael", tecnico: "bruno" }, { os: "OS-301", quem: BRUNO }),
  R("voz", "a visita do santa clara vai ser sexta às nove", { cliente: "santa clara", data: SEX, hora: "09:00" }, { os: "OS-301", quando: "18/12 às 09:00", quem: RAFAEL }),
  R("abreviação", "301 remarcar 18/12 9h", { os: "301", data: SEX, hora: "09:00" }, { os: "OS-301", quando: "18/12 às 09:00", quem: RAFAEL }),
  R("abreviação", "os-305 -> qui 15h", { os: "os-305", data: QUI, hora: "15:00" }, { os: "OS-305", quando: "17/12 às 15:00", quem: ANA }),
  R("abreviação", "sta clara dia 18 9h, nao amanha", { cliente: "sta clara", visita: QUA, data: SEX, hora: "09:00" }, { os: "OS-301", quando: "18/12 às 09:00", quem: RAFAEL }),
  T("abreviação", "os 302 bruno no lugar do rafael", { os: "302", sai: "rafael", tecnico: "bruno" }, { os: "OS-302", quem: BRUNO }),
  T("abreviação", "tec da 305 agora é bruno", { os: "305", tecnico: "bruno" }, { os: "OS-305", quem: BRUNO }),
  R("erro de digitação", "remaca a padaria pao quente p sexta 10h", { cliente: "padaria pao quente", data: SEX, hora: "10:00" }, { os: "OS-302", quando: "18/12 às 10:00", quem: RAFAEL }),
  R("erro de digitação", "troca o horario do sabr da serra pra 14h", { cliente: "sabr da serra", hora: "14:00" }, { os: "OS-305", quando: "16/12 às 14:00", quem: ANA }),
  T("erro de digitação", "troca o rafel pelo bruno na padaria pão qunte", { cliente: "padaria pão qunte", sai: "rafel", tecnico: "bruno" }, { os: "OS-302", quem: BRUNO }),
  T("erro de digitação", "bota a ana no santaclara", { cliente: "santaclara", tecnico: "ana" }, { os: "OS-301", quem: ANA }),
  R("termo comum", "segura o santa clara pra sexta mesma hora", { cliente: "santa clara", data: SEX }, { os: "OS-301", quando: "18/12 às 09:00", quem: RAFAEL, aviso: MANTEM }),
  R("termo comum", "desce a padaria pão quente pra segunda 8h", { cliente: "padaria pão quente", data: SEG, hora: "08:00" }, { os: "OS-302", quando: "21/12 às 08:00", quem: RAFAEL }),
  R("termo comum", "leva a cantina da escola horizonte pra segunda 9h", { cliente: "escola horizonte", servico: "cantina", data: SEG, hora: "09:00" }, { os: "OS-303", quando: "21/12 às 09:00", quem: ANA }),
  R("termo comum", "o atendimento do santa clara agora é às 15h", { cliente: "santa clara", hora: "15:00" }, { os: "OS-301", quando: "16/12 às 15:00", quem: RAFAEL }),
  T("termo comum", "o encarregado do serviço da padaria pão quente vai ser a ana", { cliente: "padaria pão quente", tecnico: "ana" }, { os: "OS-302", quem: ANA }),
  T("termo comum", "escala o bruno pro santa clara no lugar do rafael", { cliente: "santa clara", sai: "rafael", tecnico: "bruno" }, { os: "OS-301", quem: BRUNO }),
  R("termo comum", "inverte: santa clara vai pra quinta 9h", { cliente: "santa clara", data: QUI, hora: "09:00" }, { os: "OS-301", quando: "17/12 às 09:00", quem: RAFAEL }),
  R("parecidos", "remarca a escola pra segunda 8h", { cliente: "escola", data: SEG, hora: "08:00" }, { escolher: "visita", opcoes: ["OS-304", "OS-303"] }),
  R("não confere", "remarca a manutenção da caldeira do santa clara pra sexta 9h", { cliente: "santa clara", servico: "manutenção da caldeira", data: SEX, hora: "09:00" }, { os: "OS-301", quando: "18/12 às 09:00", quem: RAFAEL, aviso: "O serviço dito não confere" }),
  T("não confere", "põe o bruno na visita da carla no santa clara", { cliente: "santa clara", sai: "carla", tecnico: "bruno" }, { erro: "Nenhuma dessas visitas é de" }),

  /* segunda leva, também sem olhar o código: a primeira medição destas 20 deu 10; daí saiu a regra sem lista de verbos */
  R("voz", "a padaria pão quente ligou e quer sexta às onze", { cliente: "padaria pão quente", data: SEX, hora: "11:00" }, { os: "OS-302", quando: "18/12 às 11:00", quem: RAFAEL }),
  R("voz", "faz o sabor da serra na quinta às oito em vez de amanhã", { cliente: "sabor da serra", visita: QUA, data: QUI, hora: "08:00" }, { os: "OS-305", quando: "17/12 às 08:00", quem: ANA }),
  R("voz", "não deu para atender o santa clara amanhã vamos na segunda às nove", { cliente: "santa clara", visita: QUA, data: SEG, hora: "09:00" }, { os: "OS-301", quando: "21/12 às 09:00", quem: RAFAEL }),
  T("voz", "o rafael está doente quem assume a padaria pão quente é o bruno", { cliente: "padaria pão quente", sai: "rafael", tecnico: "bruno" }, { os: "OS-302", quem: BRUNO }),
  T("voz", "designa a ana para o santa clara", { cliente: "santa clara", tecnico: "ana" }, { os: "OS-301", quem: ANA }),
  R("abreviação", "horizonte sala 1: qui 10h", { cliente: "horizonte", servico: "sala 1", data: QUI, hora: "10:00" }, { os: "OS-304", quando: "17/12 às 10:00", quem: RAFAEL }),
  R("abreviação", "os 303 p seg msm hr", { os: "303", data: SEG }, { os: "OS-303", quando: "21/12 às 08:00", quem: ANA, aviso: MANTEM }),
  T("abreviação", "301: rafael -> bruno", { os: "301", sai: "rafael", tecnico: "bruno" }, { os: "OS-301", quem: BRUNO }),
  T("abreviação", "subst. ana por bruno no sabor da serra", { cliente: "sabor da serra", sai: "ana", tecnico: "bruno" }, { os: "OS-305", quem: BRUNO }),
  R("erro de digitação", "remracar sata clara pra sexta 9h", { cliente: "sata clara", data: SEX, hora: "09:00" }, { os: "OS-301", quando: "18/12 às 09:00", quem: RAFAEL }),
  R("erro de digitação", "pssa a padaria pão quente pra segnda 9h", { cliente: "padaria pão quente", data: SEG, hora: "09:00" }, { os: "OS-302", quando: "21/12 às 09:00", quem: RAFAEL }),
  T("erro de digitação", "troaca o rafael pela ana no sta clara", { cliente: "sta clara", sai: "rafael", tecnico: "ana" }, { os: "OS-301", quem: ANA }),
  R("termo comum", "dá uma segurada no santa clara, vai só na sexta 9h", { cliente: "santa clara", data: SEX, hora: "09:00" }, { os: "OS-301", quando: "18/12 às 09:00", quem: RAFAEL }),
  R("termo comum", "adianta a padaria pão quente pra amanhã 15h", { cliente: "padaria pão quente", data: QUA, hora: "15:00" }, { os: "OS-302", quando: "16/12 às 15:00", quem: RAFAEL }),
  R("termo comum", "chuta o sabor da serra pra semana que vem, terça 9h", { cliente: "sabor da serra", data: TER, hora: "09:00" }, { os: "OS-305", quando: "22/12 às 09:00", quem: ANA }),
  T("termo comum", "manda a ana na padaria pão quente em vez do rafael", { cliente: "padaria pão quente", sai: "rafael", tecnico: "ana" }, { os: "OS-302", quem: ANA }),
  T("termo comum", "o santa clara fica com o bruno", { cliente: "santa clara", tecnico: "bruno" }, { os: "OS-301", quem: BRUNO }),
  T("termo comum", "passa o serviço do santa clara pra ana", { cliente: "santa clara", tecnico: "ana" }, { os: "OS-301", quem: ANA }),
  R("parecidos", "joga a escola horizonte do dia 18 pra segunda 8h", { cliente: "escola horizonte", visita: SEX, data: SEG, hora: "08:00" }, { os: "OS-303", quando: "21/12 às 08:00", quem: ANA }),
  R("não confere", "remarca a visita do bruno no santa clara pra sexta 9h", { cliente: "santa clara", sai: "bruno", data: SEX, hora: "09:00" }, { erro: "Nenhuma dessas visitas é de" }),

  /* terceira leva, com a regra já pronta: a primeira medição destas 20 deu 19 */
  R("voz", "avisaram do santa clara que amanhã não dá então vamos na quinta às nove", { cliente: "santa clara", visita: QUA, data: QUI, hora: "09:00" }, { os: "OS-301", quando: "17/12 às 09:00", quem: RAFAEL }),
  R("voz", "a cantina da escola horizonte precisa ser na segunda oito e meia", { cliente: "escola horizonte", servico: "cantina", data: SEG, hora: "08:30" }, { os: "OS-303", quando: "21/12 às 08:30", quem: ANA }),
  R("voz", "ó o sabor da serra vai ter que ficar para quinta de tarde às duas", { cliente: "sabor da serra", data: QUI, hora: "14:00" }, { os: "OS-305", quando: "17/12 às 14:00", quem: ANA }),
  T("voz", "o rafael não vai mais na padaria pão quente quem vai é a ana", { cliente: "padaria pão quente", sai: "rafael", tecnico: "ana" }, { os: "OS-302", quem: ANA }),
  T("voz", "a visita do santa clara agora é do bruno", { cliente: "santa clara", tecnico: "bruno" }, { os: "OS-301", quem: BRUNO }),
  R("abreviação", "s. clara 18/12 10h", { cliente: "s. clara", data: SEX, hora: "10:00" }, { os: "OS-301", quando: "18/12 às 10:00", quem: RAFAEL }),
  R("abreviação", "pao quente sex 8h30 ok", { cliente: "pao quente", data: SEX, hora: "08:30" }, { os: "OS-302", quando: "18/12 às 08:30", quem: RAFAEL }),
  T("abreviação", "302 c/ ana", { os: "302", tecnico: "ana" }, { os: "OS-302", quem: ANA }),
  T("abreviação", "os 305 tec bruno", { os: "305", tecnico: "bruno" }, { os: "OS-305", quem: BRUNO }),
  R("erro de digitação", "mudr sabor da sera pra qinta 15h", { cliente: "sabor da sera", data: QUI, hora: "15:00" }, { os: "OS-305", quando: "17/12 às 15:00", quem: ANA }),
  R("erro de digitação", "reagenda padria pao quente sexta 14h", { cliente: "padria pao quente", data: SEX, hora: "14:00" }, { os: "OS-302", quando: "18/12 às 14:00", quem: RAFAEL }),
  T("erro de digitação", "colca o bruno no sta clara no lugr do rafael", { cliente: "sta clara", sai: "rafael", tecnico: "bruno" }, { os: "OS-301", quem: BRUNO }),
  R("termo comum", "dá pra encaixar o santa clara na sexta 9h, faz isso", { cliente: "santa clara", data: SEX, hora: "09:00" }, { os: "OS-301", quando: "18/12 às 09:00", quem: RAFAEL }),
  R("termo comum", "posterga a padaria pão quente pra segunda 14h", { cliente: "padaria pão quente", data: SEG, hora: "14:00" }, { os: "OS-302", quando: "21/12 às 14:00", quem: RAFAEL }),
  R("termo comum", "pode mudar o sabor da serra pra amanhã 15h?", { cliente: "sabor da serra", data: QUA, hora: "15:00" }, { os: "OS-305", quando: "16/12 às 15:00", quem: ANA }),
  T("termo comum", "dá pra botar a ana no santa clara?", { cliente: "santa clara", tecnico: "ana" }, { os: "OS-301", quem: ANA }),
  T("termo comum", "rafael furou, bruno assume a padaria pão quente", { cliente: "padaria pão quente", sai: "rafael", tecnico: "bruno" }, { os: "OS-302", quem: BRUNO }),
  R("parecidos", "escola horizonte fica pra segunda 10h", { cliente: "escola horizonte", data: SEG, hora: "10:00" }, { escolher: "visita", opcoes: ["OS-304", "OS-303"] }),
  R("não confere", "passa o santa clara de sexta pra segunda 9h", { cliente: "santa clara", visita: SEX, data: SEG, hora: "09:00" }, { erro: "não tem visita em 18/12" }),
  T("não confere", "a os 301 da padaria pão quente vai com a ana", { os: "301", cliente: "padaria pão quente", tecnico: "ana" }, { erro: "A OS-301 é de" }),
];

export async function semearFrasesVisita(prisma: any, o: { chaveEmail: string }) {
  await semearFecharOs(prisma, o);
  await prisma.tecnico.createMany({ data: [
    { id: "t-bruno", empresaId: "e1", nome: BRUNO, cpf: "3", telefone: "3", email: "bruno@gelobom.exemplo" }, { id: "t-md", empresaId: "e1", nome: "Marcos Dias", cpf: "4", telefone: "4", email: "md@gelobom.exemplo" },
    { id: "t-mv", empresaId: "e1", nome: "Marcos Vieira", cpf: "5", telefone: "5", email: "mv@gelobom.exemplo" }, { id: "t-x", empresaId: "e2", nome: "Zeca SIGILOSO", cpf: "6", telefone: "6", email: "z@x.exemplo" },
  ] });
  for (const id of ["t-rafael", "t-ana", "t-bruno", "t-md", "t-mv"]) await prisma.tecnico.update({ where: { id }, data: { competencias: { connect: [{ id: "to-cor" }, { id: "to-pre" }] } } });
  for (const [id, nome, nomeFantasia, cpfCnpj] of [
    ["c-ser", "Restaurante Sabor da Serra Ltda", "Sabor da Serra", "44555666000181"], ["c-vid", "Clínica Vida Plena Ltda", "Vida Plena", "88999000000181"], ["c-aca", "Academia Corpo Ativo", null, "12312312000181"],
    ["c-jar", "Condomínio Jardim Azul", null, "32132132000181"], ["c-hot", "Hotel Bela Vista", null, "45645645000181"],
  ] as const) await prisma.cliente.create({ data: { id, empresaId: "e1", nome, nomeFantasia, cpfCnpj, unidades: { create: [{ id: `un-${id}`, empresaId: "e1", nome: "Sede" }] } } });
  const os = (id: string, cliente: string, descricao: string, visitas: string[], tecnico = "t-rafael", dados: Record<string, unknown> = {}) => novaOs(prisma, { id, cliente, descricao, visitas, tecnico, dados });
  await os("os-301", "c-hsc", "Split da UTI sem gelar", ["2026-12-16T09:00"]);
  await os("os-302", "c-pao", "Câmara fria não segura a temperatura", ["2026-12-17T14:00"]);
  await os("os-303", "c-esc", "Preventiva da cantina", ["2026-12-18T08:00"], "t-ana");
  await os("os-304", "c-esc", "Split da sala 1 pingando", ["2026-12-16T14:00"]);
  await os("os-305", "c-ser", "Limpeza do cassete do salão", ["2026-12-16T10:30"], "t-ana");
  await os("os-306", "c-vid", "Preventiva do consultório", ["2026-12-16T08:00", "2026-12-21T08:00"]);
  await os("os-307", "c-bp1", "Carga de fluido", ["2026-12-17T09:00"], "t-ana");
  await os("os-308", "c-bp2", "Retorno marcado", ["2026-12-18T09:00"], "t-ana");
  await os("os-309", "c-aca", "Limpeza dos splits", ["2026-12-17T08:00"], "t-ana");
  await os("os-310", "c-jar", "Instalação na portaria", ["2026-12-17T10:00"], "t-ana");
  await os("os-311", "c-hot", "Manutenção feita", ["2026-12-10T10:00"], "t-ana", { status: "CONCLUIDA" });
  await prisma.atividadeOs.update({ where: { id: "os-309-v1" }, data: { semHorario: true } });
  await prisma.atividadeOs.updateMany({ where: { ordemServicoId: "os-311" }, data: { status: "CONCLUIDA" } });
  await prisma.atividadeTecnico.createMany({ data: [{ atividadeId: "os-310-v1", tecnicoId: "t-rafael" }] });
}
