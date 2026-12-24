/**
 * Duas pessoas no mesmo cadastro padronizado (41ª volta): perfil de acesso, modelo, usuário, produto, serviço… A tela
 * manda `antes` com o que ela abriu dos campos que grava, na forma em que o registro veio do servidor. Por campo:
 *  - ninguém mudou desde então: grava;
 *  - outra pessoa mudou e esta não mexeu: sai do corpo e fica como está (a edição já é parcial);
 *  - as duas mudaram para valores diferentes: 409 `mudou`, e a tela pergunta antes de gravar por cima.
 * Sem `antes` (integração, tela aberta antes da atualização), grava como sempre.
 */
import { corpoMudou, type Conflito, type CorpoMudou } from "@/lib/ao-mesmo-tempo/edicao";
import { formatarData, formatarMoeda } from "@/lib/utils";
import { lerValor } from "@/lib/folha/validacao";
import type { CampoCadastro, DefCadastro } from "@/lib/cadastros/registro";

type Solto = Record<string, unknown>;
const NUMERICOS: readonly CampoCadastro["tipo"][] = ["moeda", "numero", "inteiro"];
/** O que os editores próprios gravam fora de `campos` */
const FORA_DOS_CAMPOS: Record<string, string> = {
  permissoes: "Permissões", exigirDoisFatores: "Verificação em duas etapas", limiteDesconto: "Limite de desconto", itens: "Itens", etapas: "Etapas", icone: "Ícone", perfilAcessoId: "Perfil de acesso",
  tipo: "Tipo", modalidade: "Modalidade", cartaoFinal: "Final do cartão", cartaoBandeira: "Bandeira", contaPagamentoId: "Conta de pagamento",
  diaFechamento: "Dia de fechamento", diaVencimento: "Dia de vencimento", regraPercentual: "Ajuste de preços", vigenciaInicio: "Início", vigenciaFim: "Término",
};

/** Só as partes que a tela grava: a linha do banco traz id, ordem e datas que ela nem mostra */
function noMolde(v: unknown, molde: unknown): unknown {
  if (Array.isArray(v)) return Array.isArray(molde) && molde.length ? v.map((x, i) => noMolde(x, molde[Math.min(i, molde.length - 1)])) : v;
  // Parte que o registro guarda com outro nome: compara a linha inteira, para não deixar passar uma mudança
  if (v && typeof v === "object" && molde && typeof molde === "object" && !Array.isArray(molde)) return Object.keys(molde).some((k) => !(k in v)) ? v : Object.fromEntries(Object.keys(molde).map((k) => [k, noMolde((v as Solto)[k], (molde as Solto)[k])]));
  return v;
}

/** "10,5" da tela e 10.5 do banco são o mesmo número; sem as partes vazias, com as chaves em ordem */
function parte(v: unknown): unknown {
  if (v === undefined || v === null || v === "" || v === false) return null;
  if (Array.isArray(v)) return v.map(parte);
  if (typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, parte(x)] as const).filter(([, x]) => x !== null).sort(([a], [b]) => (a < b ? -1 : 1)));
  if (v === true) return true;
  const t = String(v).trim();
  return /^-?[\d.]*,?\d+$/.test(t) ? String(lerValor(t)) : t;
}

function igualar(v: unknown, tipo: CampoCadastro["tipo"]): string {
  if (tipo === "booleano") return String(v === true || v === "true");
  if (v === undefined || v === null || v === "") return "";
  if (typeof v === "object") return JSON.stringify(parte(v));
  if (typeof v === "string" && /^\d{4}-\d{2}-\d{2}(T|$)/.test(v)) return v.slice(0, 10);
  if (typeof v === "number" || NUMERICOS.includes(tipo)) return String(lerValor(v));
  if (typeof v === "boolean") return String(v);
  return String(v).trim();
}

/** Como a pessoa lê o valor de agora; nulo quando o valor não se lê (vínculo, cor, lista, texto longo) */
function textoDe(c: CampoCadastro | undefined, v: unknown): string | null {
  if (!c || c.tipo === "cadastro" || c.tipo === "estruturado" || c.tipo === "cor" || (v && typeof v === "object")) return null;
  if (c.tipo === "booleano") return v ? "Sim" : "Não";
  if (v === undefined || v === null || v === "") return "vazio";
  if (c.opcoes) return c.opcoes.find((o) => o.value === String(v))?.label ?? null;
  if (c.tipo === "moeda") return formatarMoeda(Number(v));
  const t = String(v);
  if (/^\d{4}-\d{2}-\d{2}(T|$)/.test(t)) return formatarData(t.slice(0, 10));
  return c.formatar ? c.formatar(t) : NUMERICOS.includes(c.tipo) ? t.replace(".", ",") : t.length > 80 ? null : t;
}

/** A lista editada por uma seção própria viaja como JSON no formulário */
function lerLista(v: unknown): unknown {
  if (typeof v !== "string") return v;
  try { return JSON.parse(v); } catch { return v; }
}

export function conferirEdicaoDoCadastro(def: DefCadastro, bruto: Solto, gravado: object): { campos: Solto; mudou: CorpoMudou | null } {
  const { antes, gravarPorCima, ...campos } = bruto;
  if (!antes || typeof antes !== "object" || Array.isArray(antes)) return { campos, mudou: null };
  const aberto = antes as Solto, agora = JSON.parse(JSON.stringify(gravado)) as Solto, conflitos: (Conflito & { texto: string | null })[] = [];
  for (const [k, novo] of Object.entries(campos)) {
    // A tabela de preços junta os itens um a um (lib/precos/juntar-itens)
    if (!(k in aberto) || !(k in agora) || (k === "itens" && "itensAntes" in campos)) continue;
    const c = def.campos.find((x) => x.key === k);
    const valor = c?.tipo === "estruturado" ? lerLista(novo) : novo;
    const de = igualar(noMolde(aberto[k], valor), c?.tipo), para = igualar(valor, c?.tipo), la = igualar(noMolde(agora[k], valor), c?.tipo);
    if (de === la || para === la) continue;
    if (para === de) { delete campos[k]; continue; }
    const texto = textoDe(c, agora[k]), rotulo = c?.label ?? FORA_DOS_CAMPOS[k] ?? "";
    conflitos.push({ campo: k, rotulo, agora: texto ?? "", texto });
  }
  if (!conflitos.length || gravarPorCima === true) return { campos, mudou: null };
  return { campos, mudou: corpoMudou(null, conflitos.map(({ texto: _t, ...c }) => c), conflitos.filter((c) => c.rotulo).map((c) => (c.texto === null ? c.rotulo : `${c.rotulo}: ${c.texto}`))) };
}
