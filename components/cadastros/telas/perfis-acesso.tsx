"use client";

import { useRef, useState } from "react";
import { Copy, Loader2 } from "lucide-react";
import { toast } from "@/components/ui/avisos";
import { CadastroPadrao, salvarCadastro } from "@/components/cadastros/cadastro-padrao";
import { EditorPerfil } from "@/components/cadastros/editores/editor-perfil";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { StatusPill } from "@/components/ui/status-pill";
import { TIPOS_PERFIL_LABEL } from "@/lib/permissoes";
import { plural } from "@/lib/texto/plural";

/**
 * O tipo da cópia: a do Contador continua Contador (somente leitura e no limite de contadores); antes virava
 * Personalizado com as permissões do Contador, sem a trava de leitura e fora da conta das vagas (caçada C-3).
 * As outras viram Personalizado, como sempre.
 */
export const tipoDaCopia = (tipo: string | null | undefined) => (tipo === "CONTADOR" ? "CONTADOR" : "PERSONALIZADO");

/** Perfis de acesso no padrão: inativar/reativar (nunca apaga), impacto antes de inativar, duplicar. */
export function PerfisAcessoTela({ titulo }: { titulo?: string }) {
  const { pode } = usePermissoes();
  const [erro, setErro] = useState("");
  const [duplicando, setDuplicando] = useState<string | null>(null);
  const gravando = useRef(false);
  return (
    <CadastroPadrao
      entidade="perfis-acesso"
      titulo={titulo}
      Editor={EditorPerfil}
      atualizar
      ajuda="Permissões de cada perfil. Inativar um perfil remove o acesso de quem o utiliza; os afetados são listados antes da confirmação."
      aviso={erro && <p role="alert" className="text-sm text-atrasado-texto">{erro}</p>}
      celula={(col, p) => {
        if (col === "nome") return (
          // Sem quebra: a bola da cor e o nome ficam sempre na mesma linha
          <span className="flex min-w-0 items-center gap-2">
            <span className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: p.cor }} />
            <span className="min-w-0 font-medium sm:truncate" title={p.nome}>{p.nome}</span>
            {p.padraoSistema && <span className="shrink-0 text-[10px] font-semibold bg-surface-alt text-ink-muted px-2 py-0.5 rounded-full">Padrão</span>}
          </span>
        );
        if (col === "tipo") return TIPOS_PERFIL_LABEL[p.tipo] ?? p.tipo;
        if (col === "descricao") return p.descricao ? <span className="block truncate" title={p.descricao}>{p.descricao}</span> : "—";
        if (col === "situacao") return (
          <StatusPill tom={p.ativo ? "ok" : "previsto"} tamanho="sm" data-situacao-perfil={p.ativo ? "ativo" : "inativo"}>{p.ativo ? "Ativo" : "Inativo"}</StatusPill>
        );
        if (col === "uso") {
          const u = p._count?.usuarios ?? 0, c = p._count?.colaboradores ?? 0;
          // VO-23: o plural escrito, e só o que não é zero (cabe na coluna do painel em 1440)
          const partes = [u ? plural(u, "usuário", "usuários") : null, c ? plural(c, "colaborador", "colaboradores") : null].filter(Boolean);
          return partes.length ? partes.join(" · ") : "—";
        }
        return undefined;
      }}
      acoesLinha={(p, recarregar) => pode("configuracoes", "gerenciar") && (
        <button
          type="button" title={`Duplicar ${p.nome}`} aria-label={`Duplicar ${p.nome}`}
          className="p-1.5 text-ink-muted hover:text-primary-600 hover:bg-primary-50 rounded disabled:opacity-50 disabled:pointer-events-none"
          // Travado enquanto grava (o clique duplo criava duas cópias); a trava em ref vale já no segundo clique
          disabled={duplicando !== null} aria-busy={duplicando === p.id || undefined} data-duplicar-perfil={p.id}
          onClick={async () => {
            if (gravando.current) return;
            gravando.current = true; setDuplicando(p.id); setErro("");
            try {
              const r = await salvarCadastro("perfis-acesso", null, { nome: `${p.nome} (cópia)`, tipo: tipoDaCopia(p.tipo), cor: p.cor, descricao: p.descricao ?? "", permissoes: p.permissoes ?? {} });
              if (r.ok) { toast(`Perfil duplicado: "${p.nome} (cópia)".`); recarregar(); } else setErro(r.erro);
            } finally { gravando.current = false; setDuplicando(null); }
          }}
        >
          {duplicando === p.id ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden /> : <Copy className="w-4 h-4" />}
        </button>
      )}
    />
  );
}
