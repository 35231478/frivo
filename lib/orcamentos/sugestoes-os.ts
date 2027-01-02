/**
 * R5: o orçamento que NASCE da OS já vem com os itens do CATÁLOGO que o que foi visto na OS pede, e com um nome feito
 * desse contexto. Sugere, não preenche no escuro (Princípio 9): cada linha diz de onde veio e é editável e removível.
 *
 * De onde lê (sem IA, sem adivinhar):
 *  - PEDIDO: o que o técnico escreveu ao marcar "Precisa de orçamento" (o pedido explícito; vale mais);
 *  - ATENCAO: os itens do checklist em Atenção, com a observação;
 *  - EQUIPAMENTO: a observação do técnico em cada equipamento atendido;
 *  - RELATO: o relato do técnico na atividade.
 * Fora o PEDIDO, o trecho que conta o que JÁ foi feito ("dreno desobstruído", "filtro lavado") não sugere nada.
 *
 * Como casa um trecho com um item do catálogo (pelo NOME do item):
 *  - o trecho é cortado em frases; cada frase tem AÇÕES (troca, limpeza, reparo, desobstrução, carga, instalação),
 *    DEFEITOS (trincada, quebrado, vazando, entupido: pedem troca/reparo ou desobstrução) e OBJETOS (bandeja, dreno,
 *    capacitor...);
 *  - o item precisa ter pelo menos metade do peso dos objetos do nome na frase. O peso é a raridade no catálogo:
 *    "split" ou "ar" (em quase todo item) pesam pouco, "bandeja" pesa muito;
 *  - serviço com ação no nome: a ação precisa bater com a da frase ("Limpeza de dreno" não entra em "trocar dreno");
 *    serviço só com a ação ("Higienização"), só quando o técnico PEDIU essa ação;
 *  - peça (produto): só quando a frase pede troca, carga ou instalação;
 *  - peça com capacidade no nome (9000, 12000 BTU...): só para equipamento da mesma capacidade conhecida;
 *  - dois itens que cobrem o mesmo objeto da frase: fica o de maior peso.
 * Quantidade: a que o técnico escreveu junto do objeto, no PEDIDO ou no RELATO ("2 pontos elétricos"); sem ela, os equipamentos
 * citados (pelo nome do equipamento na frase ou o do item do checklist); sem nenhum, 1.
 */

import { NOME_MAX, cortarTexto } from "@/lib/orcamentos/nome";
import { rotuloDaOs } from "@/lib/os/rotulo";

export type FonteTrecho = "PEDIDO" | "ATENCAO" | "EQUIPAMENTO" | "RELATO";
export interface TrechoDaOs { fonte: FonteTrecho; texto: string; equipamentoId?: string | null }
export interface EquipamentoDaOs { id: string; titulo: string; capacidadeBtu: number | null }
export interface ItemDoCatalogo { id: string; nome: string; descricao?: string | null; valorPadrao: number | null }
export type TipoSugerido = "SERVICO" | "PRODUTO";
export interface ItemSugeridoDaOs {
  tipo: TipoSugerido; catalogoId: string; nome: string; quantidade: number; valorUnitario: number;
  /** De onde veio: "Pedido do técnico: “trocar bandeja e dreno”" */
  motivo: string;
  /** Vistoria: o ambiente medido, que vai na observação da linha, e os metros de linha (lib/orcamentos/vistoria) */
  observacao?: string | null;
  metros?: number | null;
  /** Os equipamentos da OS em que o item foi visto: a linha já nasce com eles */
  equipamentoIds?: string[];
}

export const MAX_SUGESTOES_OS = 8;
const ROTULO_FONTE: Record<FonteTrecho, string> = { PEDIDO: "Pedido do técnico", ATENCAO: "Checklist em atenção", EQUIPAMENTO: "Observação no equipamento", RELATO: "Relato do técnico" };

/* ───────── as palavras ───────── */

const ACOES: Record<string, string[]> = {
  troca: ["troca", "trocar", "substituir", "substituicao", "substitui", "reposicao", "repor"],
  limpeza: ["limpeza", "limpar", "higienizacao", "higienizar", "lavagem", "lavar"],
  reparo: ["reparo", "reparar", "conserto", "consertar", "corretiva", "corrigir"],
  desobstrucao: ["desobstrucao", "desobstruir", "desentupir", "desentupimento"],
  carga: ["carga", "recarga", "recarregar"],
  instalacao: ["instalacao", "instalar", "montagem", "montar"],
};
/** Defeito: o que ele pede */
const DEFEITOS: Record<string, string[]> = {
  troca: ["rasgado", "rasgada", "estufado", "estufada", "trincada", "trincado", "quebrada", "quebrado", "rachada", "rachado", "danificada", "danificado", "furada", "furado", "queimada", "queimado", "oxidada", "oxidado", "corroida", "corroido", "estourada", "estourado"],
  reparo: ["vazando", "vazamento", "parado", "parada", "ruido", "barulho", "travado", "travada"],
  desobstrucao: ["entupida", "entupido", "obstruida", "obstruido"],
};
/** O que JÁ foi feito (em ATENCAO e RELATO, a frase não sugere) */
const FEITO = new Set(["desobstruido", "desobstruida", "lavado", "lavada", "limpo", "limpa", "higienizado", "higienizada", "trocado", "trocada",
  "substituido", "substituida", "realizado", "realizada", "feito", "feita", "efetuado", "efetuada", "concluido", "concluida", "corrigido", "corrigida", "reparado", "reparada"]);
const PARADAS = new Set(["a", "o", "as", "os", "e", "de", "da", "do", "das", "dos", "em", "no", "na", "nos", "nas", "com", "sem", "para", "pra", "por",
  "um", "uma", "uns", "umas", "que", "se", "ao", "aos", "ou", "mais", "muito", "tambem", "ja", "esta", "estao", "foi", "ser", "ter", "tem", "precisa",
  "preciso", "precisando", "necessario", "necessaria", "necessita", "fazer", "feito", "verificar", "ver", "cliente", "pedido", "orcamento", "servico",
  "item", "itens", "peca", "pecas", "todo", "toda", "todos", "todas", "outro", "outra", "novo", "nova", "bom", "boa", "mal", "ainda", "depois", "antes",
  "local", "sala", "ambiente", "andar", "terreo", "completo", "completa", "geral", "unidade", "equipamento", "equipamentos", "aparelho", "aparelhos",
  // genéricas do ramo: não distinguem item nenhum
  "mao", "obra", "split", "ar", "condicionado", "btu", "btus", "hi", "wall", "inverter", "pol", "kit", "mm", "cm", "un", "pc", "tres", "dois", "duas", "quatro"]);

const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
/** Plural simples: compressores → compressor, drenos → dreno, conexoes → conexao */
function singular(p: string): string {
  if (p.length <= 3 || /^\d/.test(p)) return p;
  if (p.endsWith("oes") || p.endsWith("aes")) return `${p.slice(0, -3)}ao`;
  if (/(r|z|s)es$/.test(p) && p.length > 5) return p.slice(0, -2);
  if (p.endsWith("s") && !p.endsWith("ss")) return p.slice(0, -1);
  return p;
}
const ACAO_DA = new Map(Object.entries(ACOES).flatMap(([a, ps]) => ps.map((p) => [p, a] as const)));
const DEFEITO_DA = new Map(Object.entries(DEFEITOS).flatMap(([a, ps]) => ps.map((p) => [p, a] as const)));
const palavras = (texto: string) => semAcento(texto).match(/[a-z0-9]+/g) ?? [];

interface Leitura { acoes: Set<string>; objetos: Set<string>; feito: boolean; numeros: number[] }
function ler(texto: string): Leitura {
  const acoes = new Set<string>(), objetos = new Set<string>(), numeros: number[] = [];
  let feito = false;
  for (const bruta of palavras(texto)) {
    if (FEITO.has(bruta)) feito = true;
    const acao = ACAO_DA.get(bruta) ?? ACAO_DA.get(singular(bruta));
    if (acao) { acoes.add(acao); continue; }
    const defeito = DEFEITO_DA.get(bruta);
    // vazamento pede reparo ou troca da peça
    if (defeito) { acoes.add(defeito); if (bruta.startsWith("vaz")) acoes.add("troca"); continue; }
    if (/^\d+$/.test(bruta)) { numeros.push(Number(bruta)); continue; }
    const p = singular(bruta);
    if (p.length < 3 || PARADAS.has(bruta) || PARADAS.has(p) || FEITO.has(bruta)) continue;
    objetos.add(p);
  }
  return { acoes, objetos, feito, numeros };
}
/** O defeito pede a ação, mas não é a ação escrita: "trocar" escrito vale mais que "trincada" */
const acoesEscritas = (texto: string) => new Set(palavras(texto).map((p) => ACAO_DA.get(p) ?? ACAO_DA.get(singular(p))).filter((a): a is string => !!a));

/** BTU por número: 9000/12000/18000..., ou 9/12/18/24... ("Dual Inverter 18"), ou "18k" */
export function capacidadeBtu(texto: string | null | undefined): number | null {
  const t = semAcento(texto ?? "");
  const mil = t.match(/\b(7|9|12|18|22|24|30|36|48|57|60)\s*\.?\s*000\b/);
  if (mil) return Number(mil[1]) * 1000;
  const k = t.match(/\b(7|9|12|18|22|24|30|36|48|57|60)\s*k\b/);
  if (k) return Number(k[1]) * 1000;
  const solto = t.match(/(?:^|\s)(7|9|12|18|22|24|30|36|48|57|60)(?:\s|$)/);
  return solto ? Number(solto[1]) * 1000 : null;
}
/** Capacidade escrita no NOME do item: só a explícita (9000, 12000, 18k), nunca um número solto */
function capacidadeDoItem(nome: string): number | null {
  const t = semAcento(nome);
  const m = t.match(/\b(7|9|12|18|22|24|30|36|48|57|60)\s*\.?\s*000\b/) ?? t.match(/\b(7|9|12|18|22|24|30|36|48|57|60)\s*k\b/);
  return m ? Number(m[1]) * 1000 : null;
}

/* ───────── a sugestão ───────── */

interface Frase { fonte: FonteTrecho; texto: string; leitura: Leitura; escritas: Set<string>; equipamentos: string[] }

/** O ponto entre algarismos ("48.000 BTU/h", "1.5 m") é do número, não o fim da frase */
const FIM_DE_FRASE = /[;!?\n]+|\.+(?!\d)/;

function frasesDe(trechos: readonly TrechoDaOs[], equipamentos: readonly EquipamentoDaOs[]): Frase[] {
  // O equipamento é citado quando todas as palavras que o distinguem ("sala", "reuniao") estão na frase
  const marcas = equipamentos.map((e) => ({ id: e.id, chaves: [...ler(e.titulo).objetos].filter((p) => !["split", "piso", "teto", "cassete", "janela"].includes(p)) }));
  const unico = equipamentos.length === 1 ? [equipamentos[0].id] : [];
  const frases: Frase[] = [];
  for (const t of trechos) {
    // A frase que não cita equipamento ("trocar bandeja e dreno") fala do citado na frase anterior do mesmo texto
    let anterior: string[] = t.equipamentoId ? [t.equipamentoId] : unico;
    for (const pedaco of t.texto.split(FIM_DE_FRASE)) {
      const texto = pedaco.replace(/\s+/g, " ").trim();
      if (!texto) continue;
      const leitura = ler(texto);
      const brutas = new Set(palavras(texto).map(singular));
      const citados = marcas.filter((m) => m.chaves.length && m.chaves.every((c) => brutas.has(c))).map((m) => m.id);
      if (citados.length) anterior = citados;
      frases.push({ fonte: t.fonte, texto, leitura, escritas: acoesEscritas(texto), equipamentos: citados.length ? citados : anterior });
    }
  }
  return frases;
}

const POR_EXTENSO: Record<string, number> = { um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10 };
/** "2 pontos elétricos", "dois capacitores": o número colado no objeto do item; sem ele, null */
function quantidadeEscrita(texto: string, objetos: ReadonlySet<string>): number | null {
  const ps = palavras(texto);
  for (let i = 0; i < ps.length - 1; i++) {
    const n = /^\d{1,2}$/.test(ps[i]) ? Number(ps[i]) : POR_EXTENSO[ps[i]];
    // Medida ou número composto ("8 m", "R$ 1.200", "1/4") não é quantidade: antes e depois precisam ser palavra
    if (n && objetos.has(singular(ps[i + 1])) && !/^\d+$/.test(ps[i - 1] ?? "")) return n;
  }
  return null;
}

interface Candidato { tipo: TipoSugerido; item: ItemDoCatalogo; peso: number; cobre: Set<string>; especFaltando: boolean }

/** Especificação: a palavra com número (35uf, r410a, 1/2): distingue itens irmãos, não é o objeto */
const especificacao = (p: string) => /\d/.test(p);

function candidatos(f: Frase, tipo: TipoSugerido, catalogo: readonly ItemDoCatalogo[], raridade: (p: string) => number, capacidades: Map<string, number | null>): Candidato[] {
  const r: Candidato[] = [];
  for (const item of catalogo) {
    const li = ler(item.nome);
    const objetos = [...li.objetos].filter((o) => !especificacao(o));
    const especs = [...li.objetos].filter(especificacao);
    const cobre = new Set(objetos.filter((o) => f.leitura.objetos.has(o)));
    const especCitada = especs.some((e) => f.leitura.objetos.has(e));
    if (tipo === "SERVICO") {
      if (li.acoes.size && ![...li.acoes].some((a) => f.leitura.acoes.has(a))) continue;
      // ação escrita na frase que o serviço não faz ("trocar" x "Limpeza de dreno"): não entra
      if (li.acoes.size && f.escritas.size && ![...li.acoes].some((a) => f.escritas.has(a))) continue;
      if (!objetos.length) {
        // "Higienização", "Recarga de gás" sem objeto que distinga: só quando o técnico pediu a ação
        if (f.fonte === "PEDIDO" && li.acoes.size && [...li.acoes].every((a) => f.escritas.has(a))) r.push({ tipo, item, peso: 1, cobre: new Set(li.acoes), especFaltando: false });
        continue;
      }
    } else if (!["troca", "carga", "instalacao"].some((a) => f.leitura.acoes.has(a))) continue;
    if (!cobre.size) continue;
    const total = objetos.reduce((s, o) => s + raridade(o), 0);
    const peso = [...cobre].reduce((s, o) => s + raridade(o), 0);
    if (peso < total / 3) continue;
    const cap = capacidadeDoItem(item.nome);
    if (cap) {
      const dos = f.equipamentos.map((id) => capacidades.get(id) ?? null);
      if (!dos.length || dos.some((c) => c !== cap)) continue;
    }
    r.push({ tipo, item, peso: peso + (li.acoes.size ? 0.5 : 0) + (cap ? 0.5 : 0) + (especCitada ? 1 : 0), cobre, especFaltando: especs.length > 0 && !especCitada });
  }
  // Irmãos que só a especificação separa ("Gás R22" x "Gás R410A") sem a frase dizer qual: nenhum (não adivinha)
  const chave = (c: Candidato) => [...c.cobre].sort().join("|");
  const porObjeto = new Map<string, Candidato[]>();
  for (const c of r) porObjeto.set(chave(c), [...(porObjeto.get(chave(c)) ?? []), c]);
  const ambiguos = new Set([...porObjeto.entries()].filter(([, cs]) => cs.length > 1 && cs.every((c) => c.especFaltando)).map(([k]) => k));
  // Dois itens para o mesmo objeto: fica o de maior peso
  r.sort((a, b) => b.peso - a.peso || a.item.nome.localeCompare(b.item.nome, "pt-BR"));
  const cobertos = new Set<string>(), escolhidos: Candidato[] = [];
  for (const c of r) {
    if (ambiguos.has(chave(c)) || [...c.cobre].every((o) => cobertos.has(o))) continue;
    c.cobre.forEach((o) => cobertos.add(o));
    escolhidos.push(c);
  }
  return escolhidos;
}

/** A raridade de cada palavra no catálogo: em quase todo item pesa pouco */
function raridadeNo(catalogo: readonly ItemDoCatalogo[]): (p: string) => number {
  const n = Math.max(catalogo.length, 1);
  const df = new Map<string, number>();
  for (const i of catalogo) for (const o of ler(i.nome).objetos) df.set(o, (df.get(o) ?? 0) + 1);
  return (p) => Math.log(1 + n / (df.get(p) ?? 1));
}

const citar = (s: string, max = 80) => (s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s);

export function sugerirItensDaOs(e: {
  trechos: readonly TrechoDaOs[]; equipamentos: readonly EquipamentoDaOs[];
  servicos: readonly ItemDoCatalogo[]; produtos: readonly ItemDoCatalogo[];
}): { itens: ItemSugeridoDaOs[]; equipamentosCitados: string[] } {
  const frases = frasesDe(e.trechos, e.equipamentos).filter((f) => f.fonte === "PEDIDO" || !f.leitura.feito);
  const capacidades = new Map(e.equipamentos.map((q) => [q.id, q.capacidadeBtu]));
  const raridade = raridadeNo([...e.servicos, ...e.produtos]);
  const por = new Map<string, { s: ItemSugeridoDaOs; equips: Set<string>; peso: number; pedido: boolean }>();
  const citados = new Set<string>();
  for (const f of frases) {
    const achados = [...candidatos(f, "SERVICO", e.servicos, raridade, capacidades), ...candidatos(f, "PRODUTO", e.produtos, raridade, capacidades)];
    if (achados.length) f.equipamentos.forEach((id) => citados.add(id));
    for (const c of achados) {
      const escrita = f.fonte === "PEDIDO" || f.fonte === "RELATO" ? quantidadeEscrita(f.texto, c.cobre) : null;
      const chave = `${c.tipo}:${c.item.id}`;
      const atual = por.get(chave);
      if (atual) {
        f.equipamentos.forEach((id) => atual.equips.add(id));
        atual.s.quantidade = Math.max(1, atual.equips.size);
        continue;
      }
      por.set(chave, {
        equips: new Set(f.equipamentos), peso: c.peso, pedido: f.fonte === "PEDIDO",
        s: { tipo: c.tipo, catalogoId: c.item.id, nome: c.item.nome, quantidade: escrita ?? Math.max(1, f.equipamentos.length), valorUnitario: c.item.valorPadrao ?? 0, motivo: `${ROTULO_FONTE[f.fonte]}: “${citar(f.texto)}”` },
      });
    }
  }
  const itens = [...por.values()]
    // o pedido do técnico primeiro; depois o peso; serviços antes de peças
    .sort((a, b) => Number(b.pedido) - Number(a.pedido) || (a.s.tipo === b.s.tipo ? 0 : a.s.tipo === "SERVICO" ? -1 : 1) || b.peso - a.peso)
    .slice(0, MAX_SUGESTOES_OS)
    .map((x) => (x.equips.size ? { ...x.s, equipamentoIds: [...x.equips] } : x.s));
  return { itens, equipamentosCitados: e.equipamentos.filter((q) => citados.has(q.id)).map((q) => q.id) };
}

/**
 * O nome do orçamento que nasce da OS, já escrito (editável): [o quê] · [onde] — [cliente].
 *  - o quê: o 1º serviço sugerido (ou a 1ª peça), "+N" com os demais; sem sugestão, "Orçamento da OS <número>";
 *  - onde: o equipamento citado (um) ou "N equipamentos"; sem citação, nada.
 * O tipo da OS NÃO entra: o orçamento de uma vistoria ou higienização é do reparo que ela achou, não dela.
 */
export function nomeDoOrcamentoDaOs(c: { itens: readonly Pick<ItemSugeridoDaOs, "nome">[]; equipamentos: readonly string[]; cliente: string | null; numeroOs: string }): string {
  const [primeiro, ...resto] = c.itens;
  const oQue = primeiro ? `${primeiro.nome.trim()}${resto.length ? ` +${resto.length}` : ""}` : `Orçamento da ${rotuloDaOs(c.numeroOs)}`;
  const onde = c.equipamentos.length === 1 ? c.equipamentos[0].trim() : c.equipamentos.length > 1 ? `${c.equipamentos.length} equipamentos` : "";
  const cliente = (c.cliente ?? "").trim();
  return cortarTexto(`${[oQue, onde].filter(Boolean).join(" · ")}${cliente ? ` — ${cliente}` : ""}`, NOME_MAX);
}
