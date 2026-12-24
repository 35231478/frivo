/**
 * LISTAS PRONTAS por serviço (24/12, cada tipo de serviço no app): sem modelo próprio, a instalação, o conserto e a
 * desinstalação abriam o checklist da preventiva ("Limpeza dos filtros de ar") e ninguém perguntava do vácuo, da carga
 * nem do defeito. O escritório escolhe a lista ao criar o modelo do tipo de equipamento, confere e ajusta.
 *
 * Curtas de propósito (o técnico não fica preso no celular): o completo continua nos formulários da biblioteca
 * (lib/formularios/biblioteca), de onde vêm os textos. Regras das medições:
 *  - faixa só com fonte: o vácuo do split (manual do MMA, biblioteca › MMA_SPLIT) e as referências que o sistema já usa
 *    em "Aplicar faixas sugeridas" e que não dependem do fluido (lib/checklist/faixas);
 *  - pressão depende do fluido: entra sem faixa, e a empresa aplica a do fluido dela;
 *  - o que não se aplica ao aparelho, o técnico responde "Não se aplica".
 */
import { FAIXAS_SUGERIDAS, GRANDEZA, ehCalculada, type Grandeza } from "@/lib/checklist/faixas";
import type { TipoRespostaItem } from "@/lib/checklist/tipo";

export const SERVICOS_PRONTOS = ["INSTALACAO", "CORRETIVA", "DESINSTALACAO", "LIMPEZA_QUIMICA", "VISTORIA"] as const;
export type ServicoPronto = (typeof SERVICOS_PRONTOS)[number];
export const NOME_SERVICO_PRONTO: Record<ServicoPronto, string> = {
  INSTALACAO: "Instalação", CORRETIVA: "Manutenção corretiva", DESINSTALACAO: "Desinstalação", LIMPEZA_QUIMICA: "Limpeza química", VISTORIA: "Vistoria",
};

export interface ItemPronto {
  texto: string; tipoResposta: TipoRespostaItem; pedirFoto: boolean; pedirObservacao: boolean;
  unidade: string | null; grandeza: Grandeza | null; valorMin: number | null; valorMax: number | null;
}

const base: Omit<ItemPronto, "texto"> = { tipoResposta: "OK_ATENCAO_NA", pedirFoto: false, pedirObservacao: false, unidade: null, grandeza: null, valorMin: null, valorMax: null };
const ok = (texto: string): ItemPronto => ({ ...base, texto });
const foto = (texto: string): ItemPronto => ({ ...base, texto, pedirFoto: true });
const escrito = (texto: string): ItemPronto => ({ ...base, texto, tipoResposta: "TEXTO_LONGO" });
const medir = (texto: string, unidade: string, max: number | null = null): ItemPronto => ({ ...base, texto, tipoResposta: "MEDICAO", unidade, valorMax: max });
/** Medição que o sistema reconhece. `comFaixa`: a referência que não depende do fluido */
const grandeza = (g: Grandeza, comFaixa = false): ItemPronto => {
  const s = comFaixa ? FAIXAS_SUGERIDAS[g] : undefined;
  return { ...base, texto: GRANDEZA[g].nome, tipoResposta: "MEDICAO", unidade: s?.unidade ?? GRANDEZA[g].unidade, grandeza: g, valorMin: s?.geral?.[0] ?? null, valorMax: s?.geral?.[1] ?? null };
};

type Familia = "SPLIT" | "VRF" | "CHILLER" | "FANCOIL" | "CAMARA";
const FAMILIA: Record<string, Familia> = { VRF: "VRF", CHILLER: "CHILLER", FANCOIL: "FANCOIL", CAMARA_FRIA: "CAMARA" };
/** O limite de vácuo do manual do MMA é para janela e minisplit: os demais seguem o fabricante (sem faixa) */
const VACUO_DO_MMA = new Set(["AR_CONDICIONADO_SPLIT", "PISO_TETO", "CASSETE"]);

const AR = [grandeza("INSUFLAMENTO", true), grandeza("RETORNO"), grandeza("DELTA_T", true)];
const AGUA = [grandeza("AGUA_ENTRADA"), grandeza("AGUA_SAIDA", true), grandeza("DELTA_T_AGUA", true)];
const PRESSOES = [grandeza("SUCCAO"), grandeza("DESCARGA")];
const SUB_RESFRIAMENTO = medir("Sub-resfriamento", "K");
const TENSAO = medir("Tensão de alimentação", "V");
const CORRENTE = grandeza("CORRENTE_COMPRESSOR");
const CARGA = medir("Fluido refrigerante adicionado", "kg");
const ELETRICA_NOVA = foto("Circuito e disjuntor exclusivos, com aterramento");
const ETIQUETA = foto("Etiqueta do equipamento");

/** As medições que mostram que o aparelho ficou bom, por equipamento */
const DEPOIS: Record<Familia, ItemPronto[]> = {
  SPLIT: [...PRESSOES, grandeza("SUPERAQUECIMENTO", true), CORRENTE, ...AR],
  VRF: [...PRESSOES, grandeza("SUPERAQUECIMENTO", true), CORRENTE, ...AR],
  CHILLER: [...PRESSOES, grandeza("SUPERAQUECIMENTO"), SUB_RESFRIAMENTO, CORRENTE, ...AGUA],
  FANCOIL: [grandeza("CORRENTE_VENTILADORES"), ...AGUA, ...AR],
  CAMARA: [...PRESSOES, grandeza("SUPERAQUECIMENTO"), CORRENTE, medir("Setpoint da câmara", "°C"), medir("Temperatura da câmara ao sair", "°C")],
};

const instalacao = (f: Familia, vacuoDoMma: boolean): ItemPronto[] => {
  if (f === "FANCOIL") {
    return [
      foto("Fixação e nivelamento do equipamento"), ok("Ligação de água sem vazamento"), ok("Válvula de água e atuador"), ok("Dreno: teste de escoamento com água"),
      ELETRICA_NOVA, TENSAO, ...DEPOIS.FANCOIL, ETIQUETA, ok("Cliente orientado sobre uso e conservação"),
    ];
  }
  if (f === "CHILLER") {
    return [
      foto("Base, nivelamento e amortecedores"), ok("Circuito de água limpo, com filtro e sem vazamento"), ok("Chave de fluxo de água"), medir("Vazão de água", "m³/h"),
      ELETRICA_NOVA, TENSAO, ok("Parâmetros e proteções configurados"), ...DEPOIS.CHILLER, ETIQUETA, ok("Cliente orientado sobre uso e conservação"),
    ];
  }
  const camara = f === "CAMARA";
  return [
    foto(camara ? "Painéis, porta e vedação da câmara" : "Fixação e nivelamento das unidades"),
    medir("Comprimento da tubulação", "m"), ok("Isolamento térmico da tubulação"),
    ok("Teste de estanqueidade com nitrogênio"), medir("Pressão do teste de estanqueidade", "psi"),
    medir("Vácuo com a bomba ligada", "µmHg", vacuoDoMma ? 500 : null),
    medir(vacuoDoMma ? "Vácuo após 5 minutos com a bomba desligada" : "Vácuo com a bomba desligada", "µmHg", vacuoDoMma ? 1500 : null),
    CARGA, ok("Dreno: teste de escoamento com água"), ELETRICA_NOVA, TENSAO,
    ...(f === "VRF" ? [ok("Endereçamento e comunicação das unidades")] : []),
    ...(camara ? [ok("Ciclos de degelo programados")] : []),
    ...DEPOIS[f], ETIQUETA, ok("Cliente orientado sobre uso e conservação"),
  ];
};

const corretiva = (f: Familia): ItemPronto[] => [
  escrito("Defeito encontrado"),
  ...(f === "CAMARA" ? [medir("Temperatura da câmara ao chegar", "°C")] : []),
  escrito("Serviço realizado"),
  foto("Peça trocada ou ponto reparado"),
  ...(f === "FANCOIL" ? [ok("Vazamento de água")] : [ok("Vazamento de fluido refrigerante"), CARGA]),
  ...(f === "CAMARA" ? [ok("Degelo (resistências e ciclo)"), ok("Porta e gaxetas")] : []),
  ...DEPOIS[f],
  ok("Funcionamento testado após o reparo"),
];

const desinstalacao = (f: Familia): ItemPronto[] => [
  ok("Alimentação elétrica desligada e isolada"),
  ...(f === "FANCOIL" ? [] : [ok("Fluido refrigerante recolhido"), medir("Quantidade de fluido recolhida", "kg"), ok("Tubulações tamponadas")]),
  ...(f === "FANCOIL" || f === "CHILLER" ? [ok("Registros de água fechados e circuito drenado")] : []),
  foto("Equipamento retirado"), ETIQUETA, foto("Local após a retirada"), escrito("Destino do equipamento"),
];

const limpezaQuimica = (f: Familia): ItemPronto[] => {
  if (f === "CHILLER") {
    return [
      ok("Equipamento desligado e parte elétrica protegida"), escrito("Produto utilizado"), foto("Condensador limpo"), ok("Circuito enxaguado e produto neutralizado"),
      grandeza("DESCARGA"), CORRENTE, ...AGUA, ok("Funcionamento testado após a limpeza"),
    ];
  }
  return [
    ok("Funcionamento antes da limpeza"), ok("Equipamento desligado e parte elétrica protegida"), escrito("Produto utilizado"),
    ...(f === "CAMARA" ? [] : [ok("Filtros de ar")]),
    foto("Serpentina da unidade interna"), foto(f === "CAMARA" ? "Hélices dos ventiladores" : "Turbina ou hélice"), ok("Bandeja e dreno: teste de escoamento com água"),
    ...(f === "FANCOIL" ? [] : [ok("Serpentina da unidade externa")]),
    ...(f === "CAMARA" ? [medir("Temperatura da câmara ao sair", "°C")] : AR),
    ok("Funcionamento testado após a limpeza"),
  ];
};

const vistoria = (f: Familia): ItemPronto[] => [
  ETIQUETA, foto("Equipamento e local"), ok("Acesso ao equipamento"), foto("Ponto elétrico e disjuntor"),
  ...(f === "CHILLER" ? [ok("Circuito de água")] : [ok("Dreno")]),
  ...(f === "CHILLER" || f === "FANCOIL" ? [] : [medir("Comprimento da tubulação", "m")]),
  ok("Estado de conservação"), ok("Risco à segurança"), escrito("Serviço recomendado"),
];

/** A lista pronta do serviço para o tipo de equipamento (pela chave do tipo de fábrica; os demais, a do split). */
export function listaPronta(servico: ServicoPronto, chaveEnum: string | null | undefined): ItemPronto[] {
  const f = FAMILIA[chaveEnum ?? ""] ?? "SPLIT";
  if (servico === "INSTALACAO") return instalacao(f, VACUO_DO_MMA.has(chaveEnum ?? ""));
  if (servico === "CORRETIVA") return corretiva(f);
  if (servico === "DESINSTALACAO") return desinstalacao(f);
  if (servico === "LIMPEZA_QUIMICA") return limpezaQuimica(f);
  return vistoria(f);
}

/** "20 itens, 12 com medição" (o ΔT é calculado: conta como item, como na lista do modelo, e não como medição) */
export function resumoDaLista(itens: readonly ItemPronto[]): string {
  const n = itens.filter((i) => i.tipoResposta === "MEDICAO" && !ehCalculada(i.grandeza)).length;
  return `${itens.length} itens${n ? `, ${n} com medição` : ""}`;
}
