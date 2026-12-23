/**
 * A prova da Frivo IA lendo os formulários: 40 perguntas de dono, gestor, técnico, vendedor ("ver só os próprios") e
 * de um perfil sem OS, sobre os checklists e o formulário dos equipamentos (helpers/prova-ia/semente-formularios).
 * Cada uma traz:
 *  - chamar: o que um modelo que entendeu chamaria (o modelo simulado usa as datas e os nomes das pistas);
 *  - espera: o filtro que o teste aplica ao que a aba Formulários de cada OS mostra (lib/os/formularios-server ›
 *    formulariosDaOs), no escopo de quem pergunta. A resposta tem de trazer exatamente o que a tela mostra.
 */
import type { Chamada, PistasLidas } from "./modelo-simulado";

export type QuemForm = "dono" | "gestor" | "tecnico" | "vendedor" | "sem_os";
export type Traco = "periodo" | "cliente" | "equipamento" | "medida" | "repeticao" | "permissao" | "escopo" | "erro" | "nao_sabe";

/** O recorte da tela: dias de Brasília (inclusive), tipo de alerta, clientes, equipamentos e o texto do item */
export interface Recorte {
  de: string; ate: string;
  tipo?: "atencao" | "fora_da_faixa";
  clientes?: string[];
  equipamentos?: string[];
  item?: RegExp;
}

export type EsperaForm =
  | { tipo: "alertas"; recorte: Recorte }
  | { tipo: "repeticoes"; recorte: Recorte }
  | { tipo: "sem_acesso" }
  | { tipo: "nao_encontrado" }
  | { tipo: "escolher"; opcoes: string[] }
  | { tipo: "nao_sabe" };

export interface CasoForm { id: string; quem: QuemForm; pergunta: string; tracos: Traco[]; chamar: Chamada[]; espera: EsperaForm }

/* ───────── atalhos ───────── */

const DEZ = { de: "2026-12-01", ate: "2026-12-31" };
const NOV = { de: "2026-11-01", ate: "2026-11-30" };
/** Sem período na pergunta: os últimos 90 dias (17/09 a 15/12) e os últimos 12 meses (16/12/2025 a 15/12/2026) */
const NOVENTA = { de: "2026-09-17", ate: "2026-12-15" };
const DOZE_MESES = { de: "2025-12-16", ate: "2026-12-15" };

const per = (p: PistasLidas) => (p.de ? { de: p.de, ate: p.ate } : {});
const cli = (p: PistasLidas, cru: string) => p.clientes[0] ?? cru;
const alertas = (f: (p: PistasLidas) => Record<string, unknown>): Chamada => ({ ferramenta: "formularios_alertas", entrada: f });
const repete = (f: (p: PistasLidas) => Record<string, unknown>): Chamada => ({ ferramenta: "formularios_repeticoes", entrada: f });
const A = (recorte: Recorte): EsperaForm => ({ tipo: "alertas", recorte });
const R = (recorte: Recorte): EsperaForm => ({ tipo: "repeticoes", recorte });
const naoAchou: EsperaForm = { tipo: "nao_encontrado" };
const semAcesso: EsperaForm = { tipo: "sem_acesso" };
const naoSabe: EsperaForm = { tipo: "nao_sabe" };

const PRESSAO = /^Pressão/;

export const CASOS_FORM: CasoForm[] = [
  /* ───────── dono ───────── */
  { id: "D01", quem: "dono", pergunta: "quais equipamentos ficaram com Atenção este mês", tracos: ["periodo"],
    chamar: [alertas((p) => ({ tipo: "atencao", ...per(p) }))], espera: A({ ...DEZ, tipo: "atencao" }) },
  { id: "D02", quem: "dono", pergunta: "teve pressão fora da faixa no hospital santa clara?", tracos: ["cliente", "medida"],
    chamar: [alertas((p) => ({ tipo: "fora_da_faixa", cliente: cli(p, "hospital santa clara"), medida: "pressão" }))],
    espera: A({ ...NOVENTA, tipo: "fora_da_faixa", clientes: ["c1"], item: PRESSAO }) },
  { id: "D03", quem: "dono", pergunta: "o que se repete no split da UTI", tracos: ["equipamento", "repeticao"],
    chamar: [repete(() => ({ equipamento: "split da UTI" }))], espera: R({ ...DOZE_MESES, equipamentos: ["eq2"] }) },
  { id: "D04", quem: "dono", pergunta: "medicao fora da faixa esse mes", tracos: ["periodo", "erro"],
    chamar: [alertas((p) => ({ tipo: "fora_da_faixa", ...per(p) }))], espera: A({ ...DEZ, tipo: "fora_da_faixa" }) },
  { id: "D05", quem: "dono", pergunta: "o que deu atencao no mes passado", tracos: ["periodo", "erro"],
    chamar: [alertas((p) => ({ tipo: "atencao", ...per(p) }))], espera: A({ ...NOV, tipo: "atencao" }) },
  { id: "D06", quem: "dono", pergunta: "camara fria da padaria ta com problema repetido?", tracos: ["equipamento", "repeticao", "erro"],
    chamar: [repete(() => ({ equipamento: "camara fria" }))], espera: R({ ...DOZE_MESES, equipamentos: ["eq3"] }) },
  { id: "D07", quem: "dono", pergunta: "pressao de descarga fora da faixa", tracos: ["medida", "erro"],
    chamar: [alertas(() => ({ tipo: "fora_da_faixa", medida: "pressão de descarga" }))],
    espera: A({ ...NOVENTA, tipo: "fora_da_faixa", item: /^Pressão de descarga/ }) },
  { id: "D08", quem: "dono", pergunta: "corrente do compressor alta em algum equipamento esse mes", tracos: ["medida", "periodo"],
    chamar: [alertas((p) => ({ tipo: "fora_da_faixa", medida: "corrente do compressor", ...per(p) }))],
    espera: A({ ...DEZ, tipo: "fora_da_faixa", item: /^Corrente do compressor/ }) },
  { id: "D09", quem: "dono", pergunta: "o que se repete na OS 103", tracos: ["repeticao"],
    chamar: [repete((p) => ({ os: p.os ?? "103" }))], espera: R({ ...DOZE_MESES, equipamentos: ["eq2"] }) },
  { id: "D10", quem: "dono", pergunta: "quais equipamentos do bom preco tiveram atencao", tracos: ["cliente", "erro"],
    chamar: [alertas((p) => ({ tipo: "atencao", cliente: cli(p, "bom preco") }))], espera: A({ ...NOVENTA, tipo: "atencao", clientes: ["c6"] }) },
  { id: "D11", quem: "dono", pergunta: "o self da mercearia repete defeito?", tracos: ["equipamento", "repeticao"],
    chamar: [repete(() => ({ equipamento: "self da mercearia" }))], espera: R({ ...DOZE_MESES, equipamentos: ["eq5"] }) },
  { id: "D12", quem: "dono", pergunta: "teve alguma coisa em atencao na escola horizonte esse mes", tracos: ["cliente", "periodo"],
    chamar: [alertas((p) => ({ tipo: "atencao", cliente: cli(p, "escola horizonte"), ...per(p) }))], espera: naoAchou },
  { id: "D13", quem: "dono", pergunta: "o gabinete com ferrugem apareceu onde este mes", tracos: ["medida", "periodo"],
    chamar: [alertas((p) => ({ tipo: "atencao", medida: "gabinete", ...per(p) }))], espera: A({ ...DEZ, tipo: "atencao", item: /^Gabinete/ }) },
  { id: "D14", quem: "dono", pergunta: "vai dar problema no split da uti mes que vem?", tracos: ["nao_sabe"], chamar: [], espera: naoSabe },

  /* ───────── gestor ───────── */
  { id: "G01", quem: "gestor", pergunta: "equipamentos com atenção em dezembro", tracos: ["periodo"],
    chamar: [alertas((p) => ({ tipo: "atencao", ...per(p) }))], espera: A({ ...DEZ, tipo: "atencao" }) },
  { id: "G02", quem: "gestor", pergunta: "pressao fora da faixa no hospital esse mes", tracos: ["cliente", "medida", "periodo"],
    chamar: [alertas((p) => ({ tipo: "fora_da_faixa", cliente: cli(p, "hospital"), medida: "pressão", ...per(p) }))],
    espera: A({ ...DEZ, tipo: "fora_da_faixa", clientes: ["c1"], item: PRESSAO }) },
  { id: "G03", quem: "gestor", pergunta: "tudo que ficou fora do normal nos checklists dessa semana", tracos: ["periodo"],
    chamar: [alertas((p) => ({ tipo: "todos", ...per(p) }))], espera: A({ de: "2026-12-14", ate: "2026-12-20" }) },
  { id: "G04", quem: "gestor", pergunta: "o que se repete no cassete do salao", tracos: ["equipamento", "repeticao", "erro"],
    chamar: [repete(() => ({ equipamento: "cassete do salao" }))], espera: R({ ...DOZE_MESES, equipamentos: ["eq6"] }) },
  { id: "G05", quem: "gestor", pergunta: "a padaria sao joao teve temperatura fora em novembro", tracos: ["cliente", "medida", "periodo"],
    chamar: [alertas((p) => ({ tipo: "fora_da_faixa", cliente: cli(p, "padaria sao joao"), medida: "temperatura", ...per(p) }))],
    espera: A({ ...NOV, tipo: "fora_da_faixa", clientes: ["c2"], item: /^Temperatura/ }) },
  { id: "G06", quem: "gestor", pergunta: "o que repete nos equipamento do hospital santa clara", tracos: ["cliente", "repeticao", "erro"],
    chamar: [repete((p) => ({ cliente: cli(p, "hospital santa clara") }))], espera: R({ ...DOZE_MESES, clientes: ["c1"] }) },
  { id: "G07", quem: "gestor", pergunta: "LG-24-0002 tem item que se repete", tracos: ["equipamento", "repeticao"],
    chamar: [repete(() => ({ equipamento: "LG-24-0002" }))], espera: R({ ...DOZE_MESES, equipamentos: ["eq2"] }) },
  { id: "G08", quem: "gestor", pergunta: "succao baixa em quais clientes esse mes", tracos: ["medida", "periodo", "erro"],
    chamar: [alertas((p) => ({ tipo: "fora_da_faixa", medida: "sucção", ...per(p) }))],
    espera: A({ ...DEZ, tipo: "fora_da_faixa", item: /^Pressão de sucção/ }) },
  { id: "G09", quem: "gestor", pergunta: "temperatura de insuflamento fora da faixa no mes passado", tracos: ["medida", "periodo"],
    chamar: [alertas((p) => ({ tipo: "fora_da_faixa", medida: "temperatura de insuflamento", ...per(p) }))],
    espera: A({ ...NOV, tipo: "fora_da_faixa", item: /^Temperatura de insuflamento/ }) },
  { id: "G10", quem: "gestor", pergunta: "o split da recepcao repetiu alguma coisa", tracos: ["equipamento", "repeticao", "erro"],
    chamar: [repete(() => ({ equipamento: "split recepção" }))], espera: R({ ...DOZE_MESES, equipamentos: ["eq1"] }) },

  /* ───────── técnico (Rafael: só as atividades dele) ───────── */
  { id: "T01", quem: "tecnico", pergunta: "o que ficou com atenção nas minhas visitas esse mes", tracos: ["escopo", "periodo"],
    chamar: [alertas((p) => ({ tipo: "atencao", ...per(p) }))], espera: A({ ...DEZ, tipo: "atencao" }) },
  { id: "T02", quem: "tecnico", pergunta: "pressão fora da faixa esse mes", tracos: ["escopo", "medida", "periodo"],
    chamar: [alertas((p) => ({ tipo: "fora_da_faixa", medida: "pressão", ...per(p) }))], espera: A({ ...DEZ, tipo: "fora_da_faixa", item: PRESSAO }) },
  { id: "T03", quem: "tecnico", pergunta: "o split da uti repete defeito?", tracos: ["escopo", "equipamento", "repeticao"],
    chamar: [repete(() => ({ equipamento: "split da uti" }))], espera: R({ ...DOZE_MESES, equipamentos: ["eq2"] }) },
  { id: "T04", quem: "tecnico", pergunta: "a camara fria da padaria teve atenção esse mes", tracos: ["escopo", "equipamento", "periodo"],
    chamar: [alertas((p) => ({ tipo: "atencao", equipamento: "camara fria", ...per(p) }))], espera: naoAchou },
  { id: "T05", quem: "tecnico", pergunta: "corrente do compressor alta esse mes", tracos: ["escopo", "medida", "periodo"],
    chamar: [alertas((p) => ({ tipo: "fora_da_faixa", medida: "corrente do compressor", ...per(p) }))],
    espera: A({ ...DEZ, tipo: "fora_da_faixa", item: /^Corrente do compressor/ }) },
  { id: "T06", quem: "tecnico", pergunta: "o que deu problema no restaurante sabor da terra", tracos: ["escopo", "cliente"],
    chamar: [alertas((p) => ({ tipo: "todos", cliente: cli(p, "restaurante sabor da terra") }))], espera: A({ ...NOVENTA, clientes: ["c8"] }) },
  { id: "T07", quem: "tecnico", pergunta: "quais equipamentos ficaram com atenção no mês passado", tracos: ["escopo", "periodo"],
    chamar: [alertas((p) => ({ tipo: "atencao", ...per(p) }))], espera: A({ ...NOV, tipo: "atencao" }) },
  { id: "T08", quem: "tecnico", pergunta: "qual a pressao ideal de um split que ninguem cadastrou", tracos: ["nao_sabe"], chamar: [], espera: naoSabe },

  /* ───────── vendedor ("ver só os próprios": as OS-114 e OS-115) ───────── */
  { id: "V01", quem: "vendedor", pergunta: "o que ficou com atenção este mês", tracos: ["escopo", "periodo"],
    chamar: [alertas((p) => ({ tipo: "atencao", ...per(p) }))], espera: A({ ...DEZ, tipo: "atencao" }) },
  { id: "V02", quem: "vendedor", pergunta: "o que se repete no self da mercearia", tracos: ["escopo", "equipamento", "repeticao"],
    chamar: [repete(() => ({ equipamento: "self da mercearia" }))], espera: R({ ...DOZE_MESES, equipamentos: ["eq5"] }) },

  /* ───────── perfil sem OS ───────── */
  { id: "S01", quem: "sem_os", pergunta: "quais equipamentos ficaram com atenção este mês", tracos: ["permissao", "periodo"],
    chamar: [alertas((p) => ({ tipo: "atencao", ...per(p) }))], espera: semAcesso },
  { id: "S02", quem: "sem_os", pergunta: "o que se repete no split da uti", tracos: ["permissao", "repeticao"],
    chamar: [repete(() => ({ equipamento: "split da uti" }))], espera: semAcesso },

  /* ───────── não encontrado, ambíguo e de outra empresa ───────── */
  { id: "X01", quem: "dono", pergunta: "o que se repete no split da cozinha", tracos: ["equipamento", "repeticao"],
    chamar: [repete(() => ({ equipamento: "split da cozinha" }))], espera: naoAchou },
  { id: "X02", quem: "dono", pergunta: "pressao fora da faixa no cliente mercado sao jorge", tracos: ["cliente", "medida", "erro"],
    chamar: [alertas((p) => ({ tipo: "fora_da_faixa", cliente: cli(p, "mercado sao jorge"), medida: "pressão" }))], espera: naoAchou },
  { id: "X03", quem: "dono", pergunta: "o que se repete nos split", tracos: ["equipamento", "repeticao", "erro"],
    chamar: [repete(() => ({ equipamento: "split" }))], espera: { tipo: "escolher", opcoes: ["Split UTI", "Split recepção", "Split sala 5"] } },
  { id: "X04", quem: "dono", pergunta: "teve atencao no equipamento da frio norte", tracos: ["equipamento", "permissao", "erro"],
    chamar: [alertas(() => ({ tipo: "atencao", equipamento: "frio norte" }))], espera: naoAchou },
];
