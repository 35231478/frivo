# Caçada de defeitos: portal do cliente e configurações, 2ª volta (22/12/2026)

Nesta volta, o portal do cliente está bem guardado:
- toda rota tem sessão, `exigirPortalNaApi` e permissão;
- o escopo do cliente ou do local é aplicado (`escopoDasOs`, `escopoDoLocal`, `escopoDoContrato`, `podePedidoNoPortal`);
- a sessão é conferida a cada leitura.

Em configurações, todas as rotas que gravam têm `exigirPermissao`. Os testes rodam em PostgreSQL real (`frivo_teste`), um teste por vez. Cada teste novo falha no master e passa neste ramo.

## Corrigidos

### PC3-1. "Ver só os próprios" contava como acesso a mais, e não como restrição
- **Reproduzir:**
  1. Entre com um gestor de papel OPERADOR cujo perfil tem tudo ligado.
  2. Em Configurações › Perfis de acesso, edite o perfil "Vendas", que tem "Ver só os próprios" em Orçamentos e OS, e salve.
  - A mesma recusa aparece ao atribuir esse perfil a um usuário, convidar ou inativar um vendedor.
- **Antes:**
  - O sistema recusava com "Este perfil tem acessos além dos do usuário atual; só um administrador pode alterá-lo".
  - O motivo: `permissoesExcedentes` contava `verSoProprios` ligado como um acesso que o gestor não tem. Como restrição, ele vem desligado no perfil completo.
  - Só o ADMIN conseguia mexer em vendedor.
  - **No sentido contrário, havia escalada:** um gestor restrito à marca criava um perfil sem ela, ou seja, vendo tudo, e o atribuía a outro login.
- **Correção:** em `lib/permissoes.ts`, a ação restritiva ligada no alvo não conta como excedente.
  - Quando a base tem a restrição num módulo e o alvo usa o módulo sem ela, isso conta como excedente: `modulo.sem-verSoProprios`.
  - Os presets (Técnico, Contador e os outros) não usam a marca, então o modo técnico e o pacote do contador não mudam.
- **Teste:** `permissoes.test` › "caçada PC3-1". No master, o perfil Vendas excedia o Administrador.
- **Prints (QA: gestor OPERADOR com tudo e perfil "Vendas (QA)"):** `prints/cacada-portal-config3/{antes,depois}-salvar-perfil-vendas-{1440,390}.png`.

### PC3-2. Empresa desativada: o login do portal "passava" e o link de senha ainda gravava
- **Reproduzir:**
  1. Desative a empresa.
  2. O contato entra no portal com a senha certa.
  3. Use também um link de "definir senha" emitido antes da desativação.
- **Antes:**
  - O login era aceito e gravava o último acesso. Na leitura seguinte a sessão caía, e a pessoa voltava ao login sem mensagem.
  - O link ainda gravava a senha.
  - Se o mesmo e-mail fosse contato em outra empresa ativa, o `findFirst` podia pegar o da empresa desativada e barrar a entrada.
  - O envio do link (`enviarRecuperacaoPortal`) e o convite interno já conferiam a empresa ativa.
- **Correção:** `empresa: { ativo: true }` no `authorize` do portal (`lib/auth-portal.ts`) e em `verificarTokenPortal` (`lib/portal/recuperacao.ts`).
- **Teste:** `portal-senha-provisoria-pg` › "caçada PC3-2", com o Auth.js do portal real. No master, o login passava.

## Já corrigido em outro PR
- **Duplo clique no "Enviar chamado" do portal criava duas OS:** já está no #1302 (P-3), com a trava em `ref` até a navegação.

## Registrados (não corrigidos aqui)
- **Convidar pessoa no portal ao mesmo tempo:**
  - Onde: `lib/portal/pessoas-server.ts`, `convidarPessoa`.
  - A vaga e o e-mail único são conferidos fora da transação, e `ContatoCliente` não tem índice único de e-mail.
  - Dois administradores ao mesmo tempo podem passar do limite. A tela já trava o duplo clique.
- **Pedido de compra pelo portal:**
  - Onde: `lib/pedido-cliente/portal-server.ts`, `enviarPedidoPeloPortal`.
  - O "livre" é conferido antes de criar, sem trava. Dois envios simultâneos ficam ambos em CONFERIR.
- **Leituras sem permissão:**
  - Onde: `GET /api/configuracoes` e `GET /api/empresa`.
  - Só exigem sessão, então qualquer login, técnico inclusive, lê a configuração e os dados bancários da empresa.
  - Não há segredo ali; é exposição desnecessária. **D-xx, recomendação:** pedir "Configurações › Visualizar" e devolver ao técnico só o que o app de campo usa.
- **`SUPER_ADMIN` em `permissoesExcedentes`:** a função só isenta o ADMIN, enquanto `pode()` também libera o `SUPER_ADMIN`. Ele não usa as telas da empresa, então fica registrado.
