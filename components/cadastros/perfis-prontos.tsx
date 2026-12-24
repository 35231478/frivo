"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { toast } from "@/components/ui/avisos";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { salvarCadastro } from "@/components/cadastros/cadastro-padrao";
import { permissoesExcedentes } from "@/lib/permissoes";
import { faltando, perfisPadrao, type PerfilPadrao } from "@/lib/empresa/padroes";

/**
 * "Adicionar perfil pronto" (Configurações › Perfis de acesso): os perfis da empresa nova que esta ainda não tem, pelo
 * nome (inativo também conta). Cria um perfil NOVO pela rota genérica, com as travas de sempre; os que existem não mudam.
 * Fora da lista o que passa do acesso de quem está na tela: o servidor recusaria.
 */
export function PerfisProntos({ aberto, onFechar, onCriado }: { aberto: boolean; onFechar: () => void; onCriado: () => void }) {
  const { permissoes, role } = usePermissoes();
  const [lista, setLista] = useState<PerfilPadrao[] | null>(null);
  // O corte pelo acesso fica fora da busca: a sessão atualizada não recarrega a janela aberta
  const faltam = lista?.filter((p) => !permissoesExcedentes(permissoes, p.permissoes, role).length);
  const [erro, setErro] = useState("");
  const [criando, setCriando] = useState<string | null>(null);

  useEffect(() => {
    if (!aberto) return;
    let vale = true;
    setLista(null); setErro("");
    fetch("/api/cadastros/perfis-acesso?ativo=todos", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((perfis: { nome: string }[]) => { if (vale) setLista(faltando(perfisPadrao(), perfis)); })
      .catch(() => { if (vale) setErro("Não foi possível carregar os perfis. Tente de novo."); });
    return () => { vale = false; };
  }, [aberto]);

  async function adicionar(p: PerfilPadrao) {
    if (criando) return;
    setCriando(p.nome); setErro("");
    try {
      const r = await salvarCadastro("perfis-acesso", null, { nome: p.nome, tipo: p.tipo, cor: p.cor, descricao: p.descricao, permissoes: p.permissoes });
      if (!r.ok) { setErro(r.erro); return; }
      toast(`Perfil "${p.nome}" adicionado.`);
      setLista((antes) => antes?.filter((x) => x.nome !== p.nome) ?? null);
      onCriado();
    } finally { setCriando(null); }
  }

  return (
    <Modal aberto={aberto} onFechar={onFechar} titulo="Adicionar perfil pronto">
      <div className="space-y-3" data-perfis-prontos>
        {erro && <p role="alert" className="text-sm text-atrasado-texto">{erro}</p>}
        {!faltam && !erro && <p className="text-sm text-ink-muted" role="status">Carregando…</p>}
        {faltam?.length === 0 && <p className="text-sm text-ink-muted" data-sem-perfil-pronto>Nenhum perfil pronto a adicionar.</p>}
        {!!faltam?.length && (
          <ul className="divide-y divide-surface-border">
            {faltam.map((p) => (
              <li key={p.nome} className="flex items-center gap-3 py-3" data-perfil-pronto={p.nome}>
                <span className="h-3 w-3 shrink-0 rounded-full" style={{ backgroundColor: p.cor }} aria-hidden />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-ink">{p.nome}</p>
                  <p className="text-xs text-ink-muted">{p.descricao}</p>
                </div>
                <Button type="button" size="sm" variant="secondary" className="shrink-0" loading={criando === p.nome} disabled={!!criando} onClick={() => void adicionar(p)}
                  aria-label={`Adicionar o perfil ${p.nome}`} data-adicionar-perfil={p.nome}>Adicionar</Button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Modal>
  );
}
