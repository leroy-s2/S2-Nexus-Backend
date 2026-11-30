const $ = id => document.getElementById(id);
let csrfToken;
let selectedSlug;
let active = false;

function notice(message, error = false) {
  $('notice').textContent = message;
  $('notice').classList.toggle('error', error);
}
function showSession(loggedIn) {
  $('login-panel').hidden = loggedIn;
  $('apps-panel').hidden = !loggedIn;
  $('logout').hidden = !loggedIn;
  if (!loggedIn) {
    csrfToken = undefined;
    document.querySelectorAll('dialog[open]').forEach(dialog => dialog.close());
  }
}
async function request(path, method = 'GET', body) {
  const headers = {};
  if (body) headers['Content-Type'] = 'application/json';
  if (csrfToken && method !== 'GET') headers['X-CSRF-Token'] = csrfToken;
  const response = await fetch(`/admin/api/${path}`, { method, headers,
    credentials: 'same-origin', body: body ? JSON.stringify(body) : undefined });
  if (response.status === 204) return;
  const data = await response.json();
  if (!response.ok) {
    if (response.status === 401) showSession(false);
    throw new Error(data.error || 'Request failed');
  }
  return data;
}
async function run(action) {
  if (active) return;
  active = true;
  document.querySelectorAll('button').forEach(button => { button.disabled = true; });
  try { await action(); } catch (error) { notice(error.message || 'Unable to reach the server', true); }
  finally {
    active = false;
    document.querySelectorAll('button').forEach(button => { button.disabled = false; });
  }
}
async function loadApps() {
  const { apps } = await request('apps');
  $('apps').replaceChildren();
  $('empty').hidden = apps.length > 0;
  for (const app of apps) {
    const card = document.createElement('article'); card.className = 'panel card';
    const title = document.createElement('h3'); title.textContent = app.name;
    const slug = document.createElement('code'); slug.textContent = app.slug;
    const version = document.createElement('p'); version.className = 'version';
    version.textContent = app.version ? `Current version · ${app.version}` : 'No version published';
    const button = document.createElement('button'); button.textContent = 'Register new version';
    button.addEventListener('click', () => {
      selectedSlug = app.slug;
      $('version-app').textContent = app.name;
      $('version-form').elements.version.value = app.version || '';
      $('version-form').elements.url.value = app.url || '';
      $('version-dialog').showModal();
    });
    card.append(title, slug, version, button); $('apps').append(card);
  }
}
$('login-form').addEventListener('submit', event => {
  event.preventDefault(); void run(async () => {
    const form = new FormData(event.target);
    const result = await request('login', 'POST', Object.fromEntries(form));
    csrfToken = result.csrfToken; event.target.reset(); showSession(true); await loadApps(); notice('');
  });
});
$('logout').addEventListener('click', () => { void run(async () => {
  await request('logout', 'POST'); showSession(false); notice('Signed out');
}); });
$('new-app').addEventListener('click', () => { $('app-form').reset(); $('app-dialog').showModal(); });
document.querySelectorAll('[data-close]').forEach(button => button.addEventListener('click', () => $(button.dataset.close).close()));
$('app-form').addEventListener('submit', event => {
  event.preventDefault(); void run(async () => {
    await request('apps', 'POST', Object.fromEntries(new FormData(event.target)));
    $('app-dialog').close(); await loadApps(); notice('Application registered');
  });
});
$('version-form').addEventListener('submit', event => {
  event.preventDefault(); void run(async () => {
    await request(`apps/${encodeURIComponent(selectedSlug)}/version`, 'PUT', Object.fromEntries(new FormData(event.target)));
    $('version-dialog').close(); await loadApps(); notice('Current version updated');
  });
});
void run(async () => {
  try { csrfToken = (await request('session')).csrfToken; }
  catch { showSession(false); return; }
  showSession(true); await loadApps();
});
