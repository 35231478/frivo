/**
 * Duas pessoas na mesma configuração (41ª volta). A tela de configuração manda todos os campos: quem salvava por último
 * devolvia o resto ao que tinha aberto. Mesma regra dos cadastros (lib/ao-mesmo-tempo/cadastro), com o tipo de cada
 * campo tirado do próprio valor:
 *  - o campo que esta pessoa não mexeu fica como está gravado agora;
 *  - o que as duas mudaram para valores diferentes é recusado (409, `mudou`), e a tela pergunta antes de gravar por cima.
 * Sem `antes` (integração, tela aberta antes da atualização), grava como sempre.
 */
import { comOQueFica, conferirCadastro, type CampoDoCadastro } from "@/lib/ao-mesmo-tempo/cadastro";
import { corpoMudou, type CorpoMudou } from "@/lib/ao-mesmo-tempo/edicao";

/** O código de uma opção ("NA_APROVACAO"), o id de um vínculo ou uma imagem não diz nada a quem lê: só o nome do campo */
const SO_CODIGO = /^([A-Z][A-Z0-9]*(_[A-Z0-9]+)+|[A-Z][A-Z0-9]{2,}|c[a-z0-9]{20,}|data:.*)$/;

type Solto = Record<string, unknown>;
const objeto = (v: unknown): Solto | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Solto) : null);

export interface EnvioDaConfig { corpo: unknown; antes: Solto | null; porCima: boolean }

/** Separa o que a tela grava do que ela abriu */
export function lerEnvio(bruto: unknown): EnvioDaConfig {
  const o = objeto(bruto);
  if (!o) return { corpo: bruto, antes: null, porCima: false };
  const { antes, gravarPorCima, ...corpo } = o;
  return { corpo, antes: objeto(antes), porCima: gravarPorCima === true };
}

function tipoDe(...valores: unknown[]): CampoDoCadastro["tipo"] {
  if (valores.some((v) => v && typeof v === "object")) return "objeto";
  if (valores.some((v) => typeof v === "boolean")) return "sim";
  if (valores.some((v) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v))) return "dia";
  // "10" da tela e 10 do banco são o mesmo número; um texto que não é número fica como texto
  if (valores.some((v) => typeof v === "number") && valores.every((v) => v === null || v === undefined || v === "" || Number.isFinite(Number(v)))) return "numero";
  return undefined;
}

/**
 * `gravado`: o que está no banco agora, no mesmo formato do que a tela manda. `rotulos`: o nome do campo na tela, para a
 * frase. Liga e desliga não precisa: duas pessoas que mudaram o mesmo interruptor mudaram para o mesmo lado.
 */
export function juntarConfig<T extends object>({ envio, lido, antesLido, gravado, rotulos = {}, juntos }: {
  envio: EnvioDaConfig; lido: T; antesLido?: object | null; gravado: object; rotulos?: Record<string, string>;
  /** Campos que só valem juntos (o endereço) */ juntos?: readonly (readonly string[])[];
}): { dados: T; fica: string[]; mudou: CorpoMudou | null } {
  if (!envio.antes) return { dados: lido, fica: [], mudou: null };
  const agora = JSON.parse(JSON.stringify(gravado)) as Solto, novo = lido as Solto;
  const campos = Object.fromEntries(Object.keys(agora).map((c) => {
    const tipo = tipoDe(agora[c], novo[c], envio.antes![c]);
    return [c, { rotulo: rotulos[c] ?? "", tipo, ...(tipo === "objeto" && { texto: () => null }) } satisfies CampoDoCadastro];
  }));
  const { fica, conflitos } = conferirCadastro({ antes: envio.antes, antesLido: antesLido as Solto | null, enviado: novo, gravado: agora, campos, juntos });
  const dados = comOQueFica(lido, gravado as Solto, fica);
  if (envio.porCima || !conflitos.length) return { dados, fica, mudou: null };
  const frases = conflitos.filter((c) => c.rotulo).map((c) => (campos[c.campo].tipo === "objeto" || SO_CODIGO.test(c.agora) ? c.rotulo : `${c.rotulo}: ${c.agora}`));
  return { dados, fica, mudou: corpoMudou(null, conflitos, frases) };
}
