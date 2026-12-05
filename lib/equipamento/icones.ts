/**
 * Os ÍCONES do tipo de equipamento: um conjunto só, usado na tela do escritório, no app do técnico, no relatório
 * (link e PDF) e no cadastro do tipo (Configurações › Tipos de equipamento, campo "Ícone").
 *
 * Puro (sem React, sem pdf-lib, sem banco): serve no servidor, no navegador e no gerador de PDF.
 *  - tela: components/equipamento/icone-equipamento.tsx (`<IconeEquipamento icone=... />`);
 *  - PDF: lib/pdf/icone-equipamento.ts (`desenharIconeEquipamento` / `iconeNoDesenho`).
 *
 * Os desenhos: `d` de `<path>` SVG num quadro 0 0 24 24, SÓ TRAÇO (sem preenchimento), traço `TRACO_ICONE`, pontas e
 * cantos arredondados. Só comandos que o `drawSvgPath` do pdf-lib desenha igual ao navegador (M/L/H/V/C/Q/A/Z).
 */

export type IconeEquipamento = "hiwall" | "cassete" | "pisoTeto" | "duto" | "janela" | "condensadora" | "vrf" | "generico";

/** Espessura do traço no quadro 24 x 24 (a tela e o PDF usam a mesma) */
export const TRACO_ICONE = 1.75;

/** Círculo como dois arcos (o pdf-lib e o navegador desenham igual) */
const circulo = (cx: number, cy: number, r: number) => `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`;

export const ICONES_EQUIPAMENTO: Record<IconeEquipamento, { nome: string; caminhos: readonly string[] }> = {
  // caixa larga e baixa na parede, aleta embaixo e o ar saindo
  hiwall: {
    nome: "Split hi-wall",
    caminhos: [
      "M4 5h16a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z",
      "M5.5 10h13",
      "M8 16c-1 1.5-1 3 0 4.5",
      "M12 16v4.5",
      "M16 16c1 1.5 1 3 0 4.5",
    ],
  },
  // quadrado visto de baixo: as 4 saídas nas bordas e a grelha no meio
  cassete: {
    nome: "Cassete",
    caminhos: [
      "M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z",
      "M8.5 6.5h7",
      "M8.5 17.5h7",
      "M6.5 8.5v7",
      "M17.5 8.5v7",
      "M10 10h4v4h-4z",
    ],
  },
  // presa no teto, caixa larga com a saída na frente e o ar indo para a frente
  pisoTeto: {
    nome: "Piso-teto",
    caminhos: [
      "M2 3h20",
      "M5 5h14a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z",
      "M6 8.75h12v3H6z",
      "M7 17l-1.5 3.5",
      "M12 17v3.5",
      "M17 17l1.5 3.5",
    ],
  },
  // trecho de duto retangular (com as flanges) e o difusor de lâminas
  duto: {
    nome: "Duto",
    caminhos: [
      "M2 7h20",
      "M2 17h20",
      "M4 5v14",
      "M20 5v14",
      "M8 9.5h8v5H8z",
      "M10.67 9.5v5",
      "M13.33 9.5v5",
    ],
  },
  // caixa com a grade na frente e os comandos ao lado
  janela: {
    nome: "Janela",
    caminhos: [
      "M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z",
      "M16 4v16",
      "M5 8h8",
      "M5 11h8",
      "M5 14h8",
      "M5 17h8",
      circulo(19, 8.5, 1.25),
      "M18 13h2",
      "M18 16h2",
    ],
  },
  // caixa com o ventilador redondo, a grade ao lado e os pés
  condensadora: {
    nome: "Condensadora",
    caminhos: [
      "M4 5h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z",
      circulo(9, 12, 5),
      circulo(9, 12, 1),
      "M9 11V8.5",
      "M9.87 12.5l2.16 1.25",
      "M8.13 12.5l-2.16 1.25",
      "M17 9v6",
      "M19.5 9v6",
      "M6 19v2",
      "M18 19v2",
    ],
  },
  // caixa grande com 2 ventiladores no alto e a grade embaixo
  vrf: {
    nome: "VRF / chiller",
    caminhos: [
      "M4 3h16a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z",
      circulo(7.5, 8.5, 3),
      circulo(16.5, 8.5, 3),
      "M2 13.5h20",
      "M5 16.5h14",
      "M5 18.5h14",
    ],
  },
  // floco de neve (6 braços)
  generico: {
    nome: "Genérico",
    caminhos: [
      "M12 2v20",
      "M3.34 7l17.32 10",
      "M3.34 17l17.32-10",
      "M9.5 3L12 5.5L14.5 3",
      "M9.5 21L12 18.5L14.5 21",
      "M18.54 5.33L17.63 8.75L21.04 9.67",
      "M5.46 5.33L6.37 8.75L2.96 9.67",
      "M18.54 18.67L17.63 15.25L21.04 14.33",
      "M5.46 18.67L6.37 15.25L2.96 14.33",
    ],
  },
};

/** A ordem da escolha na tela (campo "Ícone" do tipo de equipamento) */
export const ICONES_NA_TELA: IconeEquipamento[] = ["hiwall", "cassete", "pisoTeto", "duto", "janela", "condensadora", "vrf", "generico"];

/**
 * O ícone pelo tipo base (`TipoEquipamentoCustom.chaveEnum` ou `Equipamento.tipo`, ver LABELS_TIPO_EQUIPAMENTO em
 * lib/utils.ts). Um tipo fora desta tabela fica com o genérico.
 */
export const ICONE_POR_TIPO_BASE: Readonly<Record<string, IconeEquipamento>> = {
  AR_CONDICIONADO_SPLIT: "hiwall",
  EVAPORADORA: "hiwall",
  CASSETE: "cassete",
  PISO_TETO: "pisoTeto",
  AR_CONDICIONADO_CENTRAL: "duto",
  SELF_CONTAINED: "duto",
  FANCOIL: "duto",
  AR_CONDICIONADO_JANELA: "janela",
  CONDENSADORA: "condensadora",
  VRF: "vrf",
  CHILLER: "vrf",
  TORRE_RESFRIAMENTO: "vrf",
  AR_CONDICIONADO_PORTATIL: "generico",
  CAMARA_FRIA: "generico",
  CAMARA_CLIMATIZADA: "generico",
  REFRIGERADOR_COMERCIAL: "generico",
  CONGELADOR_COMERCIAL: "generico",
  OUTRO: "generico",
};

/** O ícone, se for um dos do conjunto; qualquer outra coisa (vazio, texto antigo, outro tipo): null */
export function iconeValido(v: unknown): IconeEquipamento | null {
  return typeof v === "string" && Object.prototype.hasOwnProperty.call(ICONES_EQUIPAMENTO, v) ? (v as IconeEquipamento) : null;
}

/** O ícone automático de um tipo base (enum); sem tipo ou fora da tabela: genérico */
export function iconeDoTipoBase(tipoEnum: string | null | undefined): IconeEquipamento {
  return (tipoEnum && Object.prototype.hasOwnProperty.call(ICONE_POR_TIPO_BASE, tipoEnum) ? ICONE_POR_TIPO_BASE[tipoEnum] : null) ?? "generico";
}

/**
 * O ícone de um equipamento: o escolhido no cadastro do tipo, quando válido; senão o do tipo base do cadastro
 * (`chaveEnum`) ou, na falta dele, o do `Equipamento.tipo` (`tipoEnum`); sem nada, o genérico.
 */
export function iconeDoTipo(
  tipo: { icone?: string | null; chaveEnum?: string | null } | null | undefined,
  tipoEnum?: string | null,
): IconeEquipamento {
  return iconeValido(tipo?.icone) ?? iconeDoTipoBase(tipo?.chaveEnum || tipoEnum);
}
