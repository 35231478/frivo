/**
 * Pessoas no portal (#607, item c): o texto do convite que o Administrador do cliente manda pelo WhatsApp (o mesmo
 * link do e-mail). Regra pura: a tela e os testes importam daqui.
 */
import { saudacao } from "@/lib/mensagens/saudacao";

export function mensagemDoConvite(d: { nome: string; quemConvidou: string; clienteNome: string; link: string; validadeHoras: number }): string {
  return `${saudacao(d.nome)} ${d.quemConvidou} liberou o seu acesso ao portal do cliente ${d.clienteNome}.\n` +
    `Crie a sua senha por este link (vale ${d.validadeHoras} horas): ${d.link}`;
}
