/**
 * XML de NFS-e do padrão nacional (leiaute v1.02, http://www.sped.fazenda.gov.br/nfse) para os testes das notas
 * recebidas. Dados fictícios; a assinatura é um marcador (o leitor não confere a assinatura).
 */
export interface OpcoesNfse {
  chave?: string;
  numero?: string;
  serie?: string;
  emitenteCnpj?: string;
  emitenteNome?: string;
  tomadorCnpj?: string;
  valor?: string;
  valorLiquido?: string;
  dhEmi?: string;
  competencia?: string;
  servico?: string;
  tpAmb?: "1" | "2";
}

export const CHAVE_EXEMPLO = "52087072212345678000199000000000001226120000000012";

export function xmlNfseNacional(o: OpcoesNfse = {}): string {
  const chave = o.chave ?? CHAVE_EXEMPLO;
  const emit = o.emitenteCnpj ?? "22123456000155";
  const valor = o.valor ?? "1850.00";
  const dhEmi = o.dhEmi ?? "2026-12-10T14:32:00-03:00";
  return `<?xml version="1.0" encoding="UTF-8"?>
<NFSe versao="1.02" xmlns="http://www.sped.fazenda.gov.br/nfse">
  <infNFSe Id="NFS${chave}">
    <xLocEmi>Goiânia</xLocEmi>
    <xLocPrestacao>Goiânia</xLocPrestacao>
    <nNFSe>${o.numero ?? "12"}</nNFSe>
    <cLocIncid>5208707</cLocIncid>
    <xLocIncid>Goiânia</xLocIncid>
    <xTribNac>Manutenção e reparação de máquinas</xTribNac>
    <verAplic>SefinNac_1.0</verAplic>
    <ambGer>2</ambGer>
    <tpEmis>1</tpEmis>
    <procEmi>1</procEmi>
    <cStat>100</cStat>
    <dhProc>2026-12-10T14:33:10-03:00</dhProc>
    <nDFSe>48213</nDFSe>
    <emit>
      <CNPJ>${emit}</CNPJ>
      <IM>12345</IM>
      <xNome>${o.emitenteNome ?? "Refrigeração Exemplo Ltda"}</xNome>
      <enderNac><xLgr>Rua Exemplo</xLgr><nro>10</nro><xBairro>Centro</xBairro><cMun>5208707</cMun><UF>GO</UF><CEP>74000000</CEP></enderNac>
    </emit>
    <valores>
      <vBC>${valor}</vBC>
      <pAliqAplic>2.00</pAliqAplic>
      <vISSQN>37.00</vISSQN>
      <vTotalRet>0.00</vTotalRet>
      <vLiq>${o.valorLiquido ?? valor}</vLiq>
    </valores>
    <DPS versao="1.02">
      <infDPS Id="DPS520870722123456000155009000000000000012">
        <tpAmb>${o.tpAmb ?? "2"}</tpAmb>
        <dhEmi>${dhEmi}</dhEmi>
        <verAplic>Emissor 1.0</verAplic>
        <serie>${o.serie ?? "900"}</serie>
        <nDPS>${o.numero ?? "12"}</nDPS>
        <dCompet>${o.competencia ?? "2026-12-10"}</dCompet>
        <tpEmit>1</tpEmit>
        <cLocEmi>5208707</cLocEmi>
        <prest><CNPJ>${emit}</CNPJ><regTrib><opSimpNac>1</opSimpNac><regEspTrib>0</regEspTrib></regTrib></prest>
        <toma><CNPJ>${o.tomadorCnpj ?? "12345678000190"}</CNPJ><xNome>Empresa Exemplo</xNome></toma>
        <serv>
          <locPrest><cLocPrestacao>5208707</cLocPrestacao></locPrest>
          <cServ><cTribNac>140101</cTribNac><xDescServ>${o.servico ?? "Manutenção preventiva do chiller"}</xDescServ></cServ>
        </serv>
        <valores>
          <vServPrest><vServ>${valor}</vServ></vServPrest>
          <trib><tribMun><tribISSQN>1</tribISSQN><tpRetISSQN>1</tpRetISSQN></tribMun><totTrib><indTotTrib>0</indTotTrib></totTrib></trib>
        </valores>
      </infDPS>
    </DPS>
  </infNFSe>
  <Signature xmlns="http://www.w3.org/2000/09/xmldsig#"><SignedInfo /></Signature>
</NFSe>`;
}
