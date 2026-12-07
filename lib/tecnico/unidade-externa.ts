/**
 * Item 12 da 2ª rodada (A30+A31) — a UNIDADE EXTERNA depois do cadastro, no app do técnico. Módulo PURO (aparelho,
 * servidor e testes), as mesmas regras nos três lugares:
 *  - no "⋯" da evaporadora, "Unidade externa": ler a etiqueta da condensadora, escolher uma condensadora já cadastrada
 *    na unidade, ou desligar a atual (com o Desfazer); no split 1 para 1, os dados da externa no mesmo cadastro
 *    (marca, modelo, série, capacidade, fluido, tensão e o Local com opções rápidas);
 *  - na condensadora, "Ligar evaporadoras" (uma ou mais da unidade);
 *  - a SUGESTÃO da condensadora provável (e das evaporadoras prováveis) é só um botão: nunca liga sozinha;
 *  - até 5 fotos da unidade externa (o aparelho e onde ele fica): no split 1 para 1 ficam na interna; ligada a uma
 *    condensadora cadastrada, na condensadora (as mesmas para todas as evaporadoras dela).
 * Tudo vai pela fila do aparelho (sem sinal também). Ligar/desligar e as fotos valem na tela na hora; o servidor confere
 * de novo a empresa, o cliente da OS, a permissão (Equipamentos › Editar) e a configuração
 * (lib/execucao/unidade-externa-campo). Os DADOS da externa são uma correção do cadastro como as outras (A24/A30,
 * lib/equipamento/alteracoes-campo): vão pela gravação `corrigirEquipamento` e seguem o modo da empresa — com
 * conferência valem na tela na hora; só sugere, a tela não muda e mostra a sugestão; desligado, a edição não aparece.
 */
import { z } from "zod";
import { ehUnidadeExterna, type UnidadeExterna, type UnidadeExternaEntrada } from "@/lib/equipamento-externa";
import { valorLimpo, type CampoCorrigivel, type CorrecaoEquipamento, type ModoCorrecao } from "@/lib/equipamento/alteracoes-campo";
import { formatarCapacidade } from "@/lib/equipamento-descricao";
import { chaveComparacao, mesmaChave } from "@/lib/texto/comparar";
import type { EquipamentoInfo, EquipamentoUnidade, FotoExterna, OperacaoFila, RetratoAtividade } from "@/lib/tecnico/offline/tipos";

/** Até quantas fotos da unidade externa (o aparelho e onde ele fica) */
export const MAX_FOTOS_EXTERNA = 5;

/* ═════════════════════ Local com opções rápidas (por empresa) ═════════════════════ */

/**
 * O padrão de fábrica das opções rápidas do Local da unidade externa. A empresa troca a lista inteira pela
 * configuração (`configuracoes.app_locais_externa`, PUT /api/configuracoes › appLocaisExterna); lista vazia = sem
 * opções rápidas (o campo continua livre).
 */
export const LOCAIS_EXTERNA_PADRAO: readonly string[] = ["Telhado", "Fachada", "Sacada", "Casa de máquinas", "Área técnica"];
export const MAX_LOCAIS_EXTERNA = 12;
export const LOCAL_EXTERNA_MAX = 40;
export const locaisExternaSchema = z.array(z.string().trim().min(1, "Opção do Local vazia.").max(LOCAL_EXTERNA_MAX, `Cada opção do Local tem até ${LOCAL_EXTERNA_MAX} caracteres.`))
  .max(MAX_LOCAIS_EXTERNA, `No máximo ${MAX_LOCAIS_EXTERNA} opções do Local.`);

/** A lista da empresa (coluna JSON): nula ou inválida = o padrão de fábrica; repetidas (pela regra única) saem */
export function lerLocaisExterna(json: unknown): string[] {
  const r = locaisExternaSchema.safeParse(json);
  if (!r.success) return [...LOCAIS_EXTERNA_PADRAO];
  const vistos = new Set<string>();
  return r.data.map((l) => l.replace(/\s+/g, " ").trim()).filter((l) => { const k = chaveComparacao(l); return !!k && !vistos.has(k) && !!vistos.add(k); });
}
/** Igual ao de fábrica (na mesma ordem): a coluna fica vazia e a empresa segue o padrão, mesmo se ele mudar */
export const locaisNoPadrao = (l: readonly string[]) => l.length === LOCAIS_EXTERNA_PADRAO.length && l.every((x, i) => x === LOCAIS_EXTERNA_PADRAO[i]);

/** Fluidos comuns, só como sugestão do campo (o técnico digita qualquer outro) */
export const FLUIDOS_SUGERIDOS: readonly string[] = ["R410A", "R32", "R22", "R134a", "R404A", "R407C"];

/* ═════════════════════ As gravações (fila do aparelho → lib/tecnico/sync) ═════════════════════ */

const id = z.string().trim().min(1).max(64);
/**
 * Liga (ou desliga, com `condensadoraId: null`) uma ou mais evaporadoras a uma condensadora cadastrada. O equipamento vai
 * em `dados` (não no topo da operação): a condensadora e as evaporadoras são da UNIDADE, nem sempre desta OS.
 */
export const ligarExternaSchema = z.object({
  condensadoraId: id.nullable(),
  equipamentoIds: z.array(id).min(1).max(50),
}).strict().refine((d) => !d.condensadoraId || !d.equipamentoIds.includes(d.condensadoraId), { message: "A condensadora não se liga a ela mesma." });
export type LigarExterna = z.infer<typeof ligarExternaSchema>;

/* ═════════════════════ Os dados da externa: a correção do cadastro (A24/A30) ═════════════════════ */

type CampoDaExterna = keyof Required<UnidadeExternaEntrada>;
/** O campo da tela → o campo da correção (lib/equipamento/alteracoes-campo › CAMPOS_CORRIGIVEIS): os mesmos nomes da master */
export const CAMPO_CORRECAO_DA_EXTERNA: Readonly<Record<CampoDaExterna, CampoCorrigivel>> = {
  marca: "externaMarca", modelo: "externaModelo", numeroSerie: "externaNumeroSerie", local: "externaLocal",
  capacidade: "externaCapacidade", fluido: "externaFluido", tensao: "externaTensao",
};
const CAMPOS_DA_EXTERNA = Object.keys(CAMPO_CORRECAO_DA_EXTERNA) as CampoDaExterna[];
/** Os rótulos curtos da tela (os do formulário) */
export const ROTULO_CAMPO_EXTERNA: Readonly<Record<CampoDaExterna, string>> = {
  marca: "Marca", modelo: "Modelo", numeroSerie: "Nº de série", capacidade: "Capacidade", fluido: "Fluido", tensao: "Tensão", local: "Local",
};

/** O que mudou na tela → os campos da gravação `corrigirEquipamento` (vazio = apaga o campo) */
export function correcaoDaExterna(d: UnidadeExternaEntrada): CorrecaoEquipamento["campos"] {
  return Object.fromEntries(CAMPOS_DA_EXTERNA.filter((k) => d[k] !== undefined).map((k) => [CAMPO_CORRECAO_DA_EXTERNA[k], d[k]])) as CorrecaoEquipamento["campos"];
}

/** Os campos da externa numa correção (os outros campos do cadastro ficam de fora); nulo vira "" (apaga) */
export function externaDaCorrecao(campos: CorrecaoEquipamento["campos"] | Record<string, string | null | undefined>): UnidadeExternaEntrada {
  const c = campos as Record<string, string | null | undefined>;
  return Object.fromEntries(CAMPOS_DA_EXTERNA.filter((k) => c[CAMPO_CORRECAO_DA_EXTERNA[k]] !== undefined).map((k) => [k, c[CAMPO_CORRECAO_DA_EXTERNA[k]] ?? ""])) as UnidadeExternaEntrada;
}

/** A correção mexe nos dados da unidade externa? (o servidor confere que o equipamento não é a própria externa) */
export const correcaoMexeNaExterna = (campos: Record<string, unknown>) => CAMPOS_DA_EXTERNA.some((k) => campos[CAMPO_CORRECAO_DA_EXTERNA[k]] !== undefined);

/** O modo da correção na tela da unidade externa: "NAO" esconde a edição dos dados; ausente (config antiga) = o padrão */
export const podeEditarDadosDaExterna = (modo: ModoCorrecao | null | undefined) => modo !== "NAO";

/** Os dados sugeridos e ainda a conferir no escritório, como a tela os mostra ("Capacidade: 12000 BTU/h"), na ordem do formulário */
export function linhasDaSugestao(s: Partial<Record<CampoDaExterna, string | null>> | null | undefined): { campo: CampoDaExterna; rotulo: string; valor: string }[] {
  if (!s) return [];
  const ordem: CampoDaExterna[] = ["marca", "modelo", "numeroSerie", "capacidade", "fluido", "tensao", "local"];
  return ordem.filter((k) => s[k] !== undefined).map((k) => ({ campo: k, rotulo: ROTULO_CAMPO_EXTERNA[k], valor: valorLimpo(s[k]) ?? "vazio" }));
}

export const MSG_EXTERNA_SALVA = "Unidade externa salva.";
export const MSG_EXTERNA_SUGERIDA = "Sugestão enviada ao escritório.";

/** Uma foto da unidade externa, no equipamento que a guarda (a interna do split 1 para 1, ou a condensadora) */
export const fotoExternaSchema = z.object({ equipamentoId: id, clientId: id, dataUrl: z.string().min(30) }).strict();
export type FotoExternaEntrada = z.infer<typeof fotoExternaSchema>;

export const MSG_EXTERNA_SEM_PERMISSAO = "Sem permissão para alterar a unidade externa (Equipamentos › Editar): fale com o escritório.";
export const MSG_LIMITE_FOTOS_EXTERNA = `No máximo ${MAX_FOTOS_EXTERNA} fotos da unidade externa.`;
export const MSG_JA_E_EXTERNA = "Este equipamento já é a unidade externa: os dados ficam no cadastro dele.";

/* ═════════════════════ A etiqueta da condensadora ═════════════════════ */

export type CamposExterna = Partial<Record<"marca" | "modelo" | "numeroSerie" | "capacidade" | "fluido" | "tensao", string>>;

/**
 * O que a leitura da etiqueta (o mesmo leitor do cadastro, lib/equipamento-ocr) traz para a unidade externa: marca,
 * modelo, série, capacidade ("24000 BTU/h"), fluido e tensão. Só o que veio preenchido.
 */
export function externaDaEtiqueta(campos: Record<string, unknown> | null | undefined): CamposExterna {
  const c = campos ?? {};
  const lido = (k: string) => (typeof c[k] === "string" ? (c[k] as string).replace(/\s+/g, " ").trim() : "");
  const cap = lido("capacidade_valor") ? `${lido("capacidade_valor")} ${lido("capacidade_unidade") === "TR" ? "TR" : "BTU/h"}` : "";
  const saida: CamposExterna = { marca: lido("marca"), modelo: lido("modelo"), numeroSerie: lido("numero_serie"), capacidade: cap, fluido: lido("fluido"), tensao: lido("tensao") };
  return Object.fromEntries(Object.entries(saida).filter(([, v]) => !!v)) as CamposExterna;
}

/**
 * Preenche com o que a etiqueta trouxe SÓ o que está vazio (o que o técnico já digitou vale — a regra do cadastro).
 * Devolve os campos novos e quantos entraram.
 */
export function preencherDaEtiqueta<T extends Record<string, string>>(atual: T, lido: CamposExterna): { campos: T; n: number } {
  let n = 0;
  const campos = { ...atual };
  for (const [k, v] of Object.entries(lido)) {
    if (!v || !(k in campos) || (campos[k] ?? "").trim()) continue;
    (campos as Record<string, string>)[k] = v;
    n++;
  }
  return { campos, n };
}

/* ═════════════════════ A sugestão (um botão: nunca liga sozinha) ═════════════════════ */

/** A capacidade em BTU/h ("12000 BTU/h", "12.000", "5 TR"); sem número reconhecível, null */
export function btuDe(cap: string | null | undefined): number | null {
  const f = formatarCapacidade(cap);
  const m = f ? /^([\d.,]+) (BTU\/h|TR)$/.exec(f) : null;
  if (!m) return null;
  const n = Number(m[1].replace(/\./g, "").replace(",", "."));
  if (!Number.isFinite(n) || n <= 0) return null;
  return m[2] === "TR" ? n * 12000 : n;
}

export interface Sugestao<T> { equipamento: T; motivo: string }
type Base = Pick<EquipamentoInfo, "id" | "marca" | "modelo" | "numeroSerie" | "capacidade" | "setor" | "ambiente" | "ligadaAId" | "externa" | "tipo" | "tipoChave">;

const ehExterno = (e: Pick<EquipamentoInfo, "tipo" | "tipoChave">) => ehUnidadeExterna({ chave: e.tipoChave ?? null, nome: e.tipo?.nome ?? null });
const marcaDiferente = (a: string | null | undefined, b: string | null | undefined) => !!chaveComparacao(a) && !!chaveComparacao(b) && !mesmaChave(a, b);
/** A condensadora aguenta a evaporadora? (as duas com capacidade conhecida e a da condensadora maior ou igual) */
const capacidadeCompativel = (cond: string | null | undefined, evap: string | null | undefined) => {
  const c = btuDe(cond), e = btuDe(evap);
  return c !== null && e !== null && c >= e;
};

/**
 * A condensadora PROVÁVEL desta evaporadora, entre as cadastradas na unidade. Pela ordem de força: a mesma série (da
 * etiqueta lida agora, ou da unidade externa já no cadastro), o mesmo modelo, a mesma sala, o mesmo setor, a mesma marca
 * com capacidade compatível; e, sem nada disso, a única condensadora da unidade. Marca diferente nunca é sugerida. Dois
 * candidatos empatados no topo: nenhuma sugestão (não se chuta). A atual (já ligada) fica de fora.
 */
export function sugerirCondensadora<T extends Base>(evap: Base, candidatas: readonly T[], lida?: CamposExterna | null): Sugestao<T> | null {
  const lista = candidatas.filter((c) => c.id !== evap.id && c.id !== evap.ligadaAId);
  if (!lista.length) return null;
  const serie = lida?.numeroSerie || evap.externa?.numeroSerie || null;
  const modelo = lida?.modelo || evap.externa?.modelo || null;
  const daEtiqueta = (v: string | null | undefined) => (lida && v && (v === lida.numeroSerie || v === lida.modelo) ? "da etiqueta" : "da unidade externa");
  const marcaLida = lida?.marca || evap.externa?.marca || evap.marca;
  const pontos = lista.map((c): { c: T; p: number; motivo: string } => {
    if (serie && mesmaChave(serie, c.numeroSerie)) return { c, p: 100, motivo: `Mesma série ${daEtiqueta(serie)}` };
    if (modelo && mesmaChave(modelo, c.modelo)) return { c, p: 80, motivo: `Mesmo modelo ${daEtiqueta(modelo)}` };
    if (marcaDiferente(marcaLida, c.marca)) return { c, p: -1, motivo: "" };
    if (mesmaChave(evap.ambiente, c.ambiente)) return { c, p: 40, motivo: "Mesma sala" };
    if (mesmaChave(evap.setor, c.setor)) return { c, p: 30, motivo: "Mesmo setor" };
    if (mesmaChave(marcaLida, c.marca) && capacidadeCompativel(c.capacidade, lida?.capacidade || evap.capacidade)) return { c, p: 20, motivo: "Mesma marca, capacidade compatível" };
    return { c, p: 0, motivo: "" };
  }).sort((a, b) => b.p - a.p);
  const [primeiro, segundo] = pontos;
  if (primeiro.p > 0) return !segundo || segundo.p < primeiro.p ? { equipamento: primeiro.c, motivo: primeiro.motivo } : null;
  const possiveis = pontos.filter((x) => x.p === 0);
  return possiveis.length === 1 && pontos.length === 1 ? { equipamento: possiveis[0].c, motivo: "Única condensadora desta unidade" } : null;
}

/** As evaporadoras que dá para ligar a uma condensadora: as da unidade que não são unidade externa, nunca ela mesma */
export function evaporadorasParaLigar<T extends Base>(lista: readonly T[], condensadoraId: string): T[] {
  const vistos = new Set<string>();
  return lista.filter((e) => e.id !== condensadoraId && !ehExterno(e) && !vistos.has(e.id) && !!vistos.add(e.id));
}

/**
 * As evaporadoras PROVÁVEIS desta condensadora (o técnico confirma num toque "Ligar as N sugeridas"): ainda soltas e
 * com a unidade externa do cadastro igual a ela (série ou modelo); ou, sem unidade externa no cadastro, da mesma marca,
 * com capacidade compatível e do mesmo setor (quando a condensadora tem setor). Marca diferente nunca.
 */
export function sugerirEvaporadoras<T extends Base>(cond: Base, lista: readonly T[]): Sugestao<T>[] {
  return evaporadorasParaLigar(lista, cond.id).filter((e) => !e.ligadaAId).flatMap((e): Sugestao<T>[] => {
    const x = e.externa;
    if (x?.numeroSerie && mesmaChave(x.numeroSerie, cond.numeroSerie)) return [{ equipamento: e, motivo: "Mesma série da unidade externa" }];
    if (x?.modelo && mesmaChave(x.modelo, cond.modelo)) return [{ equipamento: e, motivo: "Mesmo modelo da unidade externa" }];
    if (x && (x.marca || x.modelo || x.numeroSerie)) return [];
    if (!mesmaChave(e.marca, cond.marca) || !capacidadeCompativel(cond.capacidade, e.capacidade)) return [];
    if (chaveComparacao(cond.setor) && !mesmaChave(cond.setor, e.setor)) return [];
    return [{ equipamento: e, motivo: "Mesma marca, capacidade compatível" }];
  });
}

/* ═════════════════════ Na tela, na hora (sem sinal também) ═════════════════════ */

/**
 * As gravações que mudam a unidade externa na tela (aplicadas sobre o retrato; recusadas, não valem): ligar/desligar,
 * a foto e a correção do cadastro (só os campos da externa: o resto da correção não muda a tela)
 */
export const OPS_EXTERNA: ReadonlySet<string> = new Set(["ligarExterna", "fotoExterna", "corrigirEquipamento"]);

const limpo = (v: string | null | undefined) => (v ?? "").replace(/\s+/g, " ").trim() || null;

/** A externa do cadastro com os campos enviados (vazio apaga); sem nada preenchido, null */
export function mesclarExterna(atual: UnidadeExterna | null | undefined, d: UnidadeExternaEntrada): UnidadeExterna | null {
  const base: UnidadeExterna = { marca: null, modelo: null, numeroSerie: null, local: null, ...(atual ?? {}) };
  const nova: UnidadeExterna = { ...base };
  for (const k of ["marca", "modelo", "numeroSerie", "local", "capacidade", "fluido", "tensao"] as const) {
    if (d[k] !== undefined) nova[k] = limpo(d[k]);
  }
  return Object.values(nova).some((v) => !!v) ? nova : null;
}

/** Uma gravação deste item aplicada a UM equipamento (o da OS ou o da unidade); as outras não mudam nada */
export function aplicarNoEquipamento<E extends EquipamentoInfo>(e: E, op: OperacaoFila): E {
  switch (op.tipo) {
    case "ligarExterna":
      return op.dados.equipamentoIds.includes(e.id) ? { ...e, ligadaAId: op.dados.condensadoraId } : e;
    case "corrigirEquipamento": {
      // Os dados da externa: com conferência (o modo quando o técnico salvou) valem já no cadastro da tela; só sugere,
      // o cadastro fica como está e a sugestão aparece à parte, a conferir
      if (op.equipamentoId !== e.id) return e;
      const d = externaDaCorrecao(op.dados.campos);
      if (!Object.keys(d).length) return e;
      if (op.correcaoNaTela) return { ...e, externa: mesclarExterna(e.externa, d) };
      return { ...e, externaSugerida: { ...(e.externaSugerida ?? {}), ...Object.fromEntries(Object.entries(d).map(([k, v]) => [k, limpo(v)])) } };
    }
    case "fotoExterna": {
      if (op.dados.equipamentoId !== e.id) return e;
      const fotos = e.fotosExterna ?? [];
      if (fotos.some((f) => f.clientId === op.dados.clientId)) return e;
      return { ...e, fotosExterna: [...fotos, { src: op.dados.dataUrl, clientId: op.dados.clientId, pendente: true }] };
    }
    default:
      return e;
  }
}

/**
 * Os equipamentos da UNIDADE como a tela mostra agora: o retrato + as gravações deste item ainda na fila (de qualquer
 * OS: é o cadastro do cliente), em ordem. A recusada não vale (a tela volta ao que está no servidor).
 */
export function unidadeNaTela(r: Pick<RetratoAtividade, "equipamentosUnidade">, fila: readonly OperacaoFila[]): EquipamentoUnidade[] {
  const ops = fila.filter((o) => OPS_EXTERNA.has(o.tipo) && o.estado !== "erro").sort((a, b) => (a.seq ?? 0) - (b.seq ?? 0));
  if (!ops.length) return r.equipamentosUnidade;
  return r.equipamentosUnidade.map((u) => ops.reduce((e, op) => aplicarNoEquipamento(e, op), u));
}

/** As fotos da unidade externa de um equipamento (as do servidor e as do aparelho, ainda na fila) */
export const fotosDaExterna = (e: Pick<EquipamentoInfo, "fotosExterna"> | null | undefined): FotoExterna[] => e?.fotosExterna ?? [];

/**
 * Quem GUARDA a unidade externa deste equipamento: ligado a uma condensadora que o aparelho conhece, ela; senão, ele
 * mesmo (split 1 para 1 — e a condensadora é a própria). `ligada`: o equipamento aponta para uma condensadora.
 */
export function donoDaExterna<T extends EquipamentoInfo>(e: T, conhecidos: readonly T[]): { dono: T; ligada: T | null } {
  const ligada = e.ligadaAId ? conhecidos.find((c) => c.id === e.ligadaAId) ?? null : null;
  return { dono: ligada ?? e, ligada };
}

/** "Unidade externa desligada" × "Ligada a Telhado" — o texto da faixa do Desfazer */
export const textoLigacao = (sala: string | null) => (sala ? `Ligada a ${sala}` : "Unidade externa desligada");

/* ═════════════════════ O formulário (o cadastro em campo e a tela da unidade externa: um só) ═════════════════════ */

export const UNIDADES_CAP_EXTERNA = ["BTU/h", "TR"] as const;
/** Os campos como a tela os edita: a capacidade em número + unidade (como no cadastro do equipamento) */
export interface FormExterna { marca: string; modelo: string; numeroSerie: string; capacidade: string; unidadeCap: string; fluido: string; tensao: string; local: string }
export const FORM_EXTERNA_VAZIO: FormExterna = { marca: "", modelo: "", numeroSerie: "", capacidade: "", unidadeCap: "BTU/h", fluido: "", tensao: "", local: "" };

/** "12000 BTU/h" → 12000 + BTU/h; "5 TR" → 5 + TR; outro texto fica como veio (o técnico corrige) */
export function separarCapacidade(cap: string | null | undefined): { valor: string; unidade: string } {
  const t = (cap ?? "").trim();
  const m = /^([\d.,]+)\s*(BTU\/h|BTU|TR)?$/i.exec(t);
  if (!m) return { valor: t, unidade: "BTU/h" };
  return { valor: m[1], unidade: (m[2] ?? "").toUpperCase() === "TR" ? "TR" : "BTU/h" };
}

export function formDaExterna(x: UnidadeExterna | null | undefined): FormExterna {
  const cap = separarCapacidade(x?.capacidade);
  return {
    marca: x?.marca ?? "", modelo: x?.modelo ?? "", numeroSerie: x?.numeroSerie ?? "", capacidade: cap.valor, unidadeCap: cap.unidade,
    fluido: x?.fluido ?? "", tensao: x?.tensao ?? "", local: x?.local ?? "",
  };
}

/** O formulário → a gravação (`UnidadeExternaEntrada`); capacidade = número + unidade; vazio = "" (apaga) */
export function externaDoForm(f: FormExterna): Required<Pick<UnidadeExternaEntrada, "marca" | "modelo" | "numeroSerie" | "capacidade" | "fluido" | "tensao" | "local">> {
  const t = (v: string) => v.replace(/\s+/g, " ").trim();
  return {
    marca: t(f.marca), modelo: t(f.modelo), numeroSerie: t(f.numeroSerie), capacidade: t(f.capacidade) ? `${t(f.capacidade)} ${f.unidadeCap}` : "",
    fluido: t(f.fluido), tensao: t(f.tensao), local: t(f.local),
  };
}

/** Só o que mudou em relação ao cadastro (a gravação não reescreve o que o técnico não tocou) */
export function mudancasDaExterna(antes: UnidadeExterna | null | undefined, f: FormExterna): UnidadeExternaEntrada {
  const novo = externaDoForm(f);
  const velho = externaDoForm(formDaExterna(antes));
  return Object.fromEntries(Object.entries(novo).filter(([k, v]) => v !== velho[k as keyof typeof velho])) as UnidadeExternaEntrada;
}

/** Preenche o formulário com a etiqueta lida: só o que está vazio (a capacidade entra com a unidade) */
export function formDaEtiqueta(f: FormExterna, lido: CamposExterna): { form: FormExterna; n: number } {
  const { capacidade, ...resto } = lido;
  const r = preencherDaEtiqueta(f as unknown as Record<string, string>, resto);
  const form = r.campos as unknown as FormExterna;
  let n = r.n;
  if (capacidade && !f.capacidade.trim()) {
    const c = separarCapacidade(capacidade);
    form.capacidade = c.valor; form.unidadeCap = c.unidade; n++;
  }
  return { form, n };
}
