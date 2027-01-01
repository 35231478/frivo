import { round2, totalDaConta } from "@/lib/arredondar";
import { FORMAS_DA_PARCELA, MAX_PARCELAS } from "@/lib/financeiro/parcelas";

/**
 * Frivo IA, "Fechar a OS falando": o cartão com TODOS os passos do fechamento. Puro, para o servidor montar, a tela
 * desenhar e o Confirmar conferir com a mesma regra.
 *
 * A ordem é a que o sistema aceita: o material antes da conclusão (a empresa pode exigir a prestação de contas para
 * concluir, e o material cobrado entra na fatura), a fatura antes do boleto e da nota, e o relatório por último.
 * Só entra o passo pedido ou que a empresa já usa. Cada um se desmarca; o que falta aparece no próprio passo, que não se
 * marca enquanto faltar. Desmarcar um passo desmarca os que dependem dele; marcar um traz os que ele precisa.
 */
export const PASSOS_FECHAR = ["materiais", "concluir", "faturar", "nota", "boleto", "relatorio"] as const;
export type PassoFechar = (typeof PASSOS_FECHAR)[number];

export const TITULO_PASSO: Record<PassoFechar, string> = {
  materiais: "Informar o material usado",
  concluir: "Concluir a OS",
  faturar: "Faturar",
  boleto: "Emitir boleto",
  nota: "Emitir NFS-e",
  relatorio: "Enviar o relatório da OS",
};

/** pronto: pode marcar; falta: o motivo aparece no passo; feito: a OS já passou por ele, e nada se repete */
/** "emitir NFS-e": o título no meio da frase, sem mexer nas siglas */
export const passoNaFrase = (p: PassoFechar) => TITULO_PASSO[p].charAt(0).toLowerCase() + TITULO_PASSO[p].slice(1);

export type SituacaoPasso = "pronto" | "falta" | "feito";

export interface PassoDoFechamento {
  passo: PassoFechar;
  situacao: SituacaoPasso;
  marcado: boolean;
  /** O que o passo vai fazer (ou o que já foi feito) */
  linhas: string[];
  /** O que conferir antes de confirmar; não impede o passo */
  avisos?: string[];
  /** O que falta para ele poder sair */
  falta: string[];
  /** Onde se resolve o que falta */
  resolver?: { rotulo: string; href: string };
  /** Os passos do cartão que precisam sair antes dele */
  precisa: PassoFechar[];
}

export interface MaterialDoFechamento {
  /** A linha dentro do selo: quem sabe qual é o registro é o servidor */
  chave: string;
  nome: string;
  unidade: string;
  /** null: a quantidade não foi dita (ou veio em outra unidade) */
  quantidade: number | null;
  detalhe: string;
  /** O material ainda não está na OS e entra cobrado por este preço; ausente: já está na OS (ou o perfil não vê valor) */
  valorUnitario?: number;
}

/** Os dados da conta a receber, com os nomes e na ordem da Nova receita */
export interface DadosDaCobranca {
  /** AAAA-MM-DD */
  dataCompetencia: string;
  categoriaId: string;
  formaPagamento: string | null;
  contaBancariaId: string | null;
}

/** Os dados da OS que o cartão mostra, com os nomes e na ordem da ficha */
export interface OsDoFechamento { numero: string; cliente: string; id?: string; local?: string; prazo?: string; tipo?: string; descricao?: string }

export interface FormularioFechar {
  os: OsDoFechamento;
  passos: PassoDoFechamento[];
  materiais: MaterialDoFechamento[];
  /** A fatura sem os materiais que entram agora; null: sem fatura no cartão, ou perfil sem acesso a valores */
  valorBase: number | null;
  /** O imposto que o cliente retém nesta fatura: o boleto sai pelo valor sem ele. Ausente: não há, ou o perfil não vê valor */
  retido?: number;
  /** AAAA-MM-DD, da fatura e do boleto ("" = sem fatura no cartão); com parcelas, o da primeira */
  vencimento: string;
  /** 1 = à vista */
  parcelas: number;
  /** null: sem fatura no cartão, ou perfil sem Contas a receber (vale o padrão da empresa) */
  cobranca: DadosDaCobranca | null;
  contatos: { id: string; nome: string; destino: string; marcado: boolean }[];
}

/** O que o Confirmar manda junto do selo: só as escolhas da pessoa. O servidor confere cada uma contra o selo */
export interface EdicaoFechar {
  passos: PassoFechar[];
  materiais: { chave: string; quantidade: number }[];
  vencimento: string | null;
  parcelas: number;
  cobranca: DadosDaCobranca | null;
  contatoIds: string[];
}

/** O que aconteceu com cada passo confirmado */
export interface ResultadoPasso { passo: PassoFechar; situacao: "feito" | "faltou"; texto: string; href?: string }

export const MAX_MATERIAIS_FECHAR = 20;
export const MAX_CONTATOS_FECHAR = 10;
export const QUANTIDADE_MAX = 999_999;

const passoDe = (f: FormularioFechar, passo: PassoFechar) => f.passos.find((p) => p.passo === passo);
export const dataValida = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T12:00:00Z`)) && new Date(`${v}T12:00:00Z`).toISOString().startsWith(v);

/** O que falta no passo AGORA: o que o servidor achou mais o campo do cartão ainda em branco */
export function faltaNoPasso(f: FormularioFechar, p: PassoDoFechamento, hoje?: string): string[] {
  if (p.situacao === "feito") return [];
  const campos: string[] = [];
  if (p.passo === "materiais") for (const m of f.materiais) {
    if (m.quantidade === null || !(m.quantidade > 0) || m.quantidade > QUANTIDADE_MAX) campos.push(`Informe a quantidade de ${m.nome}.`);
  }
  if (p.passo === "faturar" && p.situacao === "pronto") {
    if (!dataValida(f.vencimento)) campos.push("Informe o vencimento.");
    else if (hoje && f.vencimento < hoje) campos.push("O vencimento já passou.");
    if (f.cobranca && !dataValida(f.cobranca.dataCompetencia)) campos.push("Informe a data de competência.");
    if (f.cobranca && !f.cobranca.categoriaId) campos.push("Informe a categoria.");
  }
  if (p.passo === "relatorio" && f.contatos.length > 0 && !f.contatos.some((c) => c.marcado)) campos.push("Marque quem recebe o relatório.");
  return [...p.falta, ...campos];
}

/** O passo pode ser marcado: nada falta nele por parte do servidor (o campo em branco se resolve no próprio cartão) */
export const podeMarcar = (p: PassoDoFechamento) => p.situacao === "pronto" && !p.falta.length;

/** Os passos que precisam sair antes deste, direta ou indiretamente (o que já foi feito não conta) */
function antesDele(f: FormularioFechar, passo: PassoFechar, vistos = new Set<PassoFechar>()): PassoDoFechamento[] {
  const p = passoDe(f, passo);
  return (p?.precisa ?? []).flatMap((x) => {
    const q = passoDe(f, x);
    if (!q || q.situacao === "feito" || vistos.has(x)) return [];
    vistos.add(x);
    return [...antesDele(f, x, vistos), q];
  });
}

/** O passo anterior que impede este de sair, para dizer o motivo no próprio passo */
export const travadoPor = (f: FormularioFechar, passo: PassoFechar): PassoDoFechamento | null => antesDele(f, passo).find((p) => !podeMarcar(p)) ?? null;

/** Marca com os que ele precisa, ou desmarca com os que dependem dele. O que falta ou já foi feito não muda */
export function alternarPasso(f: FormularioFechar, passo: PassoFechar, marcado: boolean): FormularioFechar {
  const p = passoDe(f, passo);
  if (!p || p.situacao !== "pronto" || (marcado && (!podeMarcar(p) || travadoPor(f, passo)))) return f;
  const junto = new Set<PassoFechar>([passo]);
  if (marcado) for (const q of antesDele(f, passo)) junto.add(q.passo);
  else for (const q of f.passos) if (antesDele(f, q.passo).some((x) => x.passo === passo)) junto.add(q.passo);
  return { ...f, passos: f.passos.map((q) => (junto.has(q.passo) ? { ...q, marcado } : q)) };
}

/** Nada fica marcado sem poder sair: o que falta, o que já foi feito e o que depende de um passo parado saem desmarcados */
export function acertarMarcas(f: FormularioFechar): FormularioFechar {
  const marcados = new Set(f.passos.filter((p) => p.marcado && podeMarcar(p)).map((p) => p.passo));
  for (let mudou = true; mudou;) {
    mudou = false;
    for (const p of f.passos) {
      if (marcados.has(p.passo) && antesDele(f, p.passo).some((q) => !marcados.has(q.passo))) { marcados.delete(p.passo); mudou = true; }
    }
  }
  return { ...f, passos: f.passos.map((p) => ({ ...p, marcado: marcados.has(p.passo) })) };
}

/**
 * O valor do material que entra agora na OS, igual ao da linha dela: a linha cobra a quantidade com 2 casas (0,125 kg entra
 * como 0,13), e o estoque baixa a quantidade usada, com 3.
 */
export const valorNaOs = (quantidade: number, valorUnitario: number) => totalDaConta(round2(quantidade), valorUnitario);
export const valorDoMaterial = (m: MaterialDoFechamento) => valorNaOs(m.quantidade ?? 0, m.valorUnitario ?? 0);

/** O valor da fatura com o que está no cartão (null: não há fatura, ou o perfil não vê valor) */
export function valorDaFatura(f: FormularioFechar): number | null {
  if (f.valorBase === null) return null;
  return round2(f.valorBase + (passoDe(f, "materiais")?.marcado ? f.materiais.reduce((s, m) => s + valorDoMaterial(m), 0) : 0));
}

/** O que o boleto da fatura deste cartão cobra, com a retenção prevista (null: sem retenção, ou sem fatura no cartão) */
export function liquidoDoBoleto(f: FormularioFechar): number | null {
  const total = valorDaFatura(f);
  return total === null || !f.retido ? null : round2(total - f.retido);
}

/** As escolhas do cartão, ou null quando nada está marcado ou falta algo num passo marcado */
export function montarEdicao(f: FormularioFechar, hoje?: string): EdicaoFechar | null {
  const passos = f.passos.filter((p) => p.marcado);
  if (!passos.length || passos.some((p) => faltaNoPasso(f, p, hoje).length || travadoPor(f, p.passo))) return null;
  const tem = (x: PassoFechar) => passos.some((p) => p.passo === x);
  return {
    passos: passos.map((p) => p.passo),
    materiais: tem("materiais") ? f.materiais.map((m) => ({ chave: m.chave, quantidade: m.quantidade! })) : [],
    vencimento: tem("faturar") ? f.vencimento : null,
    parcelas: tem("faturar") ? f.parcelas : 1,
    cobranca: tem("faturar") ? f.cobranca : null,
    contatoIds: tem("relatorio") ? f.contatos.filter((c) => c.marcado).map((c) => c.id) : [],
  };
}

/** A frase do que aconteceu ("OS-1284: 3 passos feitos, 1 não saiu.") */
export function resumoDosPassos(numero: string, passos: readonly ResultadoPasso[]): string {
  const feitos = passos.filter((p) => p.situacao === "feito").length, faltou = passos.length - feitos;
  const f = `${feitos} ${feitos === 1 ? "passo feito" : "passos feitos"}`;
  return `${numero}: ${faltou ? `${f}, ${faltou} ${faltou === 1 ? "não saiu" : "não saíram"}` : f}.`;
}

/* ───────── o que veio do servidor ou da conversa guardada ───────── */

const texto = (v: unknown, max = 200) => (typeof v === "string" ? v.slice(0, max) : "");
const objetos = (v: unknown, max: number) => (Array.isArray(v) ? v.filter((x): x is Record<string, unknown> => !!x && typeof x === "object").slice(0, max) : []);
const textos = (v: unknown, max: number) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && !!x.trim()).slice(0, max).map((x) => x.slice(0, 300)) : []);
const dinheiro = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null);
const interno = (v: unknown): v is string => typeof v === "string" && /^\/(?!\/)/.test(v);
export const ehPassoFechar = (v: unknown): v is PassoFechar => (PASSOS_FECHAR as readonly unknown[]).includes(v);

const cobrancaValida = (v: unknown): DadosDaCobranca | null => {
  if (!v || typeof v !== "object") return null;
  const c = v as Record<string, unknown>;
  const dia = texto(c.dataCompetencia, 10), forma = texto(c.formaPagamento, 20);
  return {
    dataCompetencia: dataValida(dia) ? dia : "", categoriaId: texto(c.categoriaId, 100),
    formaPagamento: (FORMAS_DA_PARCELA as readonly string[]).includes(forma) ? forma : null, contaBancariaId: texto(c.contaBancariaId, 100) || null,
  };
};

/** Só os campos conhecidos, na ordem dos passos e com as marcas acertadas (null: o cartão fica só com as linhas) */
export function fechamentoValido(v: unknown): FormularioFechar | null {
  if (!v || typeof v !== "object") return null;
  const f = v as Record<string, any>;
  const numero = texto(f.os?.numero, 40);
  const lidos = objetos(f.passos, 12).flatMap((p): PassoDoFechamento[] => {
    if (!ehPassoFechar(p.passo)) return [];
    const falta = textos(p.falta, 12);
    const r = p.resolver as Record<string, unknown> | undefined;
    return [{
      passo: p.passo, situacao: p.situacao === "feito" ? "feito" : p.situacao === "pronto" && !falta.length ? "pronto" : "falta", marcado: p.marcado === true,
      linhas: textos(p.linhas, 6), falta, ...(textos(p.avisos, 4).length && { avisos: textos(p.avisos, 4) }),
      ...(r && texto(r.rotulo) && interno(r.href) && { resolver: { rotulo: texto(r.rotulo, 60), href: r.href } }),
      precisa: (Array.isArray(p.precisa) ? p.precisa : []).filter(ehPassoFechar).filter((x) => x !== p.passo),
    }];
  });
  const passos = PASSOS_FECHAR.flatMap((x) => lidos.find((p) => p.passo === x) ?? []);
  if (!numero || !passos.length) return null;
  return acertarMarcas({
    os: {
      numero, cliente: texto(f.os?.cliente), ...(texto(f.os?.id, 60) && { id: texto(f.os.id, 60) }), ...(texto(f.os?.local) && { local: texto(f.os.local) }),
      ...(dataValida(texto(f.os?.prazo, 10)) && { prazo: f.os.prazo }), ...(texto(f.os?.tipo) && { tipo: texto(f.os.tipo) }), ...(texto(f.os?.descricao) && { descricao: texto(f.os.descricao, 300) }),
    },
    passos,
    materiais: objetos(f.materiais, MAX_MATERIAIS_FECHAR).flatMap((m) => {
      const chave = texto(m.chave, 60), nome = texto(m.nome), valor = dinheiro(m.valorUnitario);
      return chave && nome ? [{ chave, nome, unidade: texto(m.unidade, 20), quantidade: dinheiro(m.quantidade), detalhe: texto(m.detalhe, 300), ...(valor !== null && { valorUnitario: valor }) }] : [];
    }),
    valorBase: dinheiro(f.valorBase), ...(dinheiro(f.retido) && { retido: f.retido }),
    vencimento: dataValida(texto(f.vencimento, 10)) ? f.vencimento : "",
    parcelas: Number.isInteger(f.parcelas) && f.parcelas > 1 && f.parcelas <= MAX_PARCELAS ? f.parcelas : 1,
    cobranca: cobrancaValida(f.cobranca),
    contatos: objetos(f.contatos, MAX_CONTATOS_FECHAR).flatMap((c) => (texto(c.id, 100) && texto(c.nome) ? [{ id: texto(c.id, 100), nome: texto(c.nome), destino: texto(c.destino), marcado: c.marcado === true }] : [])),
  });
}

/** O resultado dos passos que veio do servidor ou da conversa guardada */
export function passosFeitosValidos(v: unknown): ResultadoPasso[] | null {
  const l = objetos(v, PASSOS_FECHAR.length).flatMap((p): ResultadoPasso[] => (ehPassoFechar(p.passo) && texto(p.texto)
    ? [{ passo: p.passo, situacao: p.situacao === "feito" ? "feito" : "faltou", texto: texto(p.texto, 400), ...(interno(p.href) && { href: p.href }) }] : []));
  return l.length ? l : null;
}
