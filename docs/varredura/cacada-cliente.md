# Caçada de defeitos: o cliente da empresa (22/12/2026)

O caminho de quem recebe o serviço, só com o que chega até ele: convite do portal, senha esquecida, chamado com foto e
vídeo, orçamento, aceite da OS, avaliação, fatura, boleto, documentos e QR Code do equipamento. Base local de teste, com
dados fictícios. E-mail, WhatsApp, push e pagamento foram simulados; a rede externa ficou bloqueada.

**Aparelhos.** iPhone 13 e Pixel 7 emulados no Chromium, mais 390 e 1440. Não houve teste em iPhone de verdade nem no
motor do Safari. O que depende dele (zoom no campo, vídeo por faixa) foi corrigido pela regra conhecida e ainda precisa
de conferência num aparelho.

**Situações provocadas.** Link vencido, link usado, link aberto por outra pessoa, sem internet, resposta perdida (o
servidor grava e o celular não recebe o retorno) e contato com acesso a um local só.

Prints em `docs/varredura/prints/cacada-cliente/`: `antes` é a master, `depois` é este ramo, em 390 e 1440.

## Corrigidos

### C-1. A empresa não ficava sabendo de três ações do cliente
- **Reproduzir:** aprovar a fatura pelo link, aprovar o relatório pelo link e abrir chamado pelo QR Code. Nenhum gera push.
  A fatura aprovada também não aparece no sino.
- **Correção:** push nas três; fatura aprovada no sino por 7 dias ou até a nota sair; linha no Histórico da OS para o
  relatório. O tipo novo "Fatura aprovada" fica nas preferências de quem tem Financeiro › Faturas.
- **Teste:** `cacada-cliente-pg`, `push-regras`, `push-pg`, `sino-lidos`.
- **Prints:** `sino-fatura-aprovada`.

### C-2. Orçamento aprovado aparecia como "não está disponível"
- **Reproduzir:** aprovar com internet ruim. O servidor grava, a resposta se perde e o cliente toca de novo. A tela diz
  "Este orçamento não está disponível para aprovação", com o formulário aberto. O mesmo vale para recusa, pedido de
  ajuste, fatura e relatório.
- **Correção:** a rota responde que já foi respondido (409) e a página mostra a aprovação gravada.
- O total R$ 0,00 no print é da base de teste (orçamento criado sem os totais), não da tela.
- **Teste:** `cacada-cliente-pg`, `orcamento-ciclo-pg`, `orcamento-pedir-ajuste-pg`, `seg-relatorio-aprovacao-atomica-pg`.
- **Prints:** `orcamento-resposta-perdida`.

### C-3. Chamado em dobro com internet ruim
- **Reproduzir:** enviar o chamado, perder a resposta e tocar de novo. Nascem dois chamados, no portal e no QR Code. A
  resposta no chamado e a reclamação também se repetiam. No pedido de compra, o segundo envio era recusado como inválido.
- **Correção:** o mesmo conteúdo, da mesma pessoa, em até 10 minutos devolve o que já existe. Mudou o texto, o local, a
  urgência ou a foto: é um chamado novo. Uma trava no banco cobre dois envios ao mesmo tempo.
- **Teste:** `cacada-cliente-pg` (três envios juntos geram um chamado).
- **Prints:** `chamado-em-dobro`.

### C-4. Vídeo do problema não era aceito
- **Reproduzir:** escolher um vídeo no chamado. A tela diz "Não foi possível ler a imagem".
- **Correção:** o portal aceita MP4, MOV, 3GP e WEBM de até 40 MB. O chamado é aberto primeiro e o vídeo sobe em partes.
  Se a internet cair, "Tentar de novo" continua da parte que faltou. O cliente assiste ao vídeo no chamado e a empresa o
  encontra nos anexos da OS, com push e sino.
- **Limites:** depende do armazenamento de arquivos ligado. Desligado, a tela pede fotos. No QR Code, sem login, vídeo
  segue recusado, agora com o motivo.
- **Teste:** `portal-video`, `cacada-cliente-pg`, `portal-cerca-local`.
- **Prints:** `chamado-video`, `chamado-video-enviado`, `video-parou`, `video-interrompido`, `qr-video`, `chamado-video-desligado`.

### C-5. Campos e botões ruins no celular
- **Reproduzir:** foto de 6 MB na resposta do chamado deixa "Enviar resposta" apagado, sem motivo na tela. O X da foto
  tem 16 px. Campo com letra menor que 16 px faz o iPhone dar zoom.
- **Correção:** a foto é reduzida antes do envio e o que não passa mostra o motivo; botões maiores; campos com 16 px no
  portal e nos links; "Erro de conexão" passa a dizer o que fazer.
- **Prints:** `resposta-foto-grande`.

### C-6. Reclamação: erro de digitação gastava o limite de todos
- **Reproduzir:** o limite contava por endereço de internet e antes da validação. O escritório inteiro do cliente travava.
- **Correção:** conta por contato, e só a reclamação aceita.
- **Teste:** `cacada-cliente-pg`.

### C-7. Convite aberto no aparelho de outra pessoa entrava na conta dela
- **Reproduzir:** com o portal aberto por um contato, abrir o convite de outro e criar a senha. A pessoa nova cai no
  Início do contato anterior.
- **Correção:** criar a senha pelo link encerra a sessão aberta naquele aparelho e leva à entrada.
- **Teste:** `cacada-cliente-pg`.

## A empresa fica sabendo?

"Novo" é o que este ramo acrescentou.

| Ação do cliente | Push | Sino | E-mail | Histórico |
|---|---|---|---|---|
| Abrir chamado no portal | Sim | Sim | Não | Sim |
| Abrir chamado pelo QR Code | Novo | Sim | Não | Sim |
| Responder no chamado | Sim | Sim | Não | Sim |
| Enviar vídeo | Novo | Novo | Não | Novo |
| Aprovar ou recusar orçamento | Sim | Sim | Sim | Sim |
| Pedir ajuste no orçamento | Sim | Não | Sim | Sim |
| Confirmar o serviço, sem ressalva | Não | Sim | Não | Sim |
| Confirmar com ressalva ou nota baixa | Sim | Sim | Não | Sim |
| Aprovar relatório | Novo | Não | Não | Novo |
| Aprovar fatura | Novo | Novo | Não | Na própria fatura: nome, CPF, data e IP |
| Enviar pedido de compra | Sim | Sim | Não | Sim |

## Ele entende sem ajuda?

| Situação | Resultado |
|---|---|
| Convite ou senha com link vencido ou usado | Sim: motivo e botão para pedir outro |
| Orçamento, fatura, aceite, relatório ou boleto com link inválido | Sim |
| Aceite já confirmado, aberto por outra pessoa | Sim: mostra quando foi confirmado |
| Link do orçamento aberto por outra pessoa | Abre: quem tem o link responde, com nome, CPF, data e IP gravados |
| Contato com um local só | Sim: vê só o local dele; seções sem acesso dizem "Sem permissão" |
| Sem internet no envio | Sim, depois da correção: diz para conferir a internet e tocar de novo |
| Baixar relatório e documento do PMOC | Sim |
| Fatura sem boleto emitido | Sim: telefone e e-mail da empresa |

## Registrado, sem mudar

- **Contrato para assinar:** não existe link próprio. A proposta de contrato é aprovada pela página do orçamento.
- **Links de obra** (aditivo, termo e medição): a resposta do cliente não gera push. Fora desta rodada.
- **Vídeo abandonado:** as partes de um envio que nunca termina ficam no armazenamento. Não aparecem em tela nenhuma.
