/**
 * Formulários, passo 5: Exportar modelo, Importar e Exportar para Excel (padrão do Field).
 *  - O modelo é um arquivo .json com as definições gerais e as perguntas (com a condição apontando para a chave da
 *    pergunta de origem). Importar abre o editor de um formulário novo já preenchido: nada é gravado sem Salvar.
 *  - A planilha tem uma linha por preenchimento (OS + equipamento) e uma coluna por pergunta.
 */
import { z } from "zod";
import { campoFormularioSchema } from "@/lib/formulario-schema";
import { valoresMultiplos } from "@/lib/formularios/perguntas";

export const FORMATO_MODELO = "frivo-formulario";
export const VERSAO_MODELO = 1;
/** Limite do arquivo de modelo (as perguntas são texto; 1 MB cabe milhares) */
export const MAX_BYTES_MODELO = 1024 * 1024;

type Visibilidade = "PUBLICO" | "INTERNO";
interface CampoOrigem {
  id?: string; label: string; descricao?: string | null; tipo: string; obrigatorio: boolean; ordem: number;
  opcoes?: unknown; pontos?: unknown; condicoes?: { campoOrigemId: string; operador: string; valor: string }[] | null;
}
export interface FormularioExportavel {
  nome: string; descricao?: string | null; visibilidade?: Visibilidade; avaliado?: boolean; campos: CampoOrigem[];
}

/** O arquivo do modelo: a condição usa a chave da pergunta (p1, p2…), nunca o id do banco */
export function modeloParaArquivo(f: FormularioExportavel) {
  const ordenados = [...f.campos].sort((a, b) => a.ordem - b.ordem);
  const chave = new Map(ordenados.map((c, i) => [c.id ?? `#${i}`, `p${i + 1}`]));
  return {
    formato: FORMATO_MODELO,
    versao: VERSAO_MODELO,
    nome: f.nome,
    descricao: f.descricao ?? "",
    visibilidade: f.visibilidade ?? "PUBLICO",
    avaliado: !!f.avaliado,
    perguntas: ordenados.map((c, i) => {
      const cond = c.condicoes?.[0];
      const origem = cond ? chave.get(cond.campoOrigemId) : undefined;
      return {
        chave: `p${i + 1}`,
        label: c.label,
        ...(c.descricao ? { descricao: c.descricao } : {}),
        tipo: c.tipo,
        obrigatorio: c.obrigatorio,
        ordem: i + 1,
        ...(c.opcoes != null ? { opcoes: c.opcoes } : {}),
        ...(c.pontos != null ? { pontos: c.pontos } : {}),
        ...(cond && origem ? { condicao: { origem, operador: cond.operador, valor: cond.valor } } : {}),
      };
    }),
  };
}

/** Nome do arquivo: o nome do formulário sem acento nem símbolo */
export function nomeDoArquivo(nome: string, extensao: string) {
  const base = nome.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-+|-+$/g, "").toLowerCase();
  return `${base || "formulario"}.${extensao}`;
}

const arquivoSchema = z.object({
  formato: z.literal(FORMATO_MODELO),
  versao: z.number().int().min(1).max(VERSAO_MODELO),
  nome: z.string().trim().min(1).max(255),
  descricao: z.string().max(5000).optional().default(""),
  visibilidade: z.enum(["PUBLICO", "INTERNO"]).optional().default("PUBLICO"),
  avaliado: z.boolean().optional().default(false),
  perguntas: z.array(z.unknown()).max(500),
});

export const MSG_MODELO_INVALIDO = "O arquivo não é um modelo de formulário do Frivo.";
export const MSG_MODELO_GRANDE = "O arquivo passa de 1 MB. Envie um arquivo menor.";

export type ModeloLido =
  | { ok: true; formulario: Required<Omit<FormularioExportavel, "campos">> & { campos: (CampoOrigem & { id: string })[] } }
  | { ok: false; erro: string };

/** Lê o arquivo do modelo. A pergunta inválida recusa o arquivo inteiro (com o número dela). */
export function lerArquivoDeModelo(texto: string): ModeloLido {
  if (texto.length > MAX_BYTES_MODELO) return { ok: false, erro: MSG_MODELO_GRANDE };
  let bruto: unknown;
  try { bruto = JSON.parse(texto); } catch { return { ok: false, erro: MSG_MODELO_INVALIDO }; }
  const a = arquivoSchema.safeParse(bruto);
  if (!a.success) return { ok: false, erro: MSG_MODELO_INVALIDO };
  const campos: (CampoOrigem & { id: string })[] = [];
  const chaves = new Set<string>();
  for (const [i, p] of a.data.perguntas.entries()) {
    const c = campoFormularioSchema.safeParse(p);
    if (!c.success) return { ok: false, erro: `A pergunta ${i + 1} do arquivo é inválida. Exporte o modelo de novo.` };
    const chave = c.data.chave ?? `p${i + 1}`;
    if (chaves.has(chave)) return { ok: false, erro: `A pergunta ${i + 1} do arquivo repete a chave "${chave}".` };
    chaves.add(chave);
    const cond = c.data.condicao;
    campos.push({
      id: chave, label: c.data.label, descricao: c.data.descricao ?? null, tipo: c.data.tipo,
      obrigatorio: c.data.obrigatorio ?? false, ordem: i + 1, opcoes: c.data.opcoes ?? null, pontos: c.data.pontos ?? null,
      condicoes: cond ? [{ campoOrigemId: cond.origem, operador: cond.operador, valor: cond.valor }] : [],
    });
  }
  // condição para uma chave que não está no arquivo: sai a condição (a pergunta fica)
  for (const c of campos) if (c.condicoes?.length && !chaves.has(c.condicoes[0].campoOrigemId)) c.condicoes = [];
  const { nome, descricao, visibilidade, avaliado } = a.data;
  return { ok: true, formulario: { nome, descricao, visibilidade, avaliado, campos } };
}

/* ───────── Planilha das respostas ───────── */

/** O texto da resposta na planilha: a lista da múltipla seleção junta; imagem e documento viram texto */
export function textoDaResposta(tipo: string, resposta: string | null, arquivoUrl: string | null): string {
  if (tipo === "MULTIPLA_ESCOLHA") return valoresMultiplos(resposta).join(", ");
  if (tipo === "FOTO") return arquivoUrl ? "Foto anexada" : "";
  if (tipo === "MULTIPLAS_IMAGENS") return resposta ?? "";
  if (tipo === "DOCUMENTO") return resposta ? `Documento: ${resposta}` : "";
  if (tipo === "ASSINATURA") return resposta || (arquivoUrl ? "Assinado" : "");
  return resposta ?? "";
}

export interface PreenchimentoPlanilha {
  os: string; cliente: string; equipamento: string; tecnico: string; respondidoEm: string;
  respostas: Map<string, { resposta: string | null; arquivoUrl: string | null }>;
}

/** Cabeçalho e linhas: OS, Cliente, Equipamento, Técnico, Respondido em e uma coluna por pergunta */
export function linhasDaPlanilha(campos: readonly { id: string; label: string; tipo: string }[], preenchimentos: readonly PreenchimentoPlanilha[]) {
  const cabecalho = ["OS", "Cliente", "Equipamento", "Técnico", "Respondido em", ...campos.map((c) => c.label)];
  const linhas = preenchimentos.map((p) => [
    p.os, p.cliente, p.equipamento, p.tecnico, p.respondidoEm,
    ...campos.map((c) => { const r = p.respostas.get(c.id); return r ? textoDaResposta(c.tipo, r.resposta, r.arquivoUrl) : ""; }),
  ]);
  return [cabecalho, ...linhas];
}
