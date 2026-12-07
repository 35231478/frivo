"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, LogOut, RefreshCw } from "lucide-react";
import { Avisos } from "@/components/ui/avisos";
import { useSair } from "@/components/tecnico/sair";
import { BancoTecnico } from "@/lib/tecnico/offline/banco";
import { MotorSync, type EstadoSync } from "@/lib/tecnico/offline/motor";
import { FilaDiario, armazemDoBanco } from "@/lib/checklist-diario/aparelho";

/** O que o aviso precisa do aparelho (os testes trocam o banco e o motor) */
export interface AparelhoDesligado {
  motor: Pick<MotorSync, "ligar" | "parar" | "assinar" | "sincronizar">;
  /** A fila do checklist do veículo (Frota), que tem a dela */
  diario: Pick<FilaDiario, "enviar" | "ler">;
  fechar: () => void;
}

async function abrirAparelho(usuarioId: string): Promise<AparelhoDesligado> {
  const banco = await BancoTecnico.abrir(usuarioId);
  return { motor: new MotorSync(banco), diario: new FilaDiario(armazemDoBanco(banco)), fechar: () => banco.fechar() };
}

/**
 * Loja de Módulos — o App do colaborador DESLIGADO pela empresa. No lugar do app, um aviso claro (antes o técnico
 * caía no "sem permissão", que o mandava de volta para cá).
 *
 * O que ficou guardado no celular AINDA SOBE: a fila da execução (concluir a OS, fotos, assinatura) e a do checklist
 * do veículo. As duas rotas nunca são barradas, e a OS concluída sem sinal não pode se perder porque a empresa
 * desligou o app depois. Nada é apagado do aparelho: religando, o app abre como estava.
 */
export function AppDesligado({ usuarioId, empresaNome, abrir = abrirAparelho }: {
  usuarioId: string; empresaNome: string; abrir?: (usuarioId: string) => Promise<AparelhoDesligado>;
}) {
  const [estado, setEstado] = useState<EstadoSync | null>(null);
  const [diario, setDiario] = useState(0);
  const [semAparelho, setSemAparelho] = useState(false);

  useEffect(() => {
    let vivo = true;
    let aberto: AparelhoDesligado | null = null;
    let sair: (() => void) | null = null;
    abrir(usuarioId)
      .then(async (a) => {
        if (!vivo) { a.fechar(); return; }
        aberto = a;
        sair = a.motor.assinar((e) => { if (vivo) setEstado(e); });
        a.motor.ligar(); // sobe a fila agora, quando o sinal voltar e a cada 30 s enquanto houver
        await a.diario.enviar().catch(() => {});
        const g = await a.diario.ler().catch(() => null);
        if (vivo) setDiario(g?.pendentes.length ?? 0);
      })
      .catch(() => { if (vivo) setSemAparelho(true); });
    return () => { vivo = false; sair?.(); aberto?.motor.parar(); aberto?.fechar(); };
  }, [usuarioId, abrir]);

  const pendentes = (estado?.pendentes ?? 0) + diario;
  const recusadas = estado?.erros ?? 0;

  // Varredura g1-37: o mesmo Sair das travas (useSair): sem sinal avisa; com gravações no aparelho, pergunta antes
  const sair = useSair({ situacao: estado?.situacao ?? "sincronizado", pendentes });

  // Varredura g1-36: "app do técnico" (o nome do resto do app), sem o ícone de enfeite e sem sombra
  return (
    <main className="min-h-screen bg-surface-alt flex items-center justify-center p-4" data-app-desligado>
      {/* A pergunta do Sair e os avisos (esta tela fica fora do app e dos layouts) */}
      <Avisos />
      <div className="w-full max-w-sm bg-white rounded-card border border-surface-border p-6 space-y-4 text-center">
        <h1 className="text-lg font-bold text-ink">O app está desligado</h1>
        <p className="text-sm text-ink-muted" data-texto-desligado>
          {empresaNome || "A empresa"} desligou o app do técnico. Fale com o escritório.
        </p>

        {/* A fila do aparelho: o que ficou guardado sem sinal ainda sobe */}
        {!semAparelho && estado && (pendentes > 0 ? (
          <p className="text-sm text-ink flex items-center justify-center gap-1.5" data-fila-desligado={pendentes}>
            <RefreshCw className="w-4 h-4 text-ink-muted" aria-hidden />
            {pendentes === 1 ? "1 gravação deste celular ainda está subindo." : `${pendentes} gravações deste celular ainda estão subindo.`}
          </p>
        ) : (
          <p className="text-sm text-ink flex items-center justify-center gap-1.5" data-fila-desligado="0">
            <CheckCircle2 className="w-4 h-4 text-success-600" aria-hidden /> Tudo o que estava neste celular já subiu.
          </p>
        ))}
        {recusadas > 0 && (
          <p className="text-xs text-atrasado-texto" data-recusadas-desligado>
            {recusadas === 1 ? "1 gravação foi recusada" : `${recusadas} gravações foram recusadas`} e ficou guardada no celular.
          </p>
        )}

        <button type="button" onClick={() => void sair()}
          className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-surface-border px-4 py-3 text-sm font-semibold text-atrasado-texto active:bg-surface-alt touch-target"
          data-sair-desligado>
          <LogOut className="w-4 h-4" aria-hidden /> Sair
        </button>
      </div>
    </main>
  );
}
