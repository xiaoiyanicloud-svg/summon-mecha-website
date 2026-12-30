'use strict';

// 原官网路由逐项声明。未声明的组合不能获得迁移、归档或旧端写权限。
const definitions = [
  ['POST', '/api/admin/login', 'auth', 'session', 'admin.js'],
  ['GET', '/api/admin/auth', 'auth', 'read', 'admin.js'],
  ['GET', '/api/admin/ai', 'model', 'read', 'admin-ai.js'],
  ['PUT', '/api/admin/ai', 'model', 'write', 'admin-ai.js'],
  ['POST', '/api/admin/ai/reset', 'model', 'write', 'admin-ai.js'],
  ['POST', '/api/admin/ai/test', 'model', 'run', 'admin-ai.js'],
  ['GET', '/api/admin/assets/images', 'brand', 'read', 'admin-ai.js'],
  ['GET', '/api/admin/notify/status', 'notify', 'read', 'admin-ai.js'],
  ['POST', '/api/admin/notify/test', 'notify', 'run', 'admin-ai.js'],
  ['POST', '/api/admin/notify/failures/clear', 'notify', 'write', 'admin-ai.js'],
  ['GET', '/api/admin/errors', 'errors', 'read', 'admin-ai.js'],
  ['POST', '/api/admin/errors/clear', 'errors', 'write', 'admin-ai.js'],
  ['GET', '/api/admin/traffic', 'traffic', 'read', 'admin-analytics.js'],
  ['GET', '/api/admin/advisor/conversion', 'conversion', 'read', 'admin-analytics.js'],
  ['GET', '/api/admin/analytics', 'reporting', 'read', 'admin-analytics.js'],
  ['POST', '/api/admin/leads/batch', 'leads', 'write', 'admin-analytics.js'],
  ['GET', '/api/admin/privacy/lookup', 'privacy', 'read', 'admin-analytics.js'],
  ['POST', '/api/admin/privacy/erase', 'privacy', 'write', 'admin-analytics.js'],
  ['GET', '/api/admin/backups', 'backups', 'read', 'admin-backups.js'],
  ['POST', '/api/admin/backups/run', 'backups', 'run', 'admin-backups.js'],
  ['GET', '/api/admin/solutions', 'brand', 'read', 'admin-config.js'],
  ['GET', '/api/admin/solutions/history', 'brand', 'read', 'admin-config.js'],
  ['POST', '/api/admin/solutions/rollback', 'brand', 'write', 'admin-config.js'],
  ['PUT', '/api/admin/solutions', 'brand', 'write', 'admin-config.js'],
  ['GET', '/api/admin/rules', 'rules', 'read', 'admin-config.js'],
  ['GET', '/api/admin/rules/history', 'rules', 'read', 'admin-config.js'],
  ['POST', '/api/admin/rules/rollback', 'rules', 'write', 'admin-config.js'],
  ['POST', '/api/admin/rules/test', 'rules', 'run', 'admin-config.js'],
  ['PUT', '/api/admin/rules', 'rules', 'write', 'admin-config.js'],
  ['GET', '/api/admin/settings', 'site', 'read', 'admin-config.js'],
  ['PUT', '/api/admin/settings', 'site', 'write', 'admin-config.js'],
  ['POST', '/api/admin/password', 'auth', 'session', 'admin-config.js'],
  ['GET', '/api/admin/logs', 'logs', 'read', 'admin-config.js'],
  ['POST', '/api/admin/logout', 'auth', 'session', 'admin-config.js'],
  ['GET', '/api/admin/export', 'snapshotExport', 'export', 'admin-data.js'],
  ['POST', '/api/admin/import', 'snapshotImport', 'write', 'admin-data.js'],
  ['GET', '/api/admin/summary', 'reporting', 'read', 'admin-leads.js'],
  ['GET', '/api/admin/leads/export', 'leadExport', 'export', 'admin-leads.js'],
  ['GET', '/api/admin/leads', 'leads', 'read', 'admin-leads.js'],
  ['POST', '/api/admin/leads/update', 'leads', 'write', 'admin-leads.js'],
  ['POST', '/api/admin/leads/delete', 'leads', 'write', 'admin-leads.js'],
  ['GET', '/api/admin/products', 'products', 'read', 'admin-products.js'],
  ['GET', '/api/admin/products/status', 'products', 'read', 'admin-products.js'],
  ['POST', '/api/admin/products/sync', 'products', 'run', 'admin-products.js'],
  ['POST', '/api/admin/products/rollback', 'products', 'write', 'admin-products.js'],
  ['PUT', '/api/admin/products/overrides', 'products', 'write', 'admin-products.js'],
  ['PUT', '/api/admin/products/local', 'products', 'write', 'admin-products.js'],
  ['GET', '/api/admin/advisor/knowledge', 'knowledge', 'read', 'advisor/admin.js'],
  ['POST', '/api/admin/advisor/knowledge/preview', 'knowledge', 'run', 'advisor/admin.js'],
  ['GET', '/api/admin/advisor/knowledge/history', 'knowledge', 'read', 'advisor/admin.js'],
  ['POST', '/api/admin/advisor/knowledge/rollback', 'knowledge', 'write', 'advisor/admin.js'],
  ['PUT', '/api/admin/advisor/knowledge', 'knowledge', 'write', 'advisor/admin.js'],
  ['POST', '/api/admin/advisor/simulate', 'knowledge', 'run', 'advisor/admin.js'],
  ['POST', '/api/admin/advisor/eval', 'knowledge', 'run', 'advisor/admin.js'],
];

const retained = Object.freeze(['auth','brand','site','traffic','logs','errors','backups']);
const routes = Object.freeze(definitions.map(([method, pathname, group, intent, source]) =>
  Object.freeze({ method, pathname, group, intent, source, retained: retained.includes(group) })));
const byOperation = new Map(routes.map(item => [item.method + ' ' + item.pathname, item]));
const groups = Object.freeze([...new Set(routes.filter(item => !item.retained).map(item => item.group))]);

function operation(method, pathname) {
  return byOperation.get(method + ' ' + pathname) || null;
}

module.exports = { routes, groups, retained, operation };
