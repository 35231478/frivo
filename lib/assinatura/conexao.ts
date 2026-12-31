/**
 * A conferência da ligação com o Asaas, para o dono do Frivo (Admin › Assinaturas): o ambiente, se o Asaas aceita a
 * chave, se o token do aviso existe e quando chegou o último aviso. Só leitura: um GET que não cria nada. A chave e o
 * token nunca saem daqui, nem um pedaço deles.
 */
import { prisma } from "@/lib/prisma";
import { ErroAsaas, ambienteDaApi, ambienteDaChave, gatewayAsaas, modoAsaas, type AmbienteAsaas, type ModoAsaas } from "@/lib/assinatura/asaas";

export interface ConexaoAsaas {
  modo: ModoAsaas;
  /** null = sem a chave (desligado ou simulação). */
  ambiente: AmbienteAsaas | null;
  /** O que impede de cobrar ou de liberar na hora; vazio = tudo certo. */
  problemas: string[];
  /** Quando chegou o último aviso do Asaas (ISO); null = nenhum ainda. */
  ultimoAviso: string | null;
}

const NOME: Record<AmbienteAsaas, string> = { producao: "produção", teste: "teste" };

export async function conferirConexao(env: NodeJS.ProcessEnv = process.env): Promise<ConexaoAsaas> {
  const modo = modoAsaas(env);
  const gw = gatewayAsaas(env);
  if (!gw || gw.modo !== "real") return { modo, ambiente: null, problemas: [], ultimoAviso: null };
  const ambiente = ambienteDaApi(env);
  const daChave = ambienteDaChave(env);
  const problemas: string[] = [];
  const [ultimo, falha] = await Promise.all([
    // sem-empresa: os avisos do Asaas são do Frivo; só a data do último sai daqui, e só para o dono
    prisma.avisoAsaas.findFirst({ orderBy: { recebidoEm: "desc" }, select: { recebidoEm: true } }),
    gw.conferirChave().then(() => null, (e: unknown) => e),
  ]);
  if (daChave && daChave !== ambiente) problemas.push(`A chave é de ${NOME[daChave]} e o ambiente é de ${NOME[ambiente]}. Confira ASAAS_AMBIENTE na Vercel.`);
  else if (falha instanceof ErroAsaas && falha.chaveRecusada) problemas.push("O Asaas não aceitou a chave. Confira ASAAS_API_KEY na Vercel.");
  else if (falha) problemas.push("O Asaas não respondeu. Atualize a página em alguns minutos.");
  if (!env.ASAAS_WEBHOOK_TOKEN?.trim()) problemas.push("Falta o código do aviso: o pagamento não libera na hora. Cadastre ASAAS_WEBHOOK_TOKEN na Vercel.");
  return { modo, ambiente, problemas, ultimoAviso: ultimo?.recebidoEm.toISOString() ?? null };
}
