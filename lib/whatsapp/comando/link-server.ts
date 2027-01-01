/**
 * COMANDO PELO WHATSAPP: a página do link (/frivo-ia/pedido/<id>). O endereço sozinho não dá direito a nada:
 *  - exige login, e só acha o cartão da pessoa e da empresa que pediram (para qualquer outra, não existe);
 *  - vale uma vez e vence com o cartão, em 30 minutos;
 *  - celular desconectado ou pedidos desligados: o cartão deixa de valer, como na conversa;
 *  - o selo da proposta não vai ao navegador.
 */
import { prisma } from "@/lib/prisma";
import { lerProposta } from "@/lib/ia/acoes-token";
import { pode } from "@/lib/permissoes";
import { iaLigada, podeUsar, type ContextoIA } from "@/lib/ia/ferramentas";
import { configDoEnvio } from "@/lib/relatorio-envio/server";
import { lerJaFeito, oQueAcontece, TITULO_JA_FEITO, type DadosJaFeito } from "./ja-feito";
import { feitoValido, propostaValida, type FeitoIA, type PropostaIA } from "@/lib/ia/proposta";
import { REQUISITOS_ACAO } from "@/lib/ia/requisitos-acao";
import { motivoDaSituacao, motivoDoCartao } from "./confirmar-server";
import { donoDoCelular } from "./numero-server";
import { comandoAtivo, MSG } from "./regras";

export const ROTA_DO_CARTAO = "/frivo-ia/pedido";

/** O cartão desta pessoa nesta empresa (null: não existe para ela) */
export async function cartaoDaPessoa(id: string, ctx: Pick<ContextoIA, "empresaId" | "usuarioId">) {
  if (!/^[a-z0-9]{8,40}$/i.test(id)) return null;
  const c = await prisma.whatsappComando.findFirst({ where: { id, empresaId: ctx.empresaId, usuarioId: ctx.usuarioId }, include: { conta: true } });
  return c?.proposta || lerJaFeito(c?.dados) ? c : null;
}
type Cartao = NonNullable<Awaited<ReturnType<typeof cartaoDaPessoa>>>;

/** O que a conversa também exige: pedidos ligados e o celular ainda conectado pela mesma pessoa */
export const celularAindaVale = async (c: Cartao) => c.conta.ativo && comandoAtivo(c.conta.config) && (await donoDoCelular(c.empresaId, c.telefone)) === c.usuarioId;

export type EstadoDoCartao =
  | { situacao: "aberto"; proposta: PropostaIA; vence: string }
  /** Serviço já feito: o resumo da conversa, para confirmar ou cancelar. `feito`: o que foi gravado */
  | { situacao: "resumo"; titulo: string; linhas: string[]; avisos: string[]; vence?: string; feito?: FeitoIA; /** A OS ficou em aberto, ou algo não entrou nela */ faltou?: boolean }
  | { situacao: "feito"; proposta: PropostaIA; feito: FeitoIA }
  | { situacao: "encerrado"; titulo: string; motivo: string };

export async function estadoDoCartao(c: Cartao, ctx: ContextoIA): Promise<EstadoDoCartao | null> {
  const jaFeito = lerJaFeito(c.dados);
  if (jaFeito) return estadoDoJaFeito(c, jaFeito, ctx);
  const proposta = propostaValida(c.proposta);
  if (!proposta) return null;
  const encerrado = (motivo: string): EstadoDoCartao => ({ situacao: "encerrado", titulo: proposta.titulo, motivo });
  // A permissão é a de agora: o cartão mostra valores
  if (!iaLigada(ctx)) return encerrado(MSG.iaDesligada);
  if (!podeUsar(REQUISITOS_ACAO[proposta.tipo], ctx)) return encerrado(MSG.semPermissao);
  const semSelo = { ...proposta, token: "" };
  const feito = c.situacao === "CONFIRMADO" ? feitoValido(c.feito) : null;
  if (feito) return { situacao: "feito", proposta: semSelo, feito };
  if (!(await celularAindaVale(c))) return encerrado(MSG.celularFora);
  if (c.situacao !== "AGUARDANDO") return encerrado(motivoDaSituacao(c.situacao));
  const lida = lerProposta(proposta.token);
  if (!lida.ok) return encerrado(MSG.vencido);
  return { situacao: "aberto", proposta: semSelo, vence: new Date(lida.conteudo.expira).toISOString() };
}

async function estadoDoJaFeito(c: Cartao, d: DadosJaFeito, ctx: ContextoIA): Promise<EstadoDoCartao> {
  const encerrado = (motivo: string): EstadoDoCartao => ({ situacao: "encerrado", titulo: TITULO_JA_FEITO, motivo });
  if (!iaLigada(ctx)) return encerrado(MSG.iaDesligada);
  if (!pode(ctx.permissoes, "ordens", "criar", ctx.role)) return encerrado(MSG.semPermissao);
  const resumo = { situacao: "resumo" as const, titulo: TITULO_JA_FEITO, linhas: d.linhas, avisos: [oQueAcontece(d.semEquipamento, (await configDoEnvio(c.empresaId)).modo === "AUTOMATICO"), "As fotos enviadas pelo WhatsApp antes do Confirmar entram na OS."] };
  const feito = c.situacao === "CONFIRMADO" ? feitoValido(c.feito) : null;
  if (feito) return { ...resumo, feito, faltou: !d.envio?.concluida || !!d.envio.avisos?.length || !!d.fotosForaDaOs };
  if (!(await celularAindaVale(c))) return encerrado(MSG.celularFora);
  if (c.situacao !== "AGUARDANDO") return encerrado(motivoDoCartao(c));
  if (!d.envio?.os && new Date(d.vence).getTime() < Date.now()) return encerrado(MSG.vencido);
  return { ...resumo, vence: d.vence };
}
