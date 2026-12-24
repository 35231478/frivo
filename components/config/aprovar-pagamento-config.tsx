"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useGravarConfig } from "@/lib/ao-mesmo-tempo/gravar";
import { VoltarAoPadrao } from "@/components/config/voltar-ao-padrao";
import { PADRAO_APROVAR_PAGAMENTO } from "@/lib/config/padroes";
import { HREF_AGUARDANDO_APROVACAO } from "@/lib/financeiro/aprovacao-pagamento";
import { Button } from "@/components/ui/button";
import { ToggleSwitch } from "@/components/ui/toggle-switch";
import { toast } from "@/components/ui/avisos";
import { SomenteLeitura } from "@/components/config/permissao-config";

export function AprovarPagamentoConfig({ inicial, aguardando, podeEditar }: {
  inicial: { exigir: boolean }; podeEditar: boolean;
  /** Contas em aberto sem aprovação: as que esperam agora ou passam a esperar ao ligar */
  aguardando: number;
}) {
  const router = useRouter();
  const [cfg, setCfg] = useState(inicial);
  const gravar = useGravarConfig("/api/configuracoes/aprovar-pagamento", cfg);
  const [salvando, setSalvando] = useState(false);
  const contas = `${aguardando} ${aguardando === 1 ? "conta em aberto" : "contas em aberto"}`;

  async function salvar() {
    setSalvando(true);
    try {
      const r = await gravar(cfg);
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { toast(j.erro ?? "Não foi possível salvar. Tente de novo.", "erro"); return; }
      toast("Salvo.");
      router.refresh();
    } catch { toast("Sem conexão. Tente de novo.", "erro"); } finally { setSalvando(false); }
  }

  return (
    <div className="space-y-5" data-config-aprovar-pagamento>
      {!podeEditar && <SomenteLeitura />}
      <section className="card p-4 space-y-3">
        <ToggleSwitch checked={cfg.exigir} onChange={(v) => setCfg({ exigir: v })} disabled={!podeEditar || salvando} label="Exigir aprovação antes de pagar"
          description="A conta a pagar só recebe o pagamento depois de aprovada." />
        {cfg.exigir && aguardando > 0 && (
          <p className="text-sm text-ink-muted" data-aguardando>
            {inicial.exigir ? <><Link href={HREF_AGUARDANDO_APROVACAO} className="text-acento hover:underline">{contas}</Link> aguardando aprovação.</> : `Ao salvar, ${contas} ${aguardando === 1 ? "passa" : "passam"} a aguardar aprovação.`}
          </p>
        )}
      </section>
      {podeEditar && (
        <div className="flex flex-wrap justify-end gap-2">
          <VoltarAoPadrao aplicar={() => setCfg({ exigir: PADRAO_APROVAR_PAGAMENTO.pagarExigeAprovacao })} />
          <Button onClick={salvar} loading={salvando} data-salvar-aprovar-pagamento>Salvar</Button>
        </div>
      )}
    </div>
  );
}
