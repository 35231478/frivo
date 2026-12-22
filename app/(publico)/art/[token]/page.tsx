import { numeroArt } from "@/lib/arts/rotulo";
import type { Metadata } from "next";
import { AlertCircle, Stamp } from "lucide-react";
import { TopoDaEmpresa } from "@/components/portal/topo-da-empresa";
import { ErroArt } from "@/lib/arts/art-server";
import { abrirLinkRenovacao } from "@/lib/arts/renovacao-server";
import { linhasRenovacao } from "@/lib/arts/art";
import { RenovacaoArtPublica } from "@/components/arts/renovacao-publica";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Renovação da ART", robots: { index: false, follow: false } };

/**
 * O LINK DA RENOVAÇÃO DA ART (anotações 01/12, D3): sem login, o responsável técnico vê os dados da ART que vence —
 * só a deste link — e manda a nova (PDF, número, início e término). Link que não serve diz o que aconteceu.
 */
export default async function RenovacaoArtPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  let dados: Awaited<ReturnType<typeof abrirLinkRenovacao>>["dados"] | null = null;
  let logo: string | null = null;
  let recusa: string | null = null;
  try { ({ dados, logo } = await abrirLinkRenovacao(token)); }
  catch (e) { recusa = e instanceof ErroArt ? e.message : "Não foi possível abrir o link. Tente de novo."; }

  return (
    <main className="mx-auto max-w-xl space-y-5 px-4 py-8" data-renovacao-art>
      {dados && <TopoDaEmpresa empresaNome={dados.empresaNome} logo={logo} />}
      {recusa || !dados ? (
        <div className="card flex items-start gap-3 p-5 text-sm" data-link-recusado>
          <AlertCircle className="h-5 w-5 shrink-0 text-atencao" />
          <p>{recusa}</p>
        </div>
      ) : (
        <>
          <div className="flex items-center gap-3">
            <div className="rounded-lg bg-surface-alt p-2"><Stamp className="h-5 w-5 text-ink-muted" /></div>
            <div>
              <h1 className="text-lg font-semibold text-ink">Renovação da ART {numeroArt(dados.artNumero)}</h1>
              <p className="text-sm text-ink-muted">{dados.empresaNome}{dados.artTermino ? ` · término ${dados.artTermino}` : ""}</p>
            </div>
          </div>
          {dados.aguardandoContrato && (
            <p className="rounded-lg border border-atencao/40 bg-atencao/10 p-3 text-sm" data-aguardando-contrato>
              <strong>Aguardando renovação do contrato.</strong> O escritório já foi avisado.
            </p>
          )}
          <dl className="card grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 p-4 text-sm" data-dados-renovacao>
            {linhasRenovacao(dados).map((l) => (
              <div key={l.rotulo} className="contents"><dt className="text-ink-muted">{l.rotulo}</dt><dd>{l.valor}</dd></div>
            ))}
          </dl>
          <RenovacaoArtPublica token={token} validade={dados.validadeLink} />
        </>
      )}
    </main>
  );
}
