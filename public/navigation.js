// Native modal dialogs provide focus containment, Escape and an inert background.
export function initMenu() {
  const dialog = document.getElementById('appmenu');
  const trigger = document.getElementById('menubutton');
  const title = document.getElementById('menutitle');
  const back = document.getElementById('menuback');
  const panels = [...dialog.querySelectorAll('[data-menu-panel]')];
  let current = 'root';
  let history = [];

  function select(name, focus = true) {
    const panel = panels.find(item => item.dataset.menuPanel === name) || panels[0];
    current = panel.dataset.menuPanel;
    dialog.querySelectorAll('[data-menu-action]').forEach(button => {
      button.disabled = !!document.getElementById(button.dataset.menuAction)?.disabled;
    });
    panels.forEach(item => { item.hidden = item !== panel; });
    title.textContent = panel.dataset.menuTitle;
    back.hidden = current === 'root';
    dialog.querySelector('.menu-content').scrollTop = 0;
    if (focus) title.focus({preventScroll: true});
  }

  function open(name = 'root', fromButton = false) {
    if (fromButton && dialog.open) history.push(current);
    else history = [];
    select(name, false);
    if (!dialog.open) dialog.showModal();
    trigger.setAttribute('aria-expanded', 'true');
    title.focus({preventScroll: true});
  }

  function close() {
    if (dialog.open) dialog.close();
  }

  trigger.addEventListener('click', () => open());
  back.addEventListener('click', () => {
    const previous = current;
    select(history.pop() || panels.find(item => item.dataset.menuPanel === current)?.dataset.menuParent || 'root');
    panels.find(item => !item.hidden)?.querySelector(`[data-menu-page="${previous}"]`)?.focus();
  });
  dialog.addEventListener('close', () => trigger.setAttribute('aria-expanded', 'false'));
  let backdropDown = false;
  dialog.addEventListener('pointerdown', event => { backdropDown = event.target === dialog; });
  dialog.addEventListener('click', event => {
    if (event.target === dialog && backdropDown) close();
    backdropDown = false;
  });
  // Capture closes the drawer before existing app handlers open another dialog.
  document.addEventListener('click', event => {
    const button = event.target.closest('[data-menu-page], [data-menu-action], [data-menu-dismiss], [data-tab]');
    if (!button || button.disabled) return;
    if (button.hasAttribute('data-menu-page')) {
      open(button.dataset.menuPage, true);
    } else if (button.hasAttribute('data-menu-action')) {
      close();
      document.getElementById(button.dataset.menuAction)?.click();
    } else if (dialog.contains(button)) {
      close();
    }
  }, true);
  return {open, close};
}

export function uiIcon(name) {
  const namespace = 'http://www.w3.org/2000/svg';
  const icon = document.createElementNS(namespace, 'svg');
  const use = document.createElementNS(namespace, 'use');
  icon.setAttribute('class', 'icon');
  icon.setAttribute('aria-hidden', 'true');
  use.setAttribute('href', '#i-' + name);
  icon.append(use);
  return icon;
}

export function openWordActions(word, {info, edit, remove}) {
  const dialog = document.createElement('dialog');
  dialog.className = 'word-actions-dialog';
  dialog.setAttribute('aria-labelledby', 'wordactionstitle');
  const heading = document.createElement('div');
  heading.className = 'dialog-heading';
  const title = document.createElement('h2');
  title.id = 'wordactionstitle';
  title.textContent = word.en;
  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'icon-button';
  close.append(uiIcon('close'));
  close.setAttribute('aria-label', 'Wortmenü schließen');
  close.onclick = () => dialog.close();
  heading.append(title, close);
  dialog.append(heading);
  for (const [label, name, action] of [['Infos & Beispiele','info',info], ['Wort bearbeiten','edit',edit], ['Wort löschen','trash',remove]]) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'menu-entry' + (action === remove ? ' danger-action' : '');
    button.append(uiIcon(name), label);
    button.onclick = () => { dialog.close(); action(); };
    dialog.append(button);
  }
  dialog.addEventListener('close', () => dialog.remove(), {once: true});
  document.body.append(dialog);
  dialog.showModal();
}
