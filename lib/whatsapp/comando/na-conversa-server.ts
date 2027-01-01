/**
 * COMANDO PELO WHATSAPP: a regra de ./cartao com o que só o banco sabe. Usada ao montar o cartão, ao tocar em Confirmar e,
 * por último, dentro da rota de ações: um pedido vindo da conversa que passe daqui não grava.
 */
import type { ConteudoProposta } from "@/lib/ia/acoes-token";
import type { PassoFechar } from "@/lib/ia/fechar-os";
import { configDoEnvio } from "@/lib/relatorio-envio/server";
import { confirmaNaConversa } from "./cartao";

/** O relatório que sai sozinho ao concluir é mensagem ao cliente. Vale a configuração de agora, não a do preparo */
export async function regraDaConversa(c: ConteudoProposta): Promise<(passos?: PassoFechar[]) => boolean> {
  const automatico = c.tipo === "fechar_os" && (await configDoEnvio(c.empresaId)).modo === "AUTOMATICO";
  return (passos = []) => confirmaNaConversa(c, passos) && !(automatico && passos.includes("concluir"));
}
