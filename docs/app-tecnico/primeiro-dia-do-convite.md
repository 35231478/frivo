# O primeiro dia do técnico

Pedido do Edione em 30/12/2026: a primeira vez de quem nunca viu o Frivo, do convite ao fim da primeira OS.

## Como foi feito

- Base local de demonstração (empresa Polar), sem produção e sem dado real.
- Uma pessoa nova por rodada, com o convite de verdade (link de uso único) e uma preventiva no dia: `tests/robo/dia/primeiro-dia.ts`.
- Android simples: tela 360, processador 6 vezes mais lento, rede 3G (400 ms de demora, 50 KB/s) que cai.
- iPhone simulado: tela 390, com a área segura do topo e da base.
- Cada celular em duas rodadas: com tudo permitido e com câmera, localização e notificações negadas.

## Passo a passo

| Passo | Antes | Agora |
|---|---|---|
| Criar a senha, com a resposta do servidor perdida | "Este link já foi usado", com a senha já gravada | O segundo toque entra |
| Senha gravada e queda na hora de entrar | A página saía do convite | "Senha salva. Sem conexão para entrar. Tente de novo." e o botão Entrar |
| Entrar sem internet | O botão não respondia | "Sem conexão. Tente de novo.", com os campos preenchidos |
| Instalar o app no Android | O botão sumia quando o navegador oferecia a instalação ainda no login | O pedido fica guardado e o botão aparece |
| Instalar o app no iPhone | Vinha depois da câmera e da localização, que o app instalado pede de novo | É o primeiro passo, com o e-mail de acesso à vista |
| Localização ou câmera negada | O guia parava ali e o técnico não via o dia | O caminho para liberar fica na tela, e "Fazer depois" leva ao dia |
| Notificações negadas | O caminho ficava só na ajuda | O caminho fica na tela |
| "Cheguei" | Até 4 segundos sem resposta, à espera do GPS | "Registrando..." na hora, com a posição que o app já lê |
| Ler etiqueta com a câmera negada | ok | Sem mudança: foto do QR, foto da etiqueta ou código digitado |
| Foto com a câmera negada | ok | Sem mudança: câmera do celular |
| Checklist e fotos pedidas | ok | Sem mudança |
| Material, despesa com cupom e conclusão sem sinal | ok | Sem mudança |

## Envio e fotos

- O app fechado logo depois das fotos: as que o contador mostrou estavam guardadas.
- O app fechado com a despesa preenchida e o cupom fotografado: valor, tipo e foto voltaram.
- Três respostas do servidor perdidas no meio do envio: a fila esvaziou sozinha, em até 32 segundos, sem nada em dobro.
- Conclusão e assinatura sem sinal, com o app fechado em seguida: subiram na volta, uma vez cada.

## Decisões registradas

- **31/12/2026, aprovada pelo Edione (#2420):** a câmera ou a localização negada não prende mais o técnico no primeiro acesso. A tela mostra onde liberar, e "Fazer depois" leva ao dia. Instalar o app é o primeiro passo.
- Permissão negada continua obrigatória na empresa: o passo volta na próxima abertura e fica em Perfil › Primeiro acesso.
- A trava "Exigir localização para usar o app" não mudou: ligada na empresa, o app só abre com a localização.

## Para o Edione decidir

O app não tem um botão "Pedir material". Hoje o caminho é Mais opções › Pausar atividade › Falta de peça/material.
