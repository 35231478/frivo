# Caçada de defeitos: Portal do cliente e Configurações, 2ª volta (22/12/2026)

Esta volta cobre o que a primeira volta do portal e de configurações deixou de fora. Não repete os itens abaixo, ainda abertos em outros ramos:

- C-1 a C-8 (`claude/cacada-configuracoes`);
- P-1 a P-9 (`claude/cacada-portal`);
- A-1 a A-7 (já no master).

Os testes rodam em PostgreSQL real (`frivo_teste`), um teste por vez. Cada teste novo falha no master e passa neste ramo.

## Corrigidos

### PC-1. Portal › Chamados: o chamado aberto antigo sumia das abas e da busca
- **Reproduzir:**
  1. Use um cliente com mais de 200 OS (o contrato ou o PMOC gera OS todo mês) e um chamado aberto antigo.
  2. O Início mostra o chamado em andamento.
  3. Em Chamados, aba "Em aberto", o chamado não aparece, a contagem da aba vem menor e a busca pelo nome não acha nada.
- **Causa:** a página trazia só as 200 OS mais recentes, e a aba, a busca e o local filtram no navegador. O aviso "Mostrando os 200 chamados mais recentes" não dizia que as abas também estavam cortadas.
- **Correção:**
  - Os chamados e as visitas em aberto vêm todos, e os encerrados vêm até 200, os mais recentes. A consulta passou para `lib/portal/chamados-server.ts`, com o mesmo `escopoDasOs` (local e "só os que abri").
  - O aviso passa a ser "Todos os chamados em aberto e os 200 encerrados mais recentes" e só aparece quando os encerrados foram cortados.
- **Teste:** `portal-chamados-lista-pg`. Com limite 1, o chamado aberto antigo vem junto da encerrada mais recente, e as OS de outro cliente e de outra empresa ficam fora. No master não há leitor que traga o chamado antigo. `portal-cerca-local` passou a declarar o novo leitor.
- **Prints (QA: 205 OS concluídas depois de um chamado aberto em junho, Chamados › Em aberto › busca "fancoil"):** `prints/cacada-portal-config/{antes,depois}-chamados-em-aberto-busca-{1440,390}.png`.
  - Antes: "nenhum chamado".
  - Depois: o chamado aparece.
  - Os dados de QA foram apagados depois.

### PC-2. `PUT /api/empresa` gravava qualquer logo, sem a conferência da rota própria
- **Reproduzir:** com Configurações › gerenciar, mande `PUT /api/empresa {"logo":"https://rastreio.exemplo/x.png"}`, ou um base64 de 4 MB.
- **Efeito:** a logo era gravada sem a conferência de tipo e tamanho de `/api/empresa/logo`. Ela vai:
  - no portal de todos os clientes, quando o portal não tem logo própria;
  - nos e-mails aos clientes. Uma URL de fora vira imagem remota, que funciona como pixel de rastreio.
- **Correção:** `logo` saiu do schema de `PUT /api/empresa`. A tela já envia e exclui a logo só por `/api/empresa/logo`, que confere o tipo pelos bytes e o limite de 2 MB. O resto do formulário continua igual.
- **Teste:** `nfse-cnae-empresa-pg` › "caçada PC-2". Uma URL, um `null` e um base64 grande deixam a logo como estava. No master, a URL era gravada.
- **Prints:** não há tela. O campo só era alcançável chamando a API direto.

### PC-3. Portal: o arquivo do pedido de compra baixava sem a permissão de pedido
- **Reproduzir:** um contato sem "Enviar pedido de compra", e que não é o contato de compras, abre `GET /api/portal/pedidos-compra/<id>/anexo`. É o caso de quem perdeu a permissão depois de enviar. O PDF vinha com os valores.
- **Correção:** a rota exige a mesma regra do envio e da tela (`podePedidoNoPortal`), e quem não pode recebe 404, como o pedido de outro cliente.
- **Teste:** `pronto-janeiro-3-pg` › anexo do pedido. Sem a permissão a resposta é 404, com a permissão é 200. No master era 200.
- **Prints:** não há tela, porque o link só aparece para quem pode.

### PC-4. Configurações de um módulo desligado ainda gravavam pela API
- **Reproduzir:** desligue QR Codes, Veículos, Contratos, Equipamentos ou Financeiro e mande o PUT da configuração. A tela some com o módulo, mas a API gravava. As rotas são:
  - `/api/configuracoes/qr-code`
  - `/api/configuracoes/veiculos`
  - `/api/configuracoes/contratos`
  - `/api/configuracoes/tipo-equipamento`
  - `/api/configuracoes/boleto`
  - `/api/configuracoes/cobrancas`
  - `/api/configuracoes/regua-cobranca`
  - `/api/configuracoes/regua-cobranca/clientes`
- **Correção:** `exigirModuloNaApi` na gravação, com o mesmo 403 e o nome do módulo que Retorno programado já usa. A leitura continua liberada, para que o dado guardado volte quando o módulo for religado.
- **Teste:** `config-modulo-desligado-pg`, oito rotas. Com o módulo desligado a resposta é 403 com o módulo. Com o módulo ligado, a recusa por módulo some. No master, as oito gravavam.
- **Prints:** não há tela, porque com o módulo desligado a seção some de Configurações.

## Registrados (não corrigidos aqui)
- **Convite de pessoa pelo portal** (`lib/portal/pessoas-server.ts`): não há trava nem índice único no e-mail. Dois POST em paralelo direto na API criam dois contatos com o mesmo e-mail, e o login (`findFirst`) fica ambíguo. A tela não deixa duplicar, porque marca o envio antes do `await`. Correção sugerida: um `pg_advisory_xact_lock` por cliente e e-mail na criação.
- **Pedido de compra:** dois compradores enviando ao mesmo tempo para a mesma OS passam os dois pela conferência `!emConferencia`. É raro, porque exige duas pessoas do mesmo cliente no mesmo segundo.
- **`GET /api/configuracoes`** devolve a configuração inteira a qualquer login (comissões, régua, limite da IA). Parte dela é lida pelo app do técnico. Recomendação: separar o que o app precisa, como **D-xx**.
- **Módulos "vendidos à parte"** (WhatsApp, Frivo IA, Licitações, Documentos da empresa): quem tem Configurações › gerenciar consegue ligar. É decisão de produto, não defeito.

## Conferido sem defeito
- Perfis e usuários: ninguém dá acesso além do que tem, nem muda o próprio perfil, e o último ADMIN não pode ser inativado. `role` não entra pela API.
- Portal: todas as rotas filtram por empresa, cliente, local e `escopoDasOs`. As permissões do contato são exigidas no servidor e relidas do banco a cada pedido.
- Anexos com o tipo detectado pelos bytes, `nosniff` e CSP; tokens públicos UUID v4; link de senha do portal assinado, de uso único e com validade.
- Datas do portal como dia civil (`diaCivilPassou` e `hojeDiaCivil`); nenhum link para página inexistente; formulários marcam o envio antes do primeiro `await`.
