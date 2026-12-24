"use client";

import { useRouter } from "next/navigation";
import { VoltarAoPadrao } from "@/components/config/voltar-ao-padrao";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/avisos";
import { SomenteLeitura, erroDaResposta } from "@/components/config/permissao-config";
import { OpcoesTelaInicial } from "@/components/inicio/opcoes-tela-inicial";
import { OPCOES_TELA_INICIAL, PADRAO_EMPRESA, type ContextoInicio } from "@/lib/inicio/tela-inicial";

type Escolha = Record<ContextoInicio, string>;

/**
 * TELA INICIAL da empresa (Configurações › Conta › Tela inicial): o que abre primeiro no escritório e no app de
 * campo. Mostra o catálogo inteiro (lib/inicio): quem não pode ver a escolhida cai na tela de sempre, e cada pessoa
 * pode escolher outra no próprio perfil. Sem Configurações › gerenciar: só leitura.
 */
export function TelaInicialClient({ inicial, podeEditar, ocultas = [] }: {
  inicial: Escolha; podeEditar: boolean;
  /** As telas de módulo desligado na empresa (o servidor calcula): não aparecem para escolher */
  ocultas?: string[];
}) {
  const router = useRouter();
  const [escolha, setEscolha] = useState<Escolha>(inicial);
  const [salvando, setSalvando] = useState(false);
  const [salvo, setSalvo] = useState<Escolha>(inicial);
  const alterado = escolha.escritorio !== salvo.escritorio || escolha.campo !== salvo.campo;

  async function salvar() {
    setSalvando(true);
    try {
      const r = await fetch("/api/configuracoes/tela-inicial", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(escolha) });
      if (!r.ok) { toast(await erroDaResposta(r, "Não foi possível salvar. Tente de novo."), "erro"); return; }
      setSalvo(escolha);
      toast("Tela inicial salva. Vale na próxima vez que cada pessoa entrar.");
      router.refresh();
    } catch {
      toast("Sem conexão. Tente de novo.", "erro");
    } finally { setSalvando(false); }
  }

  const grupo = (c: ContextoInicio, rotulo: string) => (
    <OpcoesTelaInicial
      id={c} rotulo={rotulo} opcoes={OPCOES_TELA_INICIAL[c].filter((o) => !ocultas.includes(o.id))} valor={escolha[c]} desabilitado={!podeEditar}
      onEscolher={(id) => setEscolha((e) => ({ ...e, [c]: id }))}
    />
  );

  return (
    <div className="space-y-4" data-tela-inicial-config>
      <div className="card p-5 space-y-5">
        {grupo("escritorio", "No escritório (sistema completo)")}
        {grupo("campo", "No app do colaborador")}
      </div>
      {podeEditar ? (
        <div className="flex justify-end gap-2">
          {(escolha.escritorio !== PADRAO_EMPRESA.escritorio || escolha.campo !== PADRAO_EMPRESA.campo) && (
            <VoltarAoPadrao aplicar={() => setEscolha({ ...PADRAO_EMPRESA })} />
          )}
          <Button type="button" onClick={salvar} loading={salvando} disabled={!alterado} data-salvar-tela-inicial>Salvar</Button>
        </div>
      ) : (
        <SomenteLeitura />
      )}
    </div>
  );
}
