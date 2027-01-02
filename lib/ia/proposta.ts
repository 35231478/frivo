/**
 * Frivo IA, Fase 5: a PROPOSTA que o chat mostra para confirmar (nível 2). Fica separada da assinatura
 * (lib/ia/acoes-token, que usa o crypto do Node) para a tela importar o tipo.
 *
 * Como as listas com link (lib/ia/lista), a proposta sai do RESULTADO da ferramenta, nunca do texto do modelo: o que a
 * tela mostra é o que o servidor montou e conferiu. O selo (`token`) não vai para o modelo.
 */

import { formularioValido, type FormularioOs } from "@/lib/ia/abrir-os";
import { fechamentoValido, passosFeitosValidos, type FormularioFechar, type ResultadoPasso } from "@/lib/ia/fechar-os";
import { hrefInterno } from "@/lib/ia/lista";
import { perguntaValida, type PerguntaMemoria } from "@/lib/ia/memoria";
import { orcarValido, type FormularioOrcar } from "@/lib/ia/orcar";

const TIPOS = [
  "criar_os", "agendar_visita", "criar_cobranca", "gerar_os_pmoc", "renovar_contrato", "lembrete_cobranca", "faturar_mes",
  "criar_despesa", "baixar_pagar", "baixar_receber", "estornar_pagar", "estornar_receber", "vencimento_pagar", "vencimento_receber",
  "trocar_tecnico", "nova_visita", "cancelar_visita", "ajustar_os", "comentar_os",
  "despesa_os", "novo_orcamento", "aprovar_orcamento", "os_do_orcamento", "faturar_os", "novo_cliente", "novo_local", "novo_equipamento", "novo_conjunto",
  "transferir", "importar_extrato", "conciliar", "lancar_extrato", "desfazer_conciliacao", "gerar_boleto", "enviar_boleto", "emitir_nota", "renegociar",
  "trocar_conta_pagar", "trocar_conta_receber", "excluir_pagar", "excluir_receber", "anexar_pagar", "anexar_receber", "enviar_contador",
  "pedir_compra",
  "fechar_os",
  "avisar_atraso",
  "aceitar_chamado",
  "separar_material",
  "enviar_orcamento",
] as const;
export type TipoAcaoTela = (typeof TIPOS)[number];

export interface CaixaDoCartao { rotulo: string; detalhe?: string; motivo?: string }

export interface PropostaIA {
  tipo: TipoAcaoTela;
  /** "Nova OS", "Agendar visita", "Nova cobrança" */
  titulo: string;
  /** O que vai ser gravado, linha a linha ("Cliente: …") */
  linhas: string[];
  /** O que a consulta achou e merece atenção (a agenda do técnico no dia, por exemplo) */
  avisos: string[];
  /** Os registros citados, com o link da tela de cada um (tarefas pelo chat: todo número traz o link) */
  registros?: { rotulo: string; href: string }[];
  /** Memória da empresa: as regras aprendidas que este cartão usou, já em texto */
  aprendidos?: string[];
  /** O cartão aceita um arquivo (a foto do cupom na despesa da OS); obrigatório quando sem ele nada se grava */
  comprovante?: "opcional" | "obrigatorio";
  /** O que é o arquivo: sem isto, a foto do cupom; `documento` = PDF ou imagem; `ofx` = o extrato do banco */
  arquivo?: "documento" | "ofx";
  /** Nova OS: os campos editáveis do cartão. Com ele, a tela desenha o formulário no lugar das linhas */
  formulario?: FormularioOs;
  /** Fechar a OS: os passos do cartão, cada um com o que falta e com a caixa de marcar */
  fechamento?: FormularioFechar;
  /** Novo orçamento: os itens com o preço e de onde ele veio, o prazo, a garantia e o texto */
  orcar?: FormularioOrcar;
  /** Uma escolha a mais, desmarcada: avisar o cliente. `detalhe` = quem recebe; `motivo` = por que não dá para marcar */
  caixa?: CaixaDoCartao;
  /** O selo do servidor: só com ele o Confirmar grava */
  token: string;
}

/** O que o Confirmar devolve e a conversa guarda */
export interface FeitoIA {
  texto: string; href?: string;
  /** Fase 6: a mensagem ao cliente fica pronta e quem manda é a pessoa (o WhatsApp ou o e-mail que abre daqui) */
  abrir?: { rotulo: string; url: string };
  /** O lembrete a vários clientes: uma mensagem pronta para cada um */
  mensagens?: { rotulo: string; url: string }[];
  /** O Desfazer: o selo da volta, a frase do que volta e até quando (ms desde 1970). Pede outro toque de confirmação */
  desfazer?: { token: string; texto: string; ate: number };
  /** O que ficou gravado, linha a linha: entra no lugar das linhas do cartão, que a pessoa pode ter editado */
  linhas?: string[];
  /** Fechar a OS: o que aconteceu com cada passo confirmado */
  passos?: ResultadoPasso[];
  /** Memória da empresa: a correção que se repetiu, para a pessoa dizer Sim ou Não */
  pergunta?: PerguntaMemoria;
  /** Já foi desfeito: a frase do que voltou */
  desfeito?: string;
}

/** Só o WhatsApp (wa.me) e o e-mail (mailto) abrem fora do sistema */
export const abrirValido = (u: unknown): u is string => typeof u === "string" && u.length <= 8000 && (/^https:\/\/wa\.me\/\d+\?text=/.test(u) || /^mailto:[^\s]+$/.test(u));

const mensagensValidas = (l: unknown[]) => (l as Record<string, unknown>[])
  .filter((m) => typeof m?.rotulo === "string" && abrirValido(m.url)).slice(0, 10).map((m) => ({ rotulo: String(m.rotulo).slice(0, 80), url: m.url as string }));

/** O "feito" que veio do servidor ou da conversa guardada: só os campos conhecidos (null: não serve) */
export function feitoValido(v: unknown): FeitoIA | null {
  const f = v as Record<string, any> | null;
  if (!f || typeof f !== "object" || typeof f.texto !== "string") return null;
  const d = f.desfazer;
  const linhas = textos(f.linhas, 12), passos = passosFeitosValidos(f.passos), pergunta = perguntaValida(f.pergunta);
  return {
    texto: f.texto,
    ...(typeof f.href === "string" && f.href.startsWith("/") && { href: f.href }),
    ...(f.abrir && typeof f.abrir.rotulo === "string" && abrirValido(f.abrir.url) && { abrir: { rotulo: f.abrir.rotulo, url: f.abrir.url } }),
    ...(Array.isArray(f.mensagens) && { mensagens: mensagensValidas(f.mensagens) }),
    ...(d && typeof d.token === "string" && typeof d.texto === "string" && typeof d.ate === "number" && { desfazer: { token: d.token, texto: d.texto, ate: d.ate } }),
    ...(linhas?.length && { linhas }),
    ...(passos && { passos }),
    ...(pergunta && { pergunta }),
    ...(typeof f.desfeito === "string" && { desfeito: f.desfeito }),
  };
}

const MAX_PROPOSTAS = 2;
const textos = (v: unknown, max: number) =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && !!x.trim()).slice(0, max).map((x) => x.slice(0, 300)) : null;

function caixaValida(v: unknown): CaixaDoCartao | null {
  const x = v as Record<string, unknown> | null;
  const texto = (y: unknown) => (typeof y === "string" && y.trim() ? y.slice(0, 300) : undefined);
  const rotulo = texto(x?.rotulo), detalhe = texto(x?.detalhe), motivo = texto(x?.motivo);
  return rotulo && (detalhe || motivo) ? { rotulo, ...(motivo ? { motivo } : { detalhe }) } : null;
}

export function propostaValida(v: unknown): PropostaIA | null {
  if (!v || typeof v !== "object") return null;
  const p = v as Record<string, unknown>;
  const linhas = textos(p.linhas, 12);
  const avisos = textos(p.avisos ?? [], 4);
  const registros = (Array.isArray(p.registros) ? p.registros as Record<string, unknown>[] : [])
    .filter((r) => typeof r?.rotulo === "string" && !!r.rotulo && hrefInterno(r.href)).slice(0, 6).map((r) => ({ rotulo: String(r.rotulo).slice(0, 60), href: String(r.href) }));
  if (typeof p.tipo !== "string" || !(TIPOS as readonly string[]).includes(p.tipo) || typeof p.titulo !== "string" || !p.titulo.trim()
    || typeof p.token !== "string" || !p.token || !linhas?.length || !avisos) return null;
  const formulario = p.tipo === "criar_os" ? formularioValido(p.formulario) : null;
  const fechamento = p.tipo === "fechar_os" ? fechamentoValido(p.fechamento) : null;
  if (p.tipo === "fechar_os" && !fechamento) return null; // sem os passos não há o que conferir
  const aprendidos = textos(p.aprendidos, 6);
  const caixa = caixaValida(p.caixa);
  const orcar = p.tipo === "novo_orcamento" ? orcarValido(p.orcar) : null;
  const comprovante = p.comprovante === "opcional" || p.comprovante === "obrigatorio" ? p.comprovante : null;
  return { tipo: p.tipo as TipoAcaoTela, titulo: p.titulo.slice(0, 80), linhas, avisos, token: p.token, ...(formulario && { formulario }), ...(fechamento && { fechamento }), ...(orcar && { orcar }), ...(caixa && { caixa }), ...(aprendidos?.length && { aprendidos }), ...(registros.length && { registros }), ...(comprovante && { comprovante }), ...(comprovante && (p.arquivo === "documento" || p.arquivo === "ofx") && { arquivo: p.arquivo }) };
}

/** As propostas dos resultados das ferramentas (a última de cada tipo; no máximo 2 por resposta). Aceita a proposta no
 * topo do resultado (Fase 5) e a lista `propostas` (Sua semana, Fase 6) */
export function propostasDosResultados(resultados: unknown[]): PropostaIA[] {
  const porTipo = new Map<string, PropostaIA>();
  for (const r of resultados) {
    if (!r || typeof r !== "object") continue;
    const dados = r as Record<string, unknown>;
    for (const c of [dados.proposta, ...(Array.isArray(dados.propostas) ? dados.propostas : [])]) {
      const p = propostaValida(c);
      if (!p) continue;
      porTipo.delete(p.tipo);
      porTipo.set(p.tipo, p);
    }
  }
  return [...porTipo.values()].slice(-MAX_PROPOSTAS);
}

const tirarSelo = (proposta: unknown) => {
  if (!proposta || typeof proposta !== "object") return proposta;
  const { token: _token, formulario: _formulario, fechamento: _fechamento, orcar: _orcar, caixa: _caixa, ...semToken } = proposta as Record<string, unknown>;
  return { ...semToken, situacao: "aguardando confirmação na tela" };
};

/** O resultado como o modelo recebe: as propostas sem o selo e sem os ids do formulário (o modelo não precisa deles, e não os repete) */
export function semSelo(dados: unknown): unknown {
  if (!dados || typeof dados !== "object" || !("proposta" in dados || "propostas" in dados)) return dados;
  const d = dados as Record<string, unknown>;
  return {
    ...d,
    ...("proposta" in d && { proposta: tirarSelo(d.proposta) }),
    ...(Array.isArray(d.propostas) && { propostas: d.propostas.map(tirarSelo) }),
  };
}
