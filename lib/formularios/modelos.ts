/**
 * Modelos prontos de formulário para climatização (puro). Escolher um modelo só PREENCHE o formulário novo na gaveta:
 * o dono revisa, ajusta e salva (nada é criado sozinho). As faixas esperadas são REFERÊNCIAS comuns; a empresa ajusta.
 */
import { novaPergunta, renumerar, type CampoPergunta, type TipoPergunta } from "./perguntas";

export interface ModeloFormulario { id: string; nome: string; descricao: string; campos: CampoPergunta[] }

type P = [TipoPergunta, string, { obrigatorio?: boolean; opcoes?: unknown }?];

function montar(perguntas: P[]): CampoPergunta[] {
  return renumerar(perguntas.map(([tipo, label, extra], i) => {
    const c = novaPergunta(tipo, i + 1, label);
    return { ...c, obrigatorio: extra?.obrigatorio ?? false, ...(extra?.opcoes !== undefined && { opcoes: extra.opcoes }) };
  }));
}

const num = (unidade: string, min: number | null = null, max: number | null = null) => ({ opcoes: { unidade, min, max } });
const OBR = { obrigatorio: true };

export const MODELOS_FORMULARIO: readonly ModeloFormulario[] = [
  {
    id: "preventiva", nome: "Manutenção preventiva", descricao: "Inspeção, limpeza e medições de rotina",
    campos: montar([
      ["SIM_NAO_ATENCAO", "Equipamento funcionando ao chegar", OBR],
      ["SIM_NAO_ATENCAO", "Filtros de ar limpos", OBR],
      ["SIM_NAO_ATENCAO", "Serpentina da evaporadora limpa"],
      ["SIM_NAO_ATENCAO", "Bandeja e dreno desobstruídos"],
      ["SIM_NAO_ATENCAO", "Ruído e vibração normais"],
      ["SIM_NAO_ATENCAO", "Conexões elétricas firmes"],
      ["NUMERO", "Tensão de alimentação", num("V", 198, 242)],
      ["NUMERO", "Corrente do compressor", num("A")],
      ["NUMERO", "Diferença de temperatura do ar (retorno − insuflamento)", num("°C", 8, 12)],
      ["FOTO", "Foto do equipamento após o serviço"],
      ["TEXTO_LONGO", "Observações"],
      ["ASSINATURA", "Assinatura do responsável no local"],
    ]),
  },
  {
    id: "corretiva", nome: "Manutenção corretiva", descricao: "Defeito, diagnóstico e reparo",
    campos: montar([
      ["TEXTO_LONGO", "Defeito relatado pelo cliente", OBR],
      ["FOTO", "Foto do defeito"],
      ["SELECAO_UNICA", "Causa encontrada", { obrigatorio: true, opcoes: ["Elétrica", "Vazamento de fluido refrigerante", "Placa eletrônica", "Componente mecânico", "Dreno obstruído", "Instalação", "Outra"] }],
      ["TEXTO_LONGO", "Diagnóstico e serviço realizado", OBR],
      ["TEXTO_LONGO", "Peças substituídas"],
      ["NUMERO", "Pressão de sucção após o reparo", num("psi")],
      ["SIM_NAO_ATENCAO", "Equipamento funcionando após o reparo", OBR],
      ["FOTO", "Foto após o reparo"],
      ["ASSINATURA", "Assinatura do responsável no local"],
    ]),
  },
  {
    id: "higienizacao", nome: "Higienização", descricao: "Limpeza completa com fotos de antes e depois",
    campos: montar([
      ["FOTO", "Foto antes da limpeza", OBR],
      ["SIM_NAO_ATENCAO", "Filtros lavados"],
      ["SIM_NAO_ATENCAO", "Serpentina higienizada com bactericida"],
      ["SIM_NAO_ATENCAO", "Bandeja e dreno higienizados"],
      ["SIM_NAO_ATENCAO", "Turbina e gabinete limpos"],
      ["TEXTO_CURTO", "Produto utilizado"],
      ["FOTO", "Foto depois da limpeza", OBR],
      ["ASSINATURA", "Assinatura do responsável no local"],
    ]),
  },
  {
    id: "instalacao", nome: "Instalação", descricao: "Instalação de split com vácuo e testes",
    campos: montar([
      ["SELECAO_UNICA", "Capacidade do equipamento", { opcoes: ["9.000 BTU/h", "12.000 BTU/h", "18.000 BTU/h", "24.000 BTU/h", "30.000 BTU/h", "36.000 BTU/h ou mais"] }],
      ["NUMERO", "Distância entre as unidades", num("m")],
      ["NUMERO", "Vácuo atingido", num("µmHg", null, 500)],
      ["SIM_NAO_ATENCAO", "Teste de estanqueidade sem vazamento", OBR],
      ["SIM_NAO_ATENCAO", "Dreno com caimento correto"],
      ["NUMERO", "Tensão de alimentação", num("V", 198, 242)],
      ["SIM_NAO_ATENCAO", "Equipamento testado em funcionamento", OBR],
      ["FOTO", "Foto da evaporadora instalada", OBR],
      ["FOTO", "Foto da condensadora instalada", OBR],
      ["ASSINATURA", "Assinatura do cliente"],
    ]),
  },
];
