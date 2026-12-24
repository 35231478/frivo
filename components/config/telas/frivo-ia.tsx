import { auth } from "@/lib/auth";
import { PageHeader } from "@/components/ui/page-header";
import { mudancasDeAutonomia, usoIADoMes } from "@/lib/ia/uso-server";
import { formatarUsd } from "@/lib/ia/uso";
import { estadoDoLimite } from "@/lib/ia/limite-server";
import type { EstadoLimite } from "@/lib/ia/limite";
import { Dica } from "@/components/ui/dica";
import { cn } from "@/lib/utils";
import { formatarDataHora } from "@/lib/utils";
import { autonomiaDaEmpresa } from "@/lib/ia/autonomia-server";
import { NiveisAutonomia } from "@/components/ia/niveis-autonomia";
import { PrimeiraVez } from "@/components/ui/sem-dado";

const CARTAO = "bg-white rounded-card border border-surface-border";

function Numero({ rotulo, valor, detalhe }: { rotulo: string; valor: string; detalhe?: string }) {
  return (
    <div className={`${CARTAO} p-4`}>
      <p className="text-xs text-ink-muted">{rotulo}</p>
      <p className="mt-1 text-xl font-semibold text-ink tabular-nums">{valor}</p>
      {detalhe ? <p className="mt-0.5 text-xs text-ink-muted">{detalhe}</p> : null}
    </div>
  );
}

const COR_FASE = { livre: "bg-primary-600", aviso: "bg-atencao", acabou: "bg-atrasado" } as const;

/** Quanto do limite do mês já foi usado e quando recomeça */
function LimiteDoMes({ e }: { e: EstadoLimite }) {
  return (
    <div className={cn(CARTAO, "p-4")} data-limite-mes={e.fase}>
      <p className="flex items-center gap-1 text-xs text-ink-muted">Limite do mês
        <Dica rotulo="Limite do mês" texto="Ao atingir o limite, param as perguntas, a leitura de foto e PDF e os resumos. As telas, os cartões já preparados e o XML da nota seguem. Quem define o limite é o Frivo." />
      </p>
      <p className="mt-1 text-xl font-semibold text-ink tabular-nums">{e.pct}%</p>
      <div className="mt-1.5 h-1.5 rounded-full bg-surface-alt overflow-hidden" role="meter" aria-label="Limite do mês usado" aria-valuemin={0} aria-valuemax={100} aria-valuenow={e.pct}>
        <div className={cn("h-full rounded-full", COR_FASE[e.fase])} style={{ width: `${e.pct}%` }} />
      </div>
      <p className={cn("mt-1.5 text-xs", e.fase === "livre" ? "text-ink-muted" : "text-atencao-texto")}>
        {e.fase === "acabou" ? `Atingido. Volta em ${e.volta}` : `Recomeça em ${e.volta}`}
      </p>
    </div>
  );
}

/**
 * Configurações › Empresa › Frivo IA: os níveis de autonomia por tipo de ação (Fase 6) e o uso do mês desta empresa
 * (perguntas, custo, quem perguntou), lido de
 * `ia_uso`. O cartão só aparece com o módulo ligado e para "Configurações › Gerenciar" (lib/navegacao/configuracoes).
 */
export async function TelaFrivoIa() {
  const session = await auth();
  const empresaId = session!.user!.empresaId;
  const [uso, autonomia, mudancas, limite] = await Promise.all([
    usoIADoMes(empresaId), autonomiaDaEmpresa(empresaId), mudancasDeAutonomia(empresaId).catch(() => []), estadoDoLimite(empresaId).catch(() => null),
  ]);
  const erros = uso.comErro === 1 ? "1 sem resposta" : `${uso.comErro} sem resposta`;

  return (
    <div className="space-y-4" data-uso-ia>
      <PageHeader
        title="Frivo IA"
        description={`Uso em ${uso.rotulo}`}
        dica="Cada pergunta feita ao Frivo IA fica registrada com quem perguntou e o custo cobrado pela Anthropic, em dólar. O custo não é convertido para real porque a cotação seria uma estimativa."
        backHref="/configuracoes?aba=empresa"
      />

      <div className={cn("grid grid-cols-2 gap-3", limite ? "lg:grid-cols-4" : "sm:grid-cols-3")}>
        {limite && <LimiteDoMes e={limite} />}
        <Numero rotulo="Perguntas no mês" valor={String(uso.perguntas)} detalhe={uso.comErro > 0 ? erros : undefined} />
        <Numero rotulo="Custo no mês" valor={formatarUsd(uso.custoUsd)} />
        <Numero rotulo="Pessoas que perguntaram" valor={String(uso.pessoas)} />
      </div>

      <NiveisAutonomia inicial={autonomia.niveis} semTabela={autonomia.semTabela}
        mudancas={mudancas.map((m) => ({ texto: m.texto, detalhe: `${m.nome} · ${formatarDataHora(m.criadoEm)}` }))} />

      <section className={CARTAO} aria-label="Por pessoa">
        <h2 className="px-4 pt-4 pb-2 text-sm font-semibold text-ink">Por pessoa</h2>
        {uso.porUsuario.length === 0 ? (
          <p className="px-4 pb-4 text-sm text-ink-muted">Ninguém perguntou nada neste mês.</p>
        ) : (
          <table className="w-full text-sm" data-por-pessoa>
            <thead>
              <tr className="text-left text-xs text-ink-muted border-b border-surface-border">
                <th className="px-4 py-2 font-medium">Pessoa</th>
                <th className="px-4 py-2 font-medium text-right">Perguntas</th>
                <th className="px-4 py-2 font-medium text-right">Custo</th>
              </tr>
            </thead>
            <tbody>
              {uso.porUsuario.map((u) => (
                <tr key={u.usuarioId} className="border-b border-surface-border last:border-0">
                  <td className="px-4 py-2 text-ink">{u.nome}</td>
                  <td className="px-4 py-2 text-right tabular-nums">{u.perguntas}</td>
                  <td className="px-4 py-2 text-right tabular-nums">{formatarUsd(u.custoUsd)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section className={CARTAO} aria-label="Últimos meses">
        <h2 className="px-4 pt-4 pb-2 text-sm font-semibold text-ink">Últimos meses</h2>
        <table className="w-full text-sm" data-ultimos-meses>
          <thead>
            <tr className="text-left text-xs text-ink-muted border-b border-surface-border">
              <th className="px-4 py-2 font-medium">Mês</th>
              <th className="px-4 py-2 font-medium text-right">Perguntas</th>
              <th className="px-4 py-2 font-medium text-right">Custo</th>
            </tr>
          </thead>
          <tbody>
            {uso.meses.map((m) => (
              <tr key={m.inicio.toISOString()} className="border-b border-surface-border last:border-0">
                <td className="px-4 py-2 text-ink first-letter:uppercase">{m.rotulo}</td>
                <td className="px-4 py-2 text-right tabular-nums">{m.perguntas}</td>
                <td className="px-4 py-2 text-right tabular-nums">{formatarUsd(m.custoUsd)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className={CARTAO} aria-label="Últimas perguntas">
        <h2 className="px-4 pt-4 pb-2 text-sm font-semibold text-ink">Últimas perguntas do mês</h2>
        {uso.ultimas.length === 0 ? (
          <PrimeiraVez compacto frase="Nenhuma pergunta neste mês." />
        ) : (
          <ul className="divide-y divide-surface-border" data-ultimas-perguntas>
            {uso.ultimas.map((p, i) => (
              <li key={i} className="px-4 py-2.5">
                <p className="text-sm text-ink break-words">{p.pergunta}</p>
                <p className="mt-0.5 text-xs text-ink-muted">
                  {`${p.nome} · ${formatarDataHora(p.criadoEm)}`}
                  {p.sucesso ? null : <span className="ml-1.5 text-atrasado-texto">· sem resposta</span>}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
