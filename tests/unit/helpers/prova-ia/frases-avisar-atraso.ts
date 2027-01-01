/**
 * Avisar o cliente do atraso: as frases da prova (tests/unit/frivo-ia-avisar-atraso-frases-pg), do jeito que o escritório
 * e o técnico falam. Empresa, clientes e pessoas fictícios. "Agora" é terça-feira, 15/12/2026, 10:00.
 *
 * `dito` é o que um modelo copiaria da fala, SEM corrigir (a prova confere que cada trecho está na frase, com o erro
 * junto). As horas e os minutos são a conta do modelo. `certo` é o cartão (a OS, a previsão, para quem) ou a pergunta.
 */
import { novaOs, semearFecharOs } from "./semente-fechar-os";

export type Jeito = "voz" | "abreviação" | "erro de digitação" | "termo comum" | "parecidos" | "falta algo" | "não confere";
export interface Dito { os?: string; cliente?: string; servico?: string; visita?: string; visitaHora?: string; tecnico?: string; chegada?: string; atraso?: number; daqui?: number; motivo?: string }
/** `previsao`: a hora de chegada no cartão; `mensagem`: um trecho que a mensagem ao cliente tem de trazer */
export interface CartaoCerto { os: string; previsao: string; para: string; mensagem?: string }
export type Certo = CartaoCerto | { escolher: string; opcoes: string[] } | { faltando: string } | { erro: string };
export interface Frase { jeito: Jeito; fala: string; dito: Dito; certo: Certo }
const A = (jeito: Jeito, fala: string, dito: Dito, certo: Certo): Frase => ({ jeito, fala, dito, certo });

const HSC = "manutencao@santaclara.exemplo, diretoria@santaclara.exemplo", PAO = "contato@paoquente.exemplo", SER = "gerencia@sabordaserra.exemplo", VID = "recepcao@vidaplena.exemplo";
const BP1 = "loja1@bompreco.exemplo", BP2 = "loja2@bompreco.exemplo", ACA = "contato@corpoativo.exemplo";
const PREVISAO = "a nova previsão de chegada";

export const FRASES_ATRASO: Frase[] = [
  /* voz */
  A("voz", "avisa o santa clara que a gente vai atrasar quarenta minutos", { cliente: "santa clara", atraso: 40 }, { os: "OS-401", previsao: "11:40", para: HSC }),
  A("voz", "fala para a padaria pão quente que só chegamos às onze e meia", { cliente: "padaria pão quente", chegada: "11:30" }, { os: "OS-402", previsao: "11:30", para: PAO }),
  A("voz", "manda um aviso para o sabor da serra que a ana vai chegar às três da tarde", { cliente: "sabor da serra", tecnico: "ana", chegada: "15:00" }, { os: "OS-403", previsao: "15:00", para: SER }),
  A("voz", "o rafael está preso no trânsito avisa o hospital santa clara que ele chega meio dia", { cliente: "hospital santa clara", tecnico: "rafael", chegada: "12:00" }, { os: "OS-401", previsao: "12:00", para: HSC }),
  A("voz", "avisa o cliente da quatrocentos e três que vamos atrasar uma hora", { os: "403", atraso: 60 }, { os: "OS-403", previsao: "15:00", para: SER }),
  A("voz", "informa o mercado bom preço filial que a visita das três vai começar às quatro", { cliente: "mercado bom preço filial", visitaHora: "15:00", chegada: "16:00" }, { os: "OS-406", previsao: "16:00", para: BP2 }),
  A("voz", "diz para a padaria que chegamos daqui a cinquenta minutos", { cliente: "padaria", daqui: 50 }, { os: "OS-402", previsao: "10:50", para: PAO }),
  A("voz", "avisa a clínica vida plena que a visita da tarde das quatro vai atrasar meia hora", { cliente: "clínica vida plena", visitaHora: "16:00", atraso: 30 }, { os: "OS-404", previsao: "16:30", para: VID }),
  A("voz", "comunica o atraso ao restaurante sabor da serra a previsão agora é quinze e vinte", { cliente: "restaurante sabor da serra", chegada: "15:20" }, { os: "OS-403", previsao: "15:20", para: SER }),
  A("voz", "avisa a academia corpo ativo que vamos chegar às duas da tarde", { cliente: "academia corpo ativo", chegada: "14:00" }, { os: "OS-407", previsao: "14:00", para: ACA }),

  /* abreviação */
  A("abreviação", "avisa OS-401 atraso 30min", { os: "OS-401", atraso: 30 }, { os: "OS-401", previsao: "11:30", para: HSC }),
  A("abreviação", "avisa cliente os 402 chegada 11h15", { os: "402", chegada: "11:15" }, { os: "OS-402", previsao: "11:15", para: PAO }),
  A("abreviação", "avisar hosp sta clara q vai atrasar 1h", { cliente: "hosp sta clara", atraso: 60 }, { os: "OS-401", previsao: "12:00", para: HSC }),
  A("abreviação", "manda msg p/ sabor da serra, atraso de 20 min", { cliente: "sabor da serra", atraso: 20 }, { os: "OS-403", previsao: "14:20", para: SER }),
  A("abreviação", "avisa pão quente previsão 11h", { cliente: "pão quente", chegada: "11:00" }, { os: "OS-402", previsao: "11:00", para: PAO }),
  A("abreviação", "os403 atrasou 45 min avisa o cliente", { os: "os403", atraso: 45 }, { os: "OS-403", previsao: "14:45", para: SER }),
  A("abreviação", "fala c/ o bom preço filial q chega 15h40", { cliente: "bom preço filial", chegada: "15:40" }, { os: "OS-406", previsao: "15:40", para: BP2 }),
  A("abreviação", "avisa vida plena visita 13h atraso 15 min", { cliente: "vida plena", visitaHora: "13:00", atraso: 15 }, { os: "OS-404", previsao: "13:15", para: VID }),

  /* erro de digitação */
  A("erro de digitação", "avisa o santa clra que vamos atrazar 40 min", { cliente: "santa clra", atraso: 40 }, { os: "OS-401", previsao: "11:40", para: HSC }),
  A("erro de digitação", "avisa a padria pao quente que chegamos 11:30", { cliente: "padria pao quente", chegada: "11:30" }, { os: "OS-402", previsao: "11:30", para: PAO }),
  A("erro de digitação", "fala pro sabor da sera que a ana ta atrasada chega 15h", { cliente: "sabor da sera", tecnico: "ana", chegada: "15:00" }, { os: "OS-403", previsao: "15:00", para: SER }),
  A("erro de digitação", "aviza o mercado bom preso filial q vamos demorar mais 30 min", { cliente: "mercado bom preso filial", atraso: 30 }, { os: "OS-406", previsao: "15:30", para: BP2 }),
  A("erro de digitação", "manda avizo de atrazo pra academia corpo atvo chegada 13h", { cliente: "academia corpo atvo", chegada: "13:00" }, { os: "OS-407", previsao: "13:00", para: ACA }),
  A("erro de digitação", "avisa restaurnte sabor da serra que o tecnico atrasou 1 hora", { cliente: "restaurnte sabor da serra", atraso: 60 }, { os: "OS-403", previsao: "15:00", para: SER }),

  /* termo comum */
  A("termo comum", "avisa o pessoal do hospital que a gente só consegue chegar meio-dia e meia", { cliente: "hospital", chegada: "12:30" }, { os: "OS-401", previsao: "12:30", para: HSC }),
  A("termo comum", "pede desculpa pro sabor da serra e fala que vamos atrasar meia hora", { cliente: "sabor da serra", atraso: 30 }, { os: "OS-403", previsao: "14:30", para: SER }),
  A("termo comum", "estourou o horário na outra obra, avisa a padaria que o rafael chega 11h20", { cliente: "padaria", tecnico: "rafael", chegada: "11:20" }, { os: "OS-402", previsao: "11:20", para: PAO }),
  A("termo comum", "avisa o santa clara que atrasamos 40 minutos por causa do trânsito, pode dizer o motivo", { cliente: "santa clara", atraso: 40, motivo: "trânsito" }, { os: "OS-401", previsao: "11:40", para: HSC, mensagem: "Motivo: trânsito" }),
  A("termo comum", "manda e-mail pro cliente da 406 falando que o técnico chega mais tarde, umas 16h30", { os: "406", chegada: "16:30" }, { os: "OS-406", previsao: "16:30", para: BP2 }),
  A("termo comum", "dá um toque no mercado bom preço filial que a visita vai atrasar 1h30", { cliente: "mercado bom preço filial", atraso: 90 }, { os: "OS-406", previsao: "16:30", para: BP2 }),
  A("termo comum", "deixa a padaria avisada que a gente chega em 1 hora", { cliente: "padaria", daqui: 60 }, { os: "OS-402", previsao: "11:00", para: PAO }),
  A("termo comum", "a visita das duas vai furar o horário, avisa o cliente que chegamos 14h40", { visitaHora: "14:00", chegada: "14:40" }, { os: "OS-403", previsao: "14:40", para: SER }),
  A("termo comum", "pode avisar a vida plena que o rafael atrasa 25 minutos na das 13h?", { cliente: "vida plena", tecnico: "rafael", visitaHora: "13:00", atraso: 25 }, { os: "OS-404", previsao: "13:25", para: VID }),

  /* parecidos */
  A("parecidos", "avisa a vida plena que vamos atrasar 20 minutos", { cliente: "vida plena", atraso: 20 }, { escolher: "visita", opcoes: ["OS-404", "OS-404"] }),
  A("parecidos", "avisa o bom preço que a gente chega 16h", { cliente: "bom preço", chegada: "16:00" }, { escolher: "cliente", opcoes: ["Mercado Bom Preço", "Mercado Bom Preço Filial"] }),
  A("parecidos", "avisa a clínica vida plena que a ana vai atrasar 30 minutos", { cliente: "clínica vida plena", tecnico: "ana", atraso: 30 }, { os: "OS-404", previsao: "16:30", para: VID }),
  A("parecidos", "avisa a OS 404 que atrasamos 10 min", { os: "404", atraso: 10 }, { escolher: "visita", opcoes: ["15/12 às 13:00", "15/12 às 16:00"] }),
  A("parecidos", "o rafael vai atrasar 15 minutos, avisa o cliente", { tecnico: "rafael", atraso: 15 }, { escolher: "visita", opcoes: ["OS-401", "OS-402", "OS-404", "OS-407", "OS-412"] }),

  /* falta algo */
  A("falta algo", "avisa o santa clara que vamos atrasar", { cliente: "santa clara" }, { faltando: PREVISAO }),
  A("falta algo", "avisa a padaria do atraso", { cliente: "padaria" }, { faltando: PREVISAO }),
  A("falta algo", "avisa o cliente que vamos atrasar 30 minutos", { atraso: 30 }, { faltando: "de que visita é o atraso" }),
  A("falta algo", "avisa a academia corpo ativo que atrasamos 30 minutos", { cliente: "academia corpo ativo", atraso: 30 }, { faltando: "a nova hora de chegada (a visita não tem hora marcada)" }),
  A("falta algo", "manda aviso de atraso", {}, { faltando: "de que visita é o atraso" }),
  A("falta algo", "avisa o sabor da serra que atrasamos 30 minutos e chegamos às 15h", { cliente: "sabor da serra", atraso: 30, chegada: "15:00" }, { faltando: `${PREVISAO}: as horas ditas não conferem (15:00 ou 14:30)` }),
  A("falta algo", "avisa a padaria que chegamos às 9h", { cliente: "padaria", chegada: "09:00" }, { erro: "não é depois da hora marcada" }),

  /* não confere */
  A("não confere", "avisa o sabor da serra que chegamos às 13h30", { cliente: "sabor da serra", chegada: "13:30" }, { erro: "A previsão de 13:30 não é depois da hora marcada, 14:00." }),
  A("não confere", "avisa a escola horizonte que atrasamos 30 min", { cliente: "escola horizonte", atraso: 30 }, { erro: "O aviso não sai" }),
  A("não confere", "avisa o jardim azul que vamos atrasar 20 minutos", { cliente: "jardim azul", atraso: 20 }, { erro: "não tem visita em 15/12" }),
  A("não confere", "avisa o hotel bela vista que atrasamos 15 minutos", { cliente: "hotel bela vista", atraso: 15 }, { erro: "não tem visita por fazer" }),
  A("não confere", "avisa a 401 da padaria que chegamos 11h40", { os: "401", cliente: "padaria", chegada: "11:40" }, { erro: "é de Santa Clara" }),
  A("não confere", "avisa a OS 999 que vamos atrasar 15 min", { os: "999", atraso: 15 }, { erro: "999" }),
  A("não confere", "avisa a oficina do zeca que vamos atrasar 15 min", { cliente: "oficina do zeca", atraso: 15 }, { erro: "zeca" }),
  A("não confere", "avisa o santa clara que a ana vai atrasar 20 minutos", { cliente: "santa clara", tecnico: "ana", atraso: 20 }, { erro: "Nenhuma dessas visitas é de" }),
  A("não confere", "avisa a OS 408 que atrasamos 30 min", { os: "408", atraso: 30 }, { erro: "16/12 às 10:00" }),
  A("não confere", "avisa a condomínio solar que a visita vai atrasar 30 min", { cliente: "condomínio solar", atraso: 30 }, { erro: "já começou" }),

  /* leva 2, escrita por quem não viu o código */
  A("voz", "o rafael ficou preso no trânsito manda um recado pro hospital que ele só chega onze e meia", { cliente: "hospital", tecnico: "rafael", chegada: "11:30" }, { os: "OS-401", previsao: "11:30", para: HSC }),
  A("voz", "escreve aí pra padaria que a gente vai demorar quarenta minutos além do combinado", { cliente: "padaria", atraso: 40 }, { os: "OS-402", previsao: "11:10", para: PAO }),
  A("voz", "dá pra você falar com o restaurante sabor da serra que a ana vai chegar lá pelas três da tarde", { cliente: "restaurante sabor da serra", tecnico: "ana", chegada: "15:00" }, { os: "OS-403", previsao: "15:00", para: SER }),
  A("voz", "ó a vida plena das treze horas vai ficar pra uma e quarenta comunica eles por favor", { cliente: "vida plena", visitaHora: "13:00", chegada: "13:40" }, { os: "OS-404", previsao: "13:40", para: VID }),
  A("voz", "fala pra academia que o pneu furou e o rafael aparece lá só às duas da tarde", { cliente: "academia", tecnico: "rafael", chegada: "14:00", motivo: "o pneu furou" }, { os: "OS-407", previsao: "14:00", para: ACA, mensagem: "Motivo: " }),
  A("voz", "preciso que o cliente da ordem quatrocentos e cinco saiba que a ana vai atrasar meia hora", { os: "405", tecnico: "ana", atraso: 30 }, { os: "OS-405", previsao: "12:00", para: BP1 }),
  A("voz", "bom preço filial a visita das três passa pras quatro e quinze manda o aviso", { cliente: "bom preço filial", visitaHora: "15:00", chegada: "16:15" }, { os: "OS-406", previsao: "16:15", para: BP2 }),
  A("voz", "a limpeza do cassete no sabor da serra vai começar com uma hora de atraso deixa o pessoal de lá sabendo", { cliente: "sabor da serra", servico: "limpeza do cassete", atraso: 60 }, { os: "OS-403", previsao: "15:00", para: SER }),
  A("voz", "o santa clara tá esperando a gente às onze mas o rafael chega meio dia e dez manda um email explicando que ele ficou preso em outro atendimento", { cliente: "santa clara", visitaHora: "11:00", tecnico: "rafael", chegada: "12:10", motivo: "ficou preso em outro atendimento" }, { os: "OS-401", previsao: "12:10", para: HSC, mensagem: "Motivo: " }),
  A("voz", "tô saindo agora da oficina chego na padaria em cinquenta minutos passa isso pra eles", { cliente: "padaria", daqui: 50 }, { os: "OS-402", previsao: "10:50", para: PAO }),
  A("voz", "quero que a clínica receba um email dizendo que a ana vai chegar quatro e meia em vez das quatro", { cliente: "clínica", tecnico: "ana", visitaHora: "16:00", chegada: "16:30" }, { os: "OS-404", previsao: "16:30", para: VID }),
  A("voz", "será que você consegue mandar pra academia corpo ativo que daqui a duas horas o técnico tá lá", { cliente: "academia corpo ativo", daqui: 120 }, { os: "OS-407", previsao: "12:00", para: ACA }),
  A("abreviação", "avisa o sta clara q o rafa atrasa 45min", { cliente: "sta clara", tecnico: "rafa", atraso: 45 }, { os: "OS-401", previsao: "11:45", para: HSC }),
  A("abreviação", "os 402 vai dar 11h15, manda msg p/ o cliente pf", { os: "402", chegada: "11:15" }, { os: "OS-402", previsao: "11:15", para: PAO }),
  A("abreviação", "blz, padaria pao quente: 1h de atraso, manda email p eles", { cliente: "padaria pao quente", atraso: 60 }, { os: "OS-402", previsao: "11:30", para: PAO }),
  A("abreviação", "vc manda p vida plena q a ana atrasa 20 min hj?", { cliente: "vida plena", tecnico: "ana", atraso: 20 }, { os: "OS-404", previsao: "16:20", para: VID }),
  A("abreviação", "OS-405 ñ sai 11h30, só 12h20. informa o cli", { os: "OS-405", visitaHora: "11:30", chegada: "12:20" }, { os: "OS-405", previsao: "12:20", para: BP1 }),
  A("abreviação", "rest. sabor da serra, ana chega 14h50, dá um toque neles pfv", { cliente: "rest. sabor da serra", tecnico: "ana", chegada: "14:50" }, { os: "OS-403", previsao: "14:50", para: SER }),
  A("abreviação", "academia hj só às 15h30, rafael tá enrolado. email p/ eles", { cliente: "academia", tecnico: "rafael", chegada: "15:30" }, { os: "OS-407", previsao: "15:30", para: ACA }),
  A("abreviação", "filial do bom preço vai atrasar 1h30, diz p eles q é por causa do trânsito", { cliente: "filial do bom preço", atraso: 90, motivo: "trânsito" }, { os: "OS-406", previsao: "16:30", para: BP2, mensagem: "Motivo: " }),
  A("abreviação", "hosp sta clara: rafael chega em 1h20, comunica aí", { cliente: "hosp sta clara", tecnico: "rafael", daqui: 80 }, { os: "OS-401", previsao: "11:20", para: HSC }),
  A("abreviação", "clin vida plena das 13h foi p/ 14h15, fala c/ eles", { cliente: "clin vida plena", visitaHora: "13:00", chegada: "14:15" }, { os: "OS-404", previsao: "14:15", para: VID }),
  A("abreviação", "tem cm dizer p/ o cliente da os 406 q a gnt chega 15h45?", { os: "406", chegada: "15:45" }, { os: "OS-406", previsao: "15:45", para: BP2 }),
  A("erro de digitação", "avias a padria que o rafael vai atrazar 35 minutos", { cliente: "padria", tecnico: "rafael", atraso: 35 }, { os: "OS-402", previsao: "11:05", para: PAO }),
  A("erro de digitação", "mnada email pro hopsital santa clara, previsao nova 12:30", { cliente: "hopsital santa clara", chegada: "12:30" }, { os: "OS-401", previsao: "12:30", para: HSC }),
  A("erro de digitação", "a ana vai xegar no sabor da sera 15:20, comunika o cliente", { cliente: "sabor da sera", tecnico: "ana", chegada: "15:20" }, { os: "OS-403", previsao: "15:20", para: SER }),
  A("erro de digitação", "o transito ta parado, infroma a vida plna das 13h que o rafel so chega 13:50", { cliente: "vida plna", visitaHora: "13:00", tecnico: "rafel", chegada: "13:50" }, { os: "OS-404", previsao: "13:50", para: VID }),
  A("erro de digitação", "acadmia corpo ativo so vai reeceber o rafael as 16hrs, escrve pra eles", { cliente: "acadmia corpo ativo", tecnico: "rafael", chegada: "16:00" }, { os: "OS-407", previsao: "16:00", para: ACA }),
  A("erro de digitação", "os 405 atrazo de 50 mintuos, fala pro cliete", { os: "405", atraso: 50 }, { os: "OS-405", previsao: "12:20", para: BP1 }),
  A("erro de digitação", "mercado bom preco fillial, a ana vai atrazar 25 min, dispara um emial la", { cliente: "mercado bom preco fillial", tecnico: "ana", atraso: 25 }, { os: "OS-406", previsao: "15:25", para: BP2 }),
  A("erro de digitação", "da pra dexar a clinca vida plena sabendo que as 16h virou 17h10?", { cliente: "clinca vida plena", visitaHora: "16:00", chegada: "17:10" }, { os: "OS-404", previsao: "17:10", para: VID }),
  A("erro de digitação", "ordme 402 so vai ser atendida 11:40, notifca o cliente", { os: "402", chegada: "11:40" }, { os: "OS-402", previsao: "11:40", para: PAO }),
  A("erro de digitação", "o hospial tem que saber que chegamso la daqui 90 mintos", { cliente: "hospial", daqui: 90 }, { os: "OS-401", previsao: "11:30", para: HSC }),
  A("erro de digitação", "manda e-mail falnado que deu problema no carro, ana chega 14:35 no restaraunte sabor da serra e nao as 14h", { cliente: "restaraunte sabor da serra", visitaHora: "14:00", tecnico: "ana", chegada: "14:35", motivo: "deu problema no carro" }, { os: "OS-403", previsao: "14:35", para: SER, mensagem: "Motivo: " }),
  A("termo comum", "O rapaz do ar vai se atrasar uns 30 minutos no Hospital Santa Clara, deixa eles cientes.", { cliente: "Hospital Santa Clara", atraso: 30 }, { os: "OS-401", previsao: "11:30", para: HSC }),
  A("termo comum", "Segura o pessoal da padaria: o conserto da câmara fria só começa 11h20.", { cliente: "padaria", servico: "conserto da câmara fria", chegada: "11:20" }, { os: "OS-402", previsao: "11:20", para: PAO }),
  A("termo comum", "O chamado 403 foi empurrado pra 16h, passa um e-mail pro cliente.", { os: "403", chegada: "16:00" }, { os: "OS-403", previsao: "16:00", para: SER }),
  A("termo comum", "A manutenção da Clínica Vida Plena com o Rafael vai atrasar 55 minutos. Tem como mandar uma satisfação pra eles?", { cliente: "Clínica Vida Plena", servico: "manutenção", tecnico: "Rafael", atraso: 55 }, { os: "OS-404", previsao: "13:55", para: VID }),
  A("termo comum", "A lavagem dos ares da academia vai ficar pra 17h, manda um recadinho lá.", { cliente: "academia", servico: "lavagem dos ares", chegada: "17:00" }, { os: "OS-407", previsao: "17:00", para: ACA }),
  A("termo comum", "É pra botar gás na OS 405, mas a Ana não dá conta de estar lá 11h30, só 13h. Dá um alô pro dono.", { os: "405", servico: "botar gás", tecnico: "Ana", visitaHora: "11:30", chegada: "13:00" }, { os: "OS-405", previsao: "13:00", para: BP1 }),
  A("termo comum", "Pede desculpa pra turma da filial do Bom Preço, o retorno de hoje vai sair com 40 min de atraso.", { cliente: "filial do Bom Preço", servico: "retorno", atraso: 40 }, { os: "OS-406", previsao: "15:40", para: BP2 }),
  A("termo comum", "Minha técnica teve que passar no depósito pegar peça. O Sabor da Serra precisa saber que ela encosta lá 15h10.", { cliente: "Sabor da Serra", chegada: "15:10" }, { os: "OS-403", previsao: "15:10", para: SER }),
  A("termo comum", "Não vai rolar chegar no Hospital às 11h. Em 1 hora e 45 a gente tá lá, justifica com eles dizendo que a peça não chegou.", { cliente: "Hospital", visitaHora: "11:00", daqui: 105, motivo: "a peça não chegou" }, { os: "OS-401", previsao: "11:45", para: HSC, mensagem: "Motivo: " }),
  A("termo comum", "Vida Plena, horário das 16h: a chegada passou pra 16h40, comunica a recepção.", { cliente: "Vida Plena", visitaHora: "16:00", chegada: "16:40" }, { os: "OS-404", previsao: "16:40", para: VID }),
  A("termo comum", "Quem tá esperando o conserto da geladeira grande na Pão Quente merece uma satisfação: o Rafael chega daqui a uma hora.", { cliente: "Pão Quente", servico: "conserto da geladeira grande", tecnico: "Rafael", daqui: 60 }, { os: "OS-402", previsao: "11:00", para: PAO }),
  A("falta algo", "avisa a padaria que o rafael vai atrasar", { cliente: "padaria", tecnico: "rafael" }, { faltando: PREVISAO }),
  A("falta algo", "prepara um email pro hospital dizendo que a gente não chega no horário", { cliente: "hospital" }, { faltando: PREVISAO }),
  A("falta algo", "Sabor da Serra vai ter que esperar mais um pouco hoje, comunica eles?", { cliente: "Sabor da Serra" }, { faltando: PREVISAO }),
  A("falta algo", "vamos atrasar 40 minutos, manda um e-mail pro cliente", { atraso: 40 }, { faltando: "de que visita é o atraso" }),
  A("falta algo", "diz pro cliente que a gente só chega 15h30 por causa da chuva", { chegada: "15:30", motivo: "chuva" }, { faltando: "de que visita é o atraso" }),

  /* leva 3, escrita por quem não viu o código, depois da regra nova */
  A("voz", "o carro da ana não quer pegar e ela só consegue estar no restaurante às três e vinte passa pra eles o novo horário", { cliente: "restaurante", tecnico: "ana", chegada: "15:20" }, { os: "OS-403", previsao: "15:20", para: SER }),
  A("voz", "hospital santa clara novo horário meio dia faz o email", { cliente: "hospital santa clara", chegada: "12:00" }, { os: "OS-401", previsao: "12:00", para: HSC }),
  A("voz", "queria deixar o dono da padaria avisado a gente encosta lá em uma hora e dez", { cliente: "padaria", daqui: 70 }, { os: "OS-402", previsao: "11:10", para: PAO }),
  A("voz", "sabe a visita das onze e meia então ela só sai meio dia e quarenta e cinco conta isso pro cliente", { visitaHora: "11:30", chegada: "12:45" }, { os: "OS-405", previsao: "12:45", para: BP1 }),
  A("voz", "o cliente da quatrocentos e um precisa receber uma mensagem dizendo que vamos passar cinquenta e cinco minutos da hora", { os: "401", atraso: 55 }, { os: "OS-401", previsao: "11:55", para: HSC }),
  A("voz", "na clínica vida plena o rafael não chega uma hora chega duas e vinte solta um email pra recepção", { cliente: "clínica vida plena", tecnico: "rafael", visitaHora: "13:00", chegada: "14:20" }, { os: "OS-404", previsao: "14:20", para: VID }),
  A("voz", "olha o técnico da academia só se libera no fim da tarde põe aí cinco e meia e manda pra eles", { cliente: "academia", chegada: "17:30" }, { os: "OS-407", previsao: "17:30", para: ACA }),
  A("voz", "faz um favor pra mim redige um email pra filial do mercado bom preço falando que a ana chega três e cinquenta porque acabou a luz no cliente anterior", { cliente: "filial do mercado bom preço", tecnico: "ana", chegada: "15:50", motivo: "acabou a luz no cliente anterior" }, { os: "OS-406", previsao: "15:50", para: BP2, mensagem: "Motivo: " }),
  A("voz", "a ana vai chegar uma hora e quinze atrasada na preventiva da vida plena das quatro o pessoal de lá precisa ser informado", { cliente: "vida plena", servico: "preventiva", tecnico: "ana", visitaHora: "16:00", atraso: 75 }, { os: "OS-404", previsao: "17:15", para: VID }),
  A("voz", "pão quente tá ligando sem parar responde por email que daqui a quarenta e cinco minutos o rafael tá na porta", { cliente: "pão quente", tecnico: "rafael", daqui: 45 }, { os: "OS-402", previsao: "10:45", para: PAO }),
  A("abreviação", "403: nova prev 15h, e-mail p/ cliente", { os: "403", chegada: "15:00" }, { os: "OS-403", previsao: "15:00", para: SER }),
  A("abreviação", "msg p/ academia corpo ativo: chegamos em 3h", { cliente: "academia corpo ativo", daqui: 180 }, { os: "OS-407", previsao: "13:00", para: ACA }),
  A("abreviação", "hj a OS 401 atrasa 1h10, dá p/ mandar um e-mail?", { os: "401", atraso: 70 }, { os: "OS-401", previsao: "12:10", para: HSC }),
  A("abreviação", "pad. pão quente, rafa só 11h45. notifica pfvr", { cliente: "pad. pão quente", tecnico: "rafa", chegada: "11:45" }, { os: "OS-402", previsao: "11:45", para: PAO }),
  A("abreviação", "bom preço filial: era 15h, agr é 15h35. manda e-mail lá", { cliente: "bom preço filial", visitaHora: "15:00", chegada: "15:35" }, { os: "OS-406", previsao: "15:35", para: BP2 }),
  A("abreviação", "cli da 405 tá cobrando, fala q a ana chega 12h", { os: "405", tecnico: "ana", chegada: "12:00" }, { os: "OS-405", previsao: "12:00", para: BP1 }),
  A("abreviação", "v. plena 16h c/ ana: 35min de atraso, passa p/ recepção", { cliente: "v. plena", visitaHora: "16:00", tecnico: "ana", atraso: 35 }, { os: "OS-404", previsao: "16:35", para: VID }),
  A("abreviação", "sab. da serra: ana c/ 1 hr de atraso, explica p/ eles q o fornecedor demorou", { cliente: "sab. da serra", tecnico: "ana", atraso: 60, motivo: "o fornecedor demorou" }, { os: "OS-403", previsao: "15:00", para: SER, mensagem: "Motivo: " }),
  A("abreviação", "sta clara n vai dar 11h, qdo for 11h50 a gnt tá lá, escreve p eles", { cliente: "sta clara", visitaHora: "11:00", chegada: "11:50" }, { os: "OS-401", previsao: "11:50", para: HSC }),
  A("erro de digitação", "esrceve pra acadamia que o rafael chega 13:30", { cliente: "acadamia", tecnico: "rafael", chegada: "13:30" }, { os: "OS-407", previsao: "13:30", para: ACA }),
  A("erro de digitação", "to com 20 minutso de atrazo na OS 406, cominica o cliente", { os: "406", atraso: 20 }, { os: "OS-406", previsao: "15:20", para: BP2 }),
  A("erro de digitação", "padaira pao quente precissa saber, vamso chegar 11:10", { cliente: "padaira pao quente", chegada: "11:10" }, { os: "OS-402", previsao: "11:10", para: PAO }),
  A("erro de digitação", "santa calra vai ser atendido com 1 hora e 20 de atrasso, manad um email", { cliente: "santa calra", atraso: 80 }, { os: "OS-401", previsao: "12:20", para: HSC }),
  A("erro de digitação", "clinica vida pelna, rafael, era 13h e ficou 13h25, envai o aviso", { cliente: "clinica vida pelna", tecnico: "rafael", visitaHora: "13:00", chegada: "13:25" }, { os: "OS-404", previsao: "13:25", para: VID }),
  A("erro de digitação", "pede desclupas pro retaurante sabor da serra, a ana so consege 16:20", { cliente: "retaurante sabor da serra", tecnico: "ana", chegada: "16:20" }, { os: "OS-403", previsao: "16:20", para: SER }),
  A("erro de digitação", "informr o clinte da 405, ana atraza 1h e 15", { os: "405", tecnico: "ana", atraso: 75 }, { os: "OS-405", previsao: "12:45", para: BP1 }),
  A("erro de digitação", "a gente so chega na fillial do bom preco 16:45, ecsreve pra eles que foi o tenporal", { cliente: "fillial do bom preco", chegada: "16:45", motivo: "tenporal" }, { os: "OS-406", previsao: "16:45", para: BP2, mensagem: "Motivo: " }),
  A("erro de digitação", "hosptial reclamando, dis pra eles que o rafael xega la em 1 hora e 15 minutso", { cliente: "hosptial", tecnico: "rafael", daqui: 75 }, { os: "OS-401", previsao: "11:15", para: HSC }),
  A("termo comum", "O menino que vai ver o freezer da padaria só encosta lá meio-dia. Manda um e-mail com a nova hora.", { cliente: "padaria", servico: "ver o freezer", chegada: "12:00" }, { os: "OS-402", previsao: "12:00", para: PAO }),
  A("termo comum", "O ar da UTI do hospital só vai ser visto 12h45. Bota isso num e-mail pra eles.", { cliente: "hospital", servico: "ar da UTI", chegada: "12:45" }, { os: "OS-401", previsao: "12:45", para: HSC }),
  A("termo comum", "Faxina do ar do salão no Sabor da Serra: era 14h, vai ser 15h45, passa por e-mail pra eles.", { cliente: "Sabor da Serra", servico: "Faxina do ar do salão", visitaHora: "14:00", chegada: "15:45" }, { os: "OS-403", previsao: "15:45", para: SER }),
  A("termo comum", "A Ana furou o horário da Vida Plena, vai bater lá só 17h. Dá uma satisfação por e-mail.", { cliente: "Vida Plena", tecnico: "Ana", chegada: "17:00" }, { os: "OS-404", previsao: "17:00", para: VID }),
  A("termo comum", "Recarga de gás da 405 vai sair 45 minutos depois do marcado, faz esse comunicado pro cliente.", { os: "405", servico: "Recarga de gás", atraso: 45 }, { os: "OS-405", previsao: "12:15", para: BP1 }),
  A("termo comum", "O pessoal que pediu a lavagem dos splits, a Academia Corpo Ativo, vai ver a gente só daqui a 4 horas. Põe num e-mail pra eles.", { cliente: "Academia Corpo Ativo", servico: "lavagem dos splits", daqui: 240 }, { os: "OS-407", previsao: "14:00", para: ACA }),
  A("termo comum", "Chamado 406: minha equipe tá presa no trânsito e pisa lá às 16h. Bola um e-mail pro responsável.", { os: "406", chegada: "16:00" }, { os: "OS-406", previsao: "16:00", para: BP2 }),
  A("termo comum", "Revisão do consultório das 13h na clínica: o rapaz vai chegar com 50 minutos de atraso, dá um jeito de eles ficarem sabendo.", { cliente: "clínica", servico: "Revisão do consultório", visitaHora: "13:00", atraso: 50 }, { os: "OS-404", previsao: "13:50", para: VID }),
  A("termo comum", "Tem gente no hospital contando com a gente às 11h e não vamos cumprir. Coloca 13h no e-mail e diz que a escada quebrou.", { cliente: "hospital", visitaHora: "11:00", chegada: "13:00", motivo: "a escada quebrou" }, { os: "OS-401", previsao: "13:00", para: HSC, mensagem: "Motivo: " }),
  A("falta algo", "a academia precisa saber que o rafael não vai na hora que a gente falou, faz o email", { cliente: "academia", tecnico: "rafael" }, { faltando: PREVISAO }),
  A("falta algo", "os 405 vai furar o horario, comunica la", { os: "405" }, { faltando: PREVISAO }),
  A("falta algo", "preciso de um email de atraso pro cliente, previsão nova 16h20", { chegada: "16:20" }, { faltando: "de que visita é o atraso" }),

  /* leva 4, escrita por quem não viu o código, com a regra ampliada */
  A("voz", "rafael me ligou agora a bateria da van arriou lá pra meio dia e vinte ele consegue entrar no hospital informa a recepção deles", { cliente: "hospital", tecnico: "rafael", chegada: "12:20" }, { os: "OS-401", previsao: "12:20", para: HSC }),
  A("voz", "não deixa a padaria no escuro diz que a gente vai aparecer às onze e cinco", { cliente: "padaria", chegada: "11:05" }, { os: "OS-402", previsao: "11:05", para: PAO }),
  A("voz", "me ajuda a dizer pro sabor da serra que a ana vai passar vinte e cinco minutos do horário", { cliente: "sabor da serra", tecnico: "ana", atraso: 25 }, { os: "OS-403", previsao: "14:25", para: SER }),
  A("voz", "põe num email bem educado pra vida plena que a visita da uma da tarde começa às três", { cliente: "vida plena", visitaHora: "13:00", chegada: "15:00" }, { os: "OS-404", previsao: "15:00", para: VID }),
  A("voz", "a quatrocentos e sete ficou pra dez pras cinco manda pro cliente", { os: "407", chegada: "16:50" }, { os: "OS-407", previsao: "16:50", para: ACA }),
  A("voz", "mercado bom preço filial ainda vai esperar quinze minutos a mais do que o marcado dispara uma mensagem", { cliente: "mercado bom preço filial", atraso: 15 }, { os: "OS-406", previsao: "15:15", para: BP2 }),
  A("voz", "daqui a uma hora e quarenta minutos a ana tá na quatrocentos e cinco repassa pro responsável de lá", { os: "405", tecnico: "ana", daqui: 100 }, { os: "OS-405", previsao: "11:40", para: BP1 }),
  A("voz", "sobre o split da uti o santa clara tem que ficar ciente que o início vai ser uma e quinze", { cliente: "santa clara", servico: "split da uti", chegada: "13:15" }, { os: "OS-401", previsao: "13:15", para: HSC }),
  A("voz", "a ana vai almoçar tarde hoje e só entra na clínica vida plena às quatro e cinquenta prepara um texto pra eles", { cliente: "clínica vida plena", tecnico: "ana", chegada: "16:50" }, { os: "OS-404", previsao: "16:50", para: VID }),
  A("voz", "pode escrever pro pessoal do pão quente que tem acidente na rodovia e o rafael só chega meio dia e meia", { cliente: "pão quente", tecnico: "rafael", chegada: "12:30", motivo: "tem acidente na rodovia" }, { os: "OS-402", previsao: "12:30", para: PAO, mensagem: "Motivo: " }),
  A("abreviação", "vida plena 13h, rafa vai c/ 40min de atraso. e-mail já", { cliente: "vida plena", visitaHora: "13:00", tecnico: "rafa", atraso: 40 }, { os: "OS-404", previsao: "13:40", para: VID }),
  A("abreviação", "q tal um e-mail p/ filial bom preço? ana só chega 17h", { cliente: "filial bom preço", tecnico: "ana", chegada: "17:00" }, { os: "OS-406", previsao: "17:00", para: BP2 }),
  A("abreviação", "hosp. sta clara ligou 2x, retorna p/ eles: 12h15 a gnt chega", { cliente: "hosp. sta clara", chegada: "12:15" }, { os: "OS-401", previsao: "12:15", para: HSC }),
  A("abreviação", "acad. corpo ativo, rafael chega em 2h30, diz lá", { cliente: "acad. corpo ativo", tecnico: "rafael", daqui: 150 }, { os: "OS-407", previsao: "12:30", para: ACA }),
  A("abreviação", "OS 404 das 16h mudou p/ 17h30, manda p/ cli", { os: "404", visitaHora: "16:00", chegada: "17:30" }, { os: "OS-404", previsao: "17:30", para: VID }),
  A("abreviação", "pfv email p/ pad pão quente, atraso de 1h15", { cliente: "pad pão quente", atraso: 75 }, { os: "OS-402", previsao: "11:45", para: PAO }),
  A("abreviação", "n consigo ligar p restaurante agr, manda vc: ana às 14h40", { cliente: "restaurante", tecnico: "ana", chegada: "14:40" }, { os: "OS-403", previsao: "14:40", para: SER }),
  A("abreviação", "pro cli da os 406: mais 50min além das 15h, obg", { os: "406", visitaHora: "15:00", atraso: 50 }, { os: "OS-406", previsao: "15:50", para: BP2 }),
  A("abreviação", "405 hj: trânsito mto ruim, ana 12h10. dá p vc dizer p/ eles o pq tb?", { os: "405", tecnico: "ana", chegada: "12:10", motivo: "trânsito mto ruim" }, { os: "OS-405", previsao: "12:10", para: BP1, mensagem: "Motivo: " }),
  A("abreviação", "rafa chega no hosp daqui 1h35, dá um oi p/ eles c/ o horário", { cliente: "hosp", tecnico: "rafa", daqui: 95 }, { os: "OS-401", previsao: "11:35", para: HSC }),
  A("erro de digitação", "repassa pro hospitla snta clara: atrazo de 25 miuntos", { cliente: "hospitla snta clara", atraso: 25 }, { os: "OS-401", previsao: "11:25", para: HSC }),
  A("erro de digitação", "pessaol da academai ta aguradando, horaro do rafael ficou 14:45, manda la", { cliente: "academai", tecnico: "rafael", chegada: "14:45" }, { os: "OS-407", previsao: "14:45", para: ACA }),
  A("erro de digitação", "qeuro um emial pra padaria pao qunte falndo que a gente chega 12:15", { cliente: "padaria pao qunte", chegada: "12:15" }, { os: "OS-402", previsao: "12:15", para: PAO }),
  A("erro de digitação", "ana saiu trade do almoxarifado, sabro da serra so 15:25, infrome eles", { cliente: "sabro da serra", tecnico: "ana", chegada: "15:25" }, { os: "OS-403", previsao: "15:25", para: SER }),
  A("erro de digitação", "os 406 era as 15h mas vai se 16:10, escerva pro clinete", { os: "406", visitaHora: "15:00", chegada: "16:10" }, { os: "OS-406", previsao: "16:10", para: BP2 }),
  A("erro de digitação", "faiz um emeil pra vida plena, a vizita do rafael atraza meia ora", { cliente: "vida plena", tecnico: "rafael", atraso: 30 }, { os: "OS-404", previsao: "13:30", para: VID }),
  A("erro de digitação", "cheagmos na os 405 em duas hroas, manda reposta pro cliete", { os: "405", daqui: 120 }, { os: "OS-405", previsao: "12:00", para: BP1 }),
  A("erro de digitação", "diz pro mercado bom perço filal que a ana vai chegra 15:55 pq quebru a furadeira", { cliente: "mercado bom perço filal", tecnico: "ana", chegada: "15:55", motivo: "quebru a furadeira" }, { os: "OS-406", previsao: "15:55", para: BP2, mensagem: "Motivo: " }),
  A("erro de digitação", "clinca vida plena 16h, ana com 1h de atarso, cominicar a rececpao", { cliente: "clinca vida plena", visitaHora: "16:00", tecnico: "ana", atraso: 60 }, { os: "OS-404", previsao: "17:00", para: VID }),
  A("termo comum", "O dono da padaria vai ter que segurar as pontas até 11h50, que é quando o Rafael chega. Põe ele a par.", { cliente: "padaria", tecnico: "Rafael", chegada: "11:50" }, { os: "OS-402", previsao: "11:50", para: PAO }),
  A("termo comum", "O hospital vai receber nosso técnico só às 14h, formaliza isso com eles por escrito.", { cliente: "hospital", chegada: "14:00" }, { os: "OS-401", previsao: "14:00", para: HSC }),
  A("termo comum", "Limpeza dos aparelhos da academia: o Rafael só começa 18h. Solta o comunicado pra eles.", { cliente: "academia", servico: "Limpeza dos aparelhos", tecnico: "Rafael", chegada: "18:00" }, { os: "OS-407", previsao: "18:00", para: ACA }),
  A("termo comum", "O reparo da OS 401 empacou, faltou ferramenta. Vai ter 1 hora e 5 de atraso, manda uma nota pro cliente com esse motivo.", { os: "401", servico: "reparo", atraso: 65, motivo: "faltou ferramenta" }, { os: "OS-401", previsao: "12:05", para: HSC, mensagem: "Motivo: " }),
  A("termo comum", "Mandei a Ana buscar o gás, então a OS 405 fica pra 12h50. Encaminha essa informação pro cliente.", { os: "405", tecnico: "Ana", chegada: "12:50" }, { os: "OS-405", previsao: "12:50", para: BP1 }),
  A("termo comum", "Aquela volta na Filial do Bom Preço, das 15h, vai rolar só 16h20. Escreve uma mensagem pra gerente de lá.", { cliente: "Filial do Bom Preço", servico: "volta", visitaHora: "15:00", chegada: "16:20" }, { os: "OS-406", previsao: "16:20", para: BP2 }),
  A("termo comum", "Checape dos aparelhos na Vida Plena com a Ana: vai sair 45 minutos mais tarde que o marcado, dá ciência pra eles.", { cliente: "Vida Plena", servico: "Checape dos aparelhos", tecnico: "Ana", atraso: 45 }, { os: "OS-404", previsao: "16:45", para: VID }),
  A("termo comum", "Hoje tá tudo enrolado: a equipe pinta lá no Sabor da Serra daqui a 4 horas e meia. Prepara o e-mail pra eles.", { cliente: "Sabor da Serra", daqui: 270 }, { os: "OS-403", previsao: "14:30", para: SER }),
  A("termo comum", "Nossa van tá na fila do posto. Fala com o Pão Quente que a chegada vai ser daqui a 55 minutos.", { cliente: "Pão Quente", daqui: 55 }, { os: "OS-402", previsao: "10:55", para: PAO }),
  A("falta algo", "a ana tá enrolada e vai chegar mais tarde na filial do bom preço, escreve pra eles", { cliente: "filial do bom preço", tecnico: "ana" }, { faltando: PREVISAO }),
  A("falta algo", "manda o e-mail do atraso, a gente chega em 50 minutos", { daqui: 50 }, { faltando: "de que visita é o atraso" }),
];

/** Consultas e outros pedidos do dia a dia, com palavras parecidas, escritos por quem não viu o código. A regra deixa passar só os de `PARECIDAS` */
export const NAO_PEDE_AVISO: string[] = [
  "quais visitas de hoje estão atrasadas?",
  "o rafael já chegou no hospital?",
  "que horas a ana tem que estar no sabor da serra",
  "alguém avisou a padaria do atraso?",
  "o que foi dito pro santa clara no último email?",
  "quantas contas atrasadas tem a academia corpo ativo?",
  "qual cliente tá com boleto vencido há mais de 30 dias",
  "a peça da câmara fria chega quando?",
  "qual a previsão de entrega do compressor que pedi semana passada",
  "me mostra a agenda da ana de hoje",
  "qual é a próxima visita do rafael?",
  "quem tá livre às 15h?",
  "a vida plena tem quantas visitas hoje e em que horários?",
  "a os 407 tem horário marcado?",
  "quanto tempo o rafael atrasou ontem",
  "qual técnico mais atrasa no mês?",
  "o email de atraso da os 402 foi enviado ou ficou no rascunho?",
  "a padaria respondeu o aviso?",
  "me dá um resumo do dia",
  "quantas os ainda faltam fazer hj?",
  "tem quanto de fluido r410 no estoque?",
  "acabou o filtro de cassete ou ainda tem?",
  "quais contratos vencem esse mês?",
  "o contrato do hospital cobre visita de emergência?",
  "quanto a gente tem pra receber essa semana",
  "qual o e-mail cadastrado do mercado bom preço filial?",
  "vc sabe o telefone do responsavel da vida plena?",
  "que horas a ana chegou no mercado bom preço ontem?",
  "o rafael consegue chegar no hospital antes das 11h?",
  "dá tempo da ana fazer a 405 e chegar às 14h no restaurante?",
  "o cliente da 403 confirmou o horário?",
  "tem alguma conta a pagar atrasada com fornecedor?",
  "por que a os 402 tá marcada como atrasada",
  "pra quem foi o último aviso de atraso que mandamos?",
  "como tá a agenda de amanhã cedo?",
  "a academia já foi avisada de que horas o rafael passa lá?",
  "qual foi a última preventiva da clínica vida plena?",
  "a nota do sabor da serra já saiu?",
  "quantas vezes a gente atrasou com o santa clara esse ano?",
  "o pagamento do bom preço atrasou de novo?",
  "registra o pagamento da padaria, ela pagou a parcela atrasada hoje",
  "abre uma os pro hospital santa clara amanhã às 9h, split pingando",
  "manda o boleto atrasado por email pra academia corpo ativo",
  "anota na os 402 que o rafael chegou 10h40",
  "quero um relatório dos atrasos do mês por técnico",
  "envia a segunda via da nota pro sabor da serra",
  "cobra a vida plena, a fatura tá vencida faz 15 dias",
  "remarca a os 407 pra quinta às 14h",
  "troca o técnico da os 405, põe o rafael no lugar da ana",
  "manda o orçamento da câmara fria pro email da padaria",
  "cadastra um cliente novo, mercado estrela, chega por indicação",
  "dá baixa na conta de luz que tava atrasada",
  "coloca na observação da os 401 que o portão dos fundos abre só às 11h",
  "lança uma despesa de 80 reais de combustível do rafael",
  "me avisa quando a peça do compressor chegar",
  "avisa a ana que a visita das 14h é no salão de cima",
  "manda pro rafael o endereço do hospital",
  "cria um lembrete pra eu ligar pro contador às 16h",
  "gera o relatório da preventiva da clínica e manda por email pra eles",
  "qual o tempo médio de atraso das visitas em novembro?",
  "o santa clara paga em dia ou costuma atrasar?",
  "tem visita marcada depois das 17h hj?",
  "onde eu vejo os emails que já foram enviados pros clientes?",
  "qnto falta receber da filial do bom preço",
  "fecha a os 406, o serviço já foi feito",
  "pede 3 cilindros de r410 pro fornecedor, tem que chegar até sexta",
  "renova o contrato da academia por mais 12 meses",
  "manda um email pra vida plena confirmando a preventiva de janeiro",
  "muda o email de contato do restaurante pra financeiro@sabordaserra.com.br",
  "quem foi o último técnico que atendeu o mercado bom preço?",
];
/** Recado para a equipe ou para o fornecedor: a regra não separa do recado ao cliente. Quem separa é a IA, e nada sai sem o Confirmar */
export const PARECIDAS = ["avisa a ana que a visita das 14h é no salão de cima", "pede 3 cilindros de r410 pro fornecedor, tem que chegar até sexta"];

/** As visitas de hoje que as frases citam, na empresa de "Fechar a OS falando" */
export async function semearFrasesAtraso(prisma: any, o: { chaveEmail: string }) {
  await semearFecharOs(prisma, o);
  for (const [id, nome, nomeFantasia, cpfCnpj] of [
    ["c-ser", "Restaurante Sabor da Serra Ltda", "Sabor da Serra", "44555666000181"], ["c-vid", "Clínica Vida Plena Ltda", "Vida Plena", "88999000000181"], ["c-aca", "Academia Corpo Ativo", null, "12312312000181"],
    ["c-jar", "Condomínio Jardim Azul", null, "32132132000181"], ["c-hot", "Hotel Bela Vista", null, "45645645000181"], ["c-sol", "Condomínio Solar", null, "65465465000181"],
  ] as const) await prisma.cliente.create({ data: { id, empresaId: "e1", nome, nomeFantasia, cpfCnpj, unidades: { create: [{ id: `un-${id}`, empresaId: "e1", nome: "Sede" }] } } });
  for (const [clienteId, email] of [["c-pao", PAO], ["c-ser", SER], ["c-vid", VID], ["c-bp1", BP1], ["c-bp2", BP2], ["c-aca", ACA], ["c-jar", "sindico@jardimazul.exemplo"]] as const) {
    await prisma.contatoCliente.create({ data: { id: `k-${clienteId}`, empresaId: "e1", clienteId, nome: "Contato", email } });
    await prisma.comunicacaoPreferencia.create({ data: { empresaId: "e1", clienteId, contatoId: `k-${clienteId}`, tipo: "ORDENS", canal: "EMAIL" } });
  }
  const os = (id: string, cliente: string, descricao: string, visitas: string[], tecnico = "t-rafael", dados: Record<string, unknown> = {}) => novaOs(prisma, { id, cliente, descricao, visitas, tecnico, dados });
  await os("os-401", "c-hsc", "Split da UTI sem gelar", ["2026-12-15T11:00"]);
  await os("os-402", "c-pao", "Câmara fria não segura a temperatura", ["2026-12-15T10:30"]);
  await os("os-403", "c-ser", "Limpeza do cassete do salão", ["2026-12-15T14:00"], "t-ana");
  await os("os-404", "c-vid", "Preventiva do consultório", ["2026-12-15T13:00", "2026-12-15T16:00"]);
  await prisma.atividadeOs.update({ where: { id: "os-404-v2" }, data: { tecnicoId: "t-ana" } });
  await os("os-405", "c-bp1", "Carga de fluido", ["2026-12-15T11:30"], "t-ana");
  await os("os-406", "c-bp2", "Retorno marcado", ["2026-12-15T15:00"], "t-ana");
  await os("os-407", "c-aca", "Limpeza dos splits", ["2026-12-15T08:00"]);
  await prisma.atividadeOs.update({ where: { id: "os-407-v1" }, data: { semHorario: true } });
  await os("os-408", "c-jar", "Instalação na portaria", ["2026-12-16T10:00"], "t-ana");
  await os("os-409", "c-hot", "Manutenção feita", ["2026-12-15T08:00"], "t-ana", { status: "CONCLUIDA" });
  await os("os-411", "c-sol", "Troca de placa", ["2026-12-15T09:00"]);
  await os("os-412", "c-esc", "Split da sala 1 pingando", ["2026-12-15T14:30"]);
  // A visita por fazer é a AGENDADA; a de ontem e a já aberta pelo técnico não entram
  await prisma.atividadeOs.updateMany({ where: { ordemServicoId: { in: ["os-401", "os-402", "os-403", "os-404", "os-405", "os-406", "os-407", "os-408", "os-412"] } }, data: { status: "AGENDADA" } });
  await prisma.atividadeOs.updateMany({ where: { ordemServicoId: "os-409" }, data: { status: "CONCLUIDA" } });
  await prisma.atividadeOs.updateMany({ where: { ordemServicoId: "os-411" }, data: { status: "EM_ANDAMENTO" } });
}
