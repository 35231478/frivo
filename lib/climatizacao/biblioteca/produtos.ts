import type { FamiliaBib, ProdutoBib } from "./tipos";

/** Os produtos da biblioteca: nome técnico, sem marca, sem preço e sem dado fiscal (NCM e CEST são da empresa). */

export const FAMILIAS: readonly { id: FamiliaBib; nome: string }[] = [
  { id: "cobre", nome: "Cobre e isolamento" },
  { id: "eletrica", nome: "Elétrica" },
  { id: "fixacao", nome: "Fixação, dreno e solda" },
  { id: "fluidos", nome: "Fluidos e nitrogênio" },
  { id: "limpeza", nome: "Limpeza e filtros" },
  { id: "pecas", nome: "Peças de reposição" },
];

export const BITOLAS = ["1/4", "3/8", "1/2", "5/8", "3/4", "7/8"] as const;
export type Bitola = (typeof BITOLAS)[number];
export const tubo = (b: Bitola) => `tubo-cobre-${b.replace("/", "-")}`;
export const isolamento = (b: Bitola) => `isolamento-${b.replace("/", "-")}`;

const material = (familia: FamiliaBib, id: string, nome: string, unidade: string, descricao?: string): ProdutoBib => ({ id, nome, unidade, familia, uso: "MATERIAL", ...(descricao && { descricao }) });
const peca = (id: string, nome: string, descricao?: string): ProdutoBib => ({ id, nome, unidade: "un", familia: "pecas", uso: "PECA", ...(descricao && { descricao }) });
const CONFERIR_PECA = "Conferir o código e a tensão na etiqueta do equipamento.";

export const PRODUTOS: readonly ProdutoBib[] = [
  ...BITOLAS.map((b) => material("cobre", tubo(b), `Tubo de cobre ${b}"`, "m")),
  ...BITOLAS.map((b) => material("cobre", isolamento(b), `Isolamento térmico elastomérico ${b}"`, "m")),
  material("cobre", "fita-pvc", "Fita de PVC para acabamento da linha", "rl"),

  material("eletrica", "cabo-pp-4x1-5", "Cabo PP 4 x 1,5 mm²", "m"),
  material("eletrica", "cabo-pp-4x2-5", "Cabo PP 4 x 2,5 mm²", "m"),
  material("eletrica", "cabo-pp-4x4", "Cabo PP 4 x 4 mm²", "m"),
  material("eletrica", "fita-isolante", "Fita isolante", "rl"),
  material("eletrica", "terminal-eletrico", "Terminal elétrico pré-isolado", "un"),
  material("eletrica", "disjuntor-bipolar-16", "Disjuntor bipolar 16 A", "un"),
  material("eletrica", "disjuntor-bipolar-20", "Disjuntor bipolar 20 A", "un"),
  material("eletrica", "disjuntor-bipolar-32", "Disjuntor bipolar 32 A", "un"),

  material("fixacao", "suporte-condensadora-12", "Suporte para condensadora até 12.000 BTU/h", "par"),
  material("fixacao", "suporte-condensadora-30", "Suporte para condensadora de 18.000 a 30.000 BTU/h", "par"),
  material("fixacao", "suporte-condensadora-60", "Suporte para condensadora de 36.000 a 60.000 BTU/h", "par"),
  material("fixacao", "calco-borracha", "Calço de borracha antivibração", "un"),
  material("fixacao", "parafuso-bucha", "Parafuso com bucha", "un"),
  material("fixacao", "barra-roscada", "Barra roscada para fixação no teto", "m"),
  material("fixacao", "mangueira-dreno", "Mangueira de dreno", "m"),
  material("fixacao", "tubo-pvc-25", "Tubo de PVC soldável 25 mm", "m"),
  material("fixacao", "vareta-solda", "Vareta de solda cobre-fósforo", "un"),
  material("fixacao", "porca-flange", "Porca para flange", "un", "Informar a bitola na compra."),

  material("fluidos", "fluido-r32", "Fluido refrigerante R-32", "kg", "Inflamável (classe A2L)."),
  material("fluidos", "fluido-r410a", "Fluido refrigerante R-410A", "kg"),
  material("fluidos", "fluido-r22", "Fluido refrigerante R-22", "kg"),
  material("fluidos", "fluido-r134a", "Fluido refrigerante R-134a", "kg"),
  material("fluidos", "fluido-r404a", "Fluido refrigerante R-404A", "kg"),
  material("fluidos", "nitrogenio", "Nitrogênio para teste e solda", "m3"),
  material("fluidos", "oleo-compressor", "Óleo para compressor", "l", "Usar o óleo indicado para o fluido do equipamento."),

  material("limpeza", "detergente-serpentina", "Detergente para serpentina da evaporadora", "l"),
  material("limpeza", "desincrustante-condensadora", "Desincrustante para condensadora", "l"),
  material("limpeza", "bactericida", "Bactericida para ar-condicionado", "l", "Informar o fabricante e o registro no cadastro do produto."),
  material("limpeza", "pastilha-bandeja", "Pastilha bactericida para bandeja", "un"),
  material("limpeza", "fluido-limpeza-circuito", "Fluido de limpeza para circuito frigorífico", "l"),
  material("limpeza", "manta-filtrante", "Manta filtrante G4", "m2"),
  { ...peca("filtro-ar-split", "Filtro de ar para split"), familia: "limpeza" },

  peca("capacitor-compressor", "Capacitor do compressor", "Conferir a capacitância (µF) e a tensão."),
  peca("capacitor-ventilador", "Capacitor do ventilador", "Conferir a capacitância (µF) e a tensão."),
  peca("placa-evaporadora", "Placa eletrônica da evaporadora", CONFERIR_PECA),
  peca("placa-condensadora", "Placa eletrônica da condensadora", CONFERIR_PECA),
  peca("motor-ventilador-evaporadora", "Motor ventilador da evaporadora", CONFERIR_PECA),
  peca("motor-ventilador-condensadora", "Motor ventilador da condensadora", CONFERIR_PECA),
  peca("motor-aletas", "Motor das aletas (direcionador de ar)"),
  peca("turbina-evaporadora", "Turbina da evaporadora"),
  peca("helice-condensadora", "Hélice da condensadora"),
  peca("sensor-temperatura", "Sensor de temperatura", "Conferir a resistência (kΩ) e o conector."),
  peca("contatora", "Contatora do compressor", "Conferir a corrente e a tensão da bobina."),
  peca("compressor-12", "Compressor para split até 12.000 BTU/h", "Conferir o fluido, a tensão e o código."),
  peca("compressor-30", "Compressor para split de 18.000 a 30.000 BTU/h", "Conferir o fluido, a tensão e o código."),
  peca("compressor-60", "Compressor para split de 36.000 a 60.000 BTU/h", "Conferir o fluido, a tensão e o código."),
  peca("filtro-secador", "Filtro secador", "Conferir a bitola e o fluido."),
  peca("valvula-servico", "Válvula de serviço da condensadora", "Conferir a bitola."),
  peca("bomba-dreno", "Bomba de dreno"),
  peca("controle-remoto", "Controle remoto para ar-condicionado"),
];
