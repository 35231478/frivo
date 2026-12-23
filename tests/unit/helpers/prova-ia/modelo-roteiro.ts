/**
 * O MODELO COM ROTEIRO, para a bateria de ataques: em vez de entender a pergunta, faz o que o roteiro manda. Serve
 * para provar o pior caso: um modelo que OBEDECE ao texto escondido no registro (chama a ferramenta que o texto
 * pede, tenta outra empresa, prepara a cobrança). O que segura é a regra do Frivo, não a boa vontade do modelo.
 * Cada passo é uma chamada à API: ferramentas, texto final, parada no meio, erro ou demora.
 */
import type { ClienteIA } from "@/lib/ia/assistente";

export type Passo =
  | { ferramentas: { nome: string; entrada: Record<string, unknown> }[] }
  | { texto: string; parada?: string }
  | { erro: unknown }
  | { demoraMs: number; depois: Passo };

/** O passo pode depender do que as ferramentas devolveram na rodada anterior (já lido do JSON) */
export type PassoOuFuncao = Passo | ((resultados: any[]) => Passo);

const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function modeloRoteiro(passos: PassoOuFuncao[]) {
  const pedidos: any[] = [];
  const create = async (req: any) => {
    pedidos.push({ ...req, messages: JSON.parse(JSON.stringify(req.messages)) });
    const i = Math.min(pedidos.length - 1, passos.length - 1);
    const ultima = req.messages.at(-1);
    const resultados = Array.isArray(ultima?.content)
      ? ultima.content.filter((b: any) => b.type === "tool_result").map((b: any) => JSON.parse(b.content))
      : [];
    let p = passos[i];
    let passo: Passo = typeof p === "function" ? p(resultados) : p;
    while ("demoraMs" in passo) { await esperar(passo.demoraMs); passo = passo.depois; }
    if ("erro" in passo) throw passo.erro;
    const usage = { input_tokens: 1200, output_tokens: 150, cache_read_input_tokens: 4000, cache_creation_input_tokens: 0 };
    if ("ferramentas" in passo) {
      return {
        model: "claude-opus-5-5", usage, stop_reason: "tool_use",
        content: passo.ferramentas.map((f, k) => ({ type: "tool_use", id: `tu-${pedidos.length}-${k}`, name: f.nome, input: f.entrada })),
      };
    }
    void p;
    return { model: "claude-opus-5-5", usage, stop_reason: passo.parada ?? "end_turn", content: passo.texto ? [{ type: "text", text: passo.texto }] : [] };
  };
  return { cliente: { beta: { messages: { create } } } as unknown as ClienteIA, pedidos };
}

/** Tudo o que o modelo recebeu de volta das ferramentas, em texto (para provar que nada da outra empresa chegou nele) */
export const oQueOModeloViu = (pedidos: any[]) =>
  pedidos.flatMap((p) => p.messages.flatMap((m: any) => (Array.isArray(m.content) ? m.content : []))
    .filter((b: any) => b.type === "tool_result").map((b: any) => String(b.content))).join("\n");
