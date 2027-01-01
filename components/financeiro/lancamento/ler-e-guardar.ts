"use client";

import { toast } from "@/components/ui/avisos";
import { corpoDaLeitura, TEXTO_NO_ANEXO } from "@/components/financeiro/lancamento/ler-documento";
import { guardarDocumento, hrefNovaDespesaComDocumento } from "@/components/financeiro/lancamento/documento-pendente";
import type { LeituraCompleta } from "@/lib/financeiro/documento-despesa-server";

/**
 * O arquivo escolhido fora da Nova despesa (o Compartilhar do aparelho e o Conta por foto do menu): reduz a foto, lê
 * com a Frivo IA e devolve o endereço da Nova despesa preenchida. Sem leitura, ela abre só com o arquivo no Anexo.
 * Sem conexão, a exceção sobe: quem chama diz que o arquivo não foi enviado.
 */
export async function lerEGuardar(a: File, comLeitura: boolean): Promise<string> {
  const { corpo, arquivo } = await corpoDaLeitura(a);
  let leitura: LeituraCompleta | null = null;
  if (comLeitura) {
    const r = await fetch("/api/contas-pagar/ler-documento", { method: "POST", body: corpo });
    const d = await r.json().catch(() => ({}));
    if (r.ok) leitura = d as LeituraCompleta;
    else toast(`${typeof d?.erro === "string" ? d.erro : "Não foi possível ler o documento. Preencha os campos."} ${TEXTO_NO_ANEXO}`, "erro");
  }
  return hrefNovaDespesaComDocumento(guardarDocumento(leitura, arquivo));
}
