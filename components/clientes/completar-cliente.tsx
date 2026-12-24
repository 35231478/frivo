"use client";

import { useState } from "react";
import { usePodeCriar as usePodeNoCadastro, CadastroRapidoModal } from "@/components/ui/select-cadastro-rapido";
import { CLIENTE } from "@/components/cadastro-rapido/definicoes";
import { toast } from "@/components/ui/avisos";

/**
 * O cliente da pendência que se resolve em "Completar cadastro" (documento e endereço); null = segue o link da pendência
 * (a inscrição estadual fica no cadastro completo).
 */
export const clienteDaPendencia = (p: { area?: string; texto: string; link?: string | null }): string | null =>
  p.area === "tomador" && !/inscrição estadual/i.test(p.texto) ? (/^\/clientes\/([^/]+)\/editar$/.exec(p.link ?? "")?.[1] ?? null) : null;

/**
 * "Completar cadastro": o CPF/CNPJ e o endereço que a nota fiscal e o boleto exigem, preenchidos sem sair da emissão
 * (decisão do Edione, 22/12: o cliente pode nascer sem documento). Grava no cadastro do cliente; sem a permissão
 * Clientes › Editar, a frase diz a quem pedir.
 */
export function CompletarCliente({ clienteId, aoSalvar, className }: { clienteId: string; aoSalvar: () => void; className?: string }) {
  const pode = usePodeNoCadastro(CLIENTE.permissaoEditar);
  const [valores, setValores] = useState<Record<string, string> | null>(null);
  const [abrindo, setAbrindo] = useState(false);

  async function abrir() {
    setAbrindo(true);
    try { setValores(await CLIENTE.valoresParaCompletar(clienteId)); }
    catch (e) { toast(e instanceof Error && e.message ? e.message : "Não foi possível carregar o cliente. Tente de novo.", "erro"); }
    finally { setAbrindo(false); }
  }

  if (!pode) return <span className="text-xs text-ink-muted" data-completar-sem-permissao>Exige a permissão Clientes › Editar.</span>;
  return (
    <>
      <button type="button" onClick={() => void abrir()} disabled={abrindo} data-completar-cadastro
        className={className ?? "inline-flex items-center min-h-[44px] sm:min-h-0 text-sm font-medium text-acento hover:text-acento-hover disabled:opacity-60"}>
        Completar cadastro do cliente
      </button>
      <CadastroRapidoModal
        aberto={!!valores} onFechar={() => setValores(null)} titulo="Completar cadastro do cliente" rotuloSalvar="Salvar"
        campos={CLIENTE.camposCompletar} valoresIniciais={valores ?? undefined}
        criar={async (v) => CLIENTE.opcao(await CLIENTE.completar(clienteId, v))}
        onCriado={() => { setValores(null); toast("Cliente atualizado.", "sucesso"); aoSalvar(); }}
      />
    </>
  );
}
