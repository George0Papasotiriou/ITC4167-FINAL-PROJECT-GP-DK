import { Router } from 'express';
import { requireRole } from '../auth.js';
import { alerts, ecosystemStats, volumeForecast } from '../lib/analytics.js';
import { aiEnabled, aiModel } from '../lib/ai.js';
import { osmStatus } from '../lib/osm.js';
import { connectionCount } from '../lib/events.js';
import { allPartners } from '../lib/services.js';

const started = Date.now();

export default function adminRoutes(db) {
  const r = Router();
  r.use(requireRole('admin'));

  r.get('/overview', (req, res) => {
    const partners = allPartners(db);
    const stats = ecosystemStats(db);
    const forecast = volumeForecast(db, null, 42);
    const funnel = db.prepare(`SELECT
        (SELECT COUNT(*) FROM items) scanned,
        (SELECT COUNT(*) FROM items WHERE status != 'draft') planned,
        (SELECT COUNT(*) FROM items WHERE status = 'completed') completed`).get();
    const sources = db.prepare('SELECT ai_source source, COUNT(*) n, AVG(ai_confidence) conf FROM items GROUP BY ai_source').all();
    res.json({
      stats,
      forecast,
      alerts: alerts(db, partners),
      partners: partners.map((p) => ({ ...p, utilisation: p.capacity ? Math.round(((p.load || 0) / p.capacity) * 100) : 0 })),
      funnel: { scanned: Number(funnel.scanned), planned: Number(funnel.planned), completed: Number(funnel.completed) },
      ai_sources: sources.map((s) => ({ source: s.source || 'manual', n: Number(s.n), confidence: s.conf ? Math.round(s.conf * 100) : null })),
      health: integrationHealth(db),
    });
  });

  r.get('/audit', (req, res) => {
    const limit = Math.min(200, Number(req.query.limit) || 60);
    res.json(db.prepare('SELECT id, actor_label, action, entity, entity_id, ip, meta, at FROM audit_log ORDER BY id DESC LIMIT ?').all(limit));
  });

  r.get('/users', (req, res) => {
    // data minimisation: operators see role/district/activity, not contact details
    res.json(db.prepare(`SELECT u.id, u.name, u.role, u.district, u.created_at, u.last_active,
      (SELECT COALESCE(SUM(delta),0) FROM points_ledger WHERE user_id = u.id) points,
      (SELECT COUNT(*) FROM items WHERE user_id = u.id) items
      FROM users u WHERE u.deleted = 0 ORDER BY points DESC LIMIT 100`).all());
  });

  return r;
}

export function integrationHealth(db) {
  const dbOk = (() => { try { db.prepare('SELECT 1').get(); return true; } catch { return false; } })();
  const osm = osmStatus();
  return [
    { name: 'Core database (SQLite)', status: dbOk ? 'operational' : 'down', detail: 'Users, items, requests, ledger' },
    { name: 'AI vision (Gemini, Claude fallback)', status: aiEnabled() ? 'operational' : 'fallback', detail: aiEnabled() ? aiModel() : 'No API key: in-browser MobileNet in use' },
    { name: 'Edge AI (TensorFlow.js MobileNet)', status: 'operational', detail: 'Runs on the user device, no data leaves the phone' },
    { name: 'Open data: OpenStreetMap / Overpass', status: osm.error && !osm.cached ? 'degraded' : 'operational', detail: osm.cached ? `${osm.count} recycling points cached` : osm.error || 'Fetched on first map view' },
    { name: 'Real-time events (SSE)', status: 'operational', detail: `${connectionCount()} live connections` },
    { name: 'Payments gateway', status: 'simulated', detail: 'Escrow flow simulated; Stripe-ready' },
    { name: 'Partner REST API v1', status: 'operational', detail: 'API-key auth · OpenAPI 3.0' },
    { name: 'Uptime', status: 'operational', detail: `${Math.round((Date.now() - started) / 60000)} min since last deploy` },
  ];
}
