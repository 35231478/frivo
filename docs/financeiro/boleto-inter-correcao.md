# Boleto do Inter: desenho da correção

Para o Edione decidir. Nada aqui foi programado. Origem: ensaio de 23/12/2026 com um Inter falso (37 boletos na manhã de 02/02).

**Recomendação:** fazer 1, 2 e 5 antes de 02/02 (1 e 5 são a mesma mudança). 3 e 4 podem vir depois. Sem a correção, vale a conferência manual das 08:30 do roteiro da virada.

## O que muda

| Ponto | Hoje | Correção |
|---|---|---|
| **1. Boleto em dobro** | O banco cria o boleto e não responde em 20 s. No dia seguinte o Frivo emite outro. | Antes de chamar o banco, o Frivo anota que pediu. Sem resposta, a conta fica "A confirmar no banco". Antes de emitir de novo, pergunta ao Inter se já existe boleto aberto com aquele número, valor e pagador: existe, adota; não existe, emite; o banco não respondeu, espera. |
| **2. Falha passageira** | Qualquer erro só tenta de novo na manhã seguinte, até 3 vezes. | Falha do banco (sem resposta, erro 500, limite de chamadas): nova tentativa em 15 min, 1 h e 3 h, em horário comercial. Recusa por dado errado (CEP, CPF): vira pendência na hora e não insiste. |
| **3. Aviso do PlugNotas desligado** | Sem ninguém usando o Frivo, as notas ficam em "Processando" e nenhum boleto sai. | A mesma rotina de 15 em 15 min consulta as notas paradas. O painel avisa que o aviso do emissor está desligado. |
| **4. Pix atrasado** | Se o Pix passa de 9,5 s, o e-mail sai sem ele. O texto do e-mail nunca traz o Pix, só a linha digitável e o PDF. | O e-mail espera o Pix por até 30 min e traz o copia e cola. Passou disso, sai sem o Pix. |
| **5. Muitos ao mesmo tempo** | Cada emissão prende uma conexão do banco de dados enquanto o Inter responde. Com poucas conexões, sobra boleto para o dia seguinte. | A conexão é solta durante a espera. No máximo 5 emissões por vez em cada empresa; o resto aguarda na fila. |

Banco de dados: só colunas novas em `contas_receber` (pedido ao banco: quando, número e situação). Nenhum dado existente muda.

## O que cada um vê

| Ponto | Cliente | Financeiro |
|---|---|---|
| 1 | Um boleto só. | "A confirmar no banco" na conta, resolvido sozinho. Se achar dois no banco, aviso no sino com os dois códigos; o Frivo não cancela nenhum sozinho. |
| 2 | O boleto chega no mesmo dia. | "Nova tentativa às 09:15" no lugar de "Pendente". O botão "Tentar de novo" continua. |
| 3 | O boleto chega no mesmo dia. | Aviso no painel, com o caminho para ligar. |
| 4 | E-mail com Pix, até 30 min mais tarde. | "Aguardando o Pix" na conta. |
| 5 | Nada muda. | Nada muda. |

## O que cada banco prova

| Ponto | O Inter falso prova | Só o Inter real prova |
|---|---|---|
| 1 | Cria e não responde: fica um boleto só. Também com duas rotinas ao mesmo tempo. | Que dá para procurar a cobrança pelo nosso número, e em quanto tempo ela aparece na busca. **É a dúvida principal: confirmar antes de programar.** |
| 2 | Volta em 15 min; recusa não insiste. | O limite real de chamadas e os códigos de erro. |
| 3 | 37 boletos sem aviso e sem ninguém logado. | Nada do Inter. Falta ver na Vercel se o plano aceita rotina a cada 15 min; hoje todas são diárias. |
| 4 | Pix em 12 s e em 40 min. | Quanto o Pix demora de verdade. |
| 5 | 37 emissões com poucas conexões. | Quantas conexões a Vercel abre. |

Teste real: 2 boletos de R$ 2,50 para a própria Termofrio, um pago por Pix e outro cancelado; depois, procurar os dois pelo número.

## Como voltar atrás

- **Chave por ponto**, desligada ao publicar. Liga primeiro na empresa de teste, depois na Termofrio.
- **Desligar volta ao código de hoje na hora**, sem nova publicação. As colunas novas ficam sem uso.
- **Antes de desligar o ponto 1:** resolver as contas "A confirmar no banco". O código de hoje não conhece essa situação e emitiria de novo.
- **Boleto já emitido não é afetado** em nenhum caso.
- **Ponto 4:** ao desligar, os e-mails que estavam esperando o Pix saem sem ele.

## O que o Edione decide

1. Fazer 1, 2 e 5 antes de 02/02, ou começar fevereiro com a conferência manual?
2. O e-mail pode esperar o Pix por até 30 min?
3. Dois boletos no banco para a mesma conta: só avisar (recomendado) ou cancelar o mais novo sozinho?
