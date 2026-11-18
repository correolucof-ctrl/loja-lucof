(() => {
  const section = document.createElement('section');
  section.className = 'auth-card';
  section.hidden = true;
  const title = document.createElement('h2'); title.textContent = 'Contas de teste'; section.append(title);
  const info = document.createElement('p'); info.textContent = 'Quatro contas ativas: Cliente, Revendedor Base, Revendedor Premium e Administrador. As senhas aparecem somente aqui, uma vez.'; section.append(info);
  const button = document.createElement('button'); button.className = 'primary'; button.type = 'button'; button.textContent = 'Criar contas de teste'; section.append(button);
  const message = document.createElement('p'); message.setAttribute('role','status'); section.append(message);
  const credentials = document.createElement('div'); section.append(credentials);
  document.querySelector('main').append(section);
  fetch('/api/bootstrap/status', {cache:'no-store'}).then(r=>r.json()).then(status=>{section.hidden=!status.owner_authenticated}).catch(()=>{});
  button.onclick = async () => {
    button.disabled = true; credentials.replaceChildren();
    try {
      const table = document.createElement('table'); table.style.cssText='width:100%;border-collapse:collapse';
      const header = document.createElement('tr');
      for (const text of ['Categoria','E-mail','Senha temporária']) {const cell=document.createElement('th');cell.textContent=text;cell.style.cssText='text-align:left;padding:8px;border-bottom:1px solid #ddd';header.append(cell)}
      table.append(header);
      credentials.append(table);
      for (let index=0;index<4;index++) {
        const response = await fetch('/api/bootstrap/test-users',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({index})});
        const data = await response.json(); if(!response.ok) throw Error(data.error||'Falha ao criar contas.');
        const account=data.account,row=document.createElement('tr');
        for (const value of [account.name,account.email,account.password]) {const cell=document.createElement('td');cell.textContent=value;cell.style.cssText='padding:8px;border-bottom:1px solid #ddd;overflow-wrap:anywhere';row.append(cell)}
        table.append(row);
        message.textContent=`${index+1} de 4 contas criadas.`;
      }
      message.textContent='Quatro contas ativas criadas. Guarde as senhas em local seguro. Clicar novamente redefine as quatro senhas.';
    } catch(error) { message.textContent=error.message; }
    finally { button.disabled=false; }
  };
})();
