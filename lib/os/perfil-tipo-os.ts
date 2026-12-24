/**
 * Leva de campo 05/12 (T2, itens 8, 12 e 13): o PERFIL do tipo de OS no app do técnico — regras puras, as mesmas no
 * escritório (cadastro do tipo), no servidor (o checklist da atividade) e no app (as abas, sem sinal também).
 *
 *  - As abas do EQUIPAMENTO, com o antes/depois:
 *    - ANTES_DEPOIS (o padrão de fábrica; A1): "Fotos / Checklist" com UMA câmera — a primeira sequência é ANTES e,
 *      depois de "Iniciar limpeza" (ou ao voltar ao equipamento já com fotos), DEPOIS; o técnico não escolhe aba e
 *      corrige arrastando entre os grupos (lib/tecnico/camera-antes-depois);
 *    - ANTES_DEPOIS_ABAS: "Antes / Checklist / Depois", cada aba com a sua câmera (o jeito de antes do A1, para quem
 *      não quer o automático);
 *    - FOTOS: "Fotos / Checklist" sem antes e depois (vistoria).
 *  - A aba MATERIAIS da OS (a vistoria não usa).
 *  - O CHECKLIST GERAL: sem modelo de checklist próprio para o tipo de OS, usa o geral do tipo de equipamento (o de
 *    sempre) ou abre SEM checklist.
 *  - Com as abas Antes/Depois, o checklist não pede "Foto antes"/"Foto depois" (as abas já pedem): esses itens saem do
 *    checklist da atividade (e, sem resposta, não vão para o relatório).
 *
 * Cada empresa configura os SEUS tipos (cadastro do tipo de OS). O tipo que já existia fica como hoje (padrão do
 * banco); o padrão sugerido pelo NOME vale só para preencher o formulário de um tipo novo.
 */
import { z } from "zod";

export const ETAPAS_TIPO_OS = ["ANTES_DEPOIS", "ANTES_DEPOIS_ABAS", "FOTOS"] as const;
export type EtapasTipoOs = (typeof ETAPAS_TIPO_OS)[number];
export const ROTULO_ETAPAS: Record<EtapasTipoOs, string> = {
  ANTES_DEPOIS: "Antes e depois automático (uma câmera)",
  ANTES_DEPOIS_ABAS: "Antes, Checklist e Depois (em abas)",
  FOTOS: "Fotos e Checklist (vistoria)",
};

export interface PerfilTipoOs { etapasEquipamento: EtapasTipoOs; abaMateriais: boolean; checklistGeral: boolean }

/**
 * O padrão de fábrica: antes e depois automático (A1), com Materiais e com o checklist geral (tipo que já existia, OS
 * sem tipo, empresa nova). Quem prefere as abas Antes/Depois escolhe "em abas" no cadastro do tipo.
 */
export const PERFIL_PADRAO: PerfilTipoOs = { etapasEquipamento: "ANTES_DEPOIS", abaMateriais: true, checklistGeral: true };

export const ehEtapasTipoOs = (v: unknown): v is EtapasTipoOs => (ETAPAS_TIPO_OS as readonly unknown[]).includes(v);

/** O select do Prisma (tipos_os) com o perfil */
export const SELECT_PERFIL_TIPO_OS = { etapasEquipamento: true, abaMateriais: true, checklistGeral: true } as const;

/** O perfil gravado (ou o que veio no aparelho); o que falta ou não é válido fica como o padrão */
export function perfilDoTipoOs(t: Partial<Record<keyof PerfilTipoOs, unknown>> | null | undefined): PerfilTipoOs {
  if (!t) return PERFIL_PADRAO;
  return {
    etapasEquipamento: ehEtapasTipoOs(t.etapasEquipamento) ? t.etapasEquipamento : PERFIL_PADRAO.etapasEquipamento,
    abaMateriais: typeof t.abaMateriais === "boolean" ? t.abaMateriais : PERFIL_PADRAO.abaMateriais,
    checklistGeral: typeof t.checklistGeral === "boolean" ? t.checklistGeral : PERFIL_PADRAO.checklistGeral,
  };
}

const normalizar = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLocaleLowerCase("pt-BR");

/**
 * A SUGESTÃO pelo nome, só para o formulário de um tipo NOVO (nada é gravado sozinho):
 *  - vistoria: Fotos / Checklist, sem Materiais, sem o checklist geral (usa o modelo próprio, se houver);
 *  - higienização, preventiva, PMOC, limpeza: antes e depois automático (o padrão), com o checklist geral;
 *  - os demais: o antes e depois do padrão, sem o checklist geral (o tipo sem modelo próprio abre sem checklist).
 */
export function sugestaoPorNome(nome: string): PerfilTipoOs {
  const n = normalizar(nome);
  if (/vistori/.test(n)) return { etapasEquipamento: "FOTOS", abaMateriais: false, checklistGeral: false };
  if (/higieniz|preventiv|pmoc|limpeza/.test(n)) return { etapasEquipamento: "ANTES_DEPOIS", abaMateriais: true, checklistGeral: true };
  return { etapasEquipamento: "ANTES_DEPOIS", abaMateriais: true, checklistGeral: false };
}

/**
 * O tipo tem antes e depois (automático ou em abas): o checklist não pede "Foto antes"/"Foto depois"; o app avisa sem
 * foto. Só a vistoria (FOTOS) não tem.
 */
export const temAntesDepois = (p: PerfilTipoOs) => p.etapasEquipamento !== "FOTOS";

/** A1: uma câmera por equipamento, o antes/depois decidido pelo passo (não pela aba) — o padrão de fábrica */
export const antesDepoisAutomatico = (p: PerfilTipoOs) => p.etapasEquipamento === "ANTES_DEPOIS";

/**
 * O item do checklist é a foto de antes ou de depois do serviço? ("Foto antes", "Fotos depois do serviço", "Foto do
 * equipamento antes", "Foto após a limpeza"). A medição nunca é.
 */
export function ehItemFotoAntesDepois(item: { texto: string; tipoResposta?: string | null }): boolean {
  if (item.tipoResposta === "MEDICAO") return false;
  const n = normalizar(item.texto).replace(/[^a-z0-9]+/g, " ");
  return /\bfotos?\b|\bfotografia\b|\bregistro fotografico\b/.test(n) && /\b(antes|depois|apos)\b/.test(n);
}

/** Os itens do checklist que a atividade usa: com as abas Antes/Depois, sem os itens de foto antes/depois */
export function itensDoPerfil<T extends { texto: string; tipoResposta?: string | null }>(itens: readonly T[], perfil: PerfilTipoOs): T[] {
  return temAntesDepois(perfil) ? itens.filter((i) => !ehItemFotoAntesDepois(i)) : [...itens];
}

/** A validação no servidor (o cadastro manda texto; vazio = o padrão) */
export const etapasTipoOsSchema = z.preprocess((v) => (v === undefined || v === null || v === "" ? "ANTES_DEPOIS" : v),
  z.enum(ETAPAS_TIPO_OS, { errorMap: () => ({ message: "Abas do equipamento inválidas. Escolha outras." }) }));
