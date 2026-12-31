import { isolamento, tubo, type Bitola } from "./produtos";
import type { CategoriaBib, EquipamentoBib, MaterialBib, ServicoBib } from "./tipos";

/**
 * Os serviços da biblioteca, por tipo de equipamento e capacidade. Tempo, equipe e quantidades são ponto de partida: a
 * empresa ajusta no cadastro. NENHUM preço mora aqui: sem o custo da empresa, o valor de venda fica em branco.
 */

export const CATEGORIAS_SERVICO: readonly { id: CategoriaBib; nome: string }[] = [
  { id: "instalacao", nome: "Instalação" },
  { id: "limpeza", nome: "Limpeza" },
  { id: "higienizacao", nome: "Higienização" },
  { id: "preventiva", nome: "Manutenção preventiva" },
  { id: "fluido", nome: "Carga de fluido refrigerante" },
  { id: "corretiva", nome: "Manutenção corretiva" },
];

export const EQUIPAMENTOS_SERVICO: readonly { id: EquipamentoBib; nome: string }[] = [
  { id: "hi-wall", nome: "Split hi-wall" },
  { id: "piso-teto", nome: "Split piso-teto" },
  { id: "cassete", nome: "Split cassete" },
  { id: "vrf", nome: "VRF" },
];

const NOME_EQUIPAMENTO: Record<EquipamentoBib, string> = { "hi-wall": "split hi-wall", "piso-teto": "split piso-teto", cassete: "split cassete", vrf: "VRF" };
const btu = (...mil: number[]) => `${mil.map((n) => `${n}.000`).join(mil.length === 2 ? " a " : ", ")} BTU/h`;
const mats = (m: Record<string, number>): MaterialBib[] => Object.entries(m).map(([produto, quantidade]) => ({ produto, quantidade }));
const frases = (...f: string[]) => f.join(" ");
/** A faixa no id: [18, 24] → "18-24" */
const faixa = (mil: readonly number[]) => mil.join("-");

/* ───────────── Instalação ───────────── */

/** Os metros de linha que a instalação cobre; o que passa entra pelo metro adicional */
export const METROS_INCLUSOS = 3;

interface Montagem { equipamento: Exclude<EquipamentoBib, "vrf">; mil: readonly number[]; liquido: Bitola; succao: Bitola; cabo: string; suporte: string; horas: number }
const MONTAGENS: readonly Montagem[] = [
  { equipamento: "hi-wall", mil: [9], liquido: "1/4", succao: "3/8", cabo: "cabo-pp-4x1-5", suporte: "suporte-condensadora-12", horas: 3 },
  { equipamento: "hi-wall", mil: [12], liquido: "1/4", succao: "1/2", cabo: "cabo-pp-4x1-5", suporte: "suporte-condensadora-12", horas: 3 },
  { equipamento: "hi-wall", mil: [18], liquido: "1/4", succao: "1/2", cabo: "cabo-pp-4x2-5", suporte: "suporte-condensadora-30", horas: 4 },
  { equipamento: "hi-wall", mil: [24], liquido: "1/4", succao: "5/8", cabo: "cabo-pp-4x2-5", suporte: "suporte-condensadora-30", horas: 4 },
  { equipamento: "hi-wall", mil: [30], liquido: "3/8", succao: "5/8", cabo: "cabo-pp-4x2-5", suporte: "suporte-condensadora-30", horas: 4.5 },
  { equipamento: "piso-teto", mil: [36], liquido: "3/8", succao: "5/8", cabo: "cabo-pp-4x4", suporte: "suporte-condensadora-60", horas: 5 },
  { equipamento: "piso-teto", mil: [48, 60], liquido: "3/8", succao: "3/4", cabo: "cabo-pp-4x4", suporte: "suporte-condensadora-60", horas: 6 },
  { equipamento: "cassete", mil: [18, 24], liquido: "1/4", succao: "5/8", cabo: "cabo-pp-4x2-5", suporte: "suporte-condensadora-30", horas: 5 },
  { equipamento: "cassete", mil: [36], liquido: "3/8", succao: "5/8", cabo: "cabo-pp-4x4", suporte: "suporte-condensadora-60", horas: 6 },
  { equipamento: "cassete", mil: [48, 60], liquido: "3/8", succao: "3/4", cabo: "cabo-pp-4x4", suporte: "suporte-condensadora-60", horas: 7 },
];

const instalacao = (m: Montagem): ServicoBib => ({
  id: `instalacao-${m.equipamento}-${faixa(m.mil)}`, categoria: "instalacao", equipamentos: [m.equipamento], unidade: "un", horas: m.horas, pessoas: 2,
  nome: `Instalação de ${NOME_EQUIPAMENTO[m.equipamento]} ${btu(...m.mil)}`,
  descricao: frases(
    `Fixação das unidades e até ${METROS_INCLUSOS} m de linha frigorífica de cobre com isolamento.`,
    "Interligação elétrica entre as unidades e dreno.",
    "Teste de pressão com nitrogênio, vácuo, partida e medições.",
    "Não inclui ponto de energia, obra civil nem andaime.",
  ),
  materiais: mats({
    [tubo(m.liquido)]: METROS_INCLUSOS, [tubo(m.succao)]: METROS_INCLUSOS, [isolamento(m.liquido)]: METROS_INCLUSOS, [isolamento(m.succao)]: METROS_INCLUSOS,
    [m.cabo]: METROS_INCLUSOS + 1, [m.suporte]: 1, "calco-borracha": 4, "parafuso-bucha": m.equipamento === "cassete" ? 4 : 8,
    ...(m.equipamento === "cassete" && { "barra-roscada": 4 }),
    ...(m.equipamento === "hi-wall" ? { "mangueira-dreno": 3 } : { "tubo-pvc-25": 3 }),
    "fita-pvc": 1, nitrogenio: 0.5,
  }),
});

const LINHAS: readonly { liquido: Bitola; succao: Bitola; cabo: string }[] = [
  { liquido: "1/4", succao: "3/8", cabo: "cabo-pp-4x1-5" }, { liquido: "1/4", succao: "1/2", cabo: "cabo-pp-4x1-5" },
  { liquido: "1/4", succao: "5/8", cabo: "cabo-pp-4x2-5" }, { liquido: "3/8", succao: "5/8", cabo: "cabo-pp-4x2-5" },
  { liquido: "3/8", succao: "3/4", cabo: "cabo-pp-4x4" },
];
const metroAdicional = (l: (typeof LINHAS)[number]): ServicoBib => ({
  id: `linha-adicional-${`${l.liquido}-${l.succao}`.replace(/\//g, "_")}`, categoria: "instalacao", equipamentos: ["hi-wall", "piso-teto", "cassete"], unidade: "m", horas: 0.25, pessoas: 2,
  nome: `Metro adicional de linha frigorífica ${l.liquido}" e ${l.succao}"`,
  descricao: `Tubo de cobre, isolamento e cabo de interligação além dos ${METROS_INCLUSOS} m da instalação.`,
  materiais: mats({ [tubo(l.liquido)]: 1, [tubo(l.succao)]: 1, [isolamento(l.liquido)]: 1, [isolamento(l.succao)]: 1, [l.cabo]: 1, "fita-pvc": 0.2 }),
});

const desinstalacao = (id: string, equipamentos: readonly EquipamentoBib[], alvo: string, horas: number): ServicoBib => ({
  id: `desinstalacao-${id}`, categoria: "instalacao", equipamentos, unidade: "un", horas, pessoas: 2, nome: `Desinstalação de ${alvo}`,
  descricao: "Recolhimento do fluido refrigerante, desligamento elétrico e retirada das unidades. Não inclui acabamento de parede.", materiais: [],
});

/* ───────────── Limpeza, higienização e preventiva ───────────── */

interface Rotina { id: string; equipamentos: readonly EquipamentoBib[]; alvo: string; horas: number; pessoas?: number; materiais?: Record<string, number> }
const lista = (r: readonly Rotina[]) => r;
const rotina = (categoria: CategoriaBib, prefixo: string, descricao: string) => (r: Rotina): ServicoBib => ({
  id: `${categoria}-${r.id}`, categoria, equipamentos: r.equipamentos, unidade: "un", horas: r.horas, pessoas: r.pessoas ?? 1, nome: `${prefixo} ${r.alvo}`, descricao, materiais: mats(r.materiais ?? {}),
});

const LIMPEZAS: readonly ServicoBib[] = [
  ...lista([
    { id: "hi-wall", equipamentos: ["hi-wall"], alvo: "split hi-wall", horas: 0.5 },
    { id: "piso-teto", equipamentos: ["piso-teto"], alvo: "split piso-teto", horas: 0.75 },
    { id: "cassete", equipamentos: ["cassete"], alvo: "split cassete", horas: 0.75 },
  ]).map(rotina("limpeza", "Limpeza de filtros e gabinete de", "Lavagem dos filtros, limpeza do gabinete e da grade e verificação do dreno.")),
  ...lista([
    { id: "condensadora-30", equipamentos: ["hi-wall", "cassete"], alvo: "9.000 a 30.000 BTU/h", horas: 1, materiais: { "desincrustante-condensadora": 0.3 } },
    { id: "condensadora-60", equipamentos: ["piso-teto", "cassete"], alvo: "36.000 a 60.000 BTU/h", horas: 1.5, materiais: { "desincrustante-condensadora": 0.5 } },
  ]).map(rotina("limpeza", "Limpeza de condensadora de", "Desligamento, lavagem da serpentina com desincrustante, limpeza da hélice e do gabinete e teste de funcionamento.")),
];

const HIGIENIZACOES = lista([
  { id: "hi-wall-9-12", equipamentos: ["hi-wall"], alvo: `split hi-wall ${btu(9, 12)}`, horas: 1.5, materiais: { "detergente-serpentina": 0.2, bactericida: 0.1 } },
  { id: "hi-wall-18-30", equipamentos: ["hi-wall"], alvo: `split hi-wall ${btu(18, 30)}`, horas: 2, materiais: { "detergente-serpentina": 0.3, bactericida: 0.15 } },
  { id: "piso-teto-36-60", equipamentos: ["piso-teto"], alvo: `split piso-teto ${btu(36, 60)}`, horas: 2.5, pessoas: 2, materiais: { "detergente-serpentina": 0.5, bactericida: 0.25 } },
  { id: "cassete-18-24", equipamentos: ["cassete"], alvo: `split cassete ${btu(18, 24)}`, horas: 2, pessoas: 2, materiais: { "detergente-serpentina": 0.4, bactericida: 0.2 } },
  { id: "cassete-36-60", equipamentos: ["cassete"], alvo: `split cassete ${btu(36, 60)}`, horas: 2.5, pessoas: 2, materiais: { "detergente-serpentina": 0.5, bactericida: 0.25 } },
]).map(rotina("higienizacao", "Higienização de", frases(
  "Desmontagem da evaporadora e lavagem da serpentina, da turbina e da bandeja com detergente próprio.",
  "Aplicação de bactericida, desobstrução do dreno, montagem e teste de funcionamento.",
)));

const PREVENTIVAS = lista([
  { id: "hi-wall-9-12", equipamentos: ["hi-wall"], alvo: `split hi-wall ${btu(9, 12)}`, horas: 0.75, materiais: { "pastilha-bandeja": 1 } },
  { id: "hi-wall-18-30", equipamentos: ["hi-wall"], alvo: `split hi-wall ${btu(18, 30)}`, horas: 1, materiais: { "pastilha-bandeja": 1 } },
  { id: "piso-teto-36-60", equipamentos: ["piso-teto"], alvo: `split piso-teto ${btu(36, 60)}`, horas: 1.25, materiais: { "pastilha-bandeja": 1 } },
  { id: "cassete-18-24", equipamentos: ["cassete"], alvo: `split cassete ${btu(18, 24)}`, horas: 1.25, materiais: { "pastilha-bandeja": 1 } },
  { id: "cassete-36-60", equipamentos: ["cassete"], alvo: `split cassete ${btu(36, 60)}`, horas: 1.5, materiais: { "pastilha-bandeja": 1 } },
  { id: "vrf-evaporadora", equipamentos: ["vrf"], alvo: "evaporadora VRF", horas: 1, materiais: { "pastilha-bandeja": 1 } },
  { id: "vrf-condensadora", equipamentos: ["vrf"], alvo: "condensadora VRF", horas: 2, pessoas: 2, materiais: { "desincrustante-condensadora": 0.5 } },
]).map(rotina("preventiva", "Manutenção preventiva de", frases(
  "Limpeza dos filtros e do dreno, inspeção do isolamento e das fixações e reaperto dos contatos elétricos.",
  "Medição de temperaturas, tensão e corrente, com registro no relatório.",
)));

/* ───────────── Carga de fluido refrigerante ───────────── */

const CARGAS: readonly { fluido: "R-32" | "R-410A" | "R-22"; mil: readonly [number, number]; kg: number; horas: number; pessoas: number }[] = [
  { fluido: "R-32", mil: [9, 12], kg: 0.8, horas: 2, pessoas: 1 }, { fluido: "R-32", mil: [18, 24], kg: 1.3, horas: 2, pessoas: 1 },
  { fluido: "R-410A", mil: [9, 12], kg: 0.9, horas: 2, pessoas: 1 }, { fluido: "R-410A", mil: [18, 24], kg: 1.5, horas: 2, pessoas: 1 },
  { fluido: "R-410A", mil: [30, 36], kg: 2.5, horas: 2.5, pessoas: 2 }, { fluido: "R-410A", mil: [48, 60], kg: 3.5, horas: 3, pessoas: 2 },
  { fluido: "R-22", mil: [9, 12], kg: 0.9, horas: 2, pessoas: 1 }, { fluido: "R-22", mil: [18, 24], kg: 1.6, horas: 2, pessoas: 1 },
  { fluido: "R-22", mil: [30, 36], kg: 2.6, horas: 2.5, pessoas: 2 }, { fluido: "R-22", mil: [48, 60], kg: 3.8, horas: 3, pessoas: 2 },
];
const carga = (c: (typeof CARGAS)[number]): ServicoBib => ({
  id: `carga-${c.fluido.toLowerCase().replace("-", "")}-${faixa(c.mil)}`, categoria: "fluido", unidade: "un", horas: c.horas, pessoas: c.pessoas,
  equipamentos: c.mil[0] >= 30 ? ["hi-wall", "piso-teto", "cassete"] : c.mil[0] >= 18 ? ["hi-wall", "cassete"] : ["hi-wall"],
  nome: `Carga de fluido refrigerante ${c.fluido}, split ${btu(...c.mil)}`,
  descricao: frases(
    "Recolhimento do fluido restante, teste de pressão com nitrogênio e vácuo.",
    "Carga por balança, conforme a etiqueta do equipamento, e medição das pressões e temperaturas.",
  ),
  materiais: mats({ [`fluido-${c.fluido.toLowerCase().replace("-", "")}`]: c.kg, nitrogenio: 0.5 }),
});

/* ───────────── Corretivas ───────────── */

const SPLITS = ["hi-wall", "piso-teto", "cassete"] as const;
const corretiva = (id: string, nome: string, horas: number, pessoas: number, descricao: string, materiais: Record<string, number> = {}, equipamentos: readonly EquipamentoBib[] = []): ServicoBib =>
  ({ id: `corretiva-${id}`, categoria: "corretiva", equipamentos, unidade: "un", horas, pessoas, nome, descricao, materiais: mats(materiais) });
const TESTE = "Teste de funcionamento e medições ao final.";
const TROCA_COMPRESSOR = frases(
  "Recolhimento do fluido, limpeza do circuito, troca do compressor e do filtro secador, com solda em atmosfera de nitrogênio.",
  "Teste de pressão, vácuo, partida e medições. O fluido refrigerante entra em serviço próprio.",
);
const compressor = (id: string, mil: [number, number], equipamentos: readonly EquipamentoBib[], horas: number, limpeza: number): ServicoBib =>
  corretiva(`compressor-${id}`, `Troca de compressor, split ${btu(...mil)}`, horas, 2, TROCA_COMPRESSOR,
    { [`compressor-${id}`]: 1, "filtro-secador": 1, "fluido-limpeza-circuito": limpeza, "vareta-solda": 4, nitrogenio: 1 }, equipamentos);

const CORRETIVAS: readonly ServicoBib[] = [
  corretiva("diagnostico", "Visita técnica com diagnóstico", 1, 1, "Inspeção do equipamento, medições elétricas e do ciclo de refrigeração e relatório com a causa e a solução indicada."),
  corretiva("vazamento-localizar", "Localização de vazamento de fluido refrigerante", 2, 1, "Pressurização com nitrogênio e localização do ponto com detector ou espuma. O reparo entra em serviço próprio.", { nitrogenio: 1 }),
  corretiva("vazamento-solda", "Reparo de vazamento com solda", 2, 1, "Solda do ponto em atmosfera de nitrogênio, teste de pressão e vácuo. O fluido refrigerante entra em serviço próprio.", { "vareta-solda": 2, nitrogenio: 1 }),
  corretiva("flange", "Refazer flange e aperto da conexão", 1.5, 1, "Novo flange na tubulação, aperto com torquímetro, teste de pressão e vácuo.", { "porca-flange": 1, nitrogenio: 0.5 }, SPLITS),
  corretiva("dreno", "Desobstrução de dreno", 1, 1, "Limpeza da bandeja e da tubulação de dreno e teste de escoamento.", { "pastilha-bandeja": 1 }),
  corretiva("bomba-dreno", "Troca de bomba de dreno", 1.5, 1, `Retirada da bomba com defeito, montagem da nova e teste de escoamento. ${TESTE}`, { "bomba-dreno": 1 }, ["cassete", "vrf"]),
  corretiva("capacitor-compressor", "Troca de capacitor do compressor", 1, 1, `Medição do capacitor, troca e conferência da corrente de partida. ${TESTE}`, { "capacitor-compressor": 1 }, SPLITS),
  corretiva("capacitor-ventilador", "Troca de capacitor do ventilador", 1, 1, `Medição do capacitor e troca. ${TESTE}`, { "capacitor-ventilador": 1 }, SPLITS),
  corretiva("placa-evaporadora", "Troca de placa eletrônica da evaporadora", 1.5, 1, `Conferência da alimentação e dos sensores, troca da placa e configuração. ${TESTE}`, { "placa-evaporadora": 1 }),
  corretiva("placa-condensadora", "Troca de placa eletrônica da condensadora", 2, 1, `Conferência da alimentação, do compressor e do ventilador e troca da placa. ${TESTE}`, { "placa-condensadora": 1 }),
  corretiva("motor-evaporadora", "Troca de motor ventilador da evaporadora", 2, 1, `Desmontagem da evaporadora, troca do motor e conferência da turbina. ${TESTE}`, { "motor-ventilador-evaporadora": 1 }),
  corretiva("motor-condensadora", "Troca de motor ventilador da condensadora", 1.5, 1, `Troca do motor e conferência da hélice e do capacitor. ${TESTE}`, { "motor-ventilador-condensadora": 1 }),
  corretiva("sensor", "Troca de sensor de temperatura", 0.75, 1, `Medição da resistência do sensor e troca. ${TESTE}`, { "sensor-temperatura": 1 }),
  corretiva("contatora", "Troca de contatora do compressor", 1, 1, `Troca da contatora, reaperto dos contatos e medição da corrente. ${TESTE}`, { contatora: 1, "terminal-eletrico": 4 }, ["piso-teto", "cassete"]),
  corretiva("valvula-servico", "Troca de válvula de serviço", 2.5, 1, "Recolhimento do fluido, troca da válvula com solda em atmosfera de nitrogênio, teste de pressão e vácuo.", { "valvula-servico": 1, "vareta-solda": 2, nitrogenio: 1 }, SPLITS),
  compressor("12", [9, 12], ["hi-wall"], 4, 0.5),
  compressor("30", [18, 30], ["hi-wall", "cassete"], 5, 1),
  compressor("60", [36, 60], ["piso-teto", "cassete"], 6, 1.5),
];

export const SERVICOS: readonly ServicoBib[] = [
  ...MONTAGENS.map(instalacao), ...LINHAS.map(metroAdicional),
  desinstalacao("30", ["hi-wall", "cassete"], `split ${btu(9, 30)}`, 1.5), desinstalacao("60", ["piso-teto", "cassete"], `split ${btu(36, 60)}`, 2.5),
  ...LIMPEZAS, ...HIGIENIZACOES, ...PREVENTIVAS, ...CARGAS.map(carga), ...CORRETIVAS,
];
