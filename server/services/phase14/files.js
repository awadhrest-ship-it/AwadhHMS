/** Phase 14 attachment access rules (used by GET /files/:id). Every rule is "who may see the parent record". */
const { LaundryRequest, SecurityIncident, PatrolRun, VisitorEntry, HousekeepingReport, BanquetVenue, BanquetBooking, CorporateAccount, TravelAgent } = require('../../models');
const types = ['LaundryRequest', 'SecurityIncident', 'PatrolScan', 'VisitorEntry', 'BanquetVenue', 'BanquetBooking', 'CorporateAccount', 'TravelAgent', 'CorporateAgreement', 'AgentAgreement'];
async function canView(req, a) {
  const p = req.permissions; const mine = (x, f) => x && String(x[f]) === String(req.user._id);
  switch (a.entityType) {
    case 'LaundryRequest': return p.has('laundry.view') || p.has('laundry.process');
    case 'SecurityIncident': { const i = await SecurityIncident.findById(a.entityId).select('reportedBy'); return !!i && (p.has('security.incident.viewSensitive') || p.has('security.incident.investigate') || mine(i, 'reportedBy')); }
    case 'PatrolScan': { const r = await PatrolRun.findById(a.entityId).select('guard'); return !!r && (p.has('security.patrol.manage') || mine(r, 'guard')); }
    case 'VisitorEntry': return p.has('visitor.view') || p.has('visitor.gate');
    case 'BanquetVenue': return p.has('banquet.view');
    case 'BanquetBooking': return p.has('banquet.financial.view') || p.has('banquet.booking.manage');
    case 'CorporateAccount': case 'CorporateAgreement': return p.has('sales.view');
    case 'TravelAgent': case 'AgentAgreement': return p.has('agents.view');
    case 'HousekeepingReport': { const r = await HousekeepingReport.findById(a.entityId).select('kind lf.valuable lf.category reportedBy'); if (!r || r.kind !== 'Lost & Found') return false; if (mine(r, 'reportedBy')) return true; const valuable = r.lf?.valuable || ['Jewellery', 'Cash / valuables', 'Electronics', 'Documents'].includes(r.lf?.category); return valuable ? p.has('lostfound.valuables.view') : (p.has('lostfound.view') || p.has('lostfound.register')); }
    default: return false;
  }
}
module.exports = { types, canView };
