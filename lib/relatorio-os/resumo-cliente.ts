/**
 * G1 (teste de campo de 19/12, OS-4479; aprovado pelo Edione): o RESUMO DA CONCLUSÃO escrito para o CLIENTE.
 *
 * Antes, o "Resumo" do Concluir atividade listava cada aparelho (tipo, BTU, marca, modelo, série), uma linha por
 * aparelho, com linhas como "Informática: Split Hi-Wall (parede) 12.000 BTU/h · Elgin. Normal.". Essa lista técnica
 * continua no relatório, na tabela do resumo (lib/relatorio-os/resumo-equipamentos, montada pelo
 * lib/relatorio-os/conteudo-atividade). O resumo passa a ter de 2 a 6 linhas curtas, nesta ordem:
 *   1. o que foi feito e onde: "Higienização química de 18 equipamentos nos locais Bloco 01, Administrativo, ...";
 *   2. os serviços extras, quando houver;
 *   3. o resultado: "Todos funcionando normalmente após o serviço." (nunca de um equipamento com medição fora do
 *      esperado, parado ou em atenção: o relatório não se contradiz);
 *   4. o que estava com defeito e foi consertado na visita ("Resolvido: ...");
 *   5. os problemas em palavras simples (parados e em atenção, com o que o técnico encontrou);
 *   6. os não atendidos, com o motivo;
 *   7. a recomendação: o que o técnico registrou que o equipamento precisa (nada é inventado).
 *
 * Dois usos, a mesma entrada (a estrutura do resumo do relatório, sem a identificação do aparelho):
 *  - `textoResumoCliente`: o TEXTO DE BASE, determinístico, montado NO APARELHO (sem sinal também). É o que o técnico
 *    vê quando a IA não responde (sem sinal, sem a chave, erro, demora) e o ponto de partida dele;
 *  - `dadosResumoClienteIA`: os dados que a IA lê para escrever o mesmo resumo com frases melhores
 *    (lib/ia/resumo-conclusao), delimitados e SEM tipo, capacidade, marca, modelo, TAG ou número de série.
 * Nomes de local e de serviço saem como foram cadastrados (sem corrigir acento nem grafia). Puro.
 */
import { observacaoGeral } from "@/lib/relatorio-os/texto-atividade";
import { PESO_SITUACAO, type SituacaoEquipamento, PREFIXO_RESOLVIDO, ehResolvido } from "@/lib/relatorio-os/situacao";
import { motivoParaOCliente } from "@/lib/tecnico/motivos-nao-atendido";
import {
  ficouFuncionando, resumoDosEquipamentos, type EquipamentoDoResumo, type LinhaResumo, type NaoAtendidoDoResumo,
} from "@/lib/relatorio-os/resumo-equipamentos";

export interface EntradaResumoCliente {
  /** O serviço: o nome do tipo de OS, como cadastrado (null = atividade sem tipo) */
  servico: string | null;
  /** Os equipamentos atendidos (a mesma estrutura do resumo do relatório) */
  atendidos: readonly EquipamentoDoResumo[];
  /** Os da atividade que ficaram sem atender, com o motivo */
  naoAtendidos?: readonly NaoAtendidoDoResumo[];
  /** As descrições dos serviços extras da visita */
  extras?: readonly string[];
  /** Concluída sem equipamento (dispensa do tipo de OS, recorrente ou justificada) */
  semEquipamento?: boolean;
  /** O que foi feito na atividade (o título dela): sem equipamento, é o que diz ao cliente qual foi o serviço */
  oQueFoiFeito?: string | null;
  /** Os ambientes medidos na vistoria, pelo nome */
  ambientes?: readonly string[];
  /** O aparelho foi retirado (desinstalação): nada a dizer sobre funcionar */
  semSituacao?: boolean;
}

/** Até tantos locais pelo nome; mais que isso, "em N locais" */
export const MAX_LOCAIS = 5;
/** Até tantos equipamentos pelo nome em cada linha de problema; os outros viram "e mais N" */
export const MAX_ITENS = 3;
/** O tamanho de cada texto do técnico que entra no resumo */
const MAX_DETALHE = 120;

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
const limpo = (t: string | null | undefined) => (t ?? "").replace(/\s+/g, " ").trim();
const semPonto = (t: string) => limpo(t).replace(/[.;:,\s]+$/, "");
/** "Compressor não liga" → "compressor não liga" (a sigla fica: "CO2 alto") */
const minuscula = (t: string) => (/^\p{Lu}\p{Ll}/u.test(t) ? t[0].toLocaleLowerCase("pt-BR") + t.slice(1) : t);
/** O nome do serviço no meio da frase: "Vistoria" → "vistoria"; o nome próprio fica inteiro ("Manutenção Corretiva", "PMOC Mensal") */
const nomeDoServico = (t: string) => (/\s\p{Lu}\p{Ll}/u.test(t) ? t : minuscula(t));
/**
 * Corta o texto longo no fim de uma palavra (varredura do app, 22/12: o cliente lia "na próxim…"); sem espaço na
 * segunda metade (uma palavra enorme), corta no limite. Sem pontuação solta antes do "…".
 */
const cortar = (t: string, n: number) => {
  if (t.length <= n) return t;
  const corte = t.slice(0, n - 1);
  const espaco = corte.lastIndexOf(" ");
  return `${(espaco > n / 2 ? corte.slice(0, espaco) : corte).trimEnd().replace(/[\s;,:.-]+$/, "")}…`;
};
/** "A", "A e B", "A, B e C" */
export function listaNatural(itens: readonly string[]): string {
  if (itens.length <= 1) return itens[0] ?? "";
  return `${itens.slice(0, -1).join(", ")} e ${itens[itens.length - 1]}`;
}
const distintos = (xs: readonly (string | null | undefined)[]) => [...new Set(xs.map((x) => limpo(x)).filter(Boolean))];

/**
 * O nome que identifica o equipamento sem sala: o nome cadastrado. Sem nome, o título é a descrição do aparelho (tipo,
 * capacidade): não entra (o resumo não cita tipo nem BTU)
 */
function nomeProprio(b: Pick<EquipamentoDoResumo, "titulo" | "descricao">): string {
  const t = limpo(b.titulo);
  return t && t !== limpo(b.descricao) ? t : "";
}

/** O que a montagem usa do resumo do relatório (as linhas na ordem dele, com defeito primeiro) */
interface Montagem {
  linhas: LinhaResumo[];
  nomes: Record<string, string>;
  /** Mais de um equipamento na mesma sala (dois chillers na central): só a sala não diz qual é, o nome vai junto */
  comNome: (id: string) => boolean;
  /** Há mais de um setor: o local do problema leva o setor junto ("Sala 1, Bloco A") */
  variosSetores: boolean;
  /** O técnico informou a situação de algum equipamento (sem nenhuma, não dá para dizer "funcionando") */
  informou: boolean;
}

const chaveDaSala = (l: EquipamentoDoResumo["local"]) => `${limpo(l.principal)}|${limpo(l.complemento)}`.toLocaleLowerCase("pt-BR");
/** A sala, com o nome do equipamento na frente quando ela tem mais de um: "Chiller 2, Central de água gelada" */
const salaENome = (sala: string | null | undefined, nome: string, comNome: boolean) =>
  (!limpo(sala) ? nome || "Equipamento" : comNome && nome && nome !== limpo(sala) ? `${nome}, ${limpo(sala)}` : limpo(sala));

function montar(e: EntradaResumoCliente): Montagem {
  const todos = [...e.atendidos, ...(e.naoAtendidos ?? [])];
  const porSala = new Map<string, number>();
  for (const b of todos) porSala.set(chaveDaSala(b.local), (porSala.get(chaveDaSala(b.local)) ?? 0) + 1);
  const repetidos = new Set(todos.filter((b) => limpo(b.local.principal) && porSala.get(chaveDaSala(b.local))! > 1).map((b) => b.id));
  const r = resumoDosEquipamentos(e.atendidos, { verSituacao: true, valores: false }); // mensagem curta: sem os números da medição
  return {
    linhas: r.linhas, nomes: Object.fromEntries(e.atendidos.map((b) => [b.id, nomeProprio(b)])),
    comNome: (id) => repetidos.has(id),
    variosSetores: distintos(r.linhas.map((l) => l.setor)).length > 1,
    informou: e.atendidos.some((b) => !!b.situacao),
  };
}

/**
 * Os locais atendidos, sem repetir, na ordem do resumo: o setor (bloco) de cada equipamento; sem setor, a sala (o
 * equipamento só com o setor cadastrado já vem com ele no lugar da sala: lib/equipamento-descricao › ambienteEquipamento)
 */
export function locaisAtendidos(e: Pick<EntradaResumoCliente, "atendidos">): string[] {
  return distintos(e.atendidos.map((b) => limpo(b.local.complemento) || b.local.principal));
}

/** "Coordenacao" (sem sala, o nome do equipamento); com mais de um setor, "Sala 1, Bloco A" */
function ondeDaLinha(l: LinhaResumo, m: Montagem): string {
  return [salaENome(l.sala, limpo(m.nomes[l.id]), m.comNome(l.id)), m.variosSetores ? limpo(l.setor) : null].filter(Boolean).join(", ");
}

/** O equipamento pelo nome e pelo local, sem tipo nem BTU: "Chiller 2, Central de água gelada" */
export const ondeNoResumo = (b: Pick<EquipamentoDoResumo, "titulo" | "descricao" | "local">) =>
  distintos([nomeProprio(b), b.local.principal, b.local.complemento]).join(", ") || "Equipamento";

/** O que o técnico encontrou, como ele escreveu ("compressor não liga; dreno entupido") */
const achado = (l: LinhaResumo) => cortar(l.encontrado.map(semPonto).filter(Boolean).map(minuscula).join("; "), MAX_DETALHE);

/** "Coordenacao (compressor não liga), Sala 103 e mais 2" */
function itens(ls: readonly LinhaResumo[], m: Montagem): string {
  const nomeados = ls.slice(0, MAX_ITENS).map((l) => {
    const a = achado(l);
    return a ? `${ondeDaLinha(l, m)} (${a})` : ondeDaLinha(l, m);
  });
  const resto = ls.length - nomeados.length;
  return listaNatural([...nomeados, ...(resto > 0 ? [`mais ${resto}`] : [])]);
}

function linhaDoQueFoiFeito(e: EntradaResumoCliente): string {
  const n = e.atendidos.length;
  const servico = limpo(e.servico);
  const feito = servico ? `${servico} de ${plural(n, "equipamento", "equipamentos")}` : plural(n, "equipamento atendido", "equipamentos atendidos");
  const locais = locaisAtendidos(e);
  const onde = !locais.length ? ""
    : locais.length > MAX_LOCAIS ? ` em ${locais.length} locais`
      : ` ${locais.length === 1 ? "no local" : "nos locais"} ${listaNatural(locais)}`;
  return `${feito}${onde}.`;
}

function linhaDoResultado(m: Montagem): string | null {
  const n = m.linhas.length;
  const normais = m.linhas.filter(ficouFuncionando).length;
  if (!normais) return null;
  if (!m.informou) return normais === n ? "Nenhum problema registrado." : `${plural(normais, "equipamento", "equipamentos")} sem problema registrado.`;
  if (normais === n) return n === 1 ? "Funcionando normalmente após o serviço." : "Todos funcionando normalmente após o serviço.";
  return `${plural(normais, "equipamento funcionando", "equipamentos funcionando")} normalmente após o serviço.`;
}

function linhaDosProblemas(m: Montagem): string | null {
  const de = (s: SituacaoEquipamento) => m.linhas.filter((l) => l.situacao === s);
  const parados = de("PARADO"), atencao = de("COM_RESTRICAO");
  const frases = [
    parados.length ? `${plural(parados.length, "equipamento parado", "equipamentos parados")}: ${itens(parados, m)}.` : null,
    atencao.length ? `${parados.length ? atencao.length : plural(atencao.length, "equipamento", "equipamentos")} em atenção: ${itens(atencao, m)}.` : null,
  ].filter(Boolean);
  return frases.length ? frases.join(" ") : null;
}

/** "Resolvido na visita: compressor em curto (Coordenação)." O defeito consertado, só nos equipamentos em Normal */
function linhaDosResolvidos(m: Montagem): string | null {
  const ls = m.linhas.filter((l) => l.situacao === "FUNCIONANDO").flatMap((l) => {
    const textos = l.encontrado.filter(ehResolvido).map((t) => minuscula(semPonto(t.trimStart().slice(PREFIXO_RESOLVIDO.length).split("\n")[0]))).filter(Boolean);
    return textos.length ? [`${cortar(textos.join("; "), MAX_DETALHE)} (${ondeDaLinha(l, m)})`] : [];
  });
  if (!ls.length) return null;
  const resto = ls.length - MAX_ITENS;
  return `Resolvido na visita: ${ls.slice(0, MAX_ITENS).join("; ")}${resto > 0 ? `; e mais ${resto}` : ""}.`;
}

/** O motivo da marcação em lote é do sistema: não vai para o cliente nem para a IA */
const naoAtendidosDoCliente = (e: EntradaResumoCliente) => (e.naoAtendidos ?? []).map((x) => ({ ...x, motivo: motivoParaOCliente(x.motivo) }));

function linhaDosNaoAtendidos(e: EntradaResumoCliente, m: Montagem): string | null {
  const ns = naoAtendidosDoCliente(e);
  if (!ns.length) return null;
  const variosSetores = m.variosSetores || distintos(ns.map((x) => x.local.complemento)).length > 1;
  const nomeados = ns.slice(0, MAX_ITENS).map((x) => {
    const onde = [salaENome(x.local.principal, nomeProprio(x), m.comNome(x.id)), variosSetores ? limpo(x.local.complemento) : null].filter(Boolean).join(", ");
    const motivo = cortar(minuscula(semPonto(x.motivo ?? "")), MAX_DETALHE);
    return motivo ? `${onde} (${motivo})` : onde;
  });
  const resto = ns.length - nomeados.length;
  return `${plural(ns.length, "equipamento não atendido", "equipamentos não atendidos")}: ${listaNatural([...nomeados, ...(resto > 0 ? [`mais ${resto}`] : [])])}.`;
}

/** Só a frase dos não atendidos (null = todos atendidos) */
export const textoDosNaoAtendidos = (e: EntradaResumoCliente) => linhaDosNaoAtendidos(e, montar(e));

/** "Recomendação: troca do compressor (Coordenacao); troca do filtro (Sala 102 e Sala 104)." Só o que foi registrado */
function linhaDaRecomendacao(m: Montagem): string | null {
  const grupos = new Map<string, { texto: string; onde: string[]; peso: number }>();
  for (const l of m.linhas) {
    const p = semPonto(l.precisa ?? "");
    if (!p) continue;
    const chave = p.toLocaleLowerCase("pt-BR");
    const g = grupos.get(chave) ?? { texto: cortar(minuscula(p), MAX_DETALHE), onde: [], peso: Infinity };
    g.onde.push(ondeDaLinha(l, m));
    g.peso = Math.min(g.peso, l.situacao ? PESO_SITUACAO[l.situacao] : 3);
    grupos.set(chave, g);
  }
  if (!grupos.size) return null;
  const todos = [...grupos.values()].sort((a, b) => a.peso - b.peso);
  const nomeados = todos.slice(0, MAX_ITENS).map((g) => `${g.texto} (${listaNatural(g.onde.slice(0, MAX_ITENS))}${g.onde.length > MAX_ITENS ? ` e mais ${g.onde.length - MAX_ITENS}` : ""})`);
  const resto = todos.length - nomeados.length;
  return `Recomendação: ${nomeados.join("; ")}${resto > 0 ? `; e mais ${resto}` : ""}.`;
}

/**
 * O serviço sem equipamento (duto, elétrica, obra, vistoria): "Serviço realizado: reparo do duto e troca do disjuntor."
 * Antes o cliente lia só "Serviço sem equipamento." Na vistoria, também os ambientes medidos.
 */
function linhasSemEquipamento(e: EntradaResumoCliente): string[] {
  const feito = cortar(nomeDoServico(semPonto(e.oQueFoiFeito ?? "")), MAX_DETALHE) || cortar(nomeDoServico(semPonto(e.servico ?? "")), MAX_DETALHE);
  const ambientes = distintos(e.ambientes ?? []).map((a) => cortar(semPonto(a), MAX_DETALHE)).filter(Boolean);
  const nomeados = ambientes.slice(0, MAX_LOCAIS), resto = ambientes.length - nomeados.length;
  return [
    feito ? `Serviço realizado: ${feito}.` : "Serviço realizado.",
    ...(ambientes.length ? [`${plural(ambientes.length, "ambiente medido", "ambientes medidos")}: ${listaNatural([...nomeados, ...(resto > 0 ? [`mais ${resto}`] : [])])}.`] : []),
  ];
}

/**
 * O TEXTO DE BASE do resumo da conclusão (ver o topo do arquivo): de 2 a 6 linhas, só com o que foi registrado.
 * Sem nenhum atendido: o serviço da atividade (dispensa) ou só os não atendidos; nada registrado: "".
 */
export function textoResumoCliente(e: EntradaResumoCliente): string {
  const extras = distintos(e.extras ?? []).map(semPonto).filter(Boolean);
  const linhaExtras = extras.length ? `${extras.length === 1 ? "Serviço extra" : "Serviços extras"}: ${extras.join("; ")}.` : null;
  const m = montar(e);
  if (!e.atendidos.length) {
    return [...(e.semEquipamento ? linhasSemEquipamento(e) : []), linhaExtras, linhaDosNaoAtendidos(e, m)].filter(Boolean).join("\n");
  }
  return [
    linhaDoQueFoiFeito(e), linhaExtras, e.semSituacao ? null : linhaDoResultado(m), linhaDosResolvidos(m), linhaDosProblemas(m), linhaDosNaoAtendidos(e, m), linhaDaRecomendacao(m),
  ].filter(Boolean).join("\n");
}

const LINHA_FUNCIONANDO = /^(Funcionando|Todos funcionando|\d+ equipamentos? funcionando) normalmente após o serviço\.$/;
/** Como começa e termina cada linha que `textoResumoCliente` monta */
const LINHAS_DO_RESUMO: readonly RegExp[] = [
  /^(.+ de \d+ equipamentos?|\d+ equipamentos? atendidos?)( em \d+ locais| no local .+| nos locais .+)?\.$/,
  /^Serviço sem equipamento\.$/,
  /^Serviços? extras?: .+\.$/,
  /^Nenhum problema registrado\.$/,
  /^\d+ equipamentos? sem problema registrado\.$/,
  LINHA_FUNCIONANDO,
  /^\d+ equipamentos? (parados?|em atenção|não atendidos?): .+\.$/,
  /^Recomendação: .+\.$/,
];

/**
 * O resumo gravado na conclusão, quando tem algo ESCRITO pelo técnico (alguma linha que o app não monta sozinho); null =
 * só o que o app montou, que se refaz com o que está registrado agora. Serve à OS reaberta (Concluir atividade).
 */
export function resumoComTextoDoTecnico(resumo: string | null | undefined): string | null {
  const texto = (resumo ?? "").trim();
  const escrito = (observacaoGeral(texto) ?? "").split("\n").map((l) => l.trim()).filter((l) => l && !LINHAS_DO_RESUMO.some((r) => r.test(l)));
  return escrito.length ? texto : null;
}

/**
 * O texto que o técnico já tinha (a conclusão anterior da OS reaberta ou o rascunho), sem a linha "Funcionando
 * normalmente…" do app que o texto de base de agora não traz mais (a medição ou a situação mudou). O resto não muda.
 */
export function semLinhaVencida(texto: string | null, base: string): string | null {
  if (!texto) return texto;
  const valem = new Set(base.split("\n").map((l) => l.trim()));
  const linhas = texto.split("\n"), ficam = linhas.filter((l) => !LINHA_FUNCIONANDO.test(l.trim()) || valem.has(l.trim()));
  return ficam.length === linhas.length ? texto : ficam.join("\n").trim() || null;
}

/* ───────── Os dados para a IA ───────── */

/** As linhas dos dados que dizem à IA o que não afirmar; `semContradicao` confere a resposta por elas */
const NENHUM_FUNCIONANDO = "Nenhum equipamento ficou funcionando normalmente: não diga que ficou.";
const NEM_TODOS_FUNCIONANDO = "Nem todos ficaram funcionando normalmente: não diga que todos ficaram.";
const FUNCIONANDO = /(funcion|oper|normal)/iu, NEGA = /(^|[^\p{L}])(não|nem|nenhum|deix\p{L}+ de)(?=[^\p{L}]|$)/iu;
const FUNCIONANDO_BEM = /(funcion|oper)\p{L}*\s+(\p{L}+\s+)?(normal|corretamente|perfeitamente|adequadamente|bem(?=[^\p{L}]|$))/iu;
const FUNCIONANDO_SEM_RESSALVA = /em\s+(\p{L}+\s+)?funcionamento|(ficou|ficaram|está|estão|voltou a|voltaram a)\s+funcion|(^|[^\p{L}])funcionando\.$/iu;
const RESSALVA = /restri|aten[çc]|parcial|limita|fora d/iu;
const TODOS = /(^|[^\p{L}])(todos|todas|ambos|ambas|os dois|as duas)(?=[^\p{L}]|$)/iu;
/** A resposta da IA sem a frase que os dados desmentem (as instruções já pedem; aqui é a garantia) */
export function semContradicao(texto: string, dados: string): string {
  const nenhum = dados.includes(NENHUM_FUNCIONANDO);
  if (!nenhum && !dados.includes(NEM_TODOS_FUNCIONANDO)) return texto;
  const desmentida = (f: string) => !NEGA.test(f) && ((TODOS.test(f) && FUNCIONANDO.test(f)) || (nenhum && (FUNCIONANDO_BEM.test(f) || (FUNCIONANDO_SEM_RESSALVA.test(f) && !RESSALVA.test(f)))));
  return texto.split("\n").map((l) => l.split(/(?<=[.!?])\s+/).filter((f) => !desmentida(f)).join(" ")).filter((l) => l.trim()).join("\n");
}

/** Um texto digitado no sistema, numa linha só, sem os sinais que fecham o bloco de dados, com tamanho máximo */
const dado = (t: string | null | undefined, n = 200) => cortar(limpo(t).replace(/[<>]/g, ""), n);
/** Quantos equipamentos detalhados (com problema, achado ou recomendação) entram nos dados; os outros viram "e mais N" */
export const MAX_DETALHADOS_IA = 30;
const SITUACAO_IA: Record<SituacaoEquipamento, string> = { FUNCIONANDO: "Normal", COM_RESTRICAO: "Atenção", PARADO: "Parado" };

/**
 * Os dados do resumo para a IA, entre <dados> e </dados>: o serviço, os totais, a contagem por local, os equipamentos
 * com algo registrado (onde, situação, o que foi encontrado e o que precisa), os não atendidos com o motivo e os
 * serviços extras. NUNCA vão tipo, capacidade, marca, modelo, TAG ou número de série (já estão na tabela do relatório).
 * Os normais sem nada registrado entram só na contagem por local. Sem nenhum atendido: "" (nada a escrever pela IA).
 */
export function dadosResumoClienteIA(e: EntradaResumoCliente): string {
  if (!e.atendidos.length) return "";
  const m = montar(e);
  const linhas: string[] = [];
  linhas.push(`Serviço: ${dado(e.servico) || "não informado"}`);
  linhas.push(`Equipamentos atendidos: ${m.linhas.length}`);
  linhas.push(e.semSituacao ? "Equipamentos retirados do local: não diga se funcionam nem que não houve problema."
    : `Situação informada pelo técnico: ${m.informou ? "sim" : "não"}`);
  const funcionando = m.linhas.filter(ficouFuncionando).length;
  if (!e.semSituacao && funcionando < m.linhas.length) linhas.push(funcionando ? NEM_TODOS_FUNCIONANDO : NENHUM_FUNCIONANDO);

  const porLocal = new Map<string, LinhaResumo[]>();
  for (const l of m.linhas) {
    // O mesmo local do texto de base (locaisAtendidos): o setor; sem setor, a sala
    const k = dado(l.setor, 80) || dado(l.sala, 80) || "Sem local informado";
    porLocal.set(k, [...(porLocal.get(k) ?? []), l]);
  }
  linhas.push("Por local:");
  for (const [local, ls] of porLocal) {
    const contagem = (["FUNCIONANDO", "COM_RESTRICAO", "PARADO"] as const)
      .map((s) => [s, ls.filter((l) => l.situacao === s).length] as const).filter(([, n]) => n > 0)
      .map(([s, n]) => `${n} ${SITUACAO_IA[s]}`).join(", ");
    linhas.push(`- ${local}: ${plural(ls.length, "equipamento", "equipamentos")}${e.semSituacao ? "" : ` (${contagem})`}`);
  }

  const detalhados = m.linhas.filter((l) => l.defeito || l.encontrado.length || l.precisa);
  if (detalhados.length) {
    linhas.push("Registrado pelo técnico:");
    for (const l of detalhados.slice(0, MAX_DETALHADOS_IA)) {
      const onde = [dado(salaENome(l.sala, limpo(m.nomes[l.id]), m.comNome(l.id)), 120), dado(l.setor, 80)].filter(Boolean).join(", ");
      const partes = [
        `situação ${l.situacao ? SITUACAO_IA[l.situacao] : "não informada"}${l.medicaoFora ? ", com medição fora da faixa" : ""}`,
        l.encontrado.length ? `encontrado: ${l.encontrado.map((t) => dado(t, 160)).join("; ")}` : null,
        l.precisa ? `precisa: ${dado(l.precisa, 160)}` : null,
      ].filter(Boolean);
      linhas.push(`- ${onde}: ${partes.join("; ")}`);
    }
    if (detalhados.length > MAX_DETALHADOS_IA) linhas.push(`- e mais ${detalhados.length - MAX_DETALHADOS_IA} com registro`);
  }

  const ns = naoAtendidosDoCliente(e);
  if (ns.length) {
    linhas.push("Não atendidos:");
    for (const x of ns.slice(0, MAX_DETALHADOS_IA)) {
      const onde = [dado(salaENome(x.local.principal, nomeProprio(x), m.comNome(x.id)), 120), dado(x.local.complemento, 80)].filter(Boolean).join(", ");
      linhas.push(`- ${onde}${x.motivo ? `: motivo: ${dado(x.motivo, 160)}` : ""}`);
    }
    if (ns.length > MAX_DETALHADOS_IA) linhas.push(`- e mais ${ns.length - MAX_DETALHADOS_IA}`);
  }
  const extras = distintos(e.extras ?? []).map((t) => dado(t)).filter(Boolean);
  if (extras.length) linhas.push(`Serviços extras: ${extras.slice(0, 10).join("; ")}`);
  return `<dados>\n${linhas.join("\n")}\n</dados>`;
}
