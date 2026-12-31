import { exigirDonoDoFrivo } from "@/lib/empresa/guarda-dono";
import { conferirConexao } from "@/lib/assinatura/conexao";
import { responderAssinatura } from "@/lib/assinatura/rotas";

/** A ligação com o Asaas (área do dono do Frivo): ambiente, chave aceita, token do aviso e o último aviso recebido. */
export async function GET() {
  const g = await exigirDonoDoFrivo();
  if (g.erro) return g.erro;
  return responderAssinatura(() => conferirConexao());
}
