/** Biblioteca: VRF, splitão e self, e chiller (rotina: PMOC do INSS e rotinas mínimas da CGU) */
import {
  chegada, cargaAdicional, corretiva, eletricaInstalacao, entrega, estanqueidade, fimHigienizacao, fimPreventiva, inicioHigienizacao,
  isolamentoCompressor, pressoes, superESub, tempsAr, trifasico, vacuo, vazamento, vistoria,
} from "./comum";
import { OBR, em, emAte, foto, fotos, medir, ok, simNao, texto, uma, type Etapa, type P } from "./tipos";
import type { DefinicaoEquipamento } from "./definicao";

const falhaRegistrada = (onde: string): P[] => [
  simNao(`Falha registrada ${onde}`, { k: "falha", ...OBR }),
  texto("Códigos de falha", { se: ["falha", "Sim"], ...OBR }),
  foto("Foto do código de falha", { se: ["falha", "Sim"], ...OBR }),
];

/* ───────── VRF ───────── */

const FLUIDOS_VRF = ["R-22", "R-32", "R-410A", "Outro"] as const;

const rotinaVrf: Etapa[] = [
  em("M", ...chegada, ...falhaRegistrada("no controle ou na condensadora"),
    medir("Unidades internas atendidas nesta visita", "un", OBR),
    ok("Filtros das unidades internas limpos e sem danos", OBR)),
  emAte("M", "M", ok("Serpentinas das unidades internas sem sujeira aparente")),
  em("T", ok("Serpentinas das unidades internas lavadas e sem biofilme", { d: "Usar produto biodegradável registrado.", ...OBR })),
  em("M", ok("Bandejas e drenos das unidades internas desobstruídos", OBR), ok("Bombas de dreno funcionando"),
    ok("Controles remotos e controle central funcionando"), ok("Funcionamento sem ruído ou vibração anormal", OBR),
    ok("Condensadora com fluxo de ar livre")),
  emAte("M", "T", ok("Serpentina da condensadora sem sujeira aparente")),
  em("S", ok("Serpentina da condensadora lavada e sem incrustação", OBR), ok("Ventiladores da condensadora limpos e bem fixados")),
  em("M", ...vazamento, ok("Quadro elétrico, disjuntores e cabos em bom estado", OBR)),
  em("T", ok("Contatos elétricos apertados e sem sinal de aquecimento", OBR), ok("Aterramento ligado", OBR),
    ok("Isolamento térmico das linhas e derivações íntegro"), ok("Bandejas lavadas e sem corrosão")),
  em("S", ok("Comunicação entre as unidades sem falha", OBR), ok("Relés e proteções atuando"), ok("Tubulações e derivações fixas e sem corrosão")),
  em("A",
    simNao("Sensor de vazamento de fluido instalado", { k: "sensor" }), ok("Sensor de vazamento testado", { se: ["sensor", "Sim"], ...OBR }),
    ok("Placas eletrônicas limpas e em bom estado"), ok("Carga de fluido conferida pelo procedimento do fabricante"),
    ok("Suportes e base da condensadora firmes e sem oxidação", OBR), isolamentoCompressor,
    fotos("Fotos da condensadora e das unidades internas", OBR)),
  em("M", ...tempsAr, medir("Temperatura do ar externo", "°C"), ...trifasico("da condensadora")),
  em("T", ...pressoes),
  em("S", ...superESub),
  em("M", ...fimPreventiva),
];

export const VRF: DefinicaoEquipamento = {
  id: "vrf", nome: "VRF", versao: 1, rotina: rotinaVrf, fontesRotina: ["INSS_PMOC"],
  higienizacao: [
    ...inicioHigienizacao,
    medir("Unidades internas higienizadas", "un", OBR),
    texto("Ambientes atendidos", OBR),
    ok("Filtros de ar lavados", OBR), ok("Serpentinas higienizadas", OBR), ok("Turbinas limpas", OBR), ok("Bandejas de condensado higienizadas", OBR),
    ok("Drenos desobstruídos e testados com água", OBR), ok("Bombas de dreno funcionando"),
    simNao("Limpeza da condensadora incluída", { k: "condensadora", ...OBR }),
    ok("Serpentina da condensadora lavada", { se: ["condensadora", "Sim"], ...OBR }),
    fotos("Fotos da condensadora após a limpeza", { se: ["condensadora", "Sim"], ...OBR }),
    ...fimHigienizacao,
  ],
  fontesHigienizacao: ["INSS_PMOC"],
  corretiva: corretiva(["Alimentação elétrica", "Comunicação entre as unidades", "Placa eletrônica", "Sensor de temperatura ou pressão", "Válvula de expansão eletrônica", "Motor do ventilador", "Compressor", "Dreno ou bomba de dreno", "Falta de limpeza", "Falha de instalação"],
    FLUIDOS_VRF, [...trifasico("da condensadora"), ...pressoes, ...superESub, ...tempsAr]),
  fontesCorretiva: [],
  instalacao: [
    foto("Foto da placa da condensadora", OBR),
    medir("Unidades internas instaladas", "un", OBR),
    fotos("Fotos das placas das unidades internas", OBR),
    ok("Base da condensadora firme e nivelada", OBR), ok("Unidades internas fixadas e niveladas", OBR), ok("Afastamentos do manual respeitados", OBR),
    ok("Brasagem feita com passagem de nitrogênio", OBR), ok("Derivações na posição indicada pelo fabricante", OBR),
    medir("Comprimento total da tubulação de líquido", "m", { d: "Usado no cálculo da carga adicional.", ...OBR }),
    medir("Maior desnível entre as unidades", "m", { d: "Compare com o limite do manual do equipamento." }),
    ok("Tubulações isoladas separadamente", OBR), ok("Drenos com caimento e testados com água", OBR),
    ...eletricaInstalacao,
    ok("Cabo de comunicação conforme o manual", OBR), ok("Endereçamento das unidades feito", OBR),
    ...estanqueidade, medir("Duração do teste de estanqueidade", "h", OBR),
    ...vacuo, ...cargaAdicional(FLUIDOS_VRF),
    ok("Teste de funcionamento do fabricante concluído sem falha", OBR),
    ...trifasico("da condensadora"), ...pressoes, ...superESub, ...tempsAr,
    ok("Todas as unidades internas testadas", OBR),
    fotos("Fotos da condensadora instalada", OBR), fotos("Fotos das unidades internas instaladas", OBR),
    ...entrega,
  ],
  fontesInstalacao: ["MMA_SPLIT"],
  vistoria: vistoria("HP", FLUIDOS_VRF, [
    medir("Quantidade de unidades internas", "un", OBR),
    ok("Unidades internas limpas"), ok("Drenos e bombas de dreno em bom estado"), ok("Condensadora limpa e com fluxo de ar livre"),
    ok("Isolamento térmico das linhas íntegro"), ok("Quadro elétrico e aterramento adequados"), ...falhaRegistrada("no sistema"),
  ], [...trifasico("da condensadora"), ...pressoes, ...tempsAr]),
  fontesVistoria: [],
};

/* ───────── Splitão e self ───────── */

const FLUIDOS_SPLITAO = ["R-22", "R-407C", "R-410A", "Outro"] as const;
const condensacao: P[] = [
  uma("Tipo de condensação", ["A ar", "A água"], { k: "condensacao", ...OBR }),
  medir("Temperatura de entrada da água de condensação", "°C", { se: ["condensacao", "A água"], ...OBR }),
  medir("Temperatura de saída da água de condensação", "°C", { se: ["condensacao", "A água"], ...OBR }),
];

const rotinaSplitao: Etapa[] = [
  em("M", ...chegada, ok("Casa de máquinas limpa, iluminada e sem materiais estranhos", OBR), ok("Filtros de ar limpos, sem frestas e sem danos", { d: "Substituir o filtro descartável saturado.", ...OBR }),
    ok("Tomada de ar externo limpa e desobstruída", OBR)),
  emAte("M", "M", ok("Serpentina da evaporadora sem sujeira aparente")),
  em("T", ok("Serpentina da evaporadora lavada e sem biofilme", { d: "Usar produto biodegradável registrado.", ...OBR }), ok("Bandeja lavada e sem corrosão")),
  em("M", ok("Bandeja e dreno desobstruídos", OBR), ok("Correias em bom estado e com tensão correta", OBR), ok("Polias alinhadas e fixas"),
    ok("Mancais e rolamentos sem ruído ou aquecimento"), ok("Painéis fechados, fixos e com vedação"), ok("Funcionamento sem ruído ou vibração anormal", OBR), ok("Termostato e comandos funcionando")),
  em("T", ok("Conexões flexíveis dos dutos sem furos"), ok("Isolamento dos dutos e das tubulações íntegro"), ok("Rotor do ventilador limpo")),
  em("S", ok("Condensador limpo e sem incrustação", OBR), ok("Grelhas e difusores limpos"), ok("Vazões de ar reguladas")),
  em("M", ...vazamento, ok("Quadro elétrico, contatoras e sinalização em bom estado", OBR), ok("Relés de sobrecarga regulados pela corrente de placa")),
  em("T", ok("Contatos elétricos apertados e sem sinal de aquecimento", OBR), ok("Aterramento ligado", OBR)),
  em("S", ok("Pressostatos de alta e baixa testados", OBR), ok("Relé de sequência de fase testado"), ok("Quadro elétrico limpo internamente")),
  em("A", ok("Dampers e splitters verificados e regulados"), ok("Dutos do entreforro sem danos e estanques"), ok("Rolamentos lubrificados ou substituídos"),
    isolamentoCompressor, medir("Resistência de isolamento do motor do ventilador", "MΩ"),
    ok("Teste de acidez do óleo aprovado", { d: "Compressor semi-hermético." }), fotos("Fotos do equipamento e da casa de máquinas", OBR)),
  em("M", ...tempsAr, medir("Temperatura do ar externo", "°C"), ...condensacao, ...trifasico("do compressor"), medir("Corrente do motor do ventilador", "A", { d: "Compare com o valor da placa." })),
  em("T", ...pressoes),
  em("S", ...superESub),
  em("M", ...fimPreventiva),
];

export const SPLITAO: DefinicaoEquipamento = {
  id: "splitao", nome: "Splitão e self", versao: 1, rotina: rotinaSplitao, fontesRotina: ["INSS_PMOC", "CGU_2023"],
  higienizacao: [
    ...inicioHigienizacao,
    ok("Casa de máquinas limpa", OBR), ok("Filtros lavados ou substituídos", OBR), ok("Serpentina da evaporadora higienizada", OBR), ok("Rotor e voluta do ventilador limpos", OBR),
    ok("Bandeja de condensado higienizada", OBR), ok("Dreno desobstruído e testado com água", OBR), ok("Gabinete limpo por dentro e por fora"), ok("Tomada de ar externo limpa", OBR),
    ok("Grelhas e difusores limpos"),
    simNao("Limpeza do condensador incluída", { k: "condensadora", ...OBR }), ok("Condensador lavado", { se: ["condensadora", "Sim"], ...OBR }),
    fotos("Fotos do condensador após a limpeza", { se: ["condensadora", "Sim"], ...OBR }),
    ...fimHigienizacao,
  ],
  fontesHigienizacao: ["INSS_PMOC", "CGU_2023"],
  corretiva: corretiva(["Alimentação elétrica", "Contatora, relé ou comando", "Correia, polia ou mancal", "Motor do ventilador", "Compressor", "Pressostato ou termostato", "Válvula de expansão ou filtro secador", "Dreno obstruído", "Falta de limpeza", "Água de condensação"],
    FLUIDOS_SPLITAO, [...trifasico("do compressor"), ...pressoes, ...superESub, ...tempsAr]),
  fontesCorretiva: [],
  instalacao: [
    foto("Foto da placa do equipamento", OBR), texto("Local de instalação", OBR),
    ok("Base firme, nivelada e com amortecedores", OBR), ok("Espaço para manutenção respeitado", OBR), ok("Dutos conectados com lona flexível", OBR), ok("Tomada de ar externo com filtro"),
    ok("Correias e polias alinhadas e tensionadas", OBR), ok("Sentido de rotação do ventilador correto", OBR), ok("Dreno com sifão e testado com água", OBR),
    medir("Comprimento da tubulação de fluido", "m", { d: "Compare com o limite do manual do equipamento." }),
    ...eletricaInstalacao, ok("Relés de sobrecarga regulados pela corrente de placa", OBR),
    ...estanqueidade, ...vacuo, ...cargaAdicional(FLUIDOS_SPLITAO),
    ...trifasico("do compressor"), medir("Corrente do motor do ventilador", "A", { d: "Compare com o valor da placa." }), ...condensacao, ...pressoes, ...superESub, ...tempsAr,
    medir("Vazão de ar de insuflamento", "m³/h", { d: "Compare com o valor do projeto." }),
    ok("Pressostatos e proteções testados", OBR), ok("Funcionamento sem ruído ou vibração anormal", OBR),
    fotos("Fotos do equipamento instalado", OBR), ...entrega,
  ],
  fontesInstalacao: ["MMA_SPLIT"],
  vistoria: vistoria("TR", FLUIDOS_SPLITAO, [
    ok("Casa de máquinas limpa e com acesso para manutenção"), ok("Filtros e serpentinas limpos"), ok("Bandeja e dreno em bom estado"), ok("Correias, polias e mancais em bom estado"),
    ok("Dutos e conexões flexíveis em bom estado"), ok("Tomada de ar externo existente e limpa"), ok("Quadro elétrico e aterramento adequados"),
  ], [...condensacao, ...trifasico("do compressor"), ...pressoes, ...tempsAr]),
  fontesVistoria: [],
};

/* ───────── Chiller ───────── */

const FLUIDOS_CHILLER = ["R-22", "R-134a", "R-407C", "R-410A", "Outro"] as const;
const PROJETO = "Compare com o valor do projeto ou do fabricante.";
const aguaGelada: P[] = [
  medir("Temperatura de entrada da água gelada", "°C", { d: PROJETO, ...OBR }), medir("Temperatura de saída da água gelada", "°C", { d: PROJETO, ...OBR }),
  medir("Pressão da água na entrada do evaporador", "bar", { d: PROJETO }), medir("Pressão da água na saída do evaporador", "bar", { d: PROJETO }),
];
const condensacaoChiller: P[] = [
  uma("Tipo de condensação", ["A ar", "A água"], { k: "condensacao", ...OBR }),
  medir("Temperatura de entrada da água de condensação", "°C", { d: PROJETO, se: ["condensacao", "A água"], ...OBR }),
  medir("Temperatura de saída da água de condensação", "°C", { d: PROJETO, se: ["condensacao", "A água"], ...OBR }),
  medir("Temperatura do ar externo", "°C", { se: ["condensacao", "A ar"], ...OBR }),
];
const leituraCircuito: P[] = [...pressoes, medir("Pressão do óleo", "psi", { d: "Compare com o valor do fabricante do equipamento." })];

const rotinaChiller: Etapa[] = [
  em("M", ...chegada, ...falhaRegistrada("no painel"), ok("Equipamento e casa de máquinas limpos", OBR), ok("Funcionamento sem ruído ou vibração anormal", OBR),
    ok("Visor de líquido sem bolhas e sem umidade", OBR), ok("Filtro secador sem restrição"), ok("Resistência do cárter funcionando", OBR), ok("Nível de óleo correto", OBR),
    ok("Válvula de expansão operando"), ok("Termostatos e controles calibrados"), ok("Eletrodutos e conduítes em bom estado"), ok("Chave de fluxo de água atuando", OBR),
    ok("Tubulação e conexões de água sem vazamento", OBR), ...vazamento),
  em("T", ok("Compressores sem aquecimento anormal", OBR), ok("Parafusos de fixação dos compressores apertados"), ok("Isolamento térmico íntegro"), ok("Gases não condensáveis purgados"), ok("Contatos elétricos apertados e sem sinal de aquecimento", OBR),
    ok("Filtros da linha de água limpos")),
  em("S", ok("Trocadores de calor abertos e limpos", OBR), fotos("Fotos dos trocadores de calor", OBR), ok("Pressostatos de alta e baixa testados", OBR), ok("Protetor térmico dos compressores testado"),
    ok("Pontos de ferrugem tratados"), isolamentoCompressor),
  em("A", ok("Tubulação de água inspecionada em toda a extensão", OBR), ok("Tratamento contra corrosão feito"), ok("Análise do óleo dos compressores aprovada", { d: "Anexe o laudo à OS." }), ok("Instrumentos e sensores conferidos"),
    fotos("Fotos do equipamento e da casa de máquinas", OBR)),
  em("M", ...aguaGelada, ...condensacaoChiller, ...leituraCircuito),
  em("T", ...superESub),
  em("M", ...trifasico("do chiller"), ...fimPreventiva),
];

export const CHILLER: DefinicaoEquipamento = {
  id: "chiller", nome: "Chiller", versao: 1, rotina: rotinaChiller, fontesRotina: ["CGU_2023", "INSS_PMOC"],
  higienizacao: [
    ...inicioHigienizacao,
    ok("Bombas desligadas e registros fechados", OBR),
    uma("Trocador limpo", ["Condensador a ar", "Condensador a água", "Evaporador", "Condensador e evaporador"], { k: "trocador", ...OBR }),
    uma("Método de limpeza", ["Lavagem com água", "Escovação dos tubos", "Limpeza química"], { k: "metodo", ...OBR }),
    ok("Produto neutralizado e sistema enxaguado", { se: ["metodo", "Limpeza química"], ...OBR }),
    ok("Efluente descartado conforme as regras do local", { se: ["metodo", "Limpeza química"], ...OBR }),
    ok("Tubos e espelhos sem corrosão ou incrustação", OBR), ok("Juntas e tampas remontadas sem vazamento", OBR), ok("Filtros da linha de água limpos"),
    ...aguaGelada, ...fimHigienizacao,
  ],
  fontesHigienizacao: ["CGU_2023", "INSS_PMOC"],
  corretiva: corretiva(["Alimentação elétrica", "Quadro ou comando", "Compressor", "Sistema de óleo", "Válvula de expansão ou filtro secador", "Pressostato ou sensor", "Ventilador do condensador", "Trocador de calor", "Bomba ou fluxo de água"],
    FLUIDOS_CHILLER, [...aguaGelada, ...leituraCircuito, ...superESub, ...trifasico("do chiller")]),
  fontesCorretiva: [],
  instalacao: [
    foto("Foto da placa do equipamento", OBR), texto("Local de instalação", OBR),
    ok("Base firme, nivelada e com amortecedores", OBR), ok("Espaço para manutenção respeitado", OBR),
    ok("Tubulação de água limpa, cheia e sem ar", OBR), ok("Filtro na entrada de água instalado", OBR), ok("Chave de fluxo instalada e testada", OBR), ok("Teste hidrostático aprovado", OBR),
    medir("Pressão do teste hidrostático", "bar", { d: "Conforme o projeto da instalação." }), ok("Isolamento da tubulação de água gelada concluído", OBR), ok("Tratamento da água definido"),
    ...eletricaInstalacao, ok("Sequência de fases correta", OBR), ok("Resistência do cárter ligada antes da partida", { d: "Tempo mínimo conforme o fabricante.", ...OBR }),
    ...vazamento,
    uma("Fluido refrigerante", FLUIDOS_CHILLER, OBR),
    ok("Partida acompanhada pelo fabricante ou autorizado"),
    ...aguaGelada, medir("Vazão de água gelada", "m³/h", { d: PROJETO }), ...condensacaoChiller, ...leituraCircuito, ...superESub, ...trifasico("do chiller"),
    ok("Proteções e intertravamentos testados", OBR), fotos("Fotos do equipamento instalado", OBR), fotos("Fotos do painel em funcionamento", OBR), ...entrega,
  ],
  fontesInstalacao: [],
  vistoria: vistoria("TR", FLUIDOS_CHILLER, [
    uma("Tipo de compressor", ["Scroll", "Parafuso", "Centrífugo", "Alternativo", "Não identificado"]),
    ok("Casa de máquinas limpa e com acesso para manutenção"), ok("Tubulação e isolamento de água gelada em bom estado"), ok("Bombas de água em bom estado"), ok("Trocadores de calor sem sinal de vazamento ou corrosão"),
    ok("Tratamento de água existente"), ok("Quadro elétrico e aterramento adequados"), ...falhaRegistrada("no painel"),
  ], [...aguaGelada, ...condensacaoChiller, ...leituraCircuito, ...trifasico("do chiller")]),
  fontesVistoria: [],
};
