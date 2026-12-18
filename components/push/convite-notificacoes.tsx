"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Dica } from "@/components/ui/dica";
import { ativarNesteAparelho, estadoDoAparelho } from "@/lib/push";

const AJUDA = "Comentário do técnico, chamado do portal e pedido do cliente chegam mesmo com o Frivo fechado. Os tipos ficam em Meu perfil › Notificações.";

const CHAVE_ADIADO = "frivo:push-convite-adiado";
const ADIAR_DIAS = 14;

/**
 * HOTFIX push: o escritório não tinha NENHUM aparelho inscrito, então comentário do técnico e chamado do portal não
 * chegavam a ninguém. No painel, quem ainda não ativou neste computador vê o convite (uma linha; "Agora não" esconde
 * por 14 dias). Ativado, bloqueado, sem suporte ou push desligado no servidor: não aparece.
 */
export function ConviteNotificacoes() {
  const [chave, setChave] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [ativando, setAtivando] = useState(false);
  const [feito, setFeito] = useState(false);

  useEffect(() => {
    let adiado = 0;
    try { adiado = Number(localStorage.getItem(CHAVE_ADIADO) ?? 0); } catch { /* sem armazenamento: mostra */ }
    if (adiado && Date.now() - adiado < ADIAR_DIAS * 86_400_000) return;
    void estadoDoAparelho().then((e) => { if (e.situacao === "inativo") setChave(e.chave); }).catch(() => null);
  }, []);

  if (feito) return <p className="text-[13px] text-ok-texto bg-ok-claro rounded-md px-4 py-2 text-center" role="status" data-convite-push-ok>Notificações ativadas neste computador.</p>;
  if (!chave) return null;

  async function ativar() {
    setAtivando(true); setErro(null);
    const e = await ativarNesteAparelho(chave!);
    setAtivando(false);
    if (e) setErro(e); else setFeito(true);
  }
  function adiar() {
    try { localStorage.setItem(CHAVE_ADIADO, String(Date.now())); } catch { /* ok */ }
    setChave(null);
  }

  // 18/12 (Visão geral): uma faixa fina no topo do painel, como o aviso do alto do Conta Azul, e não um cartão
  return (
    <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 bg-acento-claro rounded-md px-4 py-1.5 text-[13px] text-center" data-convite-push>
      {/* DSH-07: a explicação vai para o (i); fica o título e o atalho para escolher os tipos */}
      <span className="font-medium text-ink inline-flex items-center gap-1">Receba os avisos neste computador <Dica texto={AJUDA} rotulo="Avisos neste computador" /></span>
      <Link href="/perfil?aba=notificacoes" className="text-ink-muted underline" data-convite-push-tipos>Escolher os tipos de aviso</Link>
      <span className="inline-flex gap-1.5">
        <Button size="sm" onClick={ativar} loading={ativando} data-convite-push-ativar>Ativar</Button>
        <Button size="sm" variant="ghost" onClick={adiar} data-convite-push-adiar>Agora não</Button>
      </span>
      {erro && <p role="alert" className="basis-full text-atrasado-texto" data-convite-push-erro>{erro}</p>}
    </div>
  );
}
