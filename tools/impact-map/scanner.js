'use strict';

// Read syntax only. Never import, run or stringify the application being inspected.
const acorn = require('acorn');
const posix = require('node:path').posix;

const fields = new Set([
  'entryId', 'playlistEntryId', 'playedEntryIds', 'lastPlayedEntryId', 'currentTrackStarted',
  'currentTrack', 'playlist', 'isPlaying', 'lyricSettings', 'setlistSettings', 'pitchShift', 'clientType',
]);
const clients = new Set(['display', 'display-back', 'display-preview', 'display-spout', 'display-spout-back',
  'setlist', 'setlist-preview', 'prompter', 'controller', 'practice-overlay', 'audience-overlay']);
const helpers = new Set(['broadcastState', 'emitSetlist', 'persistState', 'markTrackPlayed', 'recordSessionSong',
  'getReadOnlyState', 'getReadOnlySetlistPayload', 'queueYouTubeImport', 'emitToAccessRooms', 'emitToControlClients']);
const localEvents = new Set(['connection-change', 'auth:ok', 'auth:required', 'auth:access-required', 'operation:error']);
const lifecycle = new Set(['connect', 'disconnect', 'disconnecting', 'connect_error', 'open', 'close', 'error', 'message']);
const mounts = new Map([
  ['server/routes/api/alert-designs.js', '/api/alert-designs'],
  ['server/routes/api/audience.js', '/api/audience'],
  ['server/routes/api/custom-templates.js', '/api/custom-templates'],
  ['server/routes/practice.js', '/api/practice'],
  ['server/routes/device-access.js', '/api/access'],
  ['server/routes/auth.js', '/api/auth'],
]);
const isProgram = file => /\.(?:[cm]?js|html)$/.test(file);

function literal(node) {
  if (node?.type === 'Literal' && typeof node.value === 'string') return node.value;
  if (node?.type === 'TemplateLiteral' && !node.expressions.length) return node.quasis[0].value.cooked;
}
function prop(node) {
  if (!node) return;
  if (node.type === 'ChainExpression') return prop(node.expression);
  if (node.type === 'Identifier') return node.name;
  if (node.type === 'MemberExpression') return node.computed ? literal(node.property) : node.property.name;
}
function socketBase(node) {
  if (node?.type === 'CallExpression' && ['to', 'in', 'except', 'timeout', 'of'].includes(prop(node.callee))) {
    return socketBase(node.callee.object);
  }
  if (['volatile', 'broadcast', 'local'].includes(prop(node))) return socketBase(node.object);
  return prop(node);
}

// Recognize only whole, URL-encoded path components. A computed suffix or a
// path fragment may change routing, so keep such calls in the dynamic list.
function routeTemplate(node) {
  if (node?.type !== 'TemplateLiteral') return;
  let route = node.quasis[0].value.cooked;
  for (let i = 0; i < node.expressions.length; i++) {
    const expr = node.expressions[i];
    const suffix = node.quasis[i + 1].value.cooked;
    if (!route.endsWith('/') || (suffix && !/^[/?#]/.test(suffix)) ||
        expr.type !== 'CallExpression' || expr.callee.name !== 'encodeURIComponent') return;
    route += ':param' + suffix;
  }
  return route;
}

function scan(file, source) {
  const result = { file, endpoints: [], imports: [], dynamic: [] };
  if (!isProgram(file)) return result;
  const seen = new Set();
  function endpoint({ node, parent, scope }, type, key, role, line) {
    if (!key) {
      result.dynamic.push({ type, line });
      return;
    }
    const signature = [type, key, role, node.start, node.end].join('\0');
    if (seen.has(signature)) return;
    seen.add(signature);
    // Match repeated uses by enclosing function and expression shape. Never
    // include source snippets or values from application data in a report.
    const other = parent?.left === node ? parent.right : parent?.left;
    const operand = other?.type === 'Literal' && typeof other.value === 'boolean' ? other.value : other?.type;
    const site = [scope, parent?.type, parent?.operator, operand].join('/');
    result.endpoints.push({ type, key, role, line, site });
  }
  function dependency(request, line, web = false) {
    if (request == null) {
      result.dynamic.push({ type: 'import', line });
      return;
    }
    if (web ? /^(?:[a-z]+:|\/\/|#)/i.test(request) : !/^\.{1,2}\//.test(request)) return;
    const base = web && request.startsWith('/') ? 'public' : posix.dirname(file);
    const target = posix.join(base, request.split(/[?#]/)[0]);
    if (!target.startsWith('../')) result.imports.push({ target, line });
  }
  if (file.endsWith('.html')) {
    // The project's entry pages use external scripts. Inline code is outside this pass.
    const html = source.replace(/<!--[\s\S]*?-->/g, x => x.replace(/[^\n]/g, ' '));
    for (const match of html.matchAll(/<(?:script|link)\b[^>]*?\s(?:src|href)\s*=\s*["']([^"']+)["']/ig)) {
      if (/\.(?:[cm]?js|css)(?:[?#]|$)/i.test(match[1])) {
        dependency(match[1], html.slice(0, match.index).split('\n').length, true);
      }
    }
    return result;
  }
  let tree;
  try {
    tree = acorn.parse(source, { ecmaVersion: 'latest', locations: true, sourceType: 'module', allowReturnOutsideFunction: true });
  } catch {
    try {
      tree = acorn.parse(source, { ecmaVersion: 'latest', locations: true, sourceType: 'script', allowReturnOutsideFunction: true });
    } catch (e) {
      result.error = { line: e.loc?.line || 1, reason: 'JS 解析失敗' };
      return result;
    }
  }
  const constants = new Map();
  for (const stmt of tree.body) {
    if (stmt.kind !== 'const') continue;
    for (const d of stmt.declarations) {
      const value = literal(d.init);
      if (d.id.type === 'Identifier' && value) constants.set(d.id.name, value);
    }
  }
  const server = file.startsWith('server/');
  const api = /^server\/routes\/api(?:\.js|\/)/.test(file);
  const mount = mounts.get(file) || (api ? '/api' : null);
  const web = /^(public\/|live-stage\/engine\/|practice-cards\/)/.test(file);
  const bridge = file === 'public/js/socket-client.js';
  function call(ctx, line) {
    const { node } = ctx;
    const method = prop(node.callee);
    const object = node.callee.object;
    const receiver = prop(object);
    const arg = node.arguments[0];
    const key = literal(arg) ?? (arg?.type === 'Identifier' ? constants.get(arg.name) : undefined);
    function transport(type, role) {
      const options = arg?.type === 'ConditionalExpression' ? [literal(arg.consequent), literal(arg.alternate)] : [key];
      for (const name of new Set(options)) {
        if (type === 'command' && lifecycle.has(name)) continue;
        endpoint(ctx, type, name, role, line);
      }
    }
    const send = type => transport(type, 'send');
    const listen = type => transport(type, 'receive');
    if (node.callee.type === 'Identifier' && method === 'require') dependency(key, line);
    if (helpers.has(method)) endpoint(ctx, 'helper', method, 'call', line);
    if (receiver === 'AiSeparation' && method === 'subscribe') endpoint(ctx, 'helper', 'AiSeparation.subscribe', 'call', line);
    if (server) {
      if (receiver === 'socket' && ['on', 'once'].includes(method)) listen('command');
      // This service aliases the injected overlay emitter to a local send().
      if (file === 'server/services/overlay-show.js' && !object && method === 'send') send('broadcast');
      if (method === 'emit' && ['io', 'socket'].includes(socketBase(object))) send('broadcast');
      if (['emitToAccessRooms', 'emitToControlClients', 'emitOverlayEvent'].includes(method)) {
        endpoint(ctx, 'broadcast', literal(node.arguments[1]), 'send', line);
      }
      if (['emitLiveEvent', 'emitLiveTrackChange', 'emitToDesktopControllers'].includes(method)) send('broadcast');
      if (['get', 'post', 'put', 'patch', 'delete'].includes(method)) {
        let route;
        if (mount && receiver === 'router' && key) route = mount + (key === '/' ? '' : key);
        if (receiver === 'app' && key?.startsWith('/api/')) route = key;
        if (route) endpoint(ctx, 'http', method.toUpperCase() + ' ' + route, 'receive', line);
      }
    }
    if (web) {
      if (receiver === 'SocketClient' || receiver === 'socketClient') {
        if (['send', 'sendWithCallback'].includes(method)) send('command');
        if (method === 'on') listen(localEvents.has(key) ? 'local' : 'broadcast');
      }
      if (bridge && receiver === 'socket' && method === 'emit') send('command');
      if (bridge && receiver === 'socket' && method === 'onAny') endpoint(ctx, 'bridge', 'socket.onAny', 'receive', line);
      if (bridge && !object && method === 'emit') send('local');
      // Audience tools share app-audience's PIN-aware request(path, data, method).
      // persist(path, body, after) always posts. Leave computed paths unresolved.
      if ((file === 'public/js/app-audience.js' && !object ||
           /^public\/js\/audience-(hub|channels|goals)\.js$/.test(file) && receiver === 'api') &&
          ['request','persist'].includes(method)) {
        const [,data,override] = node.arguments;
        const verb = method === 'persist' ? 'POST' : override ? literal(override)
          : !data || (data.type === 'Identifier' && data.name === 'undefined') ? 'GET' : 'POST';
        const path = !arg ? '' : key;
        const known = typeof path === 'string' && (!path || path.startsWith('/')) && verb;
        endpoint(ctx, 'http', known ? verb.toUpperCase() + ' /api/audience' + path.split(/[?#]/)[0] : null, 'send', line);
      }
      if (['fetch', 'fetchWithPin'].includes(method)) {
        const opts = node.arguments[1];
        const verb = opts?.properties?.find(p => (p.key?.name || literal(p.key)) === 'method');
        const explicit = literal(verb?.value);
        const httpMethod = explicit || ((!opts || (opts.type === 'ObjectExpression' && !verb &&
          !opts.properties.some(p => p.type === 'SpreadElement'))) ? 'GET' : '');
        const route = key || routeTemplate(arg);
        if (!route || !httpMethod) endpoint(ctx, 'http', null, 'send', line);
        else if (route.startsWith('/api/')) endpoint(ctx, 'http', httpMethod.toUpperCase() + ' ' + route.split(/[?#]/)[0], 'send', line);
      }
    }
    if (receiver === 'ipcRenderer') {
      if (method === 'invoke') send('invoke');
      if (method === 'send') send('ipc');
      if (['on', 'once'].includes(method)) listen('renderer');
    }
    if (receiver === 'ipcMain') {
      if (['handle', 'handleOnce'].includes(method)) listen('invoke');
      if (['on', 'once'].includes(method)) listen('ipc');
    }
    if (receiver === 'webContents' && ['send', 'postMessage'].includes(method)) send('renderer');
  }

  function walk(node, parent, enclosing = '') {
    const scope = /Function/.test(node.type)
      ? node.id?.name || parent?.id?.name || parent?.key?.name || enclosing
      : enclosing;
    const ctx = { node, parent, scope };
    const line = node.loc.start.line;
    switch (node.type) {
      case 'ImportDeclaration': case 'ImportExpression': case 'ExportAllDeclaration': case 'ExportNamedDeclaration':
        if (node.source) dependency(literal(node.source), line);
        break;
      case 'CallExpression': call(ctx, line); break;
      case 'MemberExpression': {
        const name = prop(node);
        if (fields.has(name)) {
          const write = (parent.type === 'AssignmentExpression' && parent.left === node) || parent.type === 'UpdateExpression';
          endpoint(ctx, 'field', name, write ? 'write' : 'use', line);
        }
        break;
      }
      case 'Property': {
        const name = node.computed ? literal(node.key) : node.key?.name || literal(node.key);
        if (fields.has(name)) endpoint(ctx, 'field', name, 'property', line);
        break;
      }
      case 'FunctionDeclaration':
        if (file === 'public/js/ai-separation-client.js' && node.id?.name === 'subscribe') {
          endpoint(ctx, 'helper', 'AiSeparation.subscribe', 'definition', line);
        }
        if (helpers.has(node.id?.name)) endpoint(ctx, 'helper', node.id.name, 'definition', line);
        break;
      case 'Literal':
        if (clients.has(node.value)) endpoint(ctx, 'client', node.value, 'use', line);
        break;
    }
    for (const value of Object.values(node)) {
      if (Array.isArray(value)) {
        for (const child of value) if (child?.type) walk(child, node, scope);
      } else if (value?.type) walk(value, node, scope);
    }
  }
  walk(tree, null);
  return result;
}

module.exports = { scan, isProgram };
