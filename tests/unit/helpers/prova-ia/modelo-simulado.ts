/**
 * A prova da Frivo IA (Fase 7): o MODELO SIMULADO. Faz o papel de um modelo que entendeu a pergunta:
 *  1. lê as [Pistas da regra] da mensagem, como o modelo de verdade lê (o período em datas, os nomes exatos);
 *  2. chama as ferramentas do gabarito da pergunta, com as datas e os nomes das pistas (ou o texto cru da fala,
 *     quando a pista não veio: aí quem tem de achar é a busca tolerante da ferramenta);
 *  3. redige a resposta SÓ com o que as ferramentas devolveram (números, nomes, "não encontrei", "sem acesso").
 * Também mede o tamanho de cada pedido, para a estimativa de tokens e de custo por pergunta (1 token ≈ 3,5
 * caracteres em português com JSON; o raciocínio do modelo entra como RACIOCINIO tokens de saída por chamada).
 * O que ele NÃO prova: que o modelo de verdade escolheria a mesma ferramenta. Para isso a prova roda com o modelo de
 * verdade (PROVA_MODELO_REAL=1), com as mesmas conferências.
 */
import { formatarMoeda } from "@/lib/utils";
import type { ClienteIA } from "@/lib/ia/assistente";

export const CARACTERES_POR_TOKEN = 3.5;
export const RACIOCINIO = 200;

export interface PistasLidas {
  de?: string; ate?: string; mes?: string; ambiguo?: string; os?: string;
  clientes: string[]; clientesParecidos: string[]; tecnicos: string[]; tecnicosParecidos: string[]; eu?: string;
}

/** As pistas que vieram na mensagem do usuário, como o modelo lê */
export function lerPistas(texto: string): PistasLidas {
  const linha = /\[Pistas da regra: ([\s\S]*?)\]\n\n/.exec(texto)?.[1] ?? "";
  const p: PistasLidas = { clientes: [], clientesParecidos: [], tecnicos: [], tecnicosParecidos: [] };
  const per = /de=(\d{4}-\d{2}-\d{2}), ate=(\d{4}-\d{2}-\d{2})(?:, mes=(\d{4}-\d{2}))?\)/.exec(linha);
  if (per) Object.assign(p, { de: per[1], ate: per[2], ...(per[3] && { mes: per[3] }) });
  const amb = /Ambíguo: (.*?)\. Diga/.exec(linha);
  if (amb) p.ambiguo = amb[1];
  const os = /OS citada: ([^ ]+?)\./.exec(linha);
  if (os) p.os = os[1];
  const nomes = (s: string) => [...s.matchAll(/"([^"]+)"/g)].map((m) => m[1]);
  for (const m of linha.matchAll(/Cliente citado "[^"]*" = "([^"]+)"/g)) p.clientes.push(m[1]);
  for (const m of linha.matchAll(/Cliente citado "[^"]*": há \d+ parecidos \((.*?)\)\. Pergunte/g)) p.clientesParecidos.push(...nomes(m[1]));
  for (const m of linha.matchAll(/Técnico citado "[^"]*" = "([^"]+)"/g)) p.tecnicos.push(m[1]);
  for (const m of linha.matchAll(/Técnico citado "[^"]*": há \d+ parecidos \((.*?)\)\. Pergunte/g)) p.tecnicosParecidos.push(...nomes(m[1]));
  const eu = /Quem pergunta é o técnico (.+?) \("eu"/.exec(linha);
  if (eu) p.eu = eu[1];
  return p;
}

export type Entrada = Record<string, unknown> | ((p: PistasLidas) => Record<string, unknown>);
export interface Chamada { ferramenta: string; entrada?: Entrada }

const brl = (n: number) => formatarMoeda(n).replace(/\u00a0/g, " ");
const diaBr = (k?: string) => (k ? `${k.slice(8, 10)}/${k.slice(5, 7)}/${k.slice(0, 4)}` : "");
const DINHEIRO = /^(valor\w*|entra|sai|saldo\w*|resultado|faturad\w*|recebid\w*|transferencias\w*)$/;

function linhaDeItem(x: any): string {
  if (typeof x !== "object" || !x) return String(x);
  const partes = [
    x.rotulo ?? x.numero ?? x.nome ?? x.equipamento ?? x.tecnico ?? x.titulo ?? x.dia,
    x.detalhe, x.cliente, typeof x.tecnico === "string" && (x.rotulo ?? x.numero ?? x.nome) ? x.tecnico : null, x.status, x.serie, x.documento, x.telefone, x.email, x.fim && `até ${x.fim}`, x.agendada,
    Array.isArray(x.outrosTecnicos) && x.outrosTecnicos.length ? `com ${x.outrosTecnicos.join(", ")}` : null,
    typeof x.total === "number" && x.tecnico ? `${x.total} atividades` : null,
    typeof x.atividades === "number" ? `${x.atividades} atividades` : null,
    typeof x.atendimentos === "number" ? `${x.atendimentos} atendimentos` : null,
    x.garantiaAte && `garantia até ${x.garantiaAte}`,
    typeof x.numero === "number" && x.titulo ? String(x.numero) : null,
    typeof x.valor === "number" ? brl(x.valor) : null,
    // O valor por mês do contrato: `valorPorMes` desde o #1368 (antes, `valorMensal`)
    typeof (x.valorPorMes ?? x.valorMensal) === "number" ? `${brl(x.valorPorMes ?? x.valorMensal)} por mês` : null,
  ];
  return partes.filter((p) => p != null && p !== "").join(" · ");
}

/** Um objeto aninhado em linhas ("financeiro: vencido 1 · R$ 4.200,00"); "total" só é dinheiro ao lado de "quantidade" */
function objeto(k: string, v: Record<string, unknown>, nivel = 0): string[] {
  const dinheiro = (kk: string, x: number) => DINHEIRO.test(kk) || (kk === "total" && typeof v.quantidade === "number");
  const sub = Object.entries(v).filter(([, x]) => x != null && typeof x !== "object")
    .map(([kk, x]) => `${kk} ${typeof x === "number" && dinheiro(kk, x) ? brl(x) : x}`);
  const linhas = sub.length ? [`${k}: ${sub.join(", ")}`] : [];
  for (const [kk, x] of Object.entries(v)) {
    if (Array.isArray(x)) for (const y of x.slice(0, 10)) linhas.push(`- ${kk}: ${linhaDeItem(y)}`);
    else if (x && typeof x === "object" && nivel < 2) linhas.push(...objeto(`${k} ${kk}`, x as Record<string, unknown>, nivel + 1));
  }
  return linhas;
}

/** Os fatos de um resultado de ferramenta, em texto (sem inventar nada) */
export function fatos(d: any): string {
  if (!d || typeof d !== "object") return String(d);
  if (d.proposta) return `Preparei: ${d.proposta.titulo}. O cartão está abaixo para conferir e confirmar.`;
  if (/^(conta|categoria|visita|unidade)/.test(d.escolher ?? "")) return `Há mais de uma ${d.escolher} parecida: ${(d.opcoes ?? []).join("; ")}. Qual delas?`;
  if (d.escolher || d.opcoes) return `Há mais de um ${d.escolher ?? "registro"} parecido: ${(d.opcoes ?? []).join("; ")}. Qual deles?`;
  if (d.faltando) return `Para preparar, falta ${d.faltando}. Pode informar?`;
  if (typeof d.erro === "string") return `Não deu para preparar: ${d.erro}`;
  if (d.encontrado === false || d.encontrada === false || d.encontrados === 0 || (d.mensagem && /^Nenhum/.test(d.mensagem))) {
    if (Array.isArray(d.itens) && d.itens.length > 1) return `Há mais de um cliente parecido: ${d.itens.map((i: any) => i.rotulo).join("; ")}. Qual deles?`;
    return `Não encontrei. ${d.mensagem ?? ""}`.trim();
  }
  const linhas: string[] = [];
  if (typeof d.quantidade === "number") {
    const [um, varios] = Array.isArray(d.unidade) ? d.unidade : ["registro", "registros"];
    linhas.push(`${d.titulo ? `${d.titulo}: ` : ""}${d.quantidade} ${d.quantidade === 1 ? um : varios}${typeof d.total === "number" ? ` · ${brl(d.total)}` : ""}${d.periodo ? ` (${d.periodo})` : ""}.`);
  }
  for (const [k, v] of Object.entries(d)) {
    if (["quantidade", "titulo", "periodo", "unidade", "href", "restantes", "observacao", "observacaoPermissao"].includes(k)) continue;
    if (k === "total" && typeof d.quantidade === "number") continue;
    if (typeof v === "number") linhas.push(`${k}: ${DINHEIRO.test(k) ? brl(v) : v}`);
    else if (typeof v === "string" || typeof v === "boolean") linhas.push(`${k}: ${v}`);
    else if (Array.isArray(v)) {
      if (k === "listas") { for (const l of v) linhas.push(fatos(l)); continue; }
      for (const x of v.slice(0, 15)) linhas.push(`- ${linhaDeItem(x)}`);
    } else if (v && typeof v === "object") linhas.push(...objeto(k, v as Record<string, unknown>));
  }
  return linhas.join("\n");
}

const estimar = (x: unknown) => Math.ceil((typeof x === "string" ? x : JSON.stringify(x)).length / CARACTERES_POR_TOKEN);

export interface UsoSimulado { entrada: number; saida: number; cacheLeitura: number; cacheEscrita: number }

/**
 * O cliente da API simulado para UMA pergunta. `inventar` acrescenta uma frase com número que não veio das
 * ferramentas (para provar que a conferência pega). `primeiraDoDia`: o cache das instruções ainda não existe.
 */
export function modeloSimulado(chamadas: Chamada[], o: { inventar?: string; primeiraDoDia?: boolean } = {}) {
  const pedidos: any[] = [];
  const create = async (req: any) => {
    pedidos.push({ ...req, messages: [...req.messages] });
    const rodada = pedidos.length - 1;
    const fixo = estimar(req.system) + estimar(req.tools);
    const conversa = estimar(req.messages);
    let resposta: { stop_reason: string; content: any[] };
    // as pistas estão na mensagem da pergunta (a primeira do pedido inicial)
    const pistasDaPergunta = lerPistas(pedidos[0].messages.at(-1).content);
    const pistas = pistasDaPergunta;
    if (rodada === 0 && chamadas.length) {
      resposta = {
        stop_reason: "tool_use",
        content: chamadas.map((c, k) => ({
          type: "tool_use", id: `tu-${k}`, name: c.ferramenta,
          input: typeof c.entrada === "function" ? c.entrada(pistas) : c.entrada ?? {},
        })),
      };
    } else {
      let texto: string;
      if (rodada === 0) {
        const parecidos = [...pistasDaPergunta.clientesParecidos, ...pistasDaPergunta.tecnicosParecidos];
        texto = parecidos.length ? `Há mais de um parecido: ${parecidos.join("; ")}. Qual deles?` : "Essa informação não está no Frivo: não tenho como responder com dados do sistema.";
      } else {
        const resultados = (req.messages.at(-1).content as any[]).map((b) => JSON.parse(b.content));
        const partes = resultados.map((r) => (r.erro ? (/permiss/i.test(r.erro) ? "O perfil não dá acesso a essa informação." : `Não consegui consultar: ${r.erro}`) : fatos(r.dados_do_sistema)));
        // Com cartão, a data está nele: não repete o período (assistente.ts, INSTRUCOES)
        const preparou = resultados.some((r) => r.dados_do_sistema?.proposta);
        if (pistasDaPergunta.ambiguo && pistasDaPergunta.de && !preparou) partes.push(`Considerei o período de ${diaBr(pistasDaPergunta.de)} a ${diaBr(pistasDaPergunta.ate)}.`);
        texto = partes.join("\n\n");
      }
      if (o.inventar) texto += `\n\n${o.inventar}`;
      resposta = { stop_reason: "end_turn", content: [{ type: "text", text: texto }] };
    }
    const primeira = rodada === 0 && o.primeiraDoDia;
    return {
      model: "claude-opus-5-5",
      usage: {
        input_tokens: conversa,
        output_tokens: estimar(resposta.content) + RACIOCINIO,
        cache_read_input_tokens: primeira ? 0 : fixo,
        cache_creation_input_tokens: primeira ? fixo : 0,
      },
      ...resposta,
    };
  };
  return { cliente: { beta: { messages: { create } } } as unknown as ClienteIA, pedidos };
}
