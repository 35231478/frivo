/**
 * R4 (teste de campo 05/12): MODELOS DO RELATÓRIO POR TIPO DE OS. Puro: servidor, tela, PDF e testes.
 *
 * Cada tipo de OS pode ter um modelo (tipos_os.modelo_relatorio, escolhido em Configurações › Impressão da OS). O
 * modelo dá o título do relatório e as seções próprias daquele serviço; as seções ligam e desligam na mesma
 * configuração de impressão (lib/relatorio-os/config › SECOES_ATIVIDADE). Sem modelo, o relatório padrão.
 *
 *  - VISTORIA: situação por equipamento ("3 equipamentos vistoriados · 2 com defeito"); sem as faixas
 *    "Antes/Depois do serviço".
 *  - HIGIENIZAÇÃO: produto usado (fabricante e registro), método, fotos de antes e depois.
 *  - DESINSTALAÇÃO: o aparelho foi retirado: sem situação (antes o cliente lia "Funcionando normalmente após o serviço").
 *  - PREVENTIVA/PMOC, CORRETIVA e INSTALAÇÃO: só no modelo (o tipo e o nome das seções), sem tela nem conteúdo ainda.
 *
 * O resumo do topo (totais e a tabela por equipamento, com defeitos primeiro) vale para TODOS os tipos de OS
 * (lib/relatorio-os/conteudo-atividade); o modelo só dá a palavra da linha de totais (`participio`).
 */
import { PARTICIPIO_PADRAO, type Participio } from "@/lib/relatorio-os/situacao";

export type ModeloRelatorioId = "VISTORIA" | "HIGIENIZACAO" | "DESINSTALACAO" | "PREVENTIVA" | "CORRETIVA" | "INSTALACAO";

export interface ModeloRelatorio {
  id: ModeloRelatorioId;
  /** Como aparece na escolha do tipo de OS */
  nome: string;
  /** O título do documento */
  titulo: string;
  /** Já tem tela e conteúdo? Os outros ficam reservados (não aparecem na escolha nem mudam o relatório) */
  implementado: boolean;
  /** As fotos saem nas faixas "Antes do serviço" e "Depois do serviço" */
  antesDepois: boolean;
  /** A linha de totais do resumo: ["equipamento vistoriado", "equipamentos vistoriados"] */
  participio: Participio;
  /** O aparelho não fica funcionando (foi retirado): o app não pede a Situação e o relatório não a mostra */
  semSituacao?: boolean;
  /** As seções próprias do modelo (os nomes; as implementadas ligam e desligam em SECOES_ATIVIDADE) */
  secoes: readonly { id: string; nome: string }[];
}

export const MODELOS_RELATORIO: Record<ModeloRelatorioId, ModeloRelatorio> = {
  VISTORIA: {
    id: "VISTORIA", nome: "Vistoria", titulo: "Relatório de vistoria", implementado: true, antesDepois: false,
    participio: ["equipamento vistoriado", "equipamentos vistoriados"],
    secoes: [{ id: "situacaoEquipamento", nome: "Situação por equipamento" }],
  },
  HIGIENIZACAO: {
    id: "HIGIENIZACAO", nome: "Higienização", titulo: "Relatório de higienização", implementado: true, antesDepois: true,
    participio: ["equipamento higienizado", "equipamentos higienizados"],
    secoes: [{ id: "higienizacaoProduto", nome: "Produto usado" }, { id: "higienizacaoMetodo", nome: "Método" }, { id: "antesDepois", nome: "Antes e depois" }],
  },
  DESINSTALACAO: {
    id: "DESINSTALACAO", nome: "Desinstalação", titulo: "Relatório de desinstalação", implementado: true, antesDepois: true, semSituacao: true,
    participio: ["equipamento desinstalado", "equipamentos desinstalados"],
    secoes: [{ id: "antesDepois", nome: "Antes e depois" }],
  },
  // Reservados: só o tipo e o nome das seções (sem tela nem conteúdo nesta etapa)
  PREVENTIVA: {
    id: "PREVENTIVA", nome: "Preventiva / PMOC", titulo: "Relatório de manutenção preventiva", implementado: false, antesDepois: true,
    participio: PARTICIPIO_PADRAO,
    secoes: [{ id: "preventivaMedicoes", nome: "Medições com faixa esperada" }],
  },
  CORRETIVA: {
    id: "CORRETIVA", nome: "Corretiva", titulo: "Relatório de manutenção corretiva", implementado: false, antesDepois: true,
    participio: PARTICIPIO_PADRAO,
    secoes: [
      { id: "corretivaDefeito", nome: "Defeito" }, { id: "corretivaCausa", nome: "Causa" }, { id: "corretivaSolucao", nome: "Solução" },
      { id: "corretivaPecas", nome: "Peças trocadas" }, { id: "corretivaGarantia", nome: "Garantia" },
    ],
  },
  INSTALACAO: {
    id: "INSTALACAO", nome: "Instalação", titulo: "Relatório de instalação", implementado: false, antesDepois: true,
    participio: PARTICIPIO_PADRAO,
    secoes: [{ id: "instalacaoDados", nome: "Dados da instalação" }, { id: "instalacaoTeste", nome: "Teste de funcionamento" }, { id: "instalacaoGarantia", nome: "Garantia" }],
  },
};

/** Os modelos que a empresa pode escolher hoje (os implementados) */
export const MODELOS_NA_TELA: ModeloRelatorio[] = Object.values(MODELOS_RELATORIO).filter((m) => m.implementado);

/** O valor gravado no tipo de OS → o modelo em uso. Vazio, desconhecido ou ainda não implementado: null (o padrão) */
export function modeloDoTipo(valor: string | null | undefined): ModeloRelatorio | null {
  const m = MODELOS_RELATORIO[(valor ?? "") as ModeloRelatorioId];
  return m?.implementado ? m : null;
}

/**
 * O modelo em uso de um tipo de OS: o escolhido na configuração; sem escolha, a desinstalação se reconhece pelo nome
 * (só para o TEXTO, como lib/tecnico/camera-antes-depois › servicoDeLimpeza). Os outros nomes seguem no padrão.
 */
export function modeloEmUso(tipoOs: { nome?: string | null; modeloRelatorio?: string | null } | null | undefined): ModeloRelatorio | null {
  const escolhido = modeloDoTipo(tipoOs?.modeloRelatorio);
  if (escolhido) return escolhido;
  const nome = (tipoOs?.nome ?? "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  return /\bdesinstala/.test(nome) ? MODELOS_RELATORIO.DESINSTALACAO : null;
}

/** O que pode ser gravado no tipo de OS (null limpa) */
export const valorModeloValido = (v: unknown): v is ModeloRelatorioId | null =>
  v === null || (typeof v === "string" && MODELOS_NA_TELA.some((m) => m.id === v));

/** Sigla (PMOC, VRF) fica como está; o resto em minúsculas: "Manutenção Preventiva PMOC" → "manutenção preventiva PMOC" */
function minusculasNoTitulo(nome: string): string {
  return nome.trim().split(/\s+/).map((p) => (/^[A-ZÀ-Ý0-9]{2,5}$/.test(p) && /[A-Z]/.test(p) ? p : p.toLocaleLowerCase("pt-BR"))).join(" ");
}

/**
 * O título do relatório pelo tipo de serviço: o do modelo ("Relatório de vistoria"); sem modelo, o nome do tipo de OS
 * ("Relatório de manutenção preventiva"); sem tipo, "Relatório de serviço".
 */
export function tituloDoRelatorio(tipoOsNome: string | null | undefined, modelo: ModeloRelatorio | null): string {
  if (modelo) return modelo.titulo;
  const nome = (tipoOsNome ?? "").trim();
  return nome ? `Relatório de ${minusculasNoTitulo(nome)}` : "Relatório de serviço";
}

/* ───────── Higienização: produto e método ───────── */

export interface DadosHigienizacao { produto: string | null; fabricante: string | null; registro: string | null; metodo: string | null }
export const CAMPOS_HIGIENIZACAO = ["produto", "fabricante", "registro", "metodo"] as const;
/** Produto, fabricante e registro: texto curto */
export const MAX_TEXTO_HIGIENIZACAO = 300;
/** O método: texto corrido */
export const MAX_METODO_HIGIENIZACAO = 2000;

const maximo = (c: (typeof CAMPOS_HIGIENIZACAO)[number]) => (c === "metodo" ? MAX_METODO_HIGIENIZACAO : MAX_TEXTO_HIGIENIZACAO);
const texto = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);

/** O padrão da empresa (JSON salvo, qualquer forma) → os quatro campos; o que não for texto fica vazio */
export function higienizacaoSalva(valor: unknown): DadosHigienizacao {
  const o = valor && typeof valor === "object" && !Array.isArray(valor) ? (valor as Record<string, unknown>) : {};
  return Object.fromEntries(CAMPOS_HIGIENIZACAO.map((c) => [c, texto(o[c], maximo(c))])) as unknown as DadosHigienizacao;
}

/** R12: os campos do "Produto aplicado" e o rótulo de cada um, na página e no PDF (o método sai embaixo) */
export const CAMPOS_PRODUTO_APLICADO = [
  { campo: "produto", rotulo: "Produto" }, { campo: "fabricante", rotulo: "Fabricante" }, { campo: "registro", rotulo: "Registro na Anvisa" },
] as const;

/** Um material lançado na OS, com o que o cadastro do produto tem (A17) */
export interface MaterialComRegistro { nome: string; fabricante?: string | null; registro?: string | null }
const juntar = (vs: (string | null)[]) => { const u = [...new Set(vs.filter((v): v is string => !!v))]; return u.length ? u.join("; ").slice(0, MAX_TEXTO_HIGIENIZACAO) : null; };

/**
 * A17: o "Produto usado" pelos materiais lançados na OS: só os produtos com registro (Anvisa/MAPA); mais de um sai
 * junto, separado por ";" (sem repetir). Nenhum com registro: null.
 */
export function produtoUsadoDosMateriais(materiais: readonly MaterialComRegistro[]): Pick<DadosHigienizacao, "produto" | "fabricante" | "registro"> | null {
  const com = materiais.filter((m) => texto(m.registro, MAX_TEXTO_HIGIENIZACAO) && texto(m.nome, MAX_TEXTO_HIGIENIZACAO));
  if (!com.length) return null;
  return {
    produto: juntar(com.map((m) => texto(m.nome, MAX_TEXTO_HIGIENIZACAO))),
    fabricante: juntar(com.map((m) => texto(m.fabricante, MAX_TEXTO_HIGIENIZACAO))),
    registro: juntar(com.map((m) => texto(m.registro, MAX_TEXTO_HIGIENIZACAO))),
  };
}

/**
 * O que sai no relatório. Produto, fabricante e registro, nesta ordem de prioridade:
 *  1. o que foi informado na atividade (cada campo; vazio, o padrão da empresa, como antes);
 *  2. A17: os materiais lançados na OS que têm registro (os três juntos, sem misturar com o padrão);
 *  3. o padrão da empresa (Configurações › Impressão da OS), plano B.
 * O método: o da atividade; vazio, o padrão. Tudo vazio: null.
 */
export function higienizacaoDoRelatorio(
  daAtividade: Partial<DadosHigienizacao>, padrao: DadosHigienizacao | null, materiais: readonly MaterialComRegistro[] = [],
): DadosHigienizacao | null {
  const informadoNaAtividade = (["produto", "fabricante", "registro"] as const).some((c) => texto(daAtividade[c], maximo(c)));
  const dosMateriais = informadoNaAtividade ? null : produtoUsadoDosMateriais(materiais);
  const r = Object.fromEntries(CAMPOS_HIGIENIZACAO.map((c) => [
    c, c !== "metodo" && dosMateriais ? dosMateriais[c] : texto(daAtividade[c], maximo(c)) ?? padrao?.[c] ?? null,
  ])) as unknown as DadosHigienizacao;
  return CAMPOS_HIGIENIZACAO.some((c) => r[c]) ? r : null;
}
