import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { pode } from "@/lib/permissoes";
import { emailConfigAtiva } from "@/lib/email";
import { configDaAssinatura } from "@/lib/assinatura-reforcada/prova-server";
import { opcoesDoLote } from "@/lib/documentos/lote-server";
import { PageHeader } from "@/components/ui/page-header";
import { ProtegerSaida } from "@/components/ui/proteger-saida";
import { NovoLote } from "@/components/documentos-em-lote/novo-lote";

export const metadata: Metadata = { title: "Novo envio em lote" };

/** NOVO ENVIO EM LOTE. A tela leva os modelos e os colaboradores ativos; quem recebe é decidido no servidor. */
export default async function NovoLotePage() {
  const { user } = await exigirModuloNaPagina("documentos"); // Loja de Módulos: desligado, redireciona e explica
  if (!pode(user.permissoes, "documentos", "criar", user.role)) redirect("/sem-permissao");
  const [{ reforcada }, opcoes, emailAtivo] = await Promise.all([configDaAssinatura(user.empresaId), opcoesDoLote(user.empresaId, pode(user.permissoes, "documentos", "disciplinar", user.role)), emailConfigAtiva(user.empresaId)]);
  return (
    <div>
      <PageHeader title="Novo envio" backHref="/documentos-em-lote" dica="Cada colaborador recebe o próprio documento, com os dados do cadastro. Quem não tem os dados que o modelo usa fica de fora." />
      {reforcada ? <ProtegerSaida><NovoLote {...opcoes} emailAtivo={emailAtivo} /></ProtegerSaida> : (
        <div className="bg-atencao-claro border border-atencao/20 text-atencao-texto text-sm rounded-lg px-4 py-3" data-sem-reforcada>
          A assinatura à distância está desligada. {pode(user.permissoes, "admissao", "gerenciar", user.role)
            ? <Link href="/configuracoes/admissao" className="font-semibold underline">Ligar a assinatura reforçada</Link>
            : "Quem cuida da Admissão digital liga a assinatura reforçada em Configurações."}
        </div>
      )}
    </div>
  );
}
