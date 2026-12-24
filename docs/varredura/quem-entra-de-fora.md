# Quem entra de fora (24/12/2026)

Contador, técnico terceirizado e as páginas que o cliente abre por link. Base local com três empresas fictícias: logo larga (Polar), logo quadrada (Gelo Sul) e sem logo (Vento Norte). Celular de 390 px. Complementa `links-e-tokens.md` e `acesso-22-12.md`.

## Contador nas três empresas

| O que foi feito | Resultado |
|---|---|
| Convite, primeiro acesso e verificação em duas etapas | Funciona nas três |
| Mesmo e-mail em outra empresa | Recusado. O aviso passa a dizer que cada empresa pede um e-mail |
| Trocar de empresa | Não existe: é um login por empresa |
| Baixar o mês | Funciona. O arquivo tinha o mesmo nome nas três: passa a levar a empresa |
| Mês fechado e reaberto com a tela aberta | A tela mostrava a situação antiga: passa a reler ao baixar e ao voltar para a aba |
| Gravar qualquer coisa | Recusado no servidor (403) |
| Senha esquecida | Funciona. A sessão antiga cai |
| Removido com a tela aberta | O botão avisa que a sessão acabou, e a navegação leva ao login |
| Removido pede senha nova | Nenhum e-mail sai |
| Removido e convidado de novo | Volta com a senha que já tinha |

## Parceiro que só executa serviço

O Frivo não tem portal do parceiro. Quem é de fora entra como técnico e vê só as OS dele: conferido pelos testes de escopo do técnico, sem percurso no navegador.

## Páginas públicas

| Página | Vencido | Cancelado | Já respondido | Duas abas | Rede lenta |
|---|---|---|---|---|---|
| Orçamento: aprovar, recusar, pedir ajuste | ok | ok | ok | ok | dois envios, um registro |
| Confirmação do serviço | ok | ok | ok | ok | dois envios, um registro |
| Planos do contrato para assinar | ok | ok | ok | a segunda aba não se atualizava | dois envios, um registro |
| Relatório e laudo | ok | ok | não se aplica | não se aplica | não se aplica |
| Chamado pelo QR Code | não se aplica | ok | ok | ok | um envio |

- O segundo envio era recusado pelo servidor: nada foi gravado em dobro.
- Das 108 páginas abertas, nenhuma mostrou custo, margem ou anotação do cadastro (cliente, local, equipamento, conta). Nenhuma rola para o lado em 390.
- Prévia do WhatsApp com a empresa certa. Faltava nos planos do contrato.
- O aviso de link vencido ou cancelado não dizia de qual empresa era.
- O cliente não conseguia ampliar a página com os dedos.

Não existem no Frivo: página pública para assinar o contrato (só os planos) e página para parar de receber mensagens.

## Para decidir

1. Portal do parceiro: hoje quem executa serviço entra como técnico.
2. Contador de várias empresas: um e-mail por empresa, sem trocar de uma para outra.
3. Assinatura do contrato por link e página para parar de receber: não existem.
4. Boleto pago ou cancelado diz "Este boleto não vale mais. Peça um novo a quem cobrou.", sem a empresa e também para quem já pagou. Os boletos não foram tocados.
5. O relatório e a confirmação do serviço mostram o endereço IP de quem confirmou.
6. As observações da OS, da atividade e do relatório do técnico aparecem para o cliente. A equipe precisa saber disso ao escrever.
7. O contador não recebe aviso quando o mês já enviado é reaberto.
8. O contador removido e convidado de novo entra com a senha antiga.
