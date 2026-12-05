import { IconeEquipamento } from "@/components/equipamento/icone-equipamento";
import type { BlocoEquipamento } from "@/lib/relatorio-os/dados";

/**
 * R4 (pedido do Edione): a MARCA VISUAL de onde começa cada equipamento no relatório. A foto do cadastro (a capa),
 * quadrada e com cantos arredondados; sem foto, o ícone do tipo de equipamento, em traço na cor da marca (o mesmo
 * conjunto do app e do escritório: components/equipamento/icone-equipamento). O PDF desenha o mesmo
 * (lib/pdf/miniatura-equipamento).
 */
export function MiniaturaEquipamento({ b }: { b: Pick<BlocoEquipamento, "icone" | "fotoCadastro"> }) {
  const foto = b.fotoCadastro?.url;
  if (foto) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={foto} alt="" loading="lazy" className="w-12 h-12 rounded-lg object-cover border border-surface-border bg-surface-alt shrink-0" data-miniatura="foto" />;
  }
  return (
    <span className="w-12 h-12 rounded-lg border border-surface-border bg-white flex items-center justify-center shrink-0 text-acento" data-miniatura="icone">
      <IconeEquipamento icone={b.icone} className="w-8 h-8" />
    </span>
  );
}
