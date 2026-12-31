import type { Metadata } from "next";
import { headers } from "next/headers";
import { AlertCircle } from "lucide-react";
import { TopoDaEmpresa } from "@/components/portal/topo-da-empresa";
import { DocumentoDoLink } from "@/components/assinatura/documento-link";
import { ErroDocumento, MSG_LINK_DOCUMENTO, empresaDoLink } from "@/lib/documentos/documentos-server";
import { conferirBloqueio, ipDaRequisicao, registrarTentativa } from "@/lib/acesso/limite";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Documento para assinar", robots: { index: false, follow: false } };

/**
 * O link para assinar um documento do colaborador, sem login. A página só diz de qual empresa é: o título e o texto só
 * aparecem depois do CPF conferido no servidor.
 */
export default async function AssinarDocumentoPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const alvos = { ip: ipDaRequisicao(await headers()) };
  let empresa: { nome: string; logo: string | null } | null = null, recusa = MSG_LINK_DOCUMENTO;
  const bloqueio = await conferirBloqueio("DOCUMENTO_PUBLICO", alvos);
  if (bloqueio.bloqueado) recusa = `Muitas tentativas. Tente de novo em ${bloqueio.minutos} min.`;
  else {
    try { empresa = await empresaDoLink(token); }
    catch (e) {
      if (!(e instanceof ErroDocumento)) throw e;
      await registrarTentativa("DOCUMENTO_PUBLICO", alvos);
    }
  }
  return (
    <div className="min-h-screen flex flex-col" data-pagina-assinar-documento={empresa ? "ABERTO" : "RECUSADO"}>
      <header className="bg-white border-b border-surface-border py-4 px-4">
        <div className="max-w-2xl mx-auto">{empresa && <TopoDaEmpresa empresaNome={empresa.nome} logo={empresa.logo} />}</div>
      </header>
      <main className="flex-1 py-5 px-3 sm:px-4">
        <div className="max-w-2xl mx-auto">
          {empresa ? <DocumentoDoLink token={token} /> : (
            <section className="bg-white rounded-card shadow-card p-6 text-center space-y-3">
              <div className="mx-auto w-12 h-12 rounded-full bg-atencao-claro flex items-center justify-center"><AlertCircle className="w-6 h-6 text-atencao-texto" aria-hidden /></div>
              <h1 className="font-display text-xl font-bold text-ink">Link indisponível</h1>
              <p className="text-sm text-ink-muted">{recusa}</p>
            </section>
          )}
        </div>
      </main>
    </div>
  );
}
