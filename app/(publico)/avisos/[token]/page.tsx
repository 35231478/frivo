import { LinkIndisponivel } from "@/components/public/link-indisponivel";
import { TopoDaEmpresa } from "@/components/portal/topo-da-empresa";
import { AvisosPublico } from "@/components/public/avisos-publico";
import { getPortalBranding } from "@/lib/portal-server";
import { lerTokenDeAvisos } from "@/lib/mensagens/parar-link";
import { quemParou } from "@/lib/mensagens/parar-server";
import { TEXTO_GRUPO } from "@/lib/mensagens/parar";

export const dynamic = "force-dynamic";
export const metadata = { title: "Avisos por e-mail" };

/** "Parar de receber" do rodapé do e-mail. Abrir não desliga nada (o antivírus do provedor abre os links): só o botão */
export default async function PaginaAvisos({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const link = lerTokenDeAvisos(token);
  if (!link) return <LinkIndisponivel />;
  const [marca, parados] = await Promise.all([getPortalBranding(link.empresaId), quemParou(link.empresaId, link.grupo, link.emails)]);
  if (!marca.empresaNome) return <LinkIndisponivel />;
  const { nome, detalhe } = TEXTO_GRUPO[link.grupo];
  return (
    <div className="min-h-screen flex flex-col" data-pagina-avisos={link.grupo}>
      <header className="bg-white border-b border-surface-border py-4 px-6">
        <div className="max-w-xl mx-auto"><TopoDaEmpresa empresaNome={marca.empresaNome} logo={marca.logo} /></div>
      </header>
      <main className="flex-1 py-6 px-3 sm:px-4">
        <section className="max-w-xl mx-auto bg-white rounded-card shadow-card p-5 sm:p-6 space-y-4">
          <div>
            <h1 className="text-xl font-bold text-ink">{nome}</h1>
            <p className="text-sm text-ink-muted mt-1">{detalhe}</p>
          </div>
          <AvisosPublico token={token} inicial={link.emails.map((email) => ({ email, receber: !parados?.has(email) }))} />
          <p className="text-xs text-ink-muted border-t border-surface-linha pt-3" data-avisos-obrigatorios>
            Cobrança, nota fiscal, orçamento e relatório de serviço continuam chegando.
          </p>
        </section>
      </main>
    </div>
  );
}
