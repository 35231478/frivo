/**
 * O caminho de quem liga o Itaú na gaveta (regra pura): o que conferir ANTES de usar o token temporário, que vale uma
 * vez só, e o próximo passo depois do certificado. A ordem é a do roteiro (docs/boletos/itau/roteiro-do-dia.md).
 */
import { formatarData } from "@/lib/utils";
import { faltasDoItau, juntar } from "@/lib/bancos/registro";

/** O conteúdo de um token JWT; null = não é um JWT legível (o banco é quem diz) */
function cargaDoJwt(token: string): { exp?: unknown } | null {
  try {
    const p = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(atob(p));
  } catch { return null; }
}

/** Por que não vale a pena enviar o pedido do certificado (o token não é gasto); null = pode enviar */
export function motivoNaoPedirCertificado(
  o: { clientId: string; token: string; cidade: string | null | undefined; uf: string | null | undefined }, agora: Date = new Date(),
): string | null {
  const { clientId, token } = o;
  if (clientId.startsWith("eyJ")) return "No Client ID está um token. Confira os dois no e-mail do Itaú: o Client ID é o código curto.";
  if (clientId === token) return "O token temporário está igual ao Client ID. Confira os dois no e-mail do Itaú.";
  if (!/^[\w.-]+$/.test(clientId)) return "O Client ID tem um caractere que não faz parte dele. Copie de novo do e-mail do Itaú.";
  if (token.startsWith("eyJ")) {
    if (token.split(".").length < 3) return "O token temporário está incompleto. Copie inteiro do e-mail do Itaú.";
    const exp = Number(cargaDoJwt(token)?.exp);
    if (exp > 0 && exp * 1000 <= agora.getTime()) return `Este token temporário venceu em ${formatarData(new Date(exp * 1000))}. Peça outro ao gerente do Itaú.`;
  }
  // Vão no pedido do certificado: sem eles, o certificado sairia com um lugar inventado
  const faltas = [!o.cidade?.trim() && "a cidade", !/^[A-Za-z]{2}$/.test((o.uf ?? "").trim()) && "o estado (UF)"].filter(Boolean) as string[];
  if (faltas.length) return `Falta ${juntar(faltas)} da empresa. Preencha em Configurações › Dados da empresa antes de gerar o certificado.`;
  return null;
}

export interface EstadoDaGavetaItau {
  clientId: string; temCertificado: boolean; temChavePrivada: boolean; temClientSecret: boolean; certificadoTom: "ok" | "atencao" | "atrasado" | null;
  agencia: string; conta: string; carteira: string; contaBancariaId: string | null;
  ativo: boolean; ambiente: "SANDBOX" | "PRODUCAO";
}

/** O próximo passo, pelo que já está salvo; null = nada a fazer */
export function proximoPassoItau(d: EstadoDaGavetaItau): string | null {
  if (!d.temCertificado || !d.temChavePrivada) return "Preencha o Client ID e o token temporário do mesmo e-mail do Itaú e gere o certificado.";
  if (d.certificadoTom === "atrasado") return "O certificado venceu. Peça um token novo ao gerente do Itaú, use Trocar no certificado e gere outro.";
  if (!d.temClientSecret) return "Certificado salvo. Falta o Client Secret: peça ao gerente do Itaú e preencha em Conexão.";
  const faltas = faltasDoItau({ clientId: d.clientId, temSecret: true, temCertificado: true, temChave: true, agencia: d.agencia, conta: d.conta, carteira: d.carteira })
    .map((f) => (f === "conta" ? "conta com dígito" : f));
  if (!d.contaBancariaId) faltas.push("conta de recebimento");
  if (faltas.length) return `Certificado salvo. Preencha ${juntar(faltas)} e salve.`;
  if (!d.ativo) return "Dados completos. Teste a conexão e ligue o Itaú.";
  if (d.ambiente === "SANDBOX") return "Itaú ligado em Teste. Emita um boleto pela conta do Itaú; aprovado, mude o modo para Produção.";
  return null;
}
