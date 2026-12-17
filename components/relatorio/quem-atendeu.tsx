/**
 * "Quem atendeu" no relatório da atividade (anotação 07/12): foto de perfil, nome e função de cada técnico presente
 * (regras em lib/relatorio-os/quem-atendeu). Sem foto no cadastro, as iniciais; com a seção desligada, só os nomes.
 */
import { AvatarTecnico } from "@/components/ui/avatar-tecnico";
import { ROTULO_QUEM_ATENDEU, type PessoaQueAtendeu } from "@/lib/relatorio-os/quem-atendeu";

/** Diâmetro da foto em pixels: o rosto reconhecível na tela e na impressão */
const TAMANHO_FOTO = 48;

export function QuemAtendeu({ pessoas, equipe, comFoto, fotos, fotoEquipe = null }: {
  pessoas: PessoaQueAtendeu[];
  /** O nome da equipe ("Equipe Norte"), quando a atividade foi de uma equipe */
  equipe: string | null;
  comFoto: boolean;
  /** A URL da foto de perfil de cada técnico que tem uma (a rota de foto do link) */
  fotos: Record<string, string>;
  /** 17/12: a URL da foto da equipe, quando ela tem uma (ao lado do nome da equipe) */
  fotoEquipe?: string | null;
}) {
  if (!pessoas.length) return null;
  return (
    <div className="mb-3" data-quem-atendeu>
      <p className="text-xs text-ink-muted mb-2 flex items-center gap-2" data-equipe-nome={equipe ?? undefined}>
        {comFoto && equipe && fotoEquipe && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={fotoEquipe} alt="" width={24} height={24} className="w-6 h-6 rounded-full object-cover border border-surface-border shrink-0" data-foto-equipe-relatorio />
        )}
        {equipe ?? ROTULO_QUEM_ATENDEU}
      </p>
      <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {pessoas.map((p) => (
          <li key={p.tecnicoId} className="flex items-center gap-3 min-w-0" style={{ breakInside: "avoid" }} data-pessoa={p.tecnicoId}>
            {comFoto && (
              <AvatarTecnico nome={p.nome} fotoUrl={fotos[p.tecnicoId] ?? null} size={TAMANHO_FOTO} className="border-surface-border" />
            )}
            <div className="min-w-0">
              <p className="text-sm font-medium text-ink truncate" data-pessoa-nome>{p.nome}</p>
              {p.funcao && <p className="text-xs text-ink-muted truncate" data-pessoa-funcao>{p.funcao}</p>}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
