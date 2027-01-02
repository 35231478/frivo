/**
 * Cadastro de equipamento EM CAMPO, pelo app do técnico — regras PURAS (sem Prisma), as mesmas no
 * aparelho, no servidor e nos testes. O técnico cadastra, dentro da OS, o equipamento que ainda não
 * está na unidade: ele nasce NA UNIDADE do cliente da OS, já vinculado à atividade.
 *
 * O id do equipamento é gerado NO APARELHO (uuid): sem sinal, as gravações seguintes (checklist,
 * fotos) já apontam para ele, e a sincronização cria o equipamento com esse mesmo id — reenviar
 * não duplica.
 */
import { z } from "zod";
import { ambienteEquipamento, descricaoEquipamento, fabricanteModelo } from "@/lib/equipamento-descricao";
import { colunasDaExterna, colunasExtrasDaExterna, externaDoCadastro, unidadeExternaSchema } from "@/lib/equipamento-externa";
import { marcaInformada } from "@/lib/portal/equipamentos";
import { TEXTO_ILEGIVEL_AVISADA } from "@/lib/equipamento/etiqueta-ilegivel";
import type { EquipamentoInfo } from "@/lib/tecnico/offline/tipos";
import type { ConhecimentoTipos } from "@/lib/tecnico/tipo-sugestao";

/** Fotos do cadastro: a do equipamento (capa), a da etiqueta e mais uma */
export const MAX_FOTOS_CADASTRO = 3;
/** A partir de quantos caracteres a série é conferida (menos que isso dá coincidência demais) */
export const SERIE_MIN = 3;
export { UNIDADES_CAPACIDADE } from "@/lib/equipamento/capacidade";

export const MSG_CADASTRO_DESLIGADO = "O cadastro de equipamento pelo app está desligado nesta empresa.";
export const MSG_SEM_UNIDADE = "Esta OS não tem local: peça ao escritório.";
export const MSG_TIPO_OBRIGATORIO = "Escolha o tipo do equipamento.";
/**
 * No app, a marca e o modelo são obrigatórios: quem cadastra está na frente da etiqueta, e o PMOC usa os dois. No
 * escritório podem esperar a visita. O servidor não recusa sem eles: o que uma versão anterior do app guardou sem sinal
 * tem de subir.
 */
export const msgMarcaModelo = (faltam: readonly CampoDaEtiqueta[]) => `Informe ${listaDaEtiqueta(faltam)}, como na etiqueta.`;
export const ROTULO_COMPLETAR_CADASTRO = "Completar";
export type CampoDaEtiqueta = "marca" | "modelo";
const listaDaEtiqueta = (cs: readonly CampoDaEtiqueta[]) => cs.map((c) => (c === "marca" ? "a marca" : "o modelo")).join(" e ");

/** Os dados da etiqueta que a ficha não tem ("N/I", "-" e afins contam como vazio). Ausente = o aparelho não sabe: não acusa */
export function faltaDaEtiqueta(e: { marca?: string | null; modelo?: string | null }): CampoDaEtiqueta[] {
  return (["marca", "modelo"] as const).filter((c) => e[c] !== undefined && !marcaInformada(e[c]));
}
/** "Falta a marca e o modelo no cadastro" (null = completo). `ilegivel`: já avisada ao escritório, a visita não cobra */
export function textoFaltaDaEtiqueta(e: { marca?: string | null; modelo?: string | null }, ilegivel = false): string | null {
  const f = faltaDaEtiqueta(e);
  if (f.length && ilegivel) return TEXTO_ILEGIVEL_AVISADA;
  return f.length ? `Falta ${listaDaEtiqueta(f)} no cadastro` : null;
}

export const MSG_SEM_SINAL_SERIE = "Sem sinal: a conferência completa da série acontece ao sincronizar.";

const texto = (max: number) => z.string().trim().max(max).optional();

export const cadastroEquipamentoSchema = z.object({
  /** Id do equipamento, gerado no aparelho */
  id: z.string().uuid("Equipamento não reconhecido. Atualize a tela e tente de novo."),
  /** Valor do seletor de tipo: chave do tipo padrão ou "custom:<id>" — sempre um tipo que JÁ existe */
  tipo: z.string().trim().min(1, MSG_TIPO_OBRIGATORIO).max(80),
  marca: texto(80),
  modelo: texto(120),
  numeroSerie: texto(80),
  capacidade: texto(40),
  /** A31 (item 12): fluido e tensão — os campos que a etiqueta da condensadora traz (o cadastro do escritório já tem) */
  fluido: texto(40),
  tensao: texto(40),
  setor: texto(80),
  ambiente: texto(80),
  /** Data URLs: [0] = o equipamento (capa), depois a etiqueta */
  fotos: z.array(z.string().min(30)).max(MAX_FOTOS_CADASTRO, `No máximo ${MAX_FOTOS_CADASTRO} fotos.`).optional(),
  /** Etiqueta QR já colada no equipamento (lida pela câmera); sem ela o sistema gera o número */
  qrLido: z.string().trim().min(1).max(500).optional(),
  /** T3 (17): split 1 para 1 — a unidade externa no mesmo cadastro (opcional) */
  externa: unidadeExternaSchema.optional(),
  /** T3 (17): multi-split/VRF — a condensadora (já cadastrada, ou cadastrada antes no aparelho) a que ele está ligado */
  ligadaAId: z.string().trim().min(1).max(64).optional(),
  /**
   * A16: o tipo que o app tinha dado sem dúvida (modelo conhecido, etiqueta ou foto) e que o técnico trocou. Vai só
   * quando houve a troca: o servidor guarda o tipo escolhido para o modelo (marca + modelo) na empresa
   */
  tipoCorrigidoDe: z.string().trim().min(1).max(80).optional(),
  /** Sem etiqueta ou com ela apagada: o cadastro sobe sem marca ou modelo e o escritório recebe o aviso */
  etiquetaIlegivel: z.literal(true).optional(),
}).strict();
export type CadastroEquipamento = z.infer<typeof cadastroEquipamentoSchema>;

/** Um tipo de equipamento que o técnico pode escolher (só os que já existem e estão ativos) */
/** app-07: um equipamento do local, só o que as sugestões de Sala e Setor precisam */
export interface UsoNoLocal { id: string; setor: string | null; ambiente: string | null; em: string; nestaOs?: boolean }

export interface TipoCadastro {
  /** Valor do seletor: chave do tipo padrão ou "custom:<id>" */
  valor: string;
  nome: string;
  /** Id do cadastro do tipo (checklist e formulário do tipo); null = tipo padrão ainda sem cadastro */
  tipoEquipamentoId: string | null;
}

/** O que o servidor manda no retrato da atividade para o app cadastrar sem sinal */
export interface CadastroCampo {
  /** A unidade onde o equipamento nasce (a da OS; ou a única do cliente). null = não dá para cadastrar */
  unidadeId: string | null;
  tipos: TipoCadastro[];
  /** Sugestões de setor e de ambiente: os que já existem nos equipamentos da unidade */
  setores: string[];
  ambientes: string[];
  /**
   * app-07 (19/12): a sala e o setor de cada equipamento do local, com quando foi cadastrado e se foi cadastrado nesta
   * OS (o mais recente primeiro): o app ordena as sugestões (lib/tecnico/sugestoes-local). Ausente = retrato antigo
   * (as sugestões ficam na ordem de setores/ambientes)
   */
  usos?: UsoNoLocal[];
  /**
   * A16: o que a empresa sabe dos tipos (regras, uso de cada tipo, modelos conhecidos e correções) para o app só
   * perguntar na dúvida, também sem sinal. null = desligado na empresa; ausente = retrato antigo. Nos dois, o tipo é
   * escolhido como sempre foi (lib/tecnico/tipo-sugestao)
   */
  sugestaoTipo?: ConhecimentoTipos | null;
}

const limpo = (v: string | null | undefined) => (v ?? "").trim() || null;

/** "12000" + "BTU/h" → "12000 BTU/h"; vazio → undefined (o campo é opcional). */
export function montarCapacidade(valor: string, unidade: string): string | undefined {
  const v = valor.trim();
  return v ? `${v} ${unidade}` : undefined;
}

/**
 * Como o equipamento recém-cadastrado aparece no app ANTES de sincronizar — com as mesmas regras de
 * apresentação do servidor (título, descrição, local), para a tela não mudar quando o retrato chegar.
 */
export function apresentarCadastro(d: CadastroEquipamento, tipos: readonly TipoCadastro[]): EquipamentoInfo & { tipoEquipamentoId: string | null } {
  const tipo = tipos.find((t) => t.valor === d.tipo) ?? null;
  const base = { tipo: d.tipo, tipoLabel: tipo?.nome ?? null, capacidade: limpo(d.capacidade), marca: limpo(d.marca), modelo: limpo(d.modelo) };
  const amb = ambienteEquipamento({ localizacao: limpo(d.ambiente), setor: limpo(d.setor) }, null);
  return {
    id: d.id,
    titulo: descricaoEquipamento(base),
    descricao: descricaoEquipamento(base),
    fabricante: fabricanteModelo(base),
    tag: null,
    numeroSerie: limpo(d.numeroSerie),
    local: [amb.principal, amb.complemento].filter(Boolean).join(" · ") || null,
    unidade: null,
    ativo: true,
    tipo: tipo?.tipoEquipamentoId ? { id: tipo.tipoEquipamentoId, nome: tipo.nome } : null,
    tipoEquipamentoId: tipo?.tipoEquipamentoId ?? null,
    // Os mesmos campos que o servidor manda (lib/execucao/dados › apresentarEquipamento)
    marca: limpo(d.marca), modelo: limpo(d.modelo), capacidade: limpo(d.capacidade), setor: limpo(d.setor), ambiente: limpo(d.ambiente),
    tipoChave: d.tipo.startsWith("custom:") ? null : d.tipo,
    // Item 12: capacidade, fluido e tensão da externa só quando o cadastro os trouxe (sem eles, o objeto de sempre)
    externa: externaDoCadastro({ ...colunasDaExterna(d.externa), ...(d.externa?.capacidade || d.externa?.fluido || d.externa?.tensao ? colunasExtrasDaExterna(d.externa) : {}) }),
    ligadaAId: d.ligadaAId ?? null,
    ...(d.etiquetaIlegivel && { etiquetaIlegivel: true }),
  };
}

/** Mesma etiqueta? Sem ligar para maiúsculas e espaços nas pontas — a regra da consulta ao servidor */
export function mesmaSerie(a: string | null | undefined, b: string | null | undefined): boolean {
  const x = (a ?? "").trim().toLowerCase();
  return x.length >= SERIE_MIN && x === (b ?? "").trim().toLowerCase();
}

export interface SerieNoAparelho { id: string; titulo: string; local: string | null; origem: "unidade" | "fila" }

/**
 * A conferência que dá para fazer SEM SINAL: a série contra o que o aparelho já tem — os equipamentos
 * da unidade (vieram no retrato) e os cadastros que estão na fila esperando sincronizar (de qualquer
 * OS). A conferência contra a empresa inteira só o servidor faz.
 */
export function seriesNoAparelho(
  numero: string,
  daUnidade: readonly { id: string; titulo: string; local: string | null; numeroSerie: string | null }[],
  naFila: readonly { id: string; titulo: string; local: string | null; numeroSerie: string | null }[],
  ignorarId?: string,
): SerieNoAparelho[] {
  const vistos = new Set<string>();
  const saida: SerieNoAparelho[] = [];
  const juntar = (lista: typeof daUnidade, origem: SerieNoAparelho["origem"]) => {
    for (const e of lista) {
      if (e.id === ignorarId || vistos.has(e.id) || !mesmaSerie(numero, e.numeroSerie)) continue;
      vistos.add(e.id);
      saida.push({ id: e.id, titulo: e.titulo, local: e.local, origem });
    }
  };
  juntar(naFila, "fila"); // o que acabou de ser cadastrado no aparelho vem primeiro
  juntar(daUnidade, "unidade");
  return saida;
}
