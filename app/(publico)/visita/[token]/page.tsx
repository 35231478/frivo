import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CalendarCheck, CalendarClock, CalendarX, Mail, Phone } from "lucide-react";
import { AvisoDoLink } from "@/components/public/aviso-do-link";
import { ResultadoDaResposta } from "@/components/public/atualizar-pagina";
import { TopoDaEmpresa } from "@/components/portal/topo-da-empresa";
import { ResponderVisita } from "@/components/visitas/responder-visita";
import { empresaDoLink } from "@/lib/publico/empresa-do-link";
import { paginaDoLink } from "@/lib/publico/limite-do-link-server";
import { metadataDaEmpresa } from "@/lib/publico/previa-server";
import { linkTelefone } from "@/lib/tecnico/topo-os";
import { formatarTelefone } from "@/lib/utils";
import { caminhoDaConfirmacao, diaPorExtenso, periodoDaVisita, textoDoEstado, textoDosIndicados } from "@/lib/visitas/confirmacao";
import { pedidoDoLink } from "@/lib/visitas/confirmacao-server";

export const dynamic = "force-dynamic";

/** A prévia do link: a empresa e "Confirmação da visita". Nada da visita nem do cliente */
export async function generateMetadata({ params }: { params: Promise<{ token: string }> }): Promise<Metadata> {
  const { token } = await params;
  const lido = await pedidoDoLink(token);
  return metadataDaEmpresa(lido?.pedido.empresaId, { titulo: "Confirmação da visita", caminho: caminhoDaConfirmacao(encodeURIComponent(token)) });
}

/**
 * O link do pedido de confirmação da visita, sem login: empresa, serviço, local, dia e período, e os dois botões. Abrir
 * não confirma nada (o antivírus do provedor de e-mail abre os links); só o botão. Remarcada, cancelada ou com a hora
 * passada, a página diz isso e mostra com quem falar.
 */
async function VisitaPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const lido = await pedidoDoLink(token);
  if (!lido) notFound();
  const { pedido: p, estado, servico, local } = lido;
  const empresa = await empresaDoLink(p.empresaId);
  if (!empresa) notFound();
  if (estado !== "ABERTO" && estado !== "CONFIRMADA" && estado !== "OUTRO_DIA") {
    const Icone = estado === "CANCELADA" ? CalendarX : CalendarClock;
    return <AvisoDoLink icone={<Icone className="w-12 h-12 text-ink-subtle mb-4" aria-hidden />} {...textoDoEstado(estado, empresa.nome)} empresa={empresa} data-visita-sem-resposta />;
  }
  const dias = textoDosIndicados({ dias: p.diasIndicados, periodo: p.periodoIndicado });
  const tel = linkTelefone(empresa.telefone);
  const dados = [["Serviço", servico], ["Local", local], ["Dia", diaPorExtenso(p.dataAgendada)], ["Período", periodoDaVisita(p.dataAgendada, p.semHorario)]] as const;
  return (
    <div className="min-h-screen flex flex-col" data-pagina-visita={estado}>
      <header className="bg-white border-b border-surface-border py-4 px-6">
        <div className="max-w-xl mx-auto"><TopoDaEmpresa empresaNome={empresa.nome} logo={empresa.logo} /></div>
      </header>
      <main className="flex-1 py-6 px-3 sm:px-4">
        <div className="max-w-xl mx-auto space-y-4">
          {estado !== "ABERTO" && (
            <ResultadoDaResposta className={`rounded-card border p-4 text-sm ${estado === "CONFIRMADA" ? "border-ok/30 bg-ok-claro text-ok-texto" : "border-acento/30 bg-acento-claro text-ink"}`} data-visita-respondida={estado}>
              <p className="flex items-center gap-2 font-semibold">
                {estado === "CONFIRMADA" ? <CalendarCheck className="h-5 w-5 shrink-0" aria-hidden /> : <CalendarClock className="h-5 w-5 shrink-0 text-acento" aria-hidden />}
                {estado === "CONFIRMADA" ? "Visita confirmada." : "Pedido de outro dia enviado."}
              </p>
              {estado === "OUTRO_DIA" && <p className="mt-1">{dias ? `Dias indicados: ${dias}. ` : ""}A nova data será combinada por {empresa.nome}.</p>}
            </ResultadoDaResposta>
          )}
          <section className="bg-white rounded-card shadow-card p-5 sm:p-6 space-y-4">
            <h1 className="text-xl font-bold text-ink">Confirmação da visita</h1>
            <dl className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2" data-dados-da-visita>
              {dados.map(([rotulo, valor]) => valor && (
                <div key={rotulo} className="min-w-0">
                  <dt className="text-xs text-ink-muted">{rotulo}</dt>
                  <dd className="font-semibold text-ink break-words first-letter:uppercase">{valor}</dd>
                </div>
              ))}
            </dl>
            {estado === "ABERTO" && <ResponderVisita token={token} />}
          </section>
          {(tel || empresa.email) && (
            <p className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-sm text-ink-muted" data-contato-da-empresa>
              {tel && <a href={tel} className="inline-flex min-h-[44px] items-center gap-1.5 hover:text-ink"><Phone className="h-4 w-4" aria-hidden /> {formatarTelefone(empresa.telefone!)}</a>}
              {empresa.email && <a href={`mailto:${empresa.email}`} className="inline-flex min-h-[44px] items-center gap-1.5 break-all hover:text-ink"><Mail className="h-4 w-4 shrink-0" aria-hidden /> {empresa.email}</a>}
            </p>
          )}
        </div>
      </main>
    </div>
  );
}

export default paginaDoLink(VisitaPage);
