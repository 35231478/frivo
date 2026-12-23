/**
 * A23 (segunda rodada, item 10) — a ETIQUETA lida sem sinal. Módulo PURO (sem Prisma, sem rede): as mesmas regras no
 * aparelho (a tela do cadastro e a cópia da OS) e no servidor (a gravação que chega pela fila).
 *
 *  - a foto da etiqueta fica no aparelho: "Ler de novo" lê a MESMA foto, sem tirar outra;
 *  - sem sinal, a leitura espera: com o cadastro aberto, ela roda sozinha quando o sinal volta; salvo o cadastro, a
 *    foto fica guardada no aparelho (lib/tecnico/offline/etiqueta-guardada) e é lida quando houver sinal;
 *  - o técnico salva sem esperar a leitura. O que ela trouxer depois SÓ preenche o que ainda está vazio: nunca troca o
 *    que o técnico digitou (nem o que o escritório preencheu nesse meio-tempo);
 *  - "Sem sinal" não é erro: a frase é curta, em cinza;
 *  - sem leitura, o tipo mostra 4 botões (os tipos mais usados da empresa, pela regra do A16).
 */
import { z } from "zod";
import { destinoDaEtiqueta, type LadoEtiqueta } from "@/lib/equipamento-externa";
import { UNIDADES_CAPACIDADE } from "@/lib/tecnico/cadastro-equipamento";

export const MSG_SEM_SINAL_ETIQUETA = "Sem sinal: a etiqueta será lida quando o sinal voltar.";
export const MSG_NAO_LEU_ETIQUETA = "Não foi possível ler a etiqueta. Digite os dados.";
export const MSG_NADA_LIDO_ETIQUETA = "Nada foi lido da etiqueta: digite os dados.";
export const MSG_LIDO_ETIQUETA = "Lido da etiqueta: confira os campos.";
export const ROTULO_LER_DE_NOVO = "Ler de novo";
/** Sem leitura da etiqueta (sem sinal, ou ela não deu), o tipo mostra mais botões que a dúvida comum do A16 (3) */
export const SUGESTOES_SEM_LEITURA = 4;
/** A foto guardada é tentada no máximo isso de vezes (a leitura que o servidor recusou ou não respondeu) */
export const TENTATIVAS_LEITURA = 3;

export type OndeEtiqueta = "equipamento" | "externa";

/** O que a leitura da etiqueta preenche no cadastro (os nomes da leitura do servidor, lib/equipamento-ocr) */
export const CAMPOS_PREENCHIVEIS = ["numero_serie", "marca", "modelo", "capacidade_valor", "capacidade_unidade"] as const;

const textoLido = z.string().trim().max(120).optional().nullable();
/** A gravação "etiquetaLida": o que a leitura trouxe, de qual unidade ela diz ser e onde o técnico fotografou */
export const etiquetaLidaSchema = z.object({
  campos: z.object(Object.fromEntries(CAMPOS_PREENCHIVEIS.map((c) => [c, textoLido])) as Record<(typeof CAMPOS_PREENCHIVEIS)[number], typeof textoLido>).strict(),
  unidade: z.enum(["INTERNA", "EXTERNA"]).nullable().optional(),
  onde: z.enum(["equipamento", "externa"]),
}).strict();
export type EtiquetaLida = z.infer<typeof etiquetaLidaSchema>;

/** Só os campos que interessam ao cadastro, como texto (o resto da leitura não sobe) */
export function camposPreenchiveis(c: Record<string, unknown> | null | undefined): EtiquetaLida["campos"] {
  const saida: EtiquetaLida["campos"] = {};
  for (const k of CAMPOS_PREENCHIVEIS) {
    const v = c?.[k];
    if (typeof v === "string" && v.trim()) saida[k] = v.trim().slice(0, 120);
  }
  return saida;
}

/** O que está no cadastro agora (vazio = "" ou null). `externa` null = o cadastro não tem a seção (é a externa, ou está ligado a uma condensadora) */
export interface CadastroAgora {
  numeroSerie?: string | null; marca?: string | null; modelo?: string | null; capacidade?: string | null;
  externa?: { numeroSerie?: string | null; marca?: string | null; modelo?: string | null } | null;
}

export interface Preenchimento {
  /** Onde a etiqueta vai (lib/equipamento-externa › destinoDaEtiqueta) */
  destino: OndeEtiqueta;
  numeroSerie?: string; marca?: string; modelo?: string;
  /** Só no equipamento: o número e a unidade, como a leitura trouxe (sem unidade válida: null) */
  capacidade?: { valor: string; unidade: (typeof UNIDADES_CAPACIDADE)[number] | null };
}

const vazio = (v: string | null | undefined) => !(v ?? "").trim();
const mesma = (a: string | null | undefined, b: string | null | undefined) => !vazio(a) && (a ?? "").trim().toLowerCase() === (b ?? "").trim().toLowerCase();

/**
 * O que a etiqueta preenche: SÓ o que está vazio agora (o que o técnico digitou vale). A etiqueta de unidade externa
 * num cadastro que tem a seção vai para ela; sem a seção, nada vai para a externa. A série que já é a do outro lado
 * (equipamento × externa) não é repetida.
 */
export function preenchimentoDaEtiqueta(lidos: EtiquetaLida["campos"] | Record<string, unknown>, lado: LadoEtiqueta | null | undefined, onde: OndeEtiqueta, ehExterno: boolean, agora: CadastroAgora): Preenchimento {
  const c = camposPreenchiveis(lidos as Record<string, unknown>);
  const destino = destinoDaEtiqueta(lado, onde, ehExterno);
  const p: Preenchimento = { destino };
  if (destino === "externa") {
    const x = agora.externa;
    if (!x) return p;
    if (vazio(x.numeroSerie) && c.numero_serie && !mesma(c.numero_serie, agora.numeroSerie)) p.numeroSerie = c.numero_serie;
    if (vazio(x.marca) && c.marca) p.marca = c.marca;
    if (vazio(x.modelo) && c.modelo) p.modelo = c.modelo;
    return p;
  }
  if (vazio(agora.numeroSerie) && c.numero_serie && !mesma(c.numero_serie, agora.externa?.numeroSerie)) p.numeroSerie = c.numero_serie;
  if (vazio(agora.marca) && c.marca) p.marca = c.marca;
  if (vazio(agora.modelo) && c.modelo) p.modelo = c.modelo;
  if (vazio(agora.capacidade) && c.capacidade_valor) {
    const u = c.capacidade_unidade;
    p.capacidade = { valor: c.capacidade_valor, unidade: (UNIDADES_CAPACIDADE as readonly string[]).includes(u ?? "") ? (u as (typeof UNIDADES_CAPACIDADE)[number]) : null };
  }
  return p;
}

/** Quais campos o preenchimento traz, na ordem da tela */
export function camposDoPreenchimento(p: Preenchimento): ("numeroSerie" | "marca" | "modelo" | "capacidade")[] {
  return (["numeroSerie", "marca", "modelo", "capacidade"] as const).filter((k) => p[k] !== undefined);
}

/** A capacidade como o cadastro grava: "12000 BTU/h" (sem unidade válida, BTU/h) */
export const capacidadeGravada = (c: NonNullable<Preenchimento["capacidade"]>) => `${c.valor} ${c.unidade ?? UNIDADES_CAPACIDADE[0]}`;

/** Vale a pena guardar a foto para ler depois? Só se ainda há algo vazio que a etiqueta preencheria */
export function algoParaPreencher(agora: CadastroAgora): boolean {
  const principal = [agora.numeroSerie, agora.marca, agora.modelo, agora.capacidade].some(vazio);
  const externa = !!agora.externa && [agora.externa.numeroSerie, agora.externa.marca, agora.externa.modelo].some(vazio);
  return principal || externa;
}

const NOME_CAMPO: Record<ReturnType<typeof camposDoPreenchimento>[number], string> = {
  numeroSerie: "nº de série", marca: "marca", modelo: "modelo", capacidade: "capacidade",
};
/** "marca, modelo e nº de série" */
export function textoCampos(campos: readonly ReturnType<typeof camposDoPreenchimento>[number][]): string {
  const nomes = campos.map((c) => NOME_CAMPO[c]);
  return nomes.length <= 1 ? nomes.join("") : `${nomes.slice(0, -1).join(", ")} e ${nomes[nomes.length - 1]}`;
}

/** O aviso ao técnico quando a leitura que esperava o sinal preencheu algo: "Etiqueta lida: marca e modelo de Sala 201." */
export function avisoEtiquetaLida(titulo: string, p: Preenchimento): string | null {
  const campos = camposDoPreenchimento(p);
  if (!campos.length) return null;
  return `Etiqueta lida: ${textoCampos(campos)}${p.destino === "externa" ? " da unidade externa" : ""} de ${titulo}.`;
}
