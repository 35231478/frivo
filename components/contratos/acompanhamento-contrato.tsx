import { CalendarRange, FileBadge } from "lucide-react";
import { CronogramaDoPlano, CronogramaRecolhido } from "@/components/contratos/cronograma-recolhido";
import { formatarData } from "@/lib/utils";
import { PrimeiraVez } from "@/components/ui/sem-dado";
import { LinkSePode } from "@/components/ui/link-se-pode";

/** Até aqui, o cronograma de cada plano sai aberto */
const PLANOS_ABERTOS = 3;

export interface PlanoDoCronograma { id: string; nome: string; dataExpiracao: string; /** Publicar nesta mesma página relê o cronograma */ status?: string }

/**
 * O CRONOGRAMA do contrato, como no Field: os itens de cada plano ligado, com Novo item, Editar e Reagendar atividades
 * aqui mesmo para quem edita PMOC. É a peça da aba Cronograma do plano, não uma segunda tela: o que muda num lugar muda
 * no outro. As OS geradas ficam em Agendamentos, uma lista só.
 */
export function PainelCronograma({ planos }: { planos: PlanoDoCronograma[] }) {
  if (!planos.length) {
    return <PrimeiraVez compacto frase="Nenhum plano de manutenção ligado a este contrato." data-sem-cronograma />;
  }
  const abrir = (id: string) => (
    <LinkSePode semAcesso={null} href={`/pmoc/${id}?aba=cronograma`} className="btn-secondary min-h-[44px]" data-editar-cronograma={id}>
      <FileBadge className="w-4 h-4" aria-hidden /> Abrir o plano
    </LinkSePode>
  );
  if (planos.length > PLANOS_ABERTOS) return (
    <div className="space-y-2">{planos.map((p) => <CronogramaRecolhido key={p.id} {...p}>{abrir(p.id)}</CronogramaRecolhido>)}</div>
  );
  return (
    <>
      {planos.map((p) => (
        <section key={p.id} className="space-y-3" data-cronograma-plano={p.id}>
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <h3 className="flex items-center gap-1.5 text-sm font-semibold text-ink">
              <CalendarRange className="w-4 h-4 text-ink-muted" aria-hidden />{p.nome}
              <span className="font-normal text-ink-muted" data-cronograma-termina>· termina em {formatarData(p.dataExpiracao)}</span>
            </h3>
            {abrir(p.id)}
          </div>
          <CronogramaDoPlano key={`${p.status}-${p.dataExpiracao}`} id={p.id} dataExpiracao={p.dataExpiracao} />
        </section>
      ))}
    </>
  );
}
