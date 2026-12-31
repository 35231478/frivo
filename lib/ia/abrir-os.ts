/**
 * Frivo IA, "Abrir OS falando": o FORMULÁRIO do cartão da OS nova. Puro, para o servidor montar e a tela desenhar.
 *
 * O chat preenche o que a pessoa disse; o que ela não disse fica em branco no cartão, e o que tem dois parecidos é
 * perguntado antes. Tudo é editável no próprio cartão. Os ids daqui não dão direito a nada: o Confirmar manda os campos
 * para a mesma rota da tela Nova OS, que confere empresa, permissão, competência e vínculo de cada um.
 */

/** O campo de que o aviso fala: mudou o campo, o aviso sai do cartão */
export type CampoDoAviso = "cliente" | "local" | "equipamentos" | "agenda" | "avisarCliente";

export interface FormularioOs {
  /** O valor do campo de cliente (com o prefixo de quem ainda não tem a etiqueta Cliente) */
  clienteId: string;
  unidadeId: string;
  contratoId: string;
  tipoOsId: string;
  equipamentos: { id: string; nome: string; detalhe: string }[];
  descricao: string;
  prioridade: string;
  tecnicos: { id: string; nome: string }[];
  responsavelId: string | null;
  equipeId: string | null;
  /** Mais de uma equipe, escolhida no cartão (ausente: só a `equipeId`) */
  equipeIds?: string[];
  veiculoId: string | null;
  /** AAAA-MM-DD e HH:MM, em Brasília ("" = sem data) */
  dia: string;
  hora: string;
  /** "Nova OS para você", como na tela: marcado. O aviso ao cliente não entra aqui: ele começa sempre desmarcado */
  avisarTecnico: boolean;
  /** O perfil pode mandar e-mail ao cliente (a mesma permissão de remarcar com aviso) */
  podeAvisarCliente: boolean;
  avisos: { campo: CampoDoAviso; texto: string }[];
  /** O nome do cliente, do local e do tipo achados, por id: o cartão mostra enquanto as listas não chegam */
  nomes: Record<string, string>;
}

/** O que o Confirmar manda junto do selo: os campos como estão no cartão (app/api/ia/acoes/abrir-os confere) */
export interface EdicaoOs {
  clienteId: string; unidadeId: string | null; contratoId: string | null; equipamentoIds: string[]; descricao: string; prioridade: string;
  execucao: { tipoOsId: string; tecnicoIds: string[]; responsavelId: string | null; equipeId: string | null; equipeIds?: string[]; veiculoId: string | null; dataAgendada: string | null };
  avisarTecnico: boolean;
  avisarCliente: boolean;
}

export const PRIORIDADES_OS = ["BAIXA", "NORMAL", "ALTA", "URGENTE"] as const;
export const MAX_EQUIPAMENTOS_OS = 200;

const CAMPOS: readonly string[] = ["cliente", "local", "equipamentos", "agenda", "avisarCliente"];
const texto = (v: unknown, max = 200) => (typeof v === "string" ? v.slice(0, max) : "");
const id = (v: unknown) => (typeof v === "string" && v ? v.slice(0, 100) : null);
const lista = (v: unknown, max: number) => (Array.isArray(v) ? v.filter((x): x is Record<string, unknown> => !!x && typeof x === "object").slice(0, max) : []);

/** O formulário que veio do servidor ou da conversa guardada: só os campos conhecidos (null: o cartão fica só com as linhas) */
export function formularioValido(v: unknown): FormularioOs | null {
  if (!v || typeof v !== "object") return null;
  const f = v as Record<string, unknown>;
  const clienteId = id(f.clienteId);
  if (!clienteId) return null;
  return {
    clienteId, unidadeId: texto(f.unidadeId), contratoId: texto(f.contratoId), tipoOsId: texto(f.tipoOsId),
    equipamentos: lista(f.equipamentos, MAX_EQUIPAMENTOS_OS).flatMap((e) => (id(e.id) ? [{ id: id(e.id)!, nome: texto(e.nome), detalhe: texto(e.detalhe, 300) }] : [])),
    descricao: texto(f.descricao, 2000),
    prioridade: (PRIORIDADES_OS as readonly string[]).includes(String(f.prioridade)) ? String(f.prioridade) : "NORMAL",
    tecnicos: lista(f.tecnicos, 30).flatMap((t) => (id(t.id) ? [{ id: id(t.id)!, nome: texto(t.nome) }] : [])),
    responsavelId: id(f.responsavelId), equipeId: id(f.equipeId),
    ...(Array.isArray(f.equipeIds) && { equipeIds: f.equipeIds.filter((x): x is string => typeof x === "string" && !!x).slice(0, 20) }), veiculoId: id(f.veiculoId),
    dia: /^\d{4}-\d{2}-\d{2}$/.test(String(f.dia)) ? String(f.dia) : "", hora: /^\d{2}:\d{2}$/.test(String(f.hora)) ? String(f.hora) : "",
    avisarTecnico: f.avisarTecnico !== false, podeAvisarCliente: f.podeAvisarCliente === true,
    avisos: lista(f.avisos, 8).flatMap((a) => (CAMPOS.includes(String(a.campo)) && texto(a.texto) ? [{ campo: a.campo as CampoDoAviso, texto: texto(a.texto, 300) }] : [])),
    nomes: Object.fromEntries(Object.entries(f.nomes && typeof f.nomes === "object" ? f.nomes : {}).slice(0, 6).flatMap(([k, n]) => (typeof n === "string" ? [[k, n.slice(0, 200)]] : []))),
  };
}
