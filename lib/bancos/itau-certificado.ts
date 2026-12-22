/**
 * O certificado do Itaú pedido pelo próprio Frivo (sem openssl nem curl no computador de ninguém): com o Client ID
 * e o token temporário (7 dias) que o Itaú manda, o servidor gera a chave privada (RSA 2048) e o pedido (CSR) no
 * formato do guia do Itaú (CN = Client ID, OU = empresa, L = cidade, ST = UF, C = BR), envia ao banco e recebe o
 * certificado (1 ano) e o Client Secret. A chave nunca sai do servidor: vai cifrada para o banco de dados junto com o
 * certificado e o Client Secret (lib/crypto). O token temporário é usado uma vez e não é guardado.
 */
import { generateKeyPairSync } from "node:crypto";
import forge from "node-forge";

const limpo = (v: string | null | undefined, max: number) =>
  (v ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9 .\-]/g, "").trim().slice(0, max);

export function gerarChaveECsrItau(o: { clientId: string; empresa: string; cidade?: string | null; uf?: string | null }): { chavePrivada: string; csr: string } {
  const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048, publicKeyEncoding: { type: "spki", format: "pem" }, privateKeyEncoding: { type: "pkcs8", format: "pem" } });
  const csr = forge.pki.createCertificationRequest();
  csr.publicKey = forge.pki.publicKeyFromPem(publicKey);
  csr.setSubject([
    { name: "commonName", value: o.clientId.trim() },
    { shortName: "OU", value: limpo(o.empresa, 60) || "EMPRESA" },
    { name: "localityName", value: limpo(o.cidade, 60) || "CIDADE" },
    { shortName: "ST", value: limpo(o.uf, 2).toUpperCase() || "SP" },
    { name: "countryName", value: "BR" },
  ]);
  csr.sign(forge.pki.privateKeyFromPem(privateKey) as forge.pki.rsa.PrivateKey, forge.md.sha512.create());
  return { chavePrivada: privateKey, csr: forge.pki.certificationRequestToPem(csr) };
}
