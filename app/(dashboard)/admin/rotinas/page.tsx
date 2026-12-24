import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { exigirSessao } from "@/lib/acesso/exigir-sessao";
import { ehDonoDoFrivo } from "@/lib/anotacoes/dono";
import { PageHeader } from "@/components/ui/page-header";
import { painelDasRotinas, type LinhaRotina } from "@/lib/rotinas/servidor";
import { cn, formatarDataHora } from "@/lib/utils";

export const metadata: Metadata = { title: "Rotinas" };
export const dynamic = "force-dynamic";

const SITUACAO: Record<string, { texto: string; classe: string }> = {
  OK: { texto: "Concluída", classe: "text-ok-texto" },
  FALHOU: { texto: "Com falha", classe: "text-atrasado-texto" },
  PULADA: { texto: "Pulada", classe: "text-atencao-texto" },
  INTERROMPIDA: { texto: "Interrompida", classe: "text-atrasado-texto" },
  RODANDO: { texto: "Rodando", classe: "text-ink-muted" },
};

const duracao = (ms: number | null) => (ms === null ? "" : ms < 1000 ? `${ms} ms` : ms < 60_000 ? `${Math.round(ms / 1000)} s` : `${Math.round(ms / 60_000)} min`);

/**
 * Área do dono do Frivo: cada rotina automática e cada aviso que chega de fora, com a última rodada e o que
 * falhou nos últimos 7 dias, por empresa. Só leitura (docs/rotinas/README.md).
 */
export default async function RotinasAdminPage() {
  const session = await exigirSessao();
  if (!ehDonoDoFrivo(session.user)) redirect("/sem-permissao");
  const linhas = await painelDasRotinas();
  const comFalha = linhas.filter((l) => l.falhas.length).length;
  const comFalta = linhas.filter((l) => l.falta).length;
  return (
    <div className="space-y-4">
      <PageHeader
        title="Rotinas"
        description={`${comFalta ? `${comFalta} ${comFalta === 1 ? "rotina parada" : "rotinas paradas"}. ` : ""}${comFalha ? `${comFalha} ${comFalha === 1 ? "rotina com falha" : "rotinas com falha"} nos últimos 7 dias.` : comFalta ? "" : "Nenhuma falha nos últimos 7 dias."}`.trim()}
        backHref="/admin/empresas"
      />
      <div className="overflow-x-auto rounded-lg border border-surface-border bg-white">
        <table className="w-full min-w-[1100px] text-sm" data-tabela="rotinas">
          <thead className="bg-surface-alt text-left text-xs text-ink-muted">
            <tr>
              <th className="px-3 py-2 font-medium w-[230px]">Rotina</th>
              <th className="px-3 py-2 font-medium w-[110px]">Horário</th>
              <th className="px-3 py-2 font-medium w-[230px]">Última vez</th>
              <th className="px-3 py-2 font-medium w-[230px]">O que fez</th>
              <th className="px-3 py-2 font-medium">Falhas (7 dias)</th>
            </tr>
          </thead>
          <tbody>
            {linhas.map((l) => <Linha key={l.id} l={l} />)}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Linha({ l }: { l: LinhaRotina }) {
  const s = l.ultima ? SITUACAO[l.ultima.situacao] ?? { texto: l.ultima.situacao, classe: "" } : null;
  return (
    <tr className="border-t border-surface-linha align-top" data-rotina={l.id}>
      <td className="px-3 py-2">
        <div className="font-medium text-ink">{l.nome}</div>
        {l.observacao && <div className="text-xs text-ink-muted">{l.observacao}</div>}
      </td>
      <td className="px-3 py-2 text-ink-muted">{l.origem === "AVISO" ? "Quando chega" : l.horario ?? "Agendador externo"}</td>
      <td className="px-3 py-2">
        {l.ultima && s ? (
          <>
            <div className={cn("font-medium", s.classe)}>{s.texto}</div>
            <div className="text-xs text-ink-muted">
              {formatarDataHora(l.ultima.quando)}{l.ultima.duracaoMs !== null ? ` · ${duracao(l.ultima.duracaoMs)}` : ""}
            </div>
            {l.ultima.erro && <div className={cn("mt-1 text-xs break-words", l.ultima.situacao === "FALHOU" ? "text-atrasado-texto" : "text-ink-muted")}>{l.ultima.erro}</div>}
          </>
        ) : (
          <span className="text-ink-muted">Sem registro</span>
        )}
        {l.falta?.tipo === "NAO_RODOU" && <div className="mt-1 text-xs font-medium text-atrasado-texto">{l.falta.texto}</div>}
      </td>
      <td className="px-3 py-2 text-ink">{l.ultima?.fez ?? ""}</td>
      <td className="px-3 py-2">
        {l.falhas.length ? (
          <ul className="space-y-1">
            {l.falhas.slice(0, 8).map((f, i) => (
              <li key={i} className="text-xs">
                <span className="font-medium text-ink">{f.empresa}</span>
                <span className="text-ink-muted"> · {formatarDataHora(f.quando)}{f.vezes > 1 ? ` · ${f.vezes} seguidas` : ""}</span>
                {f.erro && <div className="text-ink-muted break-words">{f.erro}</div>}
              </li>
            ))}
            {l.falhas.length > 8 && <li className="text-xs text-ink-muted">Mais {l.falhas.length - 8}</li>}
          </ul>
        ) : (
          <span className="text-ink-muted">Nenhuma</span>
        )}
      </td>
    </tr>
  );
}
