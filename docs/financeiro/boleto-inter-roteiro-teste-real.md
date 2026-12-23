# Boleto do Inter: roteiro do teste real e como ligar as chaves

Vale para a correção dos pontos 1 (boleto em dobro), 2 (nova tentativa no mesmo dia) e 5 (muitos ao mesmo tempo).
Quem roda é o Edione. **Nenhuma chave liga antes deste teste.** Custo: a tarifa de até três boletos de R$ 2,50.

A documentação do Inter confirma a busca por `seuNumero` e a trava de 30 minutos para o pedido repetido. Ela **não** diz
em quanto tempo o boleto aparece na busca nem o que o banco responde ao pedido repetido. O teste mede os dois.

## Antes de começar

1. SQL `prisma/sql/2027-07-12_boleto_inter_confirmar.sql` aplicado e o PR publicado, com as chaves desligadas.
2. Um cliente de teste com o documento da própria empresa e endereço completo.
3. A credencial, o certificado e a chave do Inter ficam no computador do Edione. Nunca vão para o chat, o repositório ou o PR.
4. Fora do horário das rotinas de contrato, para não dividir o limite de chamadas.

O teste fala direto com o banco, fora do Frivo: assim o pedido repetido é feito de propósito, sem mexer em nenhuma conta.

## Preparar o terminal

O certificado e a chave são os arquivos baixados do Inter. Os valores entre `< >` são trocados na hora.

```bash
export API=https://cdpj.partners.bancointer.com.br CERT=<arquivo.crt> KEY=<arquivo.key> CONTA=<conta sem traço>
```

```bash
read -r -p "clientId: " ID; read -r -s -p "clientSecret: " SEGREDO; echo
```

```bash
TOKEN=$(curl -s --cert "$CERT" --key "$KEY" "$API/oauth/v2/token" \
  -d client_id="$ID" -d client_secret="$SEGREDO" -d grant_type=client_credentials \
  --data-urlencode "scope=boleto-cobranca.read boleto-cobranca.write" | sed 's/.*"access_token":"\([^"]*\)".*/\1/'); echo "${#TOKEN} letras"
```

Zero letras, ou um texto de erro, quer dizer que o token não saiu: parar e conferir a credencial.

O arquivo `boleto.json`, com vencimento em 10 dias:

```json
{
  "seuNumero": "990001",
  "valorNominal": 2.5,
  "dataVencimento": "<AAAA-MM-DD>",
  "numDiasAgenda": 30,
  "pagador": {
    "cpfCnpj": "<só números>", "tipoPessoa": "JURIDICA", "nome": "<razão social>",
    "endereco": "<rua>", "cidade": "<cidade>", "uf": "<UF>", "cep": "<só números>"
  }
}
```

## Teste 1: em quanto tempo a busca mostra o boleto

Pedir o boleto e anotar a hora:

```bash
date +%T; curl -s -w "\nHTTP %{http_code}\n" --cert "$CERT" --key "$KEY" -H "Authorization: Bearer $TOKEN" \
  -H "x-conta-corrente: $CONTA" -H "Content-Type: application/json" -d @boleto.json "$API/cobranca/v3/cobrancas"
```

Procurar de 30 em 30 segundos, por até 20 minutos:

```bash
HOJE=$(date +%F); for i in $(seq 40); do date +%T; curl -s --cert "$CERT" --key "$KEY" -H "Authorization: Bearer $TOKEN" \
  -H "x-conta-corrente: $CONTA" "$API/cobranca/v3/cobrancas?dataInicial=$HOJE&dataFinal=$HOJE&filtrarDataPor=EMISSAO&seuNumero=990001" \
  | tee busca.json | grep -o '"totalElementos":[0-9]*'; grep -q '"totalElementos":[1-9]' busca.json && break; sleep 30; done
```

| Anotar | Resposta |
| --- | --- |
| Hora do pedido e código devolvido | |
| Hora em que a busca mostrou o boleto | |
| Prazo da busca | |
| Campos de cada item em `busca.json` (código, número, valor, situação) | |

## Teste 2: o que o banco responde ao pedido repetido

Com menos de 25 minutos do primeiro pedido, repetir **o mesmo comando do teste 1, sem mudar o arquivo**. Depois, repetir a busca.

| Anotar | Resposta |
| --- | --- |
| Hora, código HTTP e texto da resposta | |
| Código devolvido: o mesmo, outro ou nenhum | |
| Quantos boletos a busca mostra depois | |

## Teste 3: o segundo boleto, pago e cancelado

1. Trocar `seuNumero` para `990002` e pedir de novo.
2. Pagar o `990001` pelo Pix do próprio boleto. Conferir a situação na busca.
3. Cancelar o `990002` no Internet Banking do Inter. Conferir a situação na busca.
4. Se o teste 2 criou um boleto a mais, cancelar também.

## Ler o resultado

| Resultado | O que fazer |
| --- | --- |
| A busca mostra em até 10 minutos | Pode ligar como está. |
| A busca mostra entre 10 minutos e 3 horas | Pode ligar só se o teste 2 não criou outro boleto. A repetição acontece antes dos 30 minutos. |
| A busca demora mais de 3 horas | Não ligar. O botão "Emitir de novo" poderia criar outro boleto. |
| A busca não mostra o boleto no mesmo dia | Não ligar. A regra depende dela. |
| A repetição devolve o mesmo código ou um erro | Pode ligar. Os dois casos estão provados com o Inter falso. |
| A repetição cria outro boleto | Não ligar. A repetição antes dos 30 minutos precisa sair. |
| Os campos do item são outros | Não ligar. Mandar os **nomes** dos campos, sem os valores, para ajustar a leitura. |

## Ligar, uma chave por vez

Antes de tudo, a chave geral: criar `BOLETO_INTER_CONFIRMAR=1` na Vercel (Produção) e publicar de novo. Sem ela, as chaves abaixo não fazem nada.

A chave 1 liga primeiro. A 2 e a 3 só fazem efeito com a 1 ligada: sem a procura, tentar de novo poderia criar outro boleto.
Começar por uma empresa de teste ou de pouco movimento.

```sql
-- Ponto 1: anota o pedido e procura antes de repetir
UPDATE integracoes_inter SET boleto_confirmar = true WHERE empresa_id = '<empresa>';
```

```sql
-- Ponto 2: nova tentativa no mesmo dia (depois de alguns dias com a 1)
UPDATE integracoes_inter SET boleto_nova_tentativa = true WHERE empresa_id = '<empresa>';
```

```sql
-- Ponto 5: no máximo 5 por vez e o limite por minuto
UPDATE integracoes_inter SET boleto_fila = true WHERE empresa_id = '<empresa>';
```

## Desligar

Antes de desligar a chave 1, resolver as contas que esperam o banco. Com ela desligada, a rotina não procura mais.
A emissão antiga também não sabe que o boleto pode existir.

```sql
SELECT numero, boleto_pedido_situacao, boleto_pedido_em FROM contas_receber
WHERE empresa_id = '<empresa>' AND boleto_pedido_situacao IN ('ENVIANDO', 'A_CONFIRMAR', 'DOIS', 'FILA', 'NOVA_TENTATIVA');
```

Lista vazia: pode desligar. A chave geral só sai depois desta conferência em todas as empresas.

```sql
UPDATE integracoes_inter SET boleto_confirmar = false, boleto_nova_tentativa = false, boleto_fila = false WHERE empresa_id = '<empresa>';
```
