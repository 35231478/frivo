/**
 * "Orçamento pela conversa": as frases da prova (tests/unit/frivo-ia-orcar-frases-pg), do jeito que o vendedor fala: por
 * voz, abreviado, com erro de digitação e com o termo comum. Empresa, clientes e pessoas fictícios.
 *
 * `dito` é o que um modelo copiaria da fala, SEM corrigir (a prova confere que cada trecho está na frase, com o erro
 * junto): achar o cadastro, a capacidade e o preço é trabalho do Frivo. Quantidades, metros e valores são a conta do modelo.
 * `certo` é o cartão inteiro: cliente, itens com preço e origem, prazo e garantia ditos.
 */
import { semearOrcar } from "./semente-orcar";

export type JeitoOrcar = "voz" | "abreviação" | "erro de digitação" | "termo comum" | "preço dito" | "parecidos" | "orçamento anterior" | "falta algo" | "não é pedido";
export interface DitoOrcar { cliente: string; local?: string; itens: { descricao: string; quantidade?: number; valor?: number; metros?: number; produto?: boolean }[]; prazo?: string; garantia?: string }
export interface CartaoOrcar { cliente: string; itens: string[]; prazo?: string; garantia?: string }
export interface FraseOrcar { jeito: JeitoOrcar; fala: string; dito: DitoOrcar; certo: CartaoOrcar | { escolher: string[] } | { erro: string } | { nada: true } }

/** "3 x Nome | 650 | CADASTRO | 5 m": em branco quando não há preço; "escolha" quando o item tem parecidos no cadastro */
export const linhaCerta = (quantidade: number, nome: string, preco: number | null, origem: string, metros?: number | null) =>
  `${String(quantidade).replace(".", ",")} x ${nome} | ${preco === null ? "em branco" : String(preco).replace(".", ",")} | ${origem}${metros ? ` | ${metros} m` : ""}`;

const f = (jeito: JeitoOrcar, fala: string, dito: DitoOrcar, certo: FraseOrcar["certo"]): FraseOrcar => ({ jeito, fala, dito, certo });
const um = (cliente: string, descricao: string, x: Partial<DitoOrcar["itens"][number]> = {}, y: Partial<DitoOrcar> = {}): DitoOrcar => ({ cliente, itens: [{ descricao, ...x }], ...y });

const SPLIT = (mil: number) => `Instalação de split hi-wall ${mil}.000 BTU/h`;
const HIG = "Higienização de split hi-wall", HIGK = "Higienização de cassete", GAS = "Carga de fluido refrigerante", PREV = "Manutenção preventiva de split hi-wall", K36 = "Instalação de cassete 36.000 BTU/h", DES = "Desinstalação de split hi-wall 12.000 BTU/h";
const APARELHO = "Split hi-wall inverter 12.000 BTU/h", SUPORTE = "Suporte para condensadora";
const i9 = (q = 1) => linhaCerta(q, SPLIT(9), 600, "CADASTRO"), i12 = (q = 1, m = 3) => linhaCerta(q, SPLIT(12), 650, "CADASTRO", m), i18 = (q = 1) => linhaCerta(q, SPLIT(18), 800, "CADASTRO"), i24 = (q = 1) => linhaCerta(q, SPLIT(24), 950, "CADASTRO");
const hig = (q = 1) => linhaCerta(q, HIG, 180, "CADASTRO"), gas = (q = 1) => linhaCerta(q, GAS, 280, "CADASTRO"), k36 = (q = 1) => linhaCerta(q, K36, 1200, "CADASTRO"), des = (q = 1) => linhaCerta(q, DES, 250, "CADASTRO");
/** O preço da preventiva vem do ORC-90, da Escola Horizonte */
const prev = (q = 1) => linhaCerta(q, PREV, 140, "ORCAMENTO");
const JOAO = "Clínica do Dr. João", PADARIA = "Padaria São João", ESCOLA = "Escola Horizonte", HOSPITAL = "Hospital Santa Clara", BOM = "Bom Preço", SORRISO = "Clínica Sorriso Feliz", SABOR = "Restaurante Sabor da Terra";
/** O prazo do orçamento anterior vai com o preço dele */
const P90 = "4 dias úteis";

export const FRASES_ORCAR: FraseOrcar[] = [
  /* voz */
  f("voz", "instalação de 3 splits de 12 mil na clínica do Dr. João, 5 metros de linha cada", um("clínica do Dr. João", "instalação de splits de 12 mil", { quantidade: 3, metros: 5 }), { cliente: JOAO, itens: [i12(3, 5)] }),
  f("voz", "faz um orçamento pra padaria são joão de instalação de dois splits de doze mil", um("padaria são joão", "instalação de dois splits de doze mil", { quantidade: 2 }), { cliente: PADARIA, itens: [i12(2)] }),
  f("voz", "quero um orçamento para o restaurante sabor da terra higienização de quatro splits com prazo de dois dias", um("restaurante sabor da terra", "higienização de quatro splits", { quantidade: 4 }, { prazo: "dois dias" }), { cliente: SABOR, itens: [hig(4)], prazo: "dois dias" }),
  f("voz", "monta uma proposta pra escola horizonte instalação de um split de dezoito mil e desinstalação do split de doze mil que está lá", { cliente: "escola horizonte", itens: [{ descricao: "instalação de um split de dezoito mil" }, { descricao: "desinstalação do split de doze mil" }] }, { cliente: ESCOLA, itens: [i18(), des()] }),
  f("voz", "orça pro bom preço a instalação de um cassete de trinta e seis mil", um("bom preço", "instalação de um cassete de trinta e seis mil"), { cliente: BOM, itens: [k36()] }),
  f("voz", "preciso de um orçamento de carga de fluido refrigerante para a clínica sorriso feliz com garantia de noventa dias", um("clínica sorriso feliz", "carga de fluido refrigerante", {}, { garantia: "noventa dias" }), { cliente: SORRISO, itens: [gas()], garantia: "noventa dias" }),
  f("voz", "prepara o orçamento do hospital santa clara na sede higienização de dez splits", um("hospital santa clara", "higienização de dez splits", { quantidade: 10 }, { local: "sede" }), { cliente: HOSPITAL, itens: [linhaCerta(10, HIG, 150, "TABELA")] }),
  f("voz", "o cliente da padaria são joão pediu a instalação de um ar condicionado de nove mil", um("padaria são joão", "instalação de um ar condicionado de nove mil"), { cliente: PADARIA, itens: [i9()] }),
  f("voz", "instalar três aparelhos de ar condicionado de vinte e quatro mil no restaurante sabor da terra", um("restaurante sabor da terra", "instalar aparelhos de ar condicionado de vinte e quatro mil", { quantidade: 3 }), { cliente: SABOR, itens: [i24(3)] }),
  f("voz", "faz um orçamento de venda de dois splits inverter de doze mil pro bom preço", um("bom preço", "splits inverter de doze mil", { quantidade: 2, produto: true }), { cliente: BOM, itens: [linhaCerta(2, APARELHO, 2300, "CADASTRO")] }),

  /* abreviação */
  f("abreviação", "orçamento sta clara 2 inst split 12k", um("sta clara", "inst split 12k", { quantidade: 2 }), { cliente: HOSPITAL, itens: [i12(2)] }),
  f("abreviação", "orc esc horizonte: 5 hig split", um("esc horizonte", "hig split", { quantidade: 5 }), { cliente: ESCOLA, itens: [hig(5)] }),
  f("abreviação", "orçamento pad são joão, inst. split 9k + inst. split 18k", { cliente: "pad são joão", itens: [{ descricao: "inst. split 9k" }, { descricao: "inst. split 18k" }] }, { cliente: PADARIA, itens: [i9(), i18()] }),
  f("abreviação", "orç bom preço 1 k7 36.000 instalação", um("bom preço", "k7 36.000 instalação", { quantidade: 1 }), { cliente: BOM, itens: [k36()] }),
  f("abreviação", "instalação 2 split 12.000 btus clin dr joão 7m linha", um("clin dr joão", "instalação split 12.000 btus", { quantidade: 2, metros: 7 }), { cliente: JOAO, itens: [i12(2, 7)] }),
  f("abreviação", "orçamento rest sabor da terra: inst 1 split 18000btu", um("rest sabor da terra", "inst split 18000btu", { quantidade: 1 }), { cliente: SABOR, itens: [i18()] }),
  f("abreviação", "proposta esc horizonte 3x instalação split 9000", um("esc horizonte", "instalação split 9000", { quantidade: 3 }), { cliente: ESCOLA, itens: [i9(3)] }),
  f("abreviação", "orçamento bom preço, 4 hig. split hw", um("bom preço", "hig. split hw", { quantidade: 4 }), { cliente: BOM, itens: [hig(4)] }),
  f("abreviação", "orçamento pad são joão inst split de 12", um("pad são joão", "inst split de 12"), { cliente: PADARIA, itens: [i12()] }),
  f("abreviação", "orçamento sorriso feliz 2 instalação split de 24", um("sorriso feliz", "instalação split de 24", { quantidade: 2 }), { cliente: SORRISO, itens: [i24(2)] }),

  /* erro de digitação */
  f("erro de digitação", "faz um orsamento pra padaria sao joao de instalasao de 2 split de 12 mil", um("padaria sao joao", "instalasao de split de 12 mil", { quantidade: 2 }), { cliente: PADARIA, itens: [i12(2)] }),
  f("erro de digitação", "orçamento pro sabor da tera, higienisação de 3 splits", um("sabor da tera", "higienisação de splits", { quantidade: 3 }), { cliente: SABOR, itens: [hig(3)] }),
  f("erro de digitação", "orcamento escola orizonte instalaçao de slpit 18 mil", um("escola orizonte", "instalaçao de slpit 18 mil"), { cliente: ESCOLA, itens: [i18()] }),
  f("erro de digitação", "faz um orçameto pro hospital santa clra: instalação de casete 36 mil", um("hospital santa clra", "instalação de casete 36 mil"), { cliente: HOSPITAL, itens: [k36()] }),
  f("erro de digitação", "orçamento bom presso carga de fluido refrijerante", um("bom presso", "carga de fluido refrijerante"), { cliente: BOM, itens: [gas()] }),
  f("erro de digitação", "monta orçamento clinica soriso feliz desistalação de split 12 mil", um("clinica soriso feliz", "desistalação de split 12 mil"), { cliente: SORRISO, itens: [des()] }),
  f("erro de digitação", "orçamento pra clinica do dr joao, instalacao de 2 splits d 9 mil", um("clinica do dr joao", "instalacao de splits d 9 mil", { quantidade: 2 }), { cliente: JOAO, itens: [i9(2)] }),
  f("erro de digitação", "fas um orçamento pro restaurante sabor da terra, manutenção prevetiva de 6 splits", um("restaurante sabor da terra", "manutenção prevetiva de splits", { quantidade: 6 }), { cliente: SABOR, itens: [prev(6)], prazo: P90 }),

  /* termo comum */
  f("termo comum", "orçamento de carga de gás pra padaria são joão", um("padaria são joão", "carga de gás"), { cliente: PADARIA, itens: [gas()] }),
  f("termo comum", "orçamento de limpeza de 3 splits na escola horizonte", um("escola horizonte", "limpeza de splits", { quantidade: 3 }), { cliente: ESCOLA, itens: [hig(3)] }),
  f("termo comum", "orçamento pra tirar um split de 12 mil na clínica sorriso feliz", um("clínica sorriso feliz", "tirar um split de 12 mil"), { cliente: SORRISO, itens: [des()] }),
  f("termo comum", "orçamento pra colocar 2 ar condicionado de 12 mil no bom preço", um("bom preço", "colocar ar condicionado de 12 mil", { quantidade: 2 }), { cliente: BOM, itens: [i12(2)] }),
  f("termo comum", "orçamento de recarga de gás no restaurante sabor da terra", um("restaurante sabor da terra", "recarga de gás"), { cliente: SABOR, itens: [gas()] }),
  f("termo comum", "orçamento pra lavar 4 ar condicionado da padaria são joão", um("padaria são joão", "lavar ar condicionado", { quantidade: 4 }), { cliente: PADARIA, itens: [hig(4)] }),
  f("termo comum", "orçamento de instalação de ar de 18 mil pra escola horizonte", um("escola horizonte", "instalação de ar de 18 mil"), { cliente: ESCOLA, itens: [i18()] }),
  f("termo comum", "orçamento de retirada de um split de 12 mil e instalação de outro de 24 mil no hospital santa clara", { cliente: "hospital santa clara", itens: [{ descricao: "retirada de um split de 12 mil" }, { descricao: "instalação de split de 24 mil" }] }, { cliente: HOSPITAL, itens: [des(), i24()] }),
  f("termo comum", "orçamento pro bom preço, montagem de um split de 9 mil", um("bom preço", "montagem de um split de 9 mil"), { cliente: BOM, itens: [i9()] }),

  /* preço dito: 12 mil é a capacidade; o valor é o da pessoa */
  f("preço dito", "orçamento pra padaria são joão, instalação de split de 12 mil por 700", um("padaria são joão", "instalação de split de 12 mil", { valor: 700 }), { cliente: PADARIA, itens: [linhaCerta(1, SPLIT(12), 700, "DITO", 3)] }),
  f("preço dito", "orçamento pro bom preço de 4 higienizações a 160 reais cada", um("bom preço", "higienizações", { quantidade: 4, valor: 160 }), { cliente: BOM, itens: [linhaCerta(4, "Higienizações", 160, "DITO escolha")] }),
  f("preço dito", "orçamento escola horizonte instalação de cassete 36 mil por mil e quinhentos", um("escola horizonte", "instalação de cassete 36 mil", { valor: 1500 }), { cliente: ESCOLA, itens: [linhaCerta(1, K36, 1500, "DITO")] }),
  f("preço dito", "orçamento sabor da terra, 2 splits de 18 mil instalação a R$ 850,00", um("sabor da terra", "splits de 18 mil instalação", { quantidade: 2, valor: 850 }), { cliente: SABOR, itens: [linhaCerta(2, SPLIT(18), 850, "DITO")] }),
  f("preço dito", "orçamento pro restaurante sabor da terra: pintura da casa de máquinas por 2 mil", um("restaurante sabor da terra", "pintura da casa de máquinas", { valor: 2000 }), { cliente: SABOR, itens: [linhaCerta(1, "Pintura da casa de máquinas", 2000, "DITO fora")] }),
  f("preço dito", "proposta pra clínica sorriso feliz, reforma da rede frigorígena por R$ 12 mil", um("clínica sorriso feliz", "reforma da rede frigorígena", { valor: 12000 }), { cliente: SORRISO, itens: [linhaCerta(1, "Reforma da rede frigorígena", 12000, "DITO fora")] }),
  f("preço dito", "orçamento pra escola horizonte, instalação de split de 12 mil com valor de 12 mil reais", um("escola horizonte", "instalação de split de 12 mil", { valor: 12000 }), { cliente: ESCOLA, itens: [linhaCerta(1, SPLIT(12), 12000, "DITO", 3)] }),
  f("preço dito", "orçamento pro bom preço de 6 suportes para condensadora a 55", um("bom preço", "suportes para condensadora", { quantidade: 6, valor: 55, produto: true }), { cliente: BOM, itens: [linhaCerta(6, SUPORTE, 55, "DITO")] }),
  f("preço dito", "instalação de um split de 12 mil na padaria são joão", um("padaria são joão", "instalação de um split de 12 mil", { valor: 12000 }), { erro: "O preço de cada item tem de ser o que a pessoa digitou" }),
  f("preço dito", "orçamento pra padaria são joão, instalação de split de 9 mil, garantia de 90 dias", um("padaria são joão", "instalação de split de 9 mil", { valor: 90 }), { erro: "O preço de cada item tem de ser o que a pessoa digitou" }),

  /* parecidos: pergunta o cliente; o item fica para escolher no cartão */
  f("parecidos", "orçamento de instalação de split de 12 mil na clínica vida", um("clínica vida", "instalação de split de 12 mil"), { escolher: ["Clínica Vida Norte", "Clínica Vida Sul"] }),
  f("parecidos", "faz um orçamento pro jardim das flores de 2 higienizações de split", um("jardim das flores", "higienizações de split", { quantidade: 2 }), { escolher: ["Condomínio Jardim das Flores", "Residencial Jardim das Flores"] }),
  f("parecidos", "orçamento pro residencial jardim das flores, higienização de 2 splits", um("residencial jardim das flores", "higienização de splits", { quantidade: 2 }), { cliente: "Residencial Jardim das Flores", itens: [hig(2)] }),
  f("parecidos", "orçamento clínica vida sul higienização de split", um("clínica vida sul", "higienização de split"), { cliente: "Clínica Vida Sul", itens: [hig()] }),
  f("parecidos", "orçamento de instalação de 2 splits na padaria são joão", um("padaria são joão", "instalação de splits", { quantidade: 2 }), { cliente: PADARIA, itens: [linhaCerta(2, "Instalação de splits", null, "SEM escolha")] }),
  f("parecidos", "orçamento de higienização pro bom preço", um("bom preço", "higienização"), { cliente: BOM, itens: [linhaCerta(1, "Higienização", null, "SEM escolha")] }),
  f("parecidos", "orçamento pra escola horizonte, instalação de split de 30 mil", um("escola horizonte", "instalação de split de 30 mil"), { cliente: ESCOLA, itens: [linhaCerta(1, "Instalação de split de 30 mil", null, "SEM escolha")] }),

  /* orçamento anterior */
  f("orçamento anterior", "orçamento de manutenção preventiva de 8 splits na escola horizonte", um("escola horizonte", "manutenção preventiva de splits", { quantidade: 8 }), { cliente: ESCOLA, itens: [prev(8)], prazo: P90 }),
  f("orçamento anterior", "orçamento pro bom preço de preventiva em 3 splits hi wall", um("bom preço", "preventiva splits hi wall", { quantidade: 3 }), { cliente: BOM, itens: [prev(3)], prazo: P90 }),
  f("orçamento anterior", "orçamento pra escola horizonte, manutenção preventiva de split por 150, prazo de 1 dia", um("escola horizonte", "manutenção preventiva de split", { valor: 150 }, { prazo: "1 dia" }), { cliente: ESCOLA, itens: [linhaCerta(1, PREV, 150, "DITO")], prazo: "1 dia" }),
  f("orçamento anterior", "orçamento pra padaria são joão de troca do quadro elétrico", um("padaria são joão", "troca do quadro elétrico"), { cliente: PADARIA, itens: [linhaCerta(1, "Troca do quadro elétrico", 900, "ORCAMENTO fora")], prazo: P90 }),

  /* falta algo */
  f("falta algo", "orçamento de higienização de cassete pra escola horizonte", um("escola horizonte", "higienização de cassete"), { cliente: ESCOLA, itens: [linhaCerta(1, HIGK, null, "SEM")] }),
  f("falta algo", "orçamento pro bom preço de pintura da casa de máquinas", um("bom preço", "pintura da casa de máquinas"), { cliente: BOM, itens: [linhaCerta(1, "Pintura da casa de máquinas", null, "SEM fora")] }),
  f("falta algo", "orçamento de instalação de split de 12 mil pro mercado estrela azul", um("mercado estrela azul", "instalação de split de 12 mil"), { erro: "mercado estrela azul" }),
  f("falta algo", "orçamento pra academia corpo em forma de 2 higienizações de split", um("academia corpo em forma", "higienizações de split", { quantidade: 2 }), { erro: "academia corpo em forma" }),
  f("falta algo", "orçamento sabor da terra instalação de split 12 mil e chaminé da churrasqueira", { cliente: "sabor da terra", itens: [{ descricao: "instalação de split 12 mil" }, { descricao: "chaminé da churrasqueira" }] }, { cliente: SABOR, itens: [i12(), linhaCerta(1, "Chaminé da churrasqueira", null, "SEM fora")] }),

  /* segunda leva: escritas depois das regras prontas e medidas uma vez antes de qualquer ajuste */
  f("voz", "me faz um orçamento pro restaurante sabor da terra de instalação de cinco splits de nove mil", um("restaurante sabor da terra", "instalação de cinco splits de nove mil", { quantidade: 5 }), { cliente: SABOR, itens: [i9(5)] }),
  f("voz", "a escola horizonte quer higienizar seis aparelhos split e instalar um de vinte e quatro mil", { cliente: "escola horizonte", itens: [{ descricao: "higienizar aparelhos split", quantidade: 6 }, { descricao: "instalar split de vinte e quatro mil" }] }, { cliente: ESCOLA, itens: [hig(6), i24()] }),
  f("voz", "prepara uma proposta pro hospital santa clara no anexo instalação de dois splits de dezoito mil prazo de cinco dias úteis", um("hospital santa clara", "instalação de dois splits de dezoito mil", { quantidade: 2 }, { local: "anexo", prazo: "cinco dias úteis" }), { cliente: HOSPITAL, itens: [i18(2)], prazo: "cinco dias úteis" }),
  f("voz", "gera um orçamento de três cargas de fluido refrigerante pro bom preço", um("bom preço", "cargas de fluido refrigerante", { quantidade: 3 }), { cliente: BOM, itens: [gas(3)] }),
  f("abreviação", "orç clin sorriso feliz 3 inst split 9mil", um("clin sorriso feliz", "inst split 9mil", { quantidade: 3 }), { cliente: SORRISO, itens: [i9(3)] }),
  f("abreviação", "orçamento pad são joão 2 desinst split 12k", um("pad são joão", "desinst split 12k", { quantidade: 2 }), { cliente: PADARIA, itens: [des(2)] }),
  f("abreviação", "orçamento esc horizonte manut prev 10 split", um("esc horizonte", "manut prev split", { quantidade: 10 }), { cliente: ESCOLA, itens: [prev(10)], prazo: P90 }),
  f("abreviação", "orç hosp sta clara inst 2 cassete 36k", um("hosp sta clara", "inst cassete 36k", { quantidade: 2 }), { cliente: HOSPITAL, itens: [k36(2)] }),
  f("erro de digitação", "orçamento padaria são jão instalação split 24 mil", um("padaria são jão", "instalação split 24 mil"), { cliente: PADARIA, itens: [i24()] }),
  f("erro de digitação", "faz orçamento pra escola horisonte de igienização de 4 splits", um("escola horisonte", "igienização de splits", { quantidade: 4 }), { cliente: ESCOLA, itens: [hig(4)] }),
  f("erro de digitação", "orçamento bom preco instlação de 2 split 12000", um("bom preco", "instlação de split 12000", { quantidade: 2 }), { cliente: BOM, itens: [i12(2)] }),
  f("erro de digitação", "cria orçamento clinica sorrizo feliz caraga de gás", um("clinica sorrizo feliz", "caraga de gás"), { cliente: SORRISO, itens: [gas()] }),
  f("termo comum", "orçamento pra remover 2 ar de 12 mil do restaurante sabor da terra", um("restaurante sabor da terra", "remover ar de 12 mil", { quantidade: 2 }), { cliente: SABOR, itens: [des(2)] }),
  f("termo comum", "orçamento pro bom preço, lavagem de 7 aparelhos de ar condicionado", um("bom preço", "lavagem de aparelhos de ar condicionado", { quantidade: 7 }), { cliente: BOM, itens: [hig(7)] }),
  f("termo comum", "orçamento pra padaria são joão, botar um ar condicionado de 18 mil", um("padaria são joão", "botar um ar condicionado de 18 mil"), { cliente: PADARIA, itens: [i18()] }),
  f("termo comum", "orçamento de limpar 2 splits na clínica sorriso feliz", um("clínica sorriso feliz", "limpar splits", { quantidade: 2 }), { cliente: SORRISO, itens: [hig(2)] }),
  f("preço dito", "orçamento pro restaurante sabor da terra, 5 higienizações de split por 170 cada", um("restaurante sabor da terra", "higienizações de split", { quantidade: 5, valor: 170 }), { cliente: SABOR, itens: [linhaCerta(5, HIG, 170, "DITO")] }),
  f("preço dito", "orçamento padaria são joão instalação split 9 mil valor 620,50", um("padaria são joão", "instalação split 9 mil", { valor: 620.5 }), { cliente: PADARIA, itens: [linhaCerta(1, SPLIT(9), 620.5, "DITO")] }),
  f("preço dito", "orçamento pro bom preço, instalação de split de 24 mil com 8 metros de linha", um("bom preço", "instalação de split de 24 mil", { valor: 8 }), { erro: "O preço de cada item tem de ser o que a pessoa digitou" }),
  f("parecidos", "orçamento condomínio jardim das flores 3 inst split 9k", um("condomínio jardim das flores", "inst split 9k", { quantidade: 3 }), { cliente: "Condomínio Jardim das Flores", itens: [i9(3)] }),
  f("parecidos", "proposta pra clínica vida de carga de gás", um("clínica vida", "carga de gás"), { escolher: ["Clínica Vida Norte", "Clínica Vida Sul"] }),
  f("orçamento anterior", "orçamento pro restaurante sabor da terra de troca de quadro elétrico", um("restaurante sabor da terra", "troca de quadro elétrico"), { cliente: SABOR, itens: [linhaCerta(1, "Troca de quadro elétrico", 900, "ORCAMENTO fora")], prazo: P90 }),
  f("falta algo", "orçamento pra padaria são joão, conserto da câmara fria", um("padaria são joão", "conserto da câmara fria"), { cliente: PADARIA, itens: [linhaCerta(1, "Conserto da câmara fria", null, "SEM fora")] }),
  f("não é pedido", "orçamento da escola horizonte já foi aprovado?", um("escola horizonte", "manutenção preventiva"), { nada: true }),

  /* não é pedido: nenhum cartão */
  f("não é pedido", "quanto custa a instalação de um split de 12 mil?", um("padaria são joão", "instalação de um split de 12 mil"), { nada: true }),
  f("não é pedido", "a instalação do split da padaria são joão já foi feita?", um("padaria são joão", "instalação do split"), { nada: true }),
  f("não é pedido", "quais clientes têm preventiva em janeiro?", um("escola horizonte", "preventiva"), { nada: true }),
];

/** O que o banco de frases precisa além da semente do orçamento */
export async function semearFrasesOrcar(prisma: any) {
  await semearOrcar(prisma);
  await prisma.servico.update({ where: { id: "sv" }, data: { valorPadrao: 280 } });
  await prisma.servico.createMany({ data: [
    { id: "s24", empresaId: "e1", nome: SPLIT(24), valorPadrao: 950 }, { id: "sk36", empresaId: "e1", nome: K36, valorPadrao: 1200 }, { id: "smp", empresaId: "e1", nome: PREV, valorPadrao: 160 },
  ] });
  const dia = "2026-10-20";
  await prisma.orcamento.create({ data: {
    id: "o90", empresaId: "e1", codigo: "ORC-90", nome: "Preventiva", tokenPublico: "t90", clienteId: "c5", criadoPorId: "u-dono", vendedorId: "u-dono", status: "APROVADO", prazoExecucao: P90, dataOrcamento: new Date(`${dia}T00:00:00Z`), criadoEm: new Date(`${dia}T15:00:00Z`),
    servicos: { create: [{ servicoId: "smp", descricao: PREV, valorUnitario: 140, valorTotal: 140, ordem: 0 }, { descricao: "Troca do quadro elétrico", valorUnitario: 900, valorTotal: 900, ordem: 1 }] },
  } });
}
