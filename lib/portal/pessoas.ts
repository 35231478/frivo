/**
 * Pessoas no portal (#607, item c): o texto do convite que o Administrador do cliente manda pelo WhatsApp (o mesmo
 * link do e-mail) e a busca da lista. Regras puras: a tela e os testes importam daqui.
 */
import { saudacao } from "@/lib/mensagens/saudacao";

export function mensagemDoConvite(d: { nome: string; quemConvidou: string; clienteNome: string; link: string; validadeHoras: number }): string {
  return `${saudacao(d.nome)} ${d.quemConvidou} liberou o acesso ao portal do cliente ${d.clienteNome}.\n` +
    `Crie a senha por este link (vale ${d.validadeHoras} horas): ${d.link}`;
}

const semAcento = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

/** "gloria" acha "Unidade Alto da Glória": sem acento e sem diferença de maiúscula; busca vazia acha tudo */
export const contemTexto = (texto: string, busca: string) => semAcento(texto).includes(semAcento(busca));

/** A busca de Pessoas: pelo nome, pelo e-mail ou por um dos locais dela */
export const combinaPessoa = (p: { nome: string; email?: string | null; locais: { nome: string }[] }, busca: string) =>
  [p.nome, p.email ?? "", ...p.locais.map((l) => l.nome)].some((t) => contemTexto(t, busca));
