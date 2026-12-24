import Link from "next/link";
import { AvatarTecnico } from "@/components/ui/avatar-tecnico";
import { Painel } from "@/components/dashboard/ui";
import { PrimeiraVez } from "@/components/ui/sem-dado";
import { resumoDoHorario, type HorarioDaPessoa } from "@/lib/operacao/horarios-equipe";

/** Atividades do dia › Equipe (celular): de cada um, a jornada, a hora em que começou, onde está e quanto concluiu */
export function HorariosDaEquipe({ pessoas }: { pessoas: (HorarioDaPessoa & { foto: string | null })[] }) {
  return (
    <Painel id="horarios-equipe" titulo="Horários da equipe">
      {!pessoas.length ? <PrimeiraVez compacto frase="Nenhum colaborador de campo ativo." /> : (
        <ul className="divide-y divide-surface-linha" data-horarios-equipe>
          {pessoas.map((p) => (
            <li key={p.id} className="flex items-start gap-3 py-3" data-horario-pessoa={p.id}>
              <AvatarTecnico nome={p.nome} fotoUrl={p.foto} size={36} />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-ink break-words">{p.nome}</p>
                <p className="text-sm text-ink-muted" data-resumo-horario>{resumoDoHorario(p)}</p>
                {p.jornada && <p className="text-xs text-ink-muted" data-jornada>{p.jornada}</p>}
                {p.agora && (
                  <Link href={`/ordens/${p.agora.osId}`} className="min-h-11 inline-flex items-center text-sm font-medium text-acento" data-agora-os>
                    {p.agora.numero} · {p.agora.cliente}{p.agora.desde ? `, desde ${p.agora.desde}` : ""}
                  </Link>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </Painel>
  );
}
