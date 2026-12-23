/**
 * "ACOMPANHADO POR" NO CONCLUIR (item 4 da 2ª rodada do app). Puro: aparelho (sem sinal), servidor e testes.
 *
 *  - O tipo de OS diz como o campo aparece no Concluir do app (tipos_os.acompanhante_ao_concluir, configuração de cada
 *    empresa em Cadastros › Tipos de OS, grupo "App do técnico"):
 *      SUGERIDO  (padrão de fábrica): já vem com uma sugestão; o técnico confirma num toque ou troca;
 *      EM_BRANCO: o campo vem vazio (o técnico digita, se quiser);
 *      NAO_USA:   o campo não aparece no app.
 *  - A SUGESTÃO, em ordem (`sugerirAcompanhante`): o que já está gravado na própria atividade (o escritório preencheu);
 *    senão quem acompanhou a última atividade concluída NA MESMA UNIDADE (atividades_os.acompanhante_nome/funcao); senão
 *    o contato do cliente (o contato que abriu a OS, depois os contatos operacional e técnico, o principal e o campo
 *    "Contato" do cliente). Vem no retrato da atividade (o aparelho guarda): funciona sem sinal, sem chamada nova.
 *  - A sugestão NUNCA é gravada sozinha: só o que o técnico confirmou (o toque) ou digitou sobe, junto do "concluir"
 *    (`acompanhanteDaConclusao`). O mesmo nome abre preenchido na confirmação do cliente (assinatura): um campo só.
 *  - Privacidade (Equipes › App do colaborador): sem "Exibir dados do cliente", não há sugestão. Do contato do cadastro
 *    só sai o nome e o cargo; telefone e e-mail nunca chegam ao app (app de campo, item 2).
 */
import { z } from "zod";
import { chaveDiaBR } from "@/lib/fuso";

export const MODOS_ACOMPANHANTE = ["SUGERIDO", "EM_BRANCO", "NAO_USA"] as const;
export type ModoAcompanhante = (typeof MODOS_ACOMPANHANTE)[number];
export const ROTULO_MODO_ACOMPANHANTE: Record<ModoAcompanhante, string> = { SUGERIDO: "Sugerido", EM_BRANCO: "Em branco", NAO_USA: "Não usa" };
export const ehModoAcompanhante = (v: unknown): v is ModoAcompanhante => (MODOS_ACOMPANHANTE as readonly unknown[]).includes(v);
/** O padrão de fábrica (o @default da coluna e o do tipo novo) */
export const MODO_ACOMPANHANTE_PADRAO: ModoAcompanhante = "SUGERIDO";

/** O modo que vale: o gravado no tipo; OS sem tipo (ou valor estranho), o padrão de fábrica */
export function modoAcompanhante(tipo: { acompanhanteAoConcluir?: unknown } | null | undefined): ModoAcompanhante {
  return ehModoAcompanhante(tipo?.acompanhanteAoConcluir) ? tipo.acompanhanteAoConcluir : MODO_ACOMPANHANTE_PADRAO;
}

/** O mesmo limite do campo do escritório (aba Relatórios da OS) */
export const ACOMPANHANTE_MAX = 120;
export const ROTULO_ACOMPANHANTE = "Acompanhado por";

/** Espaços nas pontas e repetidos fora; vazio = nada */
export const textoAcompanhante = (v: string | null | undefined) => (v ?? "").replace(/\s+/g, " ").trim().slice(0, ACOMPANHANTE_MAX) || null;

export interface PessoaAcompanhante { nome: string; funcao: string | null }
export type OrigemSugestao = "ATIVIDADE" | "ULTIMA_VISITA" | "CONTATO";
export interface SugestaoAcompanhante extends PessoaAcompanhante {
  origem: OrigemSugestao;
  /** ULTIMA_VISITA: o dia dela (ISO) */
  em?: string | null;
}

/** O que o retrato da atividade leva (e a tela mostra) */
export interface AcompanhanteTela {
  modo: ModoAcompanhante;
  /** O que está gravado na atividade (o escritório preencheu, ou o "concluir" na fila deste aparelho) */
  atual: PessoaAcompanhante | null;
  /** A sugestão para confirmar num toque (só no modo SUGERIDO, sem nada gravado) */
  sugestao: SugestaoAcompanhante | null;
}

/** A gravação que vai junto do "concluir" (fila do aparelho → servidor) */
export const acompanhanteSchema = z.object({
  nome: z.string().trim().min(1, "Informe o nome de quem acompanhou.").max(ACOMPANHANTE_MAX, `Nome de até ${ACOMPANHANTE_MAX} caracteres.`),
  funcao: z.string().trim().max(ACOMPANHANTE_MAX, `Função de até ${ACOMPANHANTE_MAX} caracteres.`).nullable().optional(),
}).strict();
export type DadosAcompanhante = z.infer<typeof acompanhanteSchema>;

const pessoa = (nome: string | null | undefined, funcao: string | null | undefined): PessoaAcompanhante | null => {
  const n = textoAcompanhante(nome);
  return n ? { nome: n, funcao: textoAcompanhante(funcao) } : null;
};

/** Os contatos do cadastro do cliente: o operacional e o técnico (quem recebe no local) primeiro, depois o principal */
export interface ContatoCadastro { nome: string; cargo: string | null; tipo?: string | null; principal?: boolean }
const PESO_TIPO: Record<string, number> = { OPERACIONAL: 0, TECNICO: 0 };
export function contatoPreferido(contatos: readonly ContatoCadastro[]): ContatoCadastro | null {
  const validos = contatos.filter((c) => textoAcompanhante(c.nome));
  if (!validos.length) return null;
  return [...validos].sort((a, b) =>
    (PESO_TIPO[a.tipo ?? ""] ?? 1) - (PESO_TIPO[b.tipo ?? ""] ?? 1)
    || Number(!!b.principal) - Number(!!a.principal)
    || a.nome.localeCompare(b.nome, "pt-BR"))[0];
}

/**
 * A SUGESTÃO (quando a atividade ainda não tem o nome gravado: o gravado vale antes de tudo, `escolhaInicialAcompanhante`),
 * em ordem: (1) quem acompanhou a última atividade concluída na mesma unidade (a mais recente com o nome preenchido;
 * `ultimasVisitas` vem da mais nova para a mais velha); (2) o contato que abriu a OS; (3) o contato do cadastro
 * (operacional/técnico, depois o principal); (4) o campo "Contato" do cliente. Nada = null.
 */
export function sugerirAcompanhante(d: {
  ultimasVisitas?: readonly { nome: string | null; funcao: string | null; em: Date | string | null }[];
  contatoDaOs?: { nome: string; cargo: string | null } | null;
  contatos?: readonly ContatoCadastro[];
  contatoDoCliente?: string | null;
}): SugestaoAcompanhante | null {
  for (const v of d.ultimasVisitas ?? []) {
    const p = pessoa(v.nome, v.funcao);
    if (p) return { ...p, origem: "ULTIMA_VISITA", em: v.em ? new Date(v.em).toISOString() : null };
  }
  const daOs = d.contatoDaOs && pessoa(d.contatoDaOs.nome, d.contatoDaOs.cargo);
  if (daOs) return { ...daOs, origem: "CONTATO" };
  const c = contatoPreferido(d.contatos ?? []);
  const doCadastro = c && pessoa(c.nome, c.cargo);
  if (doCadastro) return { ...doCadastro, origem: "CONTATO" };
  const livre = pessoa(d.contatoDoCliente, null);
  return livre ? { ...livre, origem: "CONTATO" } : null;
}

/** De onde veio a sugestão, em texto curto (rótulo, sem frase): "Última visita 12/11", "Contato do cliente" */
export function textoOrigem(s: Pick<SugestaoAcompanhante, "origem" | "em">): string | null {
  if (s.origem === "ULTIMA_VISITA") return s.em ? `Última visita ${chaveDiaBR(s.em).split("-").reverse().slice(0, 2).join("/")}` : "Última visita";
  if (s.origem === "CONTATO") return "Contato do cliente";
  return null;
}

/**
 * A ESCOLHA na tela do Concluir:
 *  - "sugestao": a sugestão à vista, ainda sem o toque (não grava nada);
 *  - "confirmado": o técnico tocou em Confirmar (ou a atividade já tinha o nome gravado);
 *  - "digitado": o técnico digitou (o que ele escreveu é o que vale; vazio = nada).
 * `anterior`: ao tocar em Trocar, de onde veio (Cancelar volta para ela).
 */
export interface EscolhaAcompanhante {
  fonte: "sugestao" | "confirmado" | "digitado";
  nome: string;
  funcao: string;
  origem?: OrigemSugestao | null;
  em?: string | null;
  anterior?: Omit<EscolhaAcompanhante, "anterior"> | null;
}

/** O Concluir mostra o campo? (retrato antigo, sem o dado = não mostra, como antes) */
export const mostraAcompanhante = (a: AcompanhanteTela | null | undefined): a is AcompanhanteTela => !!a && a.modo !== "NAO_USA";

/** Como o campo abre: o gravado (já confirmado); senão a sugestão (no modo SUGERIDO); senão em branco */
export function escolhaInicialAcompanhante(a: AcompanhanteTela | null | undefined): EscolhaAcompanhante {
  if (a?.atual) return { fonte: "confirmado", nome: a.atual.nome, funcao: a.atual.funcao ?? "", origem: "ATIVIDADE" };
  if (a?.modo === "SUGERIDO" && a.sugestao) {
    return { fonte: "sugestao", nome: a.sugestao.nome, funcao: a.sugestao.funcao ?? "", origem: a.sugestao.origem, em: a.sugestao.em ?? null };
  }
  return { fonte: "digitado", nome: "", funcao: "" };
}

/**
 * Ao abrir o Concluir: o que o técnico já tinha feito neste aparelho (confirmou, digitou ou tocou em Trocar) vale; a
 * sugestão ainda sem toque não fica guardada (abre de novo com a do retrato, que pode ter mudado)
 */
export function escolhaAoAbrir(a: AcompanhanteTela | null | undefined, rascunho: EscolhaAcompanhante | null): EscolhaAcompanhante {
  return rascunho && rascunho.fonte !== "sugestao" ? rascunho : escolhaInicialAcompanhante(a);
}

/** Confirmar num toque */
export const confirmarAcompanhante = (e: EscolhaAcompanhante): EscolhaAcompanhante => ({ ...e, fonte: "confirmado", anterior: null });
/** Trocar: o campo abre vazio para outra pessoa; Cancelar volta ao que estava */
export const trocarAcompanhante = (e: EscolhaAcompanhante): EscolhaAcompanhante => {
  const { anterior: _a, ...semAnterior } = e;
  return { fonte: "digitado", nome: "", funcao: "", anterior: semAnterior };
};
export const cancelarTroca = (e: EscolhaAcompanhante): EscolhaAcompanhante => (e.anterior ? { ...e.anterior, anterior: null } : e);

/**
 * O que vai junto do "concluir": só o confirmado ou o digitado (a sugestão sem o toque NUNCA sobe), e só quando muda o
 * que a atividade já tem gravado. Modo NAO_USA ou retrato antigo: nada.
 */
export function acompanhanteDaConclusao(a: AcompanhanteTela | null | undefined, e: EscolhaAcompanhante): DadosAcompanhante | null {
  if (!mostraAcompanhante(a) || e.fonte === "sugestao") return null;
  const p = pessoa(e.nome, e.funcao);
  if (!p) return null;
  if (a.atual && a.atual.nome === p.nome && (a.atual.funcao ?? null) === p.funcao) return null;
  return { nome: p.nome, funcao: p.funcao };
}

/** O nome que a confirmação do cliente (assinatura) já abre preenchido: o mesmo de "Acompanhado por" */
export const nomeParaAceite = (a: AcompanhanteTela | null | undefined): string => (mostraAcompanhante(a) ? a.atual?.nome ?? "" : "");

/**
 * Menos toques (auditoria de toques, 22/12): sem nome confirmado, a sugestão fica à vista na assinatura para usar num
 * toque. Nunca entra sozinha no campo: o nome errado sairia no relatório do cliente.
 */
export function sugestaoParaAceite(a: AcompanhanteTela | null | undefined): { nome: string; origem: string | null } | null {
  if (!mostraAcompanhante(a) || a.atual?.nome || !a.sugestao?.nome?.trim()) return null;
  return { nome: a.sugestao.nome.trim(), origem: textoOrigem(a.sugestao) };
}

/** O "concluir" na fila deste aparelho leva o acompanhante: vale já na tela (e na assinatura), sem sinal também */
export function acompanhanteNaTela(a: AcompanhanteTela | null | undefined, d: DadosAcompanhante | null | undefined): AcompanhanteTela | null | undefined {
  if (!a || !d) return a;
  const p = pessoa(d.nome, d.funcao);
  return p ? { ...a, atual: p, sugestao: null } : a;
}

/**
 * A escolha fica guardada no aparelho (por atividade) até concluir: fechar e reabrir o Concluir não perde o toque nem
 * o que foi digitado. Conveniência do aparelho (sem armazenamento, vale enquanto o app está aberto).
 */
export const RASCUNHO_ACOMPANHANTE = "frivo:acompanhante-conclusao:";
const memoria = new Map<string, string>();
export function lerRascunhoAcompanhante(atividadeId: string): EscolhaAcompanhante | null {
  const chave = RASCUNHO_ACOMPANHANTE + atividadeId;
  let bruto: string | null = null;
  try { bruto = globalThis.localStorage?.getItem(chave) ?? null; } catch { /* sem armazenamento */ }
  bruto ??= memoria.get(chave) ?? null;
  if (!bruto) return null;
  try {
    const e = JSON.parse(bruto) as EscolhaAcompanhante;
    return e && (e.fonte === "sugestao" || e.fonte === "confirmado" || e.fonte === "digitado") && typeof e.nome === "string" && typeof e.funcao === "string" ? e : null;
  } catch { return null; }
}
export function guardarRascunhoAcompanhante(atividadeId: string, e: EscolhaAcompanhante | null): void {
  const chave = RASCUNHO_ACOMPANHANTE + atividadeId;
  if (e === null) memoria.delete(chave); else memoria.set(chave, JSON.stringify(e));
  try {
    if (e === null) globalThis.localStorage?.removeItem(chave); else globalThis.localStorage?.setItem(chave, JSON.stringify(e));
  } catch { /* sem armazenamento */ }
}
