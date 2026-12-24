import { SemPermissao } from "@/components/ui/sem-dado";

/** Sem a permissão do contato para a seção: o mesmo estado vazio das telas do portal */
export function SemAcesso() {
  return (
    <div className="bg-white rounded-card border border-surface-border shadow-card" data-sem-acesso>
      <SemPermissao oque="esta seção" onde="portal" />
    </div>
  );
}
