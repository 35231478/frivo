"use client";

import { useEffect, useState } from "react";
import { toast } from "@/components/ui/avisos";
import { OpcoesTelaInicial, type OpcaoMostrada } from "@/components/inicio/opcoes-tela-inicial";
import { CHAVE_PREFERENCIA_INICIO, type ContextoInicio, type PreferenciaInicio } from "@/lib/inicio/tela-inicial";
import { ErroAoCarregar } from "@/components/ui/sem-dado";

/** O que GET/PUT /api/preferencias/inicio devolvem (lib/inicio/servidor › VisaoPreferenciaInicio) */
interface Visao {
  valor: PreferenciaInicio;
  contexto: ContextoInicio;
  opcoes: OpcaoMostrada[];
  padraoEmpresa: { id: string; rotulo: string };
}

const PADRAO = "padrao";

/** A resposta tem a forma esperada? (uma resposta torta — cache velho, outra rota — não pode quebrar o Perfil) */
const ehVisao = (v: unknown): v is Visao => {
  const x = v as Partial<Visao> | null;
  return !!x && typeof x === "object" && (x.contexto === "escritorio" || x.contexto === "campo")
    && !!x.valor && typeof x.valor === "object" && Array.isArray(x.opcoes) && !!x.padraoEmpresa?.rotulo;
};
const URL_PREF = `/api/preferencias/${CHAVE_PREFERENCIA_INICIO}`;

/**
 * "Tela inicial" da PRÓPRIA pessoa (Meu perfil › Preferências, e Perfil › Meus dados no app de campo): "Usar o
 * padrão da empresa" ou uma das telas que ela pode ver. O servidor diz o contexto (escritório ou app de campo, pelo
 * modo técnico) e as opções; a escolha grava na hora. Sem conexão, avisa e não muda nada.
 */
export function PreferenciaTelaInicial({ grande = false }: { grande?: boolean }) {
  const [visao, setVisao] = useState<Visao | null>(null);
  const [falhou, setFalhou] = useState(false);
  const [tentativa, setTentativa] = useState(0);
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    let vivo = true;
    fetch(URL_PREF).then((r) => (r.ok ? r.json() : Promise.reject())).then((v: unknown) => {
      if (!vivo) return;
      if (ehVisao(v)) setVisao(v); else setFalhou(true);
    }).catch(() => { if (vivo) setFalhou(true); });
    return () => { vivo = false; };
  }, [tentativa]);

  if (falhou) return <ErroAoCarregar compacto oque="a tela inicial" onTentar={() => { setFalhou(false); setTentativa((n) => n + 1); }} data-tela-inicial-indisponivel />;
  if (!visao) return <p className="text-sm text-ink-muted" data-tela-inicial-carregando>Carregando…</p>;

  const atual = visao.valor[visao.contexto] ?? PADRAO;
  const opcoes: OpcaoMostrada[] = [
    { id: PADRAO, rotulo: "Usar o padrão da empresa", descricao: `Hoje: ${visao.padraoEmpresa.rotulo}` },
    ...visao.opcoes,
  ];

  async function escolher(id: string) {
    if (!visao || id === atual || salvando) return;
    setSalvando(true);
    try {
      const r = await fetch(URL_PREF, {
        method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ [visao.contexto]: id === PADRAO ? null : id }),
      });
      const j = await r.json().catch(() => null);
      if (!r.ok || !ehVisao(j)) { toast(j?.erro ?? "Não foi possível salvar a tela inicial. Tente de novo.", "erro"); return; }
      setVisao(j);
      toast("Tela inicial salva. Vale a partir da próxima entrada.");
    } catch {
      toast("Sem conexão. Tente de novo.", "erro");
    } finally { setSalvando(false); }
  }

  return (
    <div data-preferencia-tela-inicial={visao.contexto}>
      <OpcoesTelaInicial
        id="minha" rotulo={visao.contexto === "campo" ? "O que abre primeiro no app" : "O que abre primeiro ao entrar"}
        opcoes={opcoes} valor={atual} onEscolher={escolher} desabilitado={salvando} grande={grande}
      />
    </div>
  );
}
