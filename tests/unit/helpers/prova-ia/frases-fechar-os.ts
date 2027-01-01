/**
 * "Fechar a OS falando": as frases da prova (tests/unit/frivo-ia-fechar-os-frases-pg), do jeito que o escritório fala: por
 * voz, abreviado, com erro de digitação e com o termo comum. Empresa, clientes e pessoas fictícios.
 *
 * `dito` é o que um modelo copiaria da fala, SEM corrigir (a prova confere que cada trecho está na frase, com o erro
 * junto): achar o cadastro é trabalho do Frivo. Os passos, os números e as datas são a conta do modelo.
 * `certo` é o cartão inteiro: a OS, os passos marcados, o material e o que falta. O que não foi pedido não aparece.
 */
import { novaOs, semearFecharOs } from "./semente-fechar-os";

export type Jeito = "voz" | "abreviação" | "erro de digitação" | "termo comum" | "parecidos" | "falta algo" | "pagamento";
type Pedido = "faturar" | "boleto" | "nota" | "relatorio";
export interface Dito { os?: string; cliente?: string; qual?: string; dia?: string; passos?: Pedido[]; materiais?: { nome: string; quantidade?: number; unidade?: string }[]; vencimento?: string; enviarBoleto?: boolean }
export interface CartaoCerto {
  os: string;
  /** Os passos que saem com o Confirmar, sem ninguém mexer */
  marcados: string[];
  /** "2 m de Tubo de cobre 1/4"; "? m de …" = em branco, a pessoa preenche */
  materiais?: string[];
  vencimento?: string;
  /** Ausente: à vista */
  parcelas?: number;
  /** Ausente: em branco */
  forma?: string;
  /** O que foi dito e o cartão não preencheu */
  aviso?: string;
  /** O passo pedido que não sai, com o começo do motivo */
  falta?: Record<string, string>;
}
export interface Frase { jeito: Jeito; fala: string; dito: Dito; certo: CartaoCerto | { escolher: string; opcoes: string[] } | { erro: string } }
const f = (jeito: Jeito, fala: string, dito: Dito, certo: Frase["certo"]): Frase => ({ jeito, fala, dito, certo });

const M = "materiais", C = "concluir", F = "faturar", N = "nota", R = "relatorio";
const TUBO = "Tubo de cobre 1/4", GAS = "Fluido refrigerante R-410A", CAP35 = "Capacitor 35 µF 440 V", FITA = "Fita isolante", FILTRO = "Filtro G4 600 x 600", CORREIA = "Correia A-42";
/** Sem dizer a data: 30 dias, a regra da fatura avulsa na tela */
const PADRAO = "2027-01-14";
const HOJE = "2026-12-15", D15 = "2026-12-30", D28 = "2027-01-12", D45 = "2027-01-29";
const DIA10 = "2027-01-10", BOLETO = { forma: "BOLETO" }, ESPERA = { boleto: "A cobrança só libera com a nota autorizada." };

export const FRASES_FECHAR: Frase[] = [
  /* voz: a fala corrida, com número por extenso e sem pontuação */
  f("voz", "fecha a os do santa clara usei dois metros de tubo manda o relatório e o boleto para o dia dez", { cliente: "santa clara", materiais: [{ nome: "tubo", quantidade: 2, unidade: "metros" }], passos: ["relatorio", "boleto"], vencimento: DIA10 }, { os: "OS-201", marcados: [M, C, F, R], ...BOLETO, materiais: [`2 m de ${TUBO}`], vencimento: DIA10, falta: ESPERA }),
  f("voz", "conclui a ordem de serviço do hospital santa clara e manda o relatório pro cliente", { cliente: "hospital santa clara", passos: ["relatorio"] }, { os: "OS-201", marcados: [C, R] }),
  f("voz", "terminei no sabor da serra usei um capacitor de trinta e cinco e oitocentos gramas de fluido", { cliente: "sabor da serra", materiais: [{ nome: "capacitor de trinta e cinco", quantidade: 1 }, { nome: "fluido", quantidade: 800, unidade: "gramas" }] }, { os: "OS-205", marcados: [M, C], materiais: [`1 un de ${CAP35}`, `0,8 kg de ${GAS}`] }),
  f("voz", "pode encerrar a os da padaria pão quente e fatura para o dia quinze de janeiro", { cliente: "padaria pão quente", passos: ["faturar"], vencimento: "2027-01-15" }, { os: "OS-202", marcados: [C, F], vencimento: "2027-01-15" }),
  f("voz", "fecha a duzentos e um fatura e emite a nota", { os: "201", passos: ["faturar", "nota"] }, { os: "OS-201", marcados: [C, F, N], vencimento: PADRAO }),
  f("voz", "finaliza a preventiva da escola horizonte troquei dois filtros", { cliente: "escola horizonte", qual: "preventiva", materiais: [{ nome: "filtros", quantidade: 2 }] }, { os: "OS-204", marcados: [M, C], materiais: [`2 un de ${FILTRO}`] }),
  f("voz", "dá baixa na os do sabor da serra gastei três metros de tubo de cobre e uma fita isolante e já fatura", { cliente: "sabor da serra", materiais: [{ nome: "tubo de cobre", quantidade: 3, unidade: "metros" }, { nome: "fita isolante", quantidade: 1 }], passos: ["faturar"] }, { os: "OS-205", marcados: [M, C, F], materiais: [`3 m de ${TUBO}`, `1 un de ${FITA}`], vencimento: PADRAO }),
  f("voz", "encerra a os da escola horizonte que a ana fez hoje", { cliente: "escola horizonte", qual: "ana", dia: "2026-12-15" }, { os: "OS-204", marcados: [C] }),
  f("voz", "acabei o serviço no santa clara usei meio quilo de fluido refrigerante", { cliente: "santa clara", materiais: [{ nome: "fluido refrigerante", quantidade: 0.5, unidade: "quilo" }] }, { os: "OS-201", marcados: [M, C], materiais: [`0,5 kg de ${GAS}`] }),
  f("voz", "conclui a os do restaurante sabor da serra emite a nota e manda o relatório", { cliente: "restaurante sabor da serra", passos: ["nota", "relatorio"] }, { os: "OS-205", marcados: [C, F, N, R], vencimento: PADRAO }),
  f("voz", "fecha a os do split da uti do santa clara", { cliente: "santa clara", qual: "split da uti" }, { os: "OS-201", marcados: [C] }),
  f("voz", "termina a os da câmara fria da padaria e fatura", { cliente: "padaria", qual: "câmara fria", passos: ["faturar"] }, { os: "OS-202", marcados: [C, F], vencimento: PADRAO }),

  /* abreviação: mensagem curta de escritório */
  f("abreviação", "fecha OS-201, 2m tubo, relatório", { os: "OS-201", materiais: [{ nome: "tubo", quantidade: 2, unidade: "m" }], passos: ["relatorio"] }, { os: "OS-201", marcados: [M, C, R], materiais: [`2 m de ${TUBO}`] }),
  f("abreviação", "conclui os 202 + fatura 20/01", { os: "202", passos: ["faturar"], vencimento: "2027-01-20" }, { os: "OS-202", marcados: [C, F], vencimento: "2027-01-20" }),
  f("abreviação", "fecha sta clara, 1 cap 35, 2 m tubo cobre, fatura", { cliente: "sta clara", materiais: [{ nome: "cap 35", quantidade: 1 }, { nome: "tubo cobre", quantidade: 2, unidade: "m" }], passos: ["faturar"] }, { os: "OS-201", marcados: [M, C, F], materiais: [`1 un de ${CAP35}`, `2 m de ${TUBO}`], vencimento: PADRAO }),
  f("abreviação", "encerra os pad pão quente", { cliente: "pão quente" }, { os: "OS-202", marcados: [C] }),
  f("abreviação", "fecha os esc. horizonte sala 1", { cliente: "esc. horizonte", qual: "sala 1" }, { os: "OS-203", marcados: [C] }),
  f("abreviação", "finaliza os205 c/ rel. e NF", { os: "os205", passos: ["relatorio", "nota"] }, { os: "OS-205", marcados: [C, F, N, R], vencimento: PADRAO }),
  f("abreviação", "conclui a 204, 2 filtro g4", { os: "204", materiais: [{ nome: "filtro g4", quantidade: 2 }] }, { os: "OS-204", marcados: [M, C], materiais: [`2 un de ${FILTRO}`] }),
  f("abreviação", "fecha os rest. sabor da serra 800g r410a", { cliente: "sabor da serra", materiais: [{ nome: "r410a", quantidade: 800, unidade: "g" }] }, { os: "OS-205", marcados: [M, C], materiais: [`0,8 kg de ${GAS}`] }),
  f("abreviação", "fecha 201 fat + nf + bol dia 10", { os: "201", passos: ["faturar", "nota", "boleto"], vencimento: DIA10 }, { os: "OS-201", marcados: [C, F, N], ...BOLETO, vencimento: DIA10, falta: ESPERA }),
  f("abreviação", "conclui OS 205 1 pç correia a42", { os: "205", materiais: [{ nome: "correia a42", quantidade: 1, unidade: "pç" }] }, { os: "OS-205", marcados: [M, C], materiais: [`1 un de ${CORREIA}`] }),
  f("abreviação", "encerra a OS do cliente 11.222.333/0001-81", { cliente: "11.222.333/0001-81" }, { os: "OS-201", marcados: [C] }),
  f("abreviação", "fecha os da escola 14/12", { cliente: "escola", dia: "2026-12-14" }, { os: "OS-203", marcados: [C] }),

  /* erro de digitação */
  f("erro de digitação", "fexa a os do santa clra usei 2 metro de tudo de cobre", { cliente: "santa clra", materiais: [{ nome: "tudo de cobre", quantidade: 2, unidade: "metro" }] }, { os: "OS-201", marcados: [M, C], materiais: [`2 m de ${TUBO}`] }),
  f("erro de digitação", "conclue a os da padria pao qente e fatura", { cliente: "padria pao qente", passos: ["faturar"] }, { os: "OS-202", marcados: [C, F], vencimento: PADRAO }),
  f("erro de digitação", "feixa a os do sabor da sera, 1 capasitor 35, manda o relatorio", { cliente: "sabor da sera", materiais: [{ nome: "capasitor 35", quantidade: 1 }], passos: ["relatorio"] }, { os: "OS-205", marcados: [M, C, R], materiais: [`1 un de ${CAP35}`] }),
  f("erro de digitação", "encerar a os 201 e emitir a nota", { os: "201", passos: ["nota"] }, { os: "OS-201", marcados: [C, F, N], vencimento: PADRAO }),
  f("erro de digitação", "finalisa a os da escola orizonte da preventva", { cliente: "escola orizonte", qual: "preventva" }, { os: "OS-204", marcados: [C] }),
  f("erro de digitação", "fecha a os do ospital santa clara 500 grama de fluido refrijerante", { cliente: "ospital santa clara", materiais: [{ nome: "fluido refrijerante", quantidade: 500, unidade: "grama" }] }, { os: "OS-201", marcados: [M, C], materiais: [`0,5 kg de ${GAS}`] }),
  f("erro de digitação", "concluí a os do restaurnte sabor da serra uzei 2 fitas isolamte", { cliente: "restaurnte sabor da serra", materiais: [{ nome: "fitas isolamte", quantidade: 2 }] }, { os: "OS-205", marcados: [M, C], materiais: [`2 un de ${FITA}`] }),
  f("erro de digitação", "fecha a os da ecola horizonte sala 1 com 1 fltro g4", { cliente: "ecola horizonte", qual: "sala 1", materiais: [{ nome: "fltro g4", quantidade: 1 }] }, { os: "OS-203", marcados: [M, C], materiais: [`1 un de ${FILTRO}`] }),
  f("erro de digitação", "termina a os do santa clara e mnda o relatoro", { cliente: "santa clara", passos: ["relatorio"] }, { os: "OS-201", marcados: [C, R] }),
  f("erro de digitação", "da baxa na os 202 e fatura pro dia 5", { os: "202", passos: ["faturar"], vencimento: "2027-01-05" }, { os: "OS-202", marcados: [C, F], vencimento: "2027-01-05" }),

  /* termo comum: a pessoa diz do jeito dela e o cartão sai com o termo da tela */
  f("termo comum", "fecha a os do santa clara, coloquei 800 gramas de gás, manda o laudo", { cliente: "santa clara", materiais: [{ nome: "gás", quantidade: 800, unidade: "gramas" }], passos: ["relatorio"] }, { os: "OS-201", marcados: [M, C, R], materiais: [`0,8 kg de ${GAS}`] }),
  f("termo comum", "encerra o chamado do sabor da serra e cobra o cliente", { cliente: "sabor da serra", passos: ["faturar"] }, { os: "OS-205", marcados: [C, F], vencimento: PADRAO }),
  f("termo comum", "terminei a visita do santa clara, botei 1 kg de gás r410", { cliente: "santa clara", materiais: [{ nome: "gás r410", quantidade: 1, unidade: "kg" }] }, { os: "OS-201", marcados: [M, C], materiais: [`1 kg de ${GAS}`] }),
  f("termo comum", "fecha o serviço da padaria pão quente e gera a medição", { cliente: "padaria pão quente", passos: ["faturar"] }, { os: "OS-202", marcados: [C, F], vencimento: PADRAO }),
  f("termo comum", "dá por encerrado o chamado 205 e manda a nfse", { os: "205", passos: ["nota"] }, { os: "OS-205", marcados: [C, F, N], vencimento: PADRAO }),
  f("termo comum", "finaliza a os do sabor da serra, foi 1 correia, manda o relatório técnico", { cliente: "sabor da serra", materiais: [{ nome: "correia", quantidade: 1 }], passos: ["relatorio"] }, { os: "OS-205", marcados: [M, C, R], materiais: [`1 un de ${CORREIA}`] }),
  f("termo comum", "fecha a os do santa clara com 150 cm de tubo", { cliente: "santa clara", materiais: [{ nome: "tubo", quantidade: 150, unidade: "cm" }] }, { os: "OS-201", marcados: [M, C], materiais: [`1,5 m de ${TUBO}`] }),
  f("termo comum", "conclui a 201, usei 2 unidades do capacitor 35 e uma fita", { os: "201", materiais: [{ nome: "capacitor 35", quantidade: 2, unidade: "unidades" }, { nome: "fita", quantidade: 1 }] }, { os: "OS-201", marcados: [M, C], materiais: [`2 un de ${CAP35}`, `1 un de ${FITA}`] }),
  f("termo comum", "fecha o atendimento da escola horizonte na cantina, trocamos 3 filtros, e gera a cobrança", { cliente: "escola horizonte", qual: "cantina", materiais: [{ nome: "filtros", quantidade: 3 }], passos: ["faturar"] }, { os: "OS-204", marcados: [M, C, F], materiais: [`3 un de ${FILTRO}`], vencimento: PADRAO }),
  f("termo comum", "conclui a os da padaria e emite a nota fiscal", { cliente: "padaria", passos: ["nota"] }, { os: "OS-202", marcados: [C, F], vencimento: PADRAO, falta: { nota: "" } }),

  /* parecidos: nunca adivinha, pergunta */
  f("parecidos", "fecha a os da escola horizonte", { cliente: "escola horizonte" }, { escolher: "OS", opcoes: ["OS-203", "OS-204"] }),
  f("parecidos", "conclui a os do bom preço", { cliente: "bom preço" }, { escolher: "cliente", opcoes: ["Mercado Bom Preço", "Mercado Bom Preço Filial"] }),
  f("parecidos", "fecha a os do santa clara, usei 1 capacitor", { cliente: "santa clara", materiais: [{ nome: "capacitor", quantidade: 1 }] }, { escolher: "material", opcoes: ["Capacitor 35 µF 440 V", "Capacitor 45 µF 440 V"] }),
  f("parecidos", "encerra a os da escola e manda o relatório", { cliente: "escola", passos: ["relatorio"] }, { escolher: "OS", opcoes: ["OS-203", "OS-204"] }),
  f("parecidos", "fecha a os do mercado com 2 m de tubo", { cliente: "mercado", materiais: [{ nome: "tubo", quantidade: 2, unidade: "m" }] }, { escolher: "cliente", opcoes: ["Mercado Bom Preço", "Mercado Bom Preço Filial"] }),
  f("parecidos", "fecha a os 201 da padaria pão quente", { os: "201", cliente: "padaria pão quente" }, { erro: "OS-201" }),
  f("parecidos", "fecha a os do hospital são lucas", { cliente: "hospital são lucas" }, { erro: "são lucas" }),
  f("parecidos", "conclui a os 999", { os: "999" }, { erro: "999" }),

  /* pagamento: o parcelamento, o vencimento e a forma ditos preenchem o cartão; o modelo não os manda, quem lê é o Frivo */
  f("pagamento", "fecha a os do santa clara e fatura em 3x no pix", { cliente: "santa clara", passos: ["faturar"] }, { os: "OS-201", marcados: [C, F], vencimento: PADRAO, parcelas: 3, forma: "PIX" }),
  f("pagamento", "conclui a 201 e manda o boleto para 30 dias", { os: "201", passos: ["boleto"] }, { os: "OS-201", marcados: [C, F], vencimento: PADRAO, ...BOLETO, falta: ESPERA }),
  f("pagamento", "fecha a 205 entrada e mais duas", { os: "205", passos: ["faturar"] }, { os: "OS-205", marcados: [C, F], vencimento: HOJE, parcelas: 3 }),
  f("pagamento", "encerra a os da padaria pão quente e fatura em quatro vezes no cartão de crédito", { cliente: "padaria pão quente", passos: ["faturar"] }, { os: "OS-202", marcados: [C, F], vencimento: PADRAO, parcelas: 4, forma: "CARTAO" }),
  f("pagamento", "finaliza 205 fat 2x bol", { os: "205", passos: ["faturar", "boleto"] }, { os: "OS-205", marcados: [C, F], vencimento: PADRAO, parcelas: 2, ...BOLETO, falta: ESPERA }),
  f("pagamento", "fecha a os 201 e cobra entrada mais três no boleto", { os: "201", passos: ["faturar"] }, { os: "OS-201", marcados: [C, F], vencimento: HOJE, parcelas: 4, ...BOLETO }),
  f("pagamento", "conclui a os 205 e fatura trinta sessenta noventa no boleto", { os: "205", passos: ["faturar"] }, { os: "OS-205", marcados: [C, F], vencimento: PADRAO, parcelas: 3, ...BOLETO }),
  f("pagamento", "fecha a 202 e fatura à vista no pix", { os: "202", passos: ["faturar"] }, { os: "OS-202", marcados: [C, F], vencimento: HOJE, forma: "PIX" }),
  f("pagamento", "fexa a os do sabor da serra e fatura em 3 veses no piks", { cliente: "sabor da serra", passos: ["faturar"] }, { os: "OS-205", marcados: [C, F], vencimento: PADRAO, parcelas: 3, forma: "PIX" }),
  f("pagamento", "fecha a 201 com 2x filtro g4 e fatura em 2x", { os: "201", materiais: [{ nome: "filtro g4", quantidade: 2 }], passos: ["faturar"] }, { os: "OS-201", marcados: [M, C, F], materiais: [`2 un de ${FILTRO}`], vencimento: PADRAO, parcelas: 2 }),
  f("pagamento", "fecha a os 201 e fatura em 3x no pix, primeiro vencimento dia 10", { os: "201", passos: ["faturar"], vencimento: DIA10 }, { os: "OS-201", marcados: [C, F], vencimento: DIA10, parcelas: 3, forma: "PIX" }),
  f("pagamento", "encerra a 202 e fatura em 10 parcelas sem juros no cartão", { os: "202", passos: ["faturar"] }, { os: "OS-202", marcados: [C, F], vencimento: PADRAO, parcelas: 10, forma: "CARTAO" }),
  f("pagamento", "terminei no santa clara, manda a cobrança pra 15 dias no pix", { cliente: "santa clara", passos: ["faturar"] }, { os: "OS-201", marcados: [C, F], vencimento: D15, forma: "PIX" }),
  f("pagamento", "fecha a os 205 e fatura em 2x, metade agora e metade em 30 dias", { os: "205", passos: ["faturar"] }, { os: "OS-205", marcados: [C, F], vencimento: HOJE, parcelas: 2 }),
  f("pagamento", "conclui a 201 e joga pra 45 dias no boleto", { os: "201", passos: ["faturar"] }, { os: "OS-201", marcados: [C, F], vencimento: D45, ...BOLETO }),
  f("pagamento", "fecha a os da padaria, o cliente vai pagar em duas parcelas no dinheiro", { cliente: "padaria", passos: ["faturar"] }, { os: "OS-202", marcados: [C, F], vencimento: PADRAO, parcelas: 2, forma: "DINHEIRO" }),
  f("pagamento", "fecha a 201 e fatura 1 + 3 no boleto", { os: "201", passos: ["faturar"] }, { os: "OS-201", marcados: [C, F], vencimento: HOJE, parcelas: 4, ...BOLETO }),
  f("pagamento", "da baxa na 205 e cobra em tres vez no pix", { os: "205", passos: ["faturar"] }, { os: "OS-205", marcados: [C, F], vencimento: PADRAO, parcelas: 3, forma: "PIX" }),
  f("pagamento", "fecha a 205 e fatura 28 dias no boleto", { os: "205", passos: ["faturar"] }, { os: "OS-205", marcados: [C, F], vencimento: D28, ...BOLETO }),
  f("pagamento", "fecha a 201 em 3x no pix", { os: "201" }, { os: "OS-201", marcados: [C, F], vencimento: PADRAO, parcelas: 3, forma: "PIX" }),
  f("pagamento", "fecha a 201 e fatura, nova visita em 90 dias", { os: "201", passos: ["faturar"] }, { os: "OS-201", marcados: [C, F], vencimento: PADRAO }),
  f("pagamento", "conclui a 205 e fatura com entrada de 200 e mais duas", { os: "205", passos: ["faturar"] }, { os: "OS-205", marcados: [C, F], vencimento: PADRAO, aviso: "Entrada com valor próprio não cabe no cartão" }),
  f("pagamento", "fecha a 201 e fatura no pix ou no boleto", { os: "201", passos: ["faturar"] }, { os: "OS-201", marcados: [C, F], vencimento: PADRAO, aviso: "A frase traz mais de uma forma de pagamento." }),
  f("pagamento", "fecha a 202 e fatura em 3x a cada 15 dias", { os: "202", passos: ["faturar"] }, { os: "OS-202", marcados: [C, F], vencimento: PADRAO, aviso: "O cartão divide por mês." }),

  /* falta algo: o cartão sai, e o que falta aparece no próprio passo */
  f("falta algo", "fecha a os do vida plena e manda o relatório", { cliente: "vida plena", passos: ["relatorio"] }, { os: "OS-206", marcados: [], falta: { concluir: "Nenhum equipamento atendido na visita.", relatorio: "Nenhum contato marcado para receber o relatório por e-mail." } }),
  f("falta algo", "conclui a os da padaria pão quente e manda o relatório", { cliente: "padaria pão quente", passos: ["relatorio"] }, { os: "OS-202", marcados: [C], falta: { relatorio: "Nenhum contato marcado para receber o relatório por e-mail." } }),
  f("falta algo", "fecha a os do santa clara, troquei o compressor scroll, e fatura", { cliente: "santa clara", materiais: [{ nome: "compressor scroll", quantidade: 1 }], passos: ["faturar"] }, { os: "OS-201", marcados: [C], falta: { materiais: 'Nenhum produto com "compressor scroll" no cadastro.' } }),
  f("falta algo", "terminei no sabor da serra, usei tubo", { cliente: "sabor da serra", materiais: [{ nome: "tubo" }] }, { os: "OS-205", marcados: [M, C], materiais: [`? m de ${TUBO}`] }),
  f("falta algo", "fecha a 201 com 1 rolo de tubo de cobre", { os: "201", materiais: [{ nome: "tubo de cobre", quantidade: 1, unidade: "rolo" }] }, { os: "OS-201", marcados: [M, C], materiais: [`? m de ${TUBO}`] }),
  f("falta algo", "encerra a os 204 da escola horizonte e manda o relatório", { os: "204", cliente: "escola horizonte", passos: ["relatorio"] }, { os: "OS-204", marcados: [C], falta: { relatorio: "O cliente recebe o relatório só por WhatsApp." } }),
  f("falta algo", "conclui a os da padaria pão quente, emite a nota e o boleto", { cliente: "padaria pão quente", passos: ["nota", "boleto"] }, { os: "OS-202", marcados: [C, F], ...BOLETO, vencimento: PADRAO, falta: { nota: "", ...ESPERA } }),
  f("falta algo", "fecha a os 207 e fatura", { os: "207", passos: ["faturar"] }, { os: "OS-207", marcados: [C], falta: { faturar: "A OS não tem item com valor a cobrar." } }),
  f("falta algo", "fecha a os 201 e manda o boleto", { os: "201", passos: ["boleto"] }, { os: "OS-201", marcados: [C, F], ...BOLETO, vencimento: PADRAO, falta: ESPERA }),
  f("falta algo", "conclui a os 208 do bom preço filial", { os: "208", cliente: "bom preço filial" }, { os: "OS-208", marcados: [], falta: { concluir: "A visita de" } }),
];

/** A empresa da prova de fechar, com as OS que as frases citam */
export async function semearFrasesFechar(prisma: any, o: { chaveEmail: string }) {
  await semearFecharOs(prisma, o);
  const endereco = { cep: "75250-000", endereco: "Av. Goiás", numero: "200", bairro: "Centro", cidade: "Senador Canedo", estado: "GO" };
  for (const [id, nome, nomeFantasia, cpfCnpj, extra] of [
    ["c-ser", "Restaurante Sabor da Serra Ltda", "Sabor da Serra", "44555666000181", { ...endereco, emailsFaturamento: ["financeiro@sabordaserra.exemplo"] }],
    ["c-vid", "Clínica Vida Plena Ltda", "Vida Plena", "88999000000181", {}],
  ] as const) await prisma.cliente.create({ data: { id, empresaId: "e1", nome, nomeFantasia, cpfCnpj, ...extra, unidades: { create: [{ id: `un-${id}`, empresaId: "e1", nome: "Sede" }] } } });
  await prisma.contatoCliente.create({ data: { id: "k-marta", empresaId: "e1", clienteId: "c-ser", nome: "Marta Dias", email: "marta@sabordaserra.exemplo" } });
  await prisma.comunicacaoPreferencia.create({ data: { empresaId: "e1", clienteId: "c-ser", contatoId: "k-marta", tipo: "ORDENS", canal: "EMAIL" } });
  await prisma.produto.createMany({ data: [
    { id: "p-filtro", empresaId: "e1", codigo: 6, nome: FILTRO, unidade: "un", saldo: 20, valorPadrao: 60 },
    { id: "p-correia", empresaId: "e1", codigo: 7, nome: CORREIA, unidade: "un", saldo: 6, valorPadrao: 35 },
  ] });
  await novaOs(prisma, { id: "os-201", cliente: "c-hsc", descricao: "Split da UTI sem gelar" });
  await novaOs(prisma, { id: "os-202", cliente: "c-pao", descricao: "Câmara fria não segura a temperatura" });
  await novaOs(prisma, { id: "os-203", cliente: "c-esc", descricao: "Split da sala 1 pingando", visitas: ["2026-12-14T14:00"] });
  await novaOs(prisma, { id: "os-204", cliente: "c-esc", descricao: "Preventiva da cantina", tecnico: "t-ana" });
  await novaOs(prisma, { id: "os-205", cliente: "c-ser", descricao: "Limpeza do cassete do salão", tecnico: "t-ana" });
  await novaOs(prisma, { id: "os-206", cliente: "c-vid", descricao: "Preventiva do consultório", tipo: "to-pre" });
  await novaOs(prisma, { id: "os-207", cliente: "c-bp1", descricao: "Vistoria sem custo", valor: 0 });
  await novaOs(prisma, { id: "os-208", cliente: "c-bp2", descricao: "Retorno marcado", visitas: ["2026-12-20T08:00"] });
}
